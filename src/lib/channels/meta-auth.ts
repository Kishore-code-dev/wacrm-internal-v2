import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { decrypt } from '@/lib/whatsapp/encryption';

function safeDecrypt(val: string | null | undefined): string {
  if (!val) return '';
  try {
    return decrypt(val);
  } catch {
    return '';
  }
}

export async function verifyChannelVerifyToken(
  channel: 'instagram' | 'facebook',
  providedToken: string | null,
): Promise<boolean> {
  if (!providedToken) return false;
  const envExpected =
    channel === 'instagram'
      ? process.env.META_INSTAGRAM_VERIFY_TOKEN
      : process.env.META_FACEBOOK_VERIFY_TOKEN;
  if (envExpected && providedToken === envExpected) return true;

  try {
    const { data } = await supabaseAdmin()
      .from('channel_connections')
      .select('verify_token_encrypted')
      .eq('channel', channel)
      .not('verify_token_encrypted', 'is', null)
      .limit(50);

    for (const row of data ?? []) {
      const decrypted = safeDecrypt(row.verify_token_encrypted as string | null);
      if (decrypted && decrypted === providedToken) {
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
      .select('app_secret_encrypted')
      .eq('channel', channel)
      .eq('status', 'connected')
      .not('app_secret_encrypted', 'is', null)
      .limit(50);

    for (const row of data ?? []) {
      const decrypted = safeDecrypt(row.app_secret_encrypted as string | null);
      if (decrypted && hmacMatches(rawBody, header, decrypted)) {
        return true;
      }
    }
  } catch {
    // ignore DB lookup failure
  }

  return false;
}
