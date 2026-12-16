export type MetaEventKind =
  | 'message'
  | 'postback'
  | 'reaction'
  | 'read'
  | 'delivery'
  | 'echo'
  | 'comment'
  | 'leadgen'
  | 'unknown';

export interface NormalizedMetaInbound {
  kind: MetaEventKind;
  channel: 'instagram' | 'facebook';
  eventKey?: string | null;
  externalId?: string;
  senderId: string;
  senderName?: string | null;
  recipientId?: string;
  timestamp?: number;
  text?: string | null;
  mid?: string | null;
  contentType?: 'text' | 'image' | 'video' | 'audio' | 'document' | 'unknown';
  mediaUrl?: string | null;
  reaction?: string | null;
  deliveryMids?: string[];
  readWatermark?: number | null;
  commentMeta?: {
    commentId: string;
    postId?: string | null;
    parentId?: string | null;
  };
  leadgenMeta?: {
    leadgenId: string;
    formId?: string | null;
    adId?: string | null;
    email?: string | null;
    phone?: string | null;
    fullName?: string | null;
    company?: string | null;
    rawFields?: Record<string, string>;
  };
  raw: unknown;
}

interface RawMetaEvent {
  sender?: { id?: unknown };
  recipient?: { id?: unknown };
  timestamp?: unknown;
  delivery?: { mids?: unknown[]; watermark?: unknown };
  read?: { watermark?: unknown };
  reaction?: { mid?: unknown; action?: unknown; emoji?: unknown; reaction?: unknown };
  postback?: { title?: unknown; payload?: unknown; mid?: unknown };
  message?: {
    is_echo?: unknown;
    text?: unknown;
    mid?: unknown;
    attachments?: Array<{ type?: unknown; payload?: { url?: unknown } }>;
  };
}

interface RawMetaChange {
  field?: unknown;
  value?: {
    from?: { id?: unknown; name?: unknown; username?: unknown };
    sender?: { id?: unknown; name?: unknown; username?: unknown };
    recipient?: { id?: unknown };
    to?: { id?: unknown };
    timestamp?: unknown;
    created_time?: unknown;
    message?:
      | unknown
      | {
          is_echo?: unknown;
          text?: unknown;
          mid?: unknown;
          attachments?: Array<{ type?: unknown; payload?: { url?: unknown } }>;
        };
    text?: unknown;
    mid?: unknown;
    item?: unknown;
    comment_id?: unknown;
    post_id?: unknown;
    parent_id?: unknown;
    media?: { id?: unknown };
    leadgen_id?: unknown;
    form_id?: unknown;
    ad_id?: unknown;
    field_data?: Array<{ name?: unknown; values?: unknown[] }>;
  };
}

interface RawMetaPayload {
  entry?: Array<{
    id?: unknown;
    messaging?: RawMetaEvent[];
    standby?: RawMetaEvent[];
    changes?: RawMetaChange[];
  }>;
}

function mapAttachmentType(rawType: unknown): 'image' | 'video' | 'audio' | 'document' {
  const t = String(rawType ?? '').toLowerCase();
  if (t === 'image') return 'image';
  if (t === 'video') return 'video';
  if (t === 'audio') return 'audio';
  return 'document';
}

function normalizeUnixTimestampMs(raw: unknown): number | undefined {
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== '' && /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return num < 1_000_000_000_000 ? num * 1000 : num;
}

function normalizeMessagingEvent(
  channel: 'instagram' | 'facebook',
  externalId: string | undefined,
  ev: RawMetaEvent,
): NormalizedMetaInbound | null {
  const senderId = ev?.sender?.id ? String(ev.sender.id) : '';
  const recipientId = ev?.recipient?.id ? String(ev.recipient.id) : undefined;
  const timestamp = normalizeUnixTimestampMs(ev?.timestamp);
  if (!senderId) return null;

  if (ev?.delivery) {
    const mid = Array.isArray(ev.delivery.mids) ? String(ev.delivery.mids[0] ?? '') || null : null;
    return {
      kind: 'delivery',
      channel,
      eventKey: mid ? `delivery:${mid}` : null,
      externalId,
      senderId,
      recipientId,
      timestamp,
      mid,
      deliveryMids: Array.isArray(ev.delivery.mids) ? ev.delivery.mids.map(String) : [],
      readWatermark: typeof ev.delivery.watermark === 'number' ? ev.delivery.watermark : null,
      raw: ev,
    };
  }
  if (ev?.read) {
    return {
      kind: 'read',
      channel,
      eventKey: typeof ev.read.watermark === 'number' ? `read:${senderId}:${ev.read.watermark}` : null,
      externalId,
      senderId,
      recipientId,
      timestamp,
      readWatermark: typeof ev.read.watermark === 'number' ? ev.read.watermark : null,
      raw: ev,
    };
  }
  if (ev?.reaction) {
    const reactEmoji = ev.reaction.emoji ?? ev.reaction.reaction ?? null;
    const mid = ev.reaction.mid ? String(ev.reaction.mid) : null;
    return {
      kind: 'reaction',
      channel,
      eventKey: mid ? `react:${mid}:${timestamp ?? ''}` : null,
      externalId,
      senderId,
      recipientId,
      timestamp,
      mid,
      reaction:
        ev.reaction.action === 'unreact'
          ? null
          : reactEmoji != null
            ? String(reactEmoji)
            : null,
      raw: ev,
    };
  }
  if (ev?.postback) {
    const pbText = ev.postback.title ?? ev.postback.payload ?? null;
    const mid = ev.postback.mid ? String(ev.postback.mid) : null;
    return {
      kind: 'postback',
      channel,
      eventKey: mid ? `pb:${mid}` : `pb:${senderId}:${timestamp ?? ''}`,
      externalId,
      senderId,
      recipientId,
      timestamp,
      text: pbText != null ? String(pbText) : null,
      mid,
      contentType: 'text',
      raw: ev,
    };
  }

  const msg = ev?.message;
  if (msg) {
    const attachment = Array.isArray(msg.attachments) ? msg.attachments[0] : null;
    const contentType = attachment ? mapAttachmentType(attachment.type) : 'text';
    const kind: MetaEventKind = msg.is_echo ? 'echo' : 'message';
    const mid = msg.mid ? String(msg.mid) : null;
    return {
      kind,
      channel,
      eventKey: mid ? `msg:${mid}` : null,
      externalId,
      senderId,
      recipientId,
      timestamp,
      text: typeof msg.text === 'string' ? msg.text : msg.text != null ? String(msg.text) : null,
      mid,
      contentType,
      mediaUrl: typeof attachment?.payload?.url === 'string' ? attachment.payload.url : null,
      raw: ev,
    };
  }

  return { kind: 'unknown', channel, externalId, senderId, recipientId, timestamp, raw: ev };
}

export function normalizeMetaWebhookPayload(
  channel: 'instagram' | 'facebook',
  payload: unknown,
): NormalizedMetaInbound[] {
  const out: NormalizedMetaInbound[] = [];
  const typedPayload = (payload && typeof payload === 'object' ? payload : {}) as RawMetaPayload;
  const entries = Array.isArray(typedPayload.entry) ? typedPayload.entry : [];
  for (const entry of entries) {
    const externalId = entry?.id ? String(entry.id) : undefined;
    const messaging = [
      ...(Array.isArray(entry?.messaging) ? entry.messaging : []),
      ...(Array.isArray(entry?.standby) ? entry.standby : []),
    ];
    for (const ev of messaging) {
      const normalized = normalizeMessagingEvent(channel, externalId, ev);
      if (normalized) out.push(normalized);
    }
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const field = String(change?.field ?? '').toLowerCase();
      const value = change?.value;
      if (!value) continue;

      if (field === 'leadgen' || value.leadgen_id) {
        const leadgenId = String(value.leadgen_id ?? `lg_${Date.now()}`);
        const rawFields: Record<string, string> = {};
        if (Array.isArray(value.field_data)) {
          for (const item of value.field_data) {
            const key = String(item?.name ?? '').toLowerCase();
            const firstVal = Array.isArray(item?.values) ? String(item.values[0] ?? '') : '';
            if (key && firstVal) rawFields[key] = firstVal;
          }
        }
        const fullName =
          rawFields.full_name ||
          [rawFields.first_name, rawFields.last_name].filter(Boolean).join(' ') ||
          null;
        out.push({
          kind: 'leadgen',
          channel,
          eventKey: `leadgen:${leadgenId}`,
          externalId,
          senderId: value.from?.id ? String(value.from.id) : leadgenId,
          senderName: fullName,
          timestamp: typeof value.created_time === 'number' ? value.created_time * 1000 : undefined,
          text: fullName ? `Facebook Lead Ad submission from ${fullName}` : 'Facebook Lead Ad submission',
          leadgenMeta: {
            leadgenId,
            formId: value.form_id ? String(value.form_id) : null,
            adId: value.ad_id ? String(value.ad_id) : null,
            email: rawFields.email || null,
            phone: rawFields.phone_number || rawFields.phone || null,
            fullName,
            company: rawFields.company_name || rawFields.company || null,
            rawFields,
          },
          raw: change,
        });
        continue;
      }

      if (field === 'comments' || value.comment_id || value.item === 'comment') {
        const commentId = String(value.comment_id ?? value.mid ?? `cmt_${Date.now()}`);
        const senderId = value.from?.id ? String(value.from.id) : `commenter_${commentId}`;
        const senderName =
          (value.from?.username ? `@${String(value.from.username)}` : null) ??
          (value.from?.name ? String(value.from.name) : null);
        const commentText = value.text ?? value.message ?? '';
        out.push({
          kind: 'comment',
          channel,
          eventKey: `comment:${commentId}`,
          externalId,
          senderId,
          senderName,
          timestamp: typeof value.created_time === 'number' ? value.created_time * 1000 : undefined,
          text: String(commentText),
          mid: commentId,
          contentType: 'text',
          commentMeta: {
            commentId,
            postId: value.post_id
              ? String(value.post_id)
              : value.media?.id
                ? String(value.media.id)
                : null,
            parentId: value.parent_id ? String(value.parent_id) : null,
          },
          raw: change,
        });
        continue;
      }

      const senderId = value?.from?.id
        ? String(value.from.id)
        : value?.sender?.id
          ? String(value.sender.id)
          : null;
      if (!senderId) continue;

      const msgObj =
        value?.message && typeof value.message === 'object'
          ? (value.message as {
              is_echo?: unknown;
              text?: unknown;
              mid?: unknown;
              attachments?: Array<{ type?: unknown; payload?: { url?: unknown } }>;
            })
          : null;

      const attachment = msgObj && Array.isArray(msgObj.attachments) ? msgObj.attachments[0] : null;
      const contentType = attachment ? mapAttachmentType(attachment.type) : 'text';
      const mediaUrl =
        typeof attachment?.payload?.url === 'string' ? attachment.payload.url : null;
      const changeText = msgObj
        ? msgObj.text ?? null
        : typeof value?.message === 'string'
          ? value.message
          : value?.text ?? null;
      const mid = msgObj?.mid
        ? String(msgObj.mid)
        : value?.mid
          ? String(value.mid)
          : null;
      const kind: MetaEventKind = msgObj?.is_echo ? 'echo' : 'message';
      const senderName =
        (value?.from?.name ? String(value.from.name) : null) ??
        (value?.from?.username ? `@${String(value.from.username)}` : null) ??
        (value?.sender?.name ? String(value.sender.name) : null) ??
        (value?.sender?.username ? `@${String(value.sender.username)}` : null);

      out.push({
        kind,
        channel,
        eventKey: mid ? `chg:${mid}` : null,
        externalId,
        senderId,
        senderName,
        recipientId: value?.recipient?.id
          ? String(value.recipient.id)
          : value?.to?.id
            ? String(value.to.id)
            : undefined,
        timestamp: normalizeUnixTimestampMs(value?.timestamp),
        text: changeText != null ? String(changeText) : null,
        mid,
        contentType,
        mediaUrl,
        raw: change,
      });
    }
  }
  return out;
}