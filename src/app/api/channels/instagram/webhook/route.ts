import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { normalizeMetaWebhookPayload } from '@/lib/channels/meta-webhook';
import { processNormalizedMetaInbound } from '@/lib/channels/inbound';

function verifySignature(rawBody: string, header: string | null, secretEnv: string) {
  const secret = process.env[secretEnv] || process.env.META_APP_SECRET || '';
  if (!secret) return false;
  if (!header?.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(header); const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const challenge = url.searchParams.get('hub.challenge');
  const verifyToken = url.searchParams.get('hub.verify_token');
  const expected = process.env.META_INSTAGRAM_VERIFY_TOKEN;
  if (mode === 'subscribe' && challenge && expected && verifyToken === expected) {
    return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!verifySignature(rawBody, request.headers.get('x-hub-signature-256'), 'META_INSTAGRAM_APP_SECRET')) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }
  const body = JSON.parse(rawBody || '{}');
  const events = normalizeMetaWebhookPayload('instagram', body);
  for (const ev of events) {
    try { await processNormalizedMetaInbound(ev); } catch (e) { console.error('[instagram webhook] process failed', e); }
  }
  return NextResponse.json({ status: 'received', count: events.length }, { status: 200 });
}
