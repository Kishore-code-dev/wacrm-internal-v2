import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { verifySameOriginMutation } from '@/lib/security/origin'
import { assertTenantNotSuspended } from '@/lib/saas/quotas'
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit'
import {
  sendMessageToConversation,
  validateSendMessageParams,
  SendMessageError,
} from '@/lib/whatsapp/send-message'
import { isUniqueViolation } from '@/lib/contacts/dedupe'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

// The dashboard's outbound-send endpoint. It owns auth, per-user rate
// limiting, and the two ways the UI targets a thread — an existing
// `conversation_id` (inbox) or a `contact_id` (Contact detail →
// find-or-create the conversation). The actual Meta plumbing (validate
// → send → persist → pause flows) lives in the shared
// `sendMessageToConversation` core, which the public `/api/v1/messages`
// endpoint reuses. This route is a thin adapter: resolve the
// conversation, delegate, then map `SendMessageError` back onto the
// dashboard's internal `{ error }` shape.
export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request)
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 })
    }

    const { supabase, accountId, userId } = await requireRole('agent')
    await assertTenantNotSuspended(accountId)

    // Per-user rate limit. Bucket key is scoped to this route so
    // `/broadcast` has an independent budget.
    const limit = checkRateLimit(`send:${userId}`, RATE_LIMITS.send)
    if (!limit.success) {
      return rateLimitResponse(limit)
    }

    const body = await request.json()
    const {
      // `conversation_id` targets an existing thread (inbox). `contact_id`
      // lets a caller initiate from a contact that may have no conversation
      // yet (Contact detail → Send template) — we find-or-create one below.
      conversation_id: conversationIdInput,
      contact_id,
      channel: requestedChannelRaw,
      message_type,
      content_text,
      media_url,
      filename,
      template_name,
      template_language,
      template_params,
      template_message_params,
      interactive_payload,
      reply_to_message_id,
      is_internal,
    } = body

    const requestedChannel: 'whatsapp' | 'instagram' | 'facebook' =
      requestedChannelRaw === 'instagram' || requestedChannelRaw === 'facebook'
        ? requestedChannelRaw
        : 'whatsapp'

    if (requestedChannel !== 'whatsapp' && !is_internal) {
      return NextResponse.json(
        { error: 'Instagram DM and Facebook Messenger are disabled. Only WhatsApp is active.' },
        { status: 403 }
      )
    }

    if ((!conversationIdInput && !contact_id) || !message_type) {
      return NextResponse.json(
        {
          error:
            t('send.idsRequired'),
        },
        { status: 400 }
      )
    }

    // Validate the message shape up front — before the contact_id path
    // finds-or-creates a conversation — so an invalid payload 400s
    // without leaving an orphan empty conversation behind.
    try {
      validateSendMessageParams({
        messageType: message_type,
        contentText: content_text,
        mediaUrl: media_url,
        templateName: template_name,
        interactivePayload: interactive_payload,
      })
    } catch (err) {
      if (err instanceof SendMessageError) {
        return NextResponse.json({ error: err.message }, { status: err.status })
      }
      throw err
    }

    // Resolve the target conversation. With `conversation_id` we load the
    // existing thread; with `contact_id` we find-or-create one for the
    // contact so a business-initiated template send (Contact detail view)
    // reuses the shared send core below.
    let conversationId: string | null = null

    if (conversationIdInput) {
      const { data, error: convError } = await supabase
        .from('conversations')
        .select('id')
        .eq('id', conversationIdInput)
        .eq('account_id', accountId)
        .single()

      if (convError || !data) {
        return NextResponse.json(
          { error: t('common.conversationNotFound') },
          { status: 404 }
        )
      }
      conversationId = data.id
    } else {
      // contact_id path: verify the contact is in this account first so a
      // caller can't open a conversation against someone else's contact.
      const { data: contactRow, error: contactErr } = await supabase
        .from('contacts')
        .select('id, phone, ig_user_id, fb_user_id')
        .eq('id', contact_id)
        .eq('account_id', accountId)
        .maybeSingle()

      if (contactErr || !contactRow) {
        return NextResponse.json(
          { error: t('send.contactNotFound') },
          { status: 404 }
        )
      }

      let externalIdHint: string | null = null
      if (requestedChannel === 'instagram') {
        externalIdHint =
          (contactRow.ig_user_id as string | null) ||
          (contactRow.phone && String(contactRow.phone).includes('555')
            ? `instagram-sim-${String(contactRow.phone).replace(/\D/g, '').slice(-5)}`
            : null)
      } else if (requestedChannel === 'facebook') {
        externalIdHint =
          (contactRow.fb_user_id as string | null) ||
          (contactRow.phone && String(contactRow.phone).includes('555')
            ? `facebook-sim-${String(contactRow.phone).replace(/\D/g, '').slice(-5)}`
            : null)
      } else {
        externalIdHint = (contactRow.phone as string | null)
      }

      const resolved = await findOrCreateConversation(
        supabase,
        accountId,
        userId,
        contact_id,
        requestedChannel,
        externalIdHint,
      )
      if (!resolved) {
        return NextResponse.json(
          { error: t('send.openConversationFailed') },
          { status: 500 }
        )
      }
      conversationId = resolved
    }

    if (!conversationId) {
      return NextResponse.json(
        { error: t('common.conversationNotFound') },
        { status: 404 }
      )
    }

    // Delegate to the shared send core (validates, sends to Meta with
    // phone-variant retry, persists, pauses active flow runs). Its
    // `SendMessageError` carries a machine code + HTTP status; the
    // dashboard maps it to the internal `{ error }` shape.
    try {
      const result = await sendMessageToConversation(supabase, accountId, {
        conversationId,
        messageType: message_type,
        contentText: content_text,
        mediaUrl: media_url,
        filename,
        templateName: template_name,
        templateLanguage: template_language,
        templateParams: template_params,
        templateMessageParams: template_message_params,
        interactivePayload: interactive_payload,
        replyToMessageId: reply_to_message_id,
        senderId: userId,
        isInternal: Boolean(is_internal),
      })

      return NextResponse.json({
        success: true,
        conversation_id: conversationId,
        message_id: result.messageId,
        whatsapp_message_id: result.whatsappMessageId,
        delivery_mode: result.deliveryMode ?? 'live',
      })
    } catch (err) {
      if (err instanceof SendMessageError) {
        return NextResponse.json(
          { error: err.message },
          { status: err.status }
        )
      }
      throw err
    }
  } catch (error) {
    // requireRole throws Unauthorized/Forbidden; toErrorResponse maps
    // those to 401/403 and collapses anything else to a generic 500.
    console.error('Error in WhatsApp send POST:', error)
    return toErrorResponse(error)
  }
}

type SendSupabase = Awaited<ReturnType<typeof createClient>>

/**
 * Return the contact's conversation id in this account, creating one if
 * it doesn't exist yet. Mirrors the webhook's find-or-create so an
 * inbound-then-outbound (or outbound-first) sequence converges on a single
 * thread per contact. Runs under the caller's RLS — the conversations_insert
 * policy requires account agent membership, which the caller already is.
 */
async function findOrCreateConversation(
  supabase: SendSupabase,
  accountId: string,
  userId: string,
  contactId: string,
  channel: 'whatsapp' | 'instagram' | 'facebook' = 'whatsapp',
  channelExternalId?: string | null,
): Promise<string | null> {
  const findExisting = async () => {
    const { data } = await supabase
      .from('conversations')
      .select('id')
      .eq('account_id', accountId)
      .eq('contact_id', contactId)
      .eq('channel', channel)
      .limit(1)
      .maybeSingle()
    return data?.id ?? null
  }

  const existingId = await findExisting()
  if (existingId) return existingId

  const { data: created, error } = await supabase
    .from('conversations')
    .insert({
      account_id: accountId,
      user_id: userId,
      contact_id: contactId,
      channel,
      ...(channelExternalId ? { channel_external_id: channelExternalId } : {}),
    })
    .select('id')
    .single()

  if (error) {
    if (isUniqueViolation(error)) {
      const racedId = await findExisting()
      if (racedId) return racedId
    }
    console.error('Error creating conversation for contact send:', error.message)
    return null
  }

  return created.id
}
