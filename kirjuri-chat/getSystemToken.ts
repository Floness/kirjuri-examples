import { lookup } from 'dns/promises';

let cached: { token: string; expiresAt: number } | null = null;

export async function getSystemToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now()) return cached.token;

  const issuer = process.env.OIDC_SERVER_URL || 'http://localhost:4000';
  const tokenUrl = new URL(`${issuer}/token`);
  try {
    const { address } = await lookup(tokenUrl.hostname);
    console.log(`OIDC token request: ${tokenUrl.hostname} -> ${address}`);
  } catch (e: any) {
    console.error(`DNS lookup failed for ${tokenUrl.hostname}:`, e.message);
  }
  const res = await fetch(tokenUrl.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: process.env.OIDC_CLIENT_ID || '',
      client_secret: process.env.OIDC_CLIENT_SECRET || '',
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Token request failed: ${res.status} ${err}`);
  }

  const data = await res.json();
  cached = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };
  return data.access_token;
}
