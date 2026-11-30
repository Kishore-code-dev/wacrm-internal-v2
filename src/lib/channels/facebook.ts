import type { ChannelAdapter, ChannelInboundMessage, ChannelSendResult, ChannelOutboundRequest, CarouselCard, CarouselButton, QuickReply } from './types';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { decrypt } from '@/lib/whatsapp/encryption';

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || 'v21.0';

async function getConnection(accountId: string) {
  const { data } = await supabaseAdmin()
    .from('channel_connections')
    .select('id, access_token_encrypted, config, external_id, verify_token_encrypted')
    .eq('account_id', accountId)
    .eq('channel', 'facebook')
    .eq('status', 'connected')
    .maybeSingle();
  return data;
}

function buildCarousel(cards: CarouselCard[]) {
  return {
    attachment: {
      type: 'template',
      payload: {
        template_type: 'generic',
        elements: cards.map(card => ({
          title: card.title,
          subtitle: card.subtitle,
          image_url: card.imageUrl,
          buttons: card.buttons.map(btn => ({
            type: btn.type === 'web_url' ? 'web_url' : btn.type === 'postback' ? 'postback' : 'phone_number',
            title: btn.title,
            ...(btn.url ? { url: btn.url } : {}),
            ...(btn.payload ? { payload: btn.payload } : {}),
            ...(btn.phoneNumber ? { phone_number: btn.phoneNumber } : {}),
          })),
        })),
      },
    },
  };
}

function buildQuickReplies(replies: QuickReply[]) {
  return {
    quick_replies: replies.map(r => ({
      content_type: r.content_type,
      title: r.title,
      payload: r.payload,
      ...(r.image_url ? { image_url: r.image_url } : {}),
    })),
  };
}

export const facebookChannelAdapter: ChannelAdapter = {
  channel: 'facebook',
  async verifyWebhook({ request }: { request: Request; rawBody?: string }) {
    const url = new URL(request.url);
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    
    if (mode === 'subscribe' && token) {
      const { data: conn } = await supabaseAdmin()
        .from('channel_connections')
        .select('verify_token_encrypted')
        .eq('channel', 'facebook')
        .eq('status', 'connected')
        .maybeSingle();
      
      if (conn?.verify_token_encrypted) {
        const verifyToken = decrypt(conn.verify_token_encrypted);
        if (token === verifyToken) {
          return new Response(challenge, { status: 200 });
        }
      }
    }
    return new Response('Forbidden', { status: 403 });
  },

  async parseInbound(payload: unknown): Promise<ChannelInboundMessage[]> {
    const entry = (payload as any)?.entry?.[0];
    if (!entry) return [];
    
    const messaging = entry.messaging || [];
    const messages: ChannelInboundMessage[] = [];

    for (const event of messaging) {
      const senderId = event.sender?.id;
      const recipientId = event.recipient?.id;
      
      if (!senderId) continue;

      const message = event.message;
      const postback = event.postback;
      const reaction = event.reaction;

      if (message) {
        const attachment = Array.isArray(message.attachments) ? message.attachments[0] : null;
        const contentType = attachment?.type === 'image' ? 'image' : 
                           attachment?.type === 'video' ? 'video' :
                           attachment?.type === 'audio' ? 'audio' :
                           attachment?.type === 'file' ? 'document' : 'text';
        
        messages.push({
          channel: 'facebook',
          accountId: '',
          externalMessageId: message.mid,
          externalThreadId: senderId,
          senderExternalId: senderId,
          senderName: null,
          contentType,
          contentText: message.text || null,
          mediaUrl: attachment?.payload?.url || null,
          mediaType: attachment?.type || null,
          interactiveReplyId: message.quick_reply?.payload || null,
          raw: event,
        });
      }

      if (postback) {
        messages.push({
          channel: 'facebook',
          accountId: '',
          externalMessageId: postback.mid,
          externalThreadId: senderId,
          senderExternalId: senderId,
          contentType: 'interactive',
          contentText: postback.title || postback.payload || null,
          interactiveReplyId: postback.payload,
          raw: event,
        });
      }

      if (reaction) {
        messages.push({
          channel: 'facebook',
          accountId: '',
          externalMessageId: reaction.mid,
          externalThreadId: senderId,
          senderExternalId: senderId,
          contentType: 'interactive',
          contentText: reaction.emoji || null,
          interactiveReplyId: reaction.action,
          raw: event,
        });
      }
    }
    return messages;
  },

  async send(req: ChannelOutboundRequest): Promise<ChannelSendResult> {
    const conn = await getConnection(req.accountId);
    if (!conn?.access_token_encrypted) throw new Error('Facebook Messenger not configured');

    const accessToken = decrypt(conn.access_token_encrypted);
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/me/messages`;

    let message: any;

    if (req.type === 'carousel' && req.carouselCards?.length) {
      message = {
        attachment: {
          type: 'template',
          payload: {
            template_type: 'generic',
            elements: req.carouselCards!.map(card => ({
              title: card.title,
              subtitle: card.subtitle,
              image_url: card.imageUrl,
              buttons: card.buttons.map(btn => ({
                type: btn.type === 'web_url' ? 'web_url' : btn.type === 'postback' ? 'postback' : 'phone_number',
                title: btn.title,
                ...(btn.url ? { url: btn.url } : {}),
                ...(btn.payload ? { payload: btn.payload } : {}),
                ...(btn.phoneNumber ? { phone_number: btn.phoneNumber } : {}),
              })),
            })),
          },
        },
      };
    } else if (req.type === 'quick_replies' && req.quickReplies?.length) {
      message = {
        text: req.text || ' ',
        quick_replies: req.quickReplies!.map(r => ({
          content_type: r.content_type,
          title: r.title,
          payload: r.payload,
          ...(r.image_url ? { image_url: r.image_url } : {}),
        })),
      };
    } else if (req.type === 'image' && req.mediaUrl) {
      message = {
        attachment: { type: 'image', payload: { url: req.mediaUrl, is_reusable: true } },
      };
    } else {
      message = { text: req.text || '' };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({
        messaging_type: 'RESPONSE',
        recipient: { id: req.toExternalId },
        message,
      }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message || `Facebook send failed (${res.status})`);
    return { externalMessageId: json?.message_id || '', raw: json };
  },

  async isConfigured(accountId: string) {
    const conn = await getConnection(accountId);
    return !!conn?.access_token_encrypted;
  },
};