import 'dotenv/config';
import express from 'express';
import OpenAI from 'openai';
import { lookup } from 'dns/promises';
import { getSystemToken } from './getSystemToken';

const CHAT_API_URL = process.env.CHAT_API_URL;
const ORGANIZATION_ID = process.env.ORGANIZATION_ID || '';
const USER_ID = process.env.USER_ID || '';
const PORT = process.env.PORT || 3200;

const app = express();
app.use(express.json());
app.use(express.static('public'));

app.post('/api/chat', async (req, res) => {
  const { messages, threadId } = req.body;

  try {
    const token = await getSystemToken();

    if (CHAT_API_URL) {
      try {
        const chatUrl = new URL(CHAT_API_URL);
        const { address } = await lookup(chatUrl.hostname);
        console.log(`Chat API request: ${chatUrl.hostname} -> ${address}`);
      } catch (e: any) {
        console.error(`DNS lookup failed for Chat API URL:`, e.message);
      }
    }

    const openai = new OpenAI({
      apiKey: token,
      baseURL: CHAT_API_URL,
      defaultHeaders: {
        'User-Agent': 'KirjuriChatClient/1.0',
      },
    });

    const stream = await openai.chat.completions.create(
      {
        model: 'default',
        messages,
        stream: true,
        // Pass organization and thread info in metadata for better context in the API.
        // This is mandatory for the API to associate the chat with the correct organization and thread.
        metadata: {
          threadId,
          organizationId: ORGANIZATION_ID,
        },
      } as any,
      {
        // Include organization and user info in headers for context
        headers: {
          'X-Organization': ORGANIZATION_ID,
          'X-UserId': USER_ID,
        },
      }
    );

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    for await (const chunk of stream as any) {
      const any = chunk as any;
      if (any.type === 'status') {
        res.write(`data: ${JSON.stringify({ status: any.status })}\n\n`);
        continue;
      }
      const content = chunk.choices?.[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (error: any) {
    console.error('Chat error:', error?.message || error);
    if (!res.headersSent) {
      res.status(500).json({ error: error?.message || 'Chat request failed' });
    } else {
      res.write(`data: ${JSON.stringify({ error: error?.message || 'Chat request failed' })}\n\n`);
      res.end();
    }
  }
});

app.listen(PORT, () => {
  console.log(`Chat client running at http://localhost:${PORT}`);
});
