import { supabaseAdmin } from '@/lib/flows/admin-client';
import { normalizeMetaWebhookPayload } from './meta-webhook';
import { sendMetaChannelMessage, type MetaChannelMediaType } from './meta-send';
import type { ChannelAdapter, ChannelInboundMessage, ChannelOutboundRequest, ChannelSendResult } from './types';

function mapOutboundType(type: ChannelOutboundRequest['type']): MetaChannelMediaType {
  if (type === 'image' || type === 'video' || type === 'document' || type === 'audio' || type === 'text') {
    return type;
  }
  throw new Error(`Facebook Messenger does not support "${type}" messages via this adapter.`);
}

export const facebookChannelAdapter: ChannelAdapter = {
  channel: 'facebook',
  async parseInbound(payload: unknown): Promise<ChannelInboundMessage[]> {
    const events = normalizeMetaWebhookPayload('facebook', payload);
    return events
      .filter((e) => e.kind === 'message' || e.kind === 'postback')
      .map((e) => ({
        channel: 'facebook',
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
      channel: 'facebook',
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
      .eq('channel', 'facebook')
      .eq('status', 'connected')
      .limit(1)
      .maybeSingle();
    return Boolean(data);
  },
};
