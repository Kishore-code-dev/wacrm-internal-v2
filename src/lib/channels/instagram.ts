import { supabaseAdmin } from '@/lib/flows/admin-client';
import { normalizeMetaWebhookPayload } from './meta-webhook';
import { sendMetaChannelMessage, type MetaChannelMediaType } from './meta-send';
import type { ChannelAdapter, ChannelInboundMessage, ChannelOutboundRequest, ChannelSendResult } from './types';

function mapOutboundType(type: ChannelOutboundRequest['type']): MetaChannelMediaType {
  if (type === 'image' || type === 'video') return type;
  if (type === 'text') return 'text';
  throw new Error(`Instagram Messaging API only supports text, image, and video messages (received "${type}").`);
}

export const instagramChannelAdapter: ChannelAdapter = {
  channel: 'instagram',
  async parseInbound(payload: unknown): Promise<ChannelInboundMessage[]> {
    const events = normalizeMetaWebhookPayload('instagram', payload);
    return events
      .filter((e) => e.kind === 'message' || e.kind === 'postback')
      .map((e) => ({
        channel: 'instagram',
        accountId: '',
        externalMessageId: e.mid,
        externalThreadId: e.externalId,
        senderExternalId: e.senderId,
        senderName: e.senderName ?? null,
        contentType: (e.contentType === 'unknown' ? 'unknown' : e.contentType) ?? 'text',
        contentText: e.text ?? null,
        mediaUrl: e.mediaUrl ?? null,
        raw: e.raw,
      }));
  },
  async send(req: ChannelOutboundRequest): Promise<ChannelSendResult> {
    return sendMetaChannelMessage({
      accountId: req.accountId,
      channel: 'instagram',
      recipientId: req.toExternalId,
      type: mapOutboundType(req.type),
      text: req.text,
      mediaUrl: req.mediaUrl,
    });
  },
  async isConfigured(accountId: string) {
    const { data } = await supabaseAdmin()
      .from('channel_connections')
      .select('id')
      .eq('account_id', accountId)
      .eq('channel', 'instagram')
      .eq('status', 'connected')
      .limit(1)
      .maybeSingle();
    return Boolean(data);
  },
};
