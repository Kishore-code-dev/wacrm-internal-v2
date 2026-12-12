import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { decrypt } from '@/lib/whatsapp/encryption';
import { verifyTokenMatches } from '@/lib/whatsapp/webhook-signature';

function safeDecrypt(val: string | null | undefined): string {
  if (!val) return '';
  try {
    return decrypt(val);
  } catch {
    return '';
  }
}

export function extractVerifyTokenCandidate(val: string | null | undefined): string {
  const raw = typeof val === 'string' ? val.trim() : '';
  if (!raw) return '';
  const decrypted = safeDecrypt(raw);
  if (decrypted) return decrypted.trim();
  // Legacy plaintext tokens contain no cipher colon separators.
  return raw.includes(':') ? '' : raw;
}

export async function verifyChannelVerifyToken(
  channel: 'instagram' | 'facebook',
  providedToken: string | null,
): Promise<boolean> {
  if (!providedToken) return false;
  const envCandidates = [
    channel === 'instagram'
      ? process.env.META_INSTAGRAM_VERIFY_TOKEN
      : process.env.META_FACEBOOK_VERIFY_TOKEN,
    process.env.META_WHATSAPP_VERIFY_TOKEN,
  ];
  for (const expected of envCandidates) {
    if (expected && verifyTokenMatches(expected, providedToken)) return true;
  }

  try {
    const db = supabaseAdmin();
    const [{ data: connRows }, { data: waRows }] = await Promise.all([
      db
        .from('channel_connections')
        .select('channel, verify_token_encrypted')
        .not('verify_token_encrypted', 'is', null)
        .limit(100),
      db
        .from('whatsapp_config')
        .select('verify_token')
        .not('verify_token', 'is', null)
        .limit(50),
    ]);

    const ordered = [
      ...(connRows ?? []).filter((r) => r.channel === channel),
      ...(connRows ?? []).filter((r) => r.channel !== channel),
    ];

    for (const row of ordered) {
      const decrypted = safeDecrypt(row.verify_token_encrypted as string | null);
      if (decrypted && verifyTokenMatches(decrypted, providedToken)) {
        return true;
      }
    }

    for (const row of waRows ?? []) {
      const token = extractVerifyTokenCandidate(row.verify_token as string | null);
      if (token && verifyTokenMatches(token, providedToken)) {
        return true;
      }
    }
  } catch {
    // ignore DB errors during verification check
  }

  return false;
}

function hmacMatches(rawBody: string, header: string, secret: string): boolean {
  const expected =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function verifyChannelWebhookSignature(
  channel: 'instagram' | 'facebook',
  rawBody: string,
  header: string | null,
): Promise<boolean> {
  if (!header?.startsWith('sha256=')) return false;

  const envSecret =
    (channel === 'instagram'
      ? process.env.META_INSTAGRAM_APP_SECRET
      : process.env.META_FACEBOOK_APP_SECRET) ||
    process.env.META_APP_SECRET ||
    '';

  if (envSecret && hmacMatches(rawBody, header, envSecret)) {
    return true;
  }

  try {
    const { data } = await supabaseAdmin()
      .from('channel_connections')
      .select('channel, status, app_secret_encrypted')
      .not('app_secret_encrypted', 'is', null)
      .limit(100);

    const rows = (data ?? []) as Array<{
      channel?: string | null;
      status?: string | null;
      app_secret_encrypted?: string | null;
    }>;

    // Prioritize active secrets on the matching channel, then sibling Meta
    // channels (e.g. an App Secret saved on WhatsApp under the same Meta App).
    const ordered = [
      ...rows.filter((r) => r.channel === channel && r.status === 'connected'),
      ...rows.filter((r) => r.channel === channel && r.status !== 'connected'),
      ...rows.filter((r) => r.channel !== channel),
    ];

    for (const row of ordered) {
      const decrypted = safeDecrypt(row.app_secret_encrypted);
      if (decrypted && hmacMatches(rawBody, header, decrypted)) {
        return true;
      }
    }
  } catch {
    // ignore DB lookup failure
  }

  return false;
}
