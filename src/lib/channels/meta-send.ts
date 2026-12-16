export type MetaChannelMediaType = 'text' | 'image' | 'video' | 'document' | 'audio';

export function isInstagramLoginAccessToken(token: string): boolean {
  return /^IG[A-Z0-9]/i.test(token.trim());
}

export function buildMetaSendEndpointCandidates(args: {
  channel: 'instagram' | 'facebook';
  accessToken: string;
  externalId?: string | null;
  externalAccountId?: string | null;
  version?: string;
}): string[] {
  const version = args.version || process.env.META_GRAPH_API_VERSION || 'v21.0';
  const cleanExternal = (args.externalId ?? '').trim();
  const cleanAccount = (args.externalAccountId ?? '').trim();
  const urls: string[] = [];
  const pushUnique = (u: string) => {
    if (!urls.includes(u)) urls.push(u);
  };

  if (args.channel === 'instagram' && isInstagramLoginAccessToken(args.accessToken)) {
    pushUnique(`https://graph.instagram.com/${version}/me/messages`);
    if (/^\d+$/.test(cleanExternal)) {
      pushUnique(
        `https://graph.instagram.com/${version}/${encodeURIComponent(cleanExternal)}/messages`,
      );
    }
    return urls;
  }

  if (/^\d+$/.test(cleanExternal)) {
    pushUnique(
      `https://graph.facebook.com/${version}/${encodeURIComponent(cleanExternal)}/messages`,
    );
  }
  if (/^\d+$/.test(cleanAccount) && cleanAccount !== cleanExternal) {
    pushUnique(
      `https://graph.facebook.com/${version}/${encodeURIComponent(cleanAccount)}/messages`,
    );
  }
  pushUnique(`https://graph.facebook.com/${version}/me/messages`);
  return urls;
}

export async function sendMetaChannelMessage(args: {
  accountId: string;
  channel: 'instagram' | 'facebook';
  recipientId: string;
  type: MetaChannelMediaType;
  text?: string | null;
  mediaUrl?: string | null;
}): Promise<{ externalMessageId: string; raw: Record<string, unknown> }> {
  const label = args.channel === 'instagram' ? 'Instagram DM' : 'Facebook Messenger';
  throw new Error(`${label} is disabled. Only WhatsApp is active.`);
}

export async function sendMetaChannelText(args: {
  accountId: string;
  channel: 'instagram' | 'facebook';
  recipientId: string;
  text: string;
}) {
  return sendMetaChannelMessage({ ...args, type: 'text' });
}
