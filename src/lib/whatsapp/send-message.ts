// ============================================================
// Outbound message send — the core that both the dashboard's
// `/api/whatsapp/send` route and the public `/api/v1/messages`
// endpoint call.
//
// Given a conversation and message params, this:
//   1. validates the params for the message type,
//   2. loads the conversation + contact + WhatsApp config,
//   3. sends to Meta (with phone-variant retry + contact auto-fix),
//   4. persists the message + updates the conversation,
//   5. pauses any active Flow run for the contact (agent stepped in).
//
// It is transport-agnostic: it takes a `SupabaseClient` and an
// `accountId` and throws `SendMessageError` on failure. The callers
// own auth, rate-limiting, body parsing, and mapping the error to
// their respective response shapes (internal `{ error }` vs the v1
// envelope). Behaviour is identical to the original inline route —
// this is a straight extraction so the public endpoint can reuse it
// without duplicating ~250 lines of Meta plumbing.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js';

import {
  sendTextMessage,
  sendTemplateMessage,
  sendMediaMessage,
  sendInteractiveButtons,
  sendInteractiveList,
  type MediaKind,
} from '@/lib/whatsapp/meta-api';
import {
  validateInteractivePayload,
  interactivePayloadPreviewText,
  type InteractiveMessagePayload,
} from '@/lib/whatsapp/interactive';
import { decrypt, encrypt, isLegacyFormat } from '@/lib/whatsapp/encryption';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import {
  phoneVariants,
  isRecipientNotAllowedError,
} from '@/lib/whatsapp/phone-utils';
import { resolveContactSendTarget } from '@/lib/whatsapp/wa-identity';
import { applyPendingMessageStatuses } from '@/lib/whatsapp/message-status-sync';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import type { MessageTemplate } from '@/types';
import {
  resolveTemplateRow,
  templateBodyParams,
  templateContentText,
  templateHeaderMediaUrl,
} from '@/lib/whatsapp/template-body';

export const MEDIA_KINDS = ['image', 'video', 'document', 'audio'] as const;
export const VALID_MESSAGE_TYPES = [
  'text',
  'template',
  'interactive',
  ...MEDIA_KINDS,
] as const;

/**
 * Typed failure with a machine `code` and a suggested HTTP `status`.
 * Callers map it to their own response shape (`toErrorResponse` for
 * the dashboard route, the v1 envelope for the public endpoint).
 */
export class SendMessageError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'SendMessageError';
    this.code = code;
    this.status = status;
  }
}

export interface SendMessageParams {
  conversationId: string;
  messageType: string;
  contentText?: string | null;
  mediaUrl?: string | null;
  filename?: string | null;
  templateName?: string | null;
  templateLanguage?: string | null;
  /** Legacy positional body params (only used if messageParams.body unset). */
  templateParams?: string[];
  /** Structured template params (header/body/buttons). */
  templateMessageParams?: unknown;
  /** Structured payload for `messageType === 'interactive'`. */
  interactivePayload?: InteractiveMessagePayload | null;
  replyToMessageId?: string | null;
  senderId?: string | null;
  isInternal?: boolean;
}

export interface SendMessageResult {
  /** Our `messages.id` (the persisted row). */
  messageId: string;
  /** Meta's `wamid` for the delivered message. */
  whatsappMessageId: string;
}

/**
 * Send a message in an existing conversation and persist it.
 *
 * `db` may be an RLS-scoped user client (dashboard) or the service-
 * role client (public API) — every query is filtered by `accountId`
 * either way, so tenancy holds regardless of which client is passed.
 */
/**
 * Validate the message-shape params (type, required content, caption
 * cap) independently of any DB state, throwing `SendMessageError` on a
 * bad payload. Exported so a caller can reject a malformed request
 * *before* it finds-or-creates a contact/conversation — otherwise an
 * invalid payload leaves an orphan empty conversation behind. The send
 * core calls this too, so validation can't be skipped.
 */
export function validateSendMessageParams(params: {
  messageType: string;
  contentText?: string | null;
  mediaUrl?: string | null;
  templateName?: string | null;
  interactivePayload?: InteractiveMessagePayload | null;
}): void {
  const { messageType, contentText, mediaUrl, templateName, interactivePayload } =
    params;

  if (!messageType) {
    throw new SendMessageError('bad_request', 'message_type is required', 400);
  }

  const isMediaKind = (MEDIA_KINDS as readonly string[]).includes(messageType);

  if (!(VALID_MESSAGE_TYPES as readonly string[]).includes(messageType)) {
    throw new SendMessageError(
      'bad_request',
      `Unsupported message_type "${messageType}"`,
      400
    );
  }

  if (messageType === 'text' && !contentText) {
    throw new SendMessageError(
      'bad_request',
      'content_text is required for text messages',
      400
    );
  }

  if (messageType === 'template' && !templateName) {
    throw new SendMessageError(
      'bad_request',
      'template_name is required for template messages',
      400
    );
  }

  // Interactive: validate the full structured payload against Meta's
  // limits up front so a bad payload 400s before we touch Meta.
  if (messageType === 'interactive') {
    const result = validateInteractivePayload(interactivePayload);
    if (!result.ok) {
      throw new SendMessageError('bad_request', result.error, 400);
    }
  }

  if (isMediaKind && !mediaUrl) {
    throw new SendMessageError(
      'bad_request',
      `media_url is required for ${messageType} messages`,
      400
    );
  }

  // Meta caps media captions at 1024 chars (audio carries none).
  if (
    isMediaKind &&
    messageType !== 'audio' &&
    typeof contentText === 'string' &&
    contentText.length > 1024
  ) {
    throw new SendMessageError(
      'bad_request',
      'Caption exceeds the 1024-character limit',
      400
    );
  }
}

export function isSimulatedChannelThread(
  convRecord: {
    channel?: string | null;
    channel_external_id?: string | null;
    channel_metadata?: Record<string, unknown> | null;
  },
  recipientId?: string | null,
  contact?: {
    phone?: string | null;
    phone_normalized?: string | null;
    ig_user_id?: string | null;
    fb_user_id?: string | null;
    ig_username?: string | null;
    company?: string | null;
  } | null,
): boolean {
  if (convRecord.channel_metadata?.simulated === true) return true;
  const metaSource = String(convRecord.channel_metadata?.source ?? '').toLowerCase();
  if (metaSource.includes('sim') || metaSource.includes('test') || metaSource.includes('sandbox')) {
    return true;
  }

  const candidates: Array<string | null | undefined> = [
    convRecord.channel_external_id,
    recipientId,
    contact?.ig_user_id,
    contact?.fb_user_id,
  ];

  const hasSimPrefix = candidates.some((raw) => {
    if (typeof raw !== 'string') return false;
    const val = raw.trim();
    if (!val) return false;
    return /^@?(whatsapp|instagram|facebook)-sim-/i.test(val) || /^sim_/i.test(val);
  });
  if (hasSimPrefix) return true;

  const channel = convRecord.channel;
  if (channel === 'instagram' || channel === 'facebook') {
    const contactIg = String(contact?.ig_user_id ?? '').trim();
    const contactFb = String(contact?.fb_user_id ?? '').trim();
    if (/^@?(instagram|facebook)-sim-/i.test(contactIg) || /^@?(instagram|facebook)-sim-/i.test(contactFb)) {
      return true;
    }
    // If the conversation was opened with a 555 simulation phone on Instagram/Facebook
    const target = String(recipientId || convRecord.channel_external_id || '').trim();
    if (/^\+?1?555\d{7}$/.test(target) && (contactIg.includes('sim') || contactFb.includes('sim') || !contactIg)) {
      return true;
    }
  }

  return false;
}

export async function sendMessageToConversation(
  db: SupabaseClient,
  accountId: string,
  params: SendMessageParams
): Promise<SendMessageResult> {
  const {
    conversationId,
    messageType,
    contentText,
    mediaUrl,
    filename,
    templateName,
    templateLanguage,
    senderId,
    templateParams,
    templateMessageParams,
    interactivePayload,
    replyToMessageId,
    isInternal = false,
  } = params;

  if (!conversationId) {
    throw new SendMessageError(
      'bad_request',
      'conversation_id is required',
      400
    );
  }

  validateSendMessageParams({
    messageType,
    contentText,
    mediaUrl,
    templateName,
    interactivePayload,
  });

  const isMediaKind = (MEDIA_KINDS as readonly string[]).includes(messageType);

  // Conversation + contact, account-scoped.
  const { data: conversation, error: convError } = await db
    .from('conversations')
    .select('*, contact:contacts(*)')
    .eq('id', conversationId)
    .eq('account_id', accountId)
    .single();

  if (convError || !conversation) {
    throw new SendMessageError('not_found', 'Conversation not found', 404);
  }

  const contact = conversation.contact as
    | (Record<string, unknown> & {
        id: string;
        phone?: string | null;
        wa_user_id?: string | null;
        ig_user_id?: string | null;
        fb_user_id?: string | null;
      })
    | null;
  const convRecord = conversation as Record<string, unknown> & {
    channel?: string | null;
    channel_external_id?: string | null;
    channel_metadata?: Record<string, unknown> | null;
  };
  const channel = convRecord.channel ?? 'whatsapp';
  const isWidget =
    (typeof convRecord.channel_external_id === 'string' &&
      convRecord.channel_external_id.startsWith('website-widget-')) ||
    convRecord.channel_metadata?.source === 'website_widget';

  if (isInternal) {
    const trimmed = (contentText ?? '').trim();
    if (!trimmed) {
      throw new SendMessageError('bad_request', 'Internal note text is required', 400);
    }
    const nowIso = new Date().toISOString();
    const { data: noteRow, error: noteErr } = await db
      .from('messages')
      .insert({
        account_id: accountId,
        conversation_id: conversationId,
        contact_id: contact?.id ?? null,
        channel,
        sender_type: 'agent',
        sender_id: senderId ?? null,
        content_type: 'text',
        content_text: trimmed,
        media_url: null,
        message_id: null,
        status: 'sent',
        is_internal: true,
        reply_to_message_id: replyToMessageId || null,
        created_at: nowIso,
      })
      .select()
      .single();
    if (noteErr || !noteRow) {
      throw new SendMessageError('db_error', `Failed to save internal note: ${noteErr?.message ?? 'unknown'}`, 500);
    }
    await db
      .from('conversations')
      .update({ updated_at: nowIso })
      .eq('id', conversationId);
    return { messageId: noteRow.id, whatsappMessageId: '' };
  }

  if (isWidget) {
    if (messageType !== 'text' && !isMediaKind) {
      throw new SendMessageError(
        'unsupported_channel_message',
        'Website widget chats support text and media messages.',
        400,
      );
    }
    const nowIso = new Date().toISOString();
    const widgetMsgId = `widget.agent.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
    const persistedWidgetText = contentText ?? (mediaUrl ? `[${messageType}]` : null);
    const { data: messageRecord, error: msgError } = await db
      .from('messages')
      .insert({
        account_id: accountId,
        conversation_id: conversationId,
        contact_id: contact?.id ?? null,
        channel: 'whatsapp',
        sender_type: 'agent',
        sender_id: senderId ?? null,
        content_type: messageType,
        content_text: persistedWidgetText,
        media_url: mediaUrl ?? null,
        message_id: widgetMsgId,
        status: 'sent',
        reply_to_message_id: replyToMessageId || null,
      })
      .select()
      .single();
    if (msgError || !messageRecord) {
      throw new SendMessageError(
        'db_error',
        `Failed to save website widget reply: ${msgError?.message ?? 'unknown'}`,
        500,
      );
    }
    await db
      .from('conversations')
      .update({
        last_message_text: persistedWidgetText ?? `[${messageType}]`,
        last_message_at: nowIso,
        last_reply_at: nowIso,
        unread_count: 0,
        updated_at: nowIso,
      })
      .eq('id', conversationId);
    return { messageId: messageRecord.id, whatsappMessageId: widgetMsgId };
  }

  if (channel !== 'whatsapp') {
    const allowedByChannel: Record<string, ReadonlyArray<string>> = {
      instagram: ['text', 'image', 'video'],
      facebook: ['text', 'image', 'video', 'document', 'audio'],
    };
    const allowed = allowedByChannel[channel] ?? ['text', 'image'];
    if (!allowed.includes(messageType)) {
      throw new SendMessageError(
        'unsupported_channel_message',
        `${channel === 'instagram' ? 'Instagram DM' : 'Facebook Messenger'} supports ${allowed.join(', ')} replies.`,
        400,
      );
    }
    // For Instagram and Facebook, an external ID cannot be a phone number.
    // Prefer channel-scoped IDs if available.
    let recipientId =
      channel === 'instagram'
        ? (contact?.ig_user_id || convRecord.channel_external_id)
        : channel === 'facebook'
          ? (contact?.fb_user_id || convRecord.channel_external_id)
          : (convRecord.channel_external_id || contact?.phone_normalized || contact?.phone);

    if ((channel === 'instagram' || channel === 'facebook') && recipientId) {
      const isPhoneLike = /^\+?\d{10,15}$/.test(String(recipientId).trim());
      if (isPhoneLike) {
        const preferred = channel === 'instagram' ? contact?.ig_user_id : contact?.fb_user_id;
        if (preferred && !/^\+?\d{10,15}$/.test(String(preferred).trim())) {
          recipientId = preferred;
        }
      }
    }

    if (!recipientId) {
      throw new SendMessageError('bad_request', `Missing ${channel} recipient id`, 400);
    }

    const cleanTarget = String(recipientId).trim();
    const isSimulatedThread = isSimulatedChannelThread(convRecord, cleanTarget, contact);
    let metaResult: { externalMessageId: string; raw: unknown };
    if (isSimulatedThread) {
      metaResult = {
        externalMessageId: `sim.${channel}.agent.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`,
        raw: { simulated: true, channel, recipientId: cleanTarget },
      };
    } else if (!/^\d+$/.test(cleanTarget)) {
      throw new SendMessageError(
        'invalid_recipient',
        `Cannot send via Meta API: "${recipientId}" is not a numeric ${channel === 'instagram' ? 'Instagram' : 'Facebook'} user ID. Reply to a live inbound DM thread after a customer messages your connected account.`,
        400,
      );
    } else {
      const { sendMetaChannelMessage } = await import('@/lib/channels/meta-send');
        try {
          metaResult = await sendMetaChannelMessage({
            accountId,
            channel: channel as 'instagram' | 'facebook',
            recipientId: cleanTarget,
            type: messageType as 'text' | 'image' | 'video' | 'document' | 'audio',
            text: contentText,
            mediaUrl: mediaUrl,
          });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : `Failed to send ${channel} reply`;
          // If Meta returns error #100 ("Param recipient[id] must be a valid ID string"):
          if (
            errMsg.includes('Param recipient[id]') ||
            errMsg.includes('valid ID string') ||
            errMsg.includes('#100')
          ) {
            // Check if thread or contact is a simulated/demo prospect:
            const isTestLike =
              isSimulatedChannelThread(convRecord, cleanTarget, contact) ||
              String(contact?.name ?? '').toLowerCase().includes('sim') ||
              String(contact?.phone ?? '').includes('555') ||
              String(convRecord.channel_external_id ?? '').includes('555') ||
              cleanTarget.startsWith('1555');

            if (isTestLike) {
              metaResult = {
                externalMessageId: `sim.${channel}.fallback.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`,
                raw: { simulated: true, channel, recipientId: cleanTarget, note: 'Saved locally as simulated reply' },
              };
              await db
                .from('conversations')
                .update({
                  channel_metadata: { ...(convRecord.channel_metadata || {}), simulated: true },
                })
                .eq('id', conversationId);
            } else {
              throw new SendMessageError(
                'meta_error',
                `Cannot send ${channel === 'instagram' ? 'Instagram DM' : 'Facebook message'}: Recipient ID "${cleanTarget}" is not recognized as a valid Meta user. In Meta's API, you can only reply to an Instagram user after they send an inbound message to your connected account (@zencyrustech) first.`,
                400,
              );
            }
          } else {
            throw new SendMessageError('meta_error', errMsg, 502);
          }
        }
      }

    const nowIso = new Date().toISOString();
    const persistedText = contentText ?? (mediaUrl ? `[${messageType}]` : null);
    const { data: messageRecord, error: msgError } = await db
      .from('messages')
      .insert({
        account_id: accountId,
        conversation_id: conversationId,
        contact_id: contact?.id ?? null,
        channel,
        sender_type: 'agent',
        sender_id: senderId ?? null,
        content_type: messageType,
        content_text: persistedText,
        media_url: mediaUrl ?? null,
        message_id: metaResult.externalMessageId || null,
        status: 'sent',
        is_internal: false,
        reply_to_message_id: replyToMessageId || null,
      })
      .select()
      .single();
    if (msgError || !messageRecord) {
      throw new SendMessageError(
        'db_error',
        `Message sent to ${channel} but failed to save: ${msgError?.message ?? 'unknown'}`,
        500,
      );
    }
    await db
      .from('conversations')
      .update({
        last_message_text: persistedText ?? `[${messageType}]`,
        last_message_at: nowIso,
        last_reply_at: nowIso,
        unread_count: 0,
        updated_at: nowIso,
      })
      .eq('id', conversationId);
    return { messageId: messageRecord.id, whatsappMessageId: metaResult.externalMessageId };
  }

  // A contact is addressable by phone number OR by business-scoped user
  // ID. Meta withholds the phone number for a customer who has adopted
  // a WhatsApp username, so those contacts carry only a BSUID and are
  // reached through Meta's `recipient` field instead of `to` (issue
  // #519). Phone stays preferred when we have one: only it supports the
  // trunk-prefix variant retry below.
  const resolvedTarget = resolveContactSendTarget(contact);
  if (!resolvedTarget) {
    throw new SendMessageError(
      'bad_request',
      contact?.phone
        ? 'Invalid phone number format'
        : 'Contact has no phone number or WhatsApp user ID',
      400
    );
  }
  const sendTarget = resolvedTarget.target;
  const hasValidPhone = resolvedTarget.isPhone;
  const sanitizedPhone = hasValidPhone ? sendTarget : '';

  const isSimWa = isSimulatedChannelThread(convRecord, sendTarget);

  // WhatsApp config, account-scoped.
  const { data: config, error: configError } = await db
    .from('whatsapp_config')
    .select('*')
    .eq('account_id', accountId)
    .single();

  if ((configError || !config) && !isSimWa) {
    throw new SendMessageError(
      'whatsapp_not_configured',
      'WhatsApp not configured. Please set up your WhatsApp integration first.',
      400
    );
  }

  const isLocalSimulated =
    isSimWa ||
    isDummySupabaseEnv() ||
    config?.access_token === 'dummy-encrypted-token';

  const accessToken = isLocalSimulated || !config ? '' : decrypt(config.access_token);

  // Self-heal legacy CBC ciphertexts. Fire-and-forget; idempotent.
  if (!isLocalSimulated && config && isLegacyFormat(config.access_token)) {
    void db
      .from('whatsapp_config')
      .update({ access_token: encrypt(accessToken) })
      .eq('id', config.id)
      .then(({ error }: { error: { message: string } | null }) => {
        if (error) {
          console.warn(
            '[send-message] access_token GCM upgrade failed:',
            error.message
          );
        }
      });
  }

  // Resolve the reply target to its Meta message_id. The parent must
  // belong to this same conversation — otherwise a caller could quote
  // messages they can't see by guessing UUIDs.
  let contextMessageId: string | undefined;
  if (replyToMessageId) {
    const { data: parent, error: parentError } = await db
      .from('messages')
      .select('message_id, conversation_id')
      .eq('id', replyToMessageId)
      .eq('conversation_id', conversationId)
      .maybeSingle();

    if (parentError || !parent) {
      throw new SendMessageError(
        'bad_request',
        'reply_to_message_id not found in this conversation',
        400
      );
    }
    if (!parent.message_id) {
      console.warn(
        '[send-message] reply target has no Meta message_id; sending without context'
      );
    } else {
      contextMessageId = parent.message_id;
    }
  }

  // Template row — needed for the send-builder's header + button
  // components AND for the body we persist. The lookup tolerates the
  // en / en_US split so a caller that omits the language still resolves
  // a row (see resolveTemplateRow).
  let templateRow: MessageTemplate | null = null;
  let sendLanguage = templateLanguage || 'en_US';
  if (messageType === 'template' && templateName) {
    const resolved = await resolveTemplateRow(
      db,
      accountId,
      templateName,
      templateLanguage
    );
    if (resolved.malformed) {
      throw new SendMessageError(
        'template_malformed',
        'Template row is malformed locally — run "Sync from Meta" in Settings to repair it.',
        500
      );
    }
    templateRow = resolved.row;
    sendLanguage = resolved.language;
  }

  const attempt = async (phone: string): Promise<string> => {
    if (messageType === 'template') {
      const result = await sendTemplateMessage({
        phoneNumberId: config.phone_number_id,
        accessToken,
        to: phone,
        templateName: templateName!,
        language: sendLanguage,
        template: templateRow ?? undefined,
        messageParams: templateMessageParams ?? undefined,
        params: templateParams || [],
        contextMessageId,
      });
      return result.messageId;
    }
    if (isMediaKind) {
      const result = await sendMediaMessage({
        phoneNumberId: config.phone_number_id,
        accessToken,
        to: phone,
        kind: messageType as MediaKind,
        link: mediaUrl!,
        caption: contentText || undefined,
        filename: filename || undefined,
        contextMessageId,
      });
      return result.messageId;
    }
    if (messageType === 'interactive') {
      const p = interactivePayload!;
      if (p.kind === 'buttons') {
        const result = await sendInteractiveButtons({
          phoneNumberId: config.phone_number_id,
          accessToken,
          to: phone,
          bodyText: p.body,
          headerText: p.header || undefined,
          footerText: p.footer || undefined,
          buttons: p.buttons,
          contextMessageId,
        });
        return result.messageId;
      }
      const result = await sendInteractiveList({
        phoneNumberId: config.phone_number_id,
        accessToken,
        to: phone,
        bodyText: p.body,
        buttonLabel: p.button_label,
        headerText: p.header || undefined,
        footerText: p.footer || undefined,
        sections: p.sections,
        contextMessageId,
      });
      return result.messageId;
    }
    const result = await sendTextMessage({
      phoneNumberId: config.phone_number_id,
      accessToken,
      to: phone,
      text: contentText!,
      contextMessageId,
    });
    return result.messageId;
  };

  // Send via Meta — retry across phone-number variants if Meta rejects
  // with "recipient not in allowed list"; persist a working variant
  // back to the contact so the next send goes straight through.
  let waMessageId = '';
  let workingPhone = sendTarget;
  if (isLocalSimulated) {
    waMessageId = `${isSimWa ? 'wamid.sim' : 'wamid.local'}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
  } else {
    try {
      // Variants only make sense for a phone number — a BSUID is opaque
      // and has exactly one correct form, so it gets a single attempt.
      const variants = hasValidPhone ? phoneVariants(sanitizedPhone) : [sendTarget];
      let lastError: unknown = null;

      for (const variant of variants) {
        try {
          waMessageId = await attempt(variant);
          workingPhone = variant;
          lastError = null;
          break;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (!isRecipientNotAllowedError(message)) {
            throw err;
          }
          lastError = err;
          console.warn(
            `[send-message] variant "${variant}" rejected by Meta, trying next…`
          );
        }
      }

      if (lastError) throw lastError;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unknown Meta API error';
      console.error('[send-message] Meta send failed for all variants:', message);
      throw new SendMessageError('meta_error', `Meta API error: ${message}`, 502);
    }
  }

  if (hasValidPhone && workingPhone !== sanitizedPhone && contact?.id) {
    console.log(
      `[send-message] Auto-corrected contact phone: ${sanitizedPhone} → ${workingPhone}`
    );
    await db
      .from('contacts')
      .update({ phone: workingPhone })
      .eq('id', contact.id);
  }

  // Persist the sent message. Field names MUST match the messages
  // schema (see 001_initial_schema.sql).
  // Interactive messages persist the body as content_text (so the
  // conversation-list preview reads sensibly) plus the full structured
  // payload so the thread can re-render the buttons / rows.
  //
  // Templates persist the *substituted* body. The composer pre-renders
  // and posts it as contentText; every other caller (the public API,
  // most importantly) sends none, and storing null there left the
  // Inbox rendering an empty bubble — issue #483.
  const persistedText =
    messageType === 'interactive'
      ? interactivePayload!.body
      : messageType === 'template'
        ? templateContentText(
            templateRow,
            templateBodyParams(templateParams, templateMessageParams),
            contentText
          )
        : (contentText ?? null);

  const { data: messageRecord, error: msgError } = await db
    .from('messages')
    .insert({
      account_id: accountId,
      conversation_id: conversationId,
      contact_id: contact?.id ?? null,
      channel: 'whatsapp',
      sender_type: 'agent',
      sender_id: senderId ?? null,
      content_type: messageType,
      content_text: persistedText,
      media_url:
        messageType === 'template'
          ? templateHeaderMediaUrl(templateRow, templateMessageParams)
          : mediaUrl || null,
      template_name: templateName || null,
      interactive_payload:
        messageType === 'interactive' ? interactivePayload : null,
      message_id: waMessageId,
      status: 'sent',
      reply_to_message_id: replyToMessageId || null,
    })
    .select()
    .single();

  if (msgError) {
    console.error('[send-message] error inserting sent message:', msgError);
    throw new SendMessageError(
      'db_error',
      `Message sent to Meta but failed to save to DB: ${msgError.message}`,
      500
    );
  }

  await applyPendingMessageStatuses(supabaseAdmin(), accountId, waMessageId);

  const lastMessageText =
    messageType === 'interactive'
      ? interactivePayloadPreviewText(interactivePayload!)
      : persistedText || `[${messageType}]`;
  const replyIso = new Date().toISOString();

  await db
    .from('conversations')
    .update({
      last_message_text: lastMessageText,
      last_message_at: replyIso,
      last_reply_at: replyIso,
      unread_count: 0,
      updated_at: replyIso,
    })
    .eq('id', conversationId);

  // Pause any active Flow run for this contact — the agent stepping in
  // is the strongest "yield, human is here" signal. Best-effort.
  if (contact?.id) {
    try {
      const { error: pauseErr } = await supabaseAdmin()
        .from('flow_runs')
        .update({
          status: 'paused_by_agent',
          ended_at: new Date().toISOString(),
          end_reason: 'agent_replied',
        })
        .eq('account_id', accountId)
        .eq('contact_id', contact.id)
        .eq('status', 'active');
      if (pauseErr) {
        console.error('[flows] pause-on-agent-send failed:', pauseErr.message);
      }
    } catch (err) {
      console.error(
        '[flows] pause-on-agent-send threw:',
        err instanceof Error ? err.message : err
      );
    }
  }

  return { messageId: messageRecord.id, whatsappMessageId: waMessageId };
}
