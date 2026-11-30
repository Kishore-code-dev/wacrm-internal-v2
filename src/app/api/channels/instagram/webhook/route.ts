import { NextResponse } from 'next/server';
import { normalizeMetaWebhookPayload } from '@/lib/channels/meta-webhook';
import { processNormalizedMetaInbound } from '@/lib/channels/inbound';
import {
  verifyChannelVerifyToken,
  verifyChannelWebhookSignature,
} from '@/lib/channels/meta-auth';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const challenge = url.searchParams.get('hub.challenge');
  const verifyToken = url.searchParams.get('hub.verify_token');
  const ok =
    mode === 'subscribe' &&
    Boolean(challenge) &&
    (await verifyChannelVerifyToken('instagram', verifyToken));

  if (ok && challenge) {
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const sigValid = await verifyChannelWebhookSignature(
    'instagram',
    rawBody,
    request.headers.get('x-hub-signature-256'),
  );
  if (!sigValid) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(rawBody || '{}') as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const events = normalizeMetaWebhookPayload('instagram', body);
  for (const ev of events) {
    try {
      await processNormalizedMetaInbound(ev);
    } catch (e) {
      console.error('[instagram webhook] process failed', e);
    }
  }
  return NextResponse.json({ status: 'received', count: events.length }, { status: 200 });
}
