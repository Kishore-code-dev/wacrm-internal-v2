export type MetaEventKind = 'message' | 'postback' | 'reaction' | 'read' | 'delivery' | 'echo' | 'unknown';

export interface NormalizedMetaInbound {
  kind: MetaEventKind;
  channel: 'instagram' | 'facebook';
  externalId?: string;
  senderId: string;
  recipientId?: string;
  timestamp?: number;
  text?: string | null;
  mid?: string | null;
  contentType?: 'text' | 'image' | 'document' | 'unknown';
  mediaUrl?: string | null;
  reaction?: string | null;
  deliveryMids?: string[];
  readWatermark?: number | null;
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
  value?: {
    from?: { id?: unknown };
    sender?: { id?: unknown };
    to?: { id?: unknown };
    timestamp?: unknown;
    message?: unknown;
    text?: unknown;
    mid?: unknown;
  };
}

interface RawMetaPayload {
  entry?: Array<{
    id?: unknown;
    messaging?: RawMetaEvent[];
    changes?: RawMetaChange[];
  }>;
}

function normalizeMessagingEvent(
  channel: 'instagram' | 'facebook',
  externalId: string | undefined,
  ev: RawMetaEvent,
): NormalizedMetaInbound | null {
  const senderId = ev?.sender?.id ? String(ev.sender.id) : '';
  const recipientId = ev?.recipient?.id ? String(ev.recipient.id) : undefined;
  const timestamp = typeof ev?.timestamp === 'number' ? ev.timestamp : undefined;
  if (!senderId) return null;

  if (ev?.delivery) {
    return {
      kind: 'delivery',
      channel,
      externalId,
      senderId,
      recipientId,
      timestamp,
      mid: Array.isArray(ev.delivery.mids) ? String(ev.delivery.mids[0] ?? '') || null : null,
      deliveryMids: Array.isArray(ev.delivery.mids) ? ev.delivery.mids.map(String) : [],
      readWatermark: typeof ev.delivery.watermark === 'number' ? ev.delivery.watermark : null,
      raw: ev,
    };
  }
  if (ev?.read) {
    return {
      kind: 'read',
      channel,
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
    return {
      kind: 'reaction',
      channel,
      externalId,
      senderId,
      recipientId,
      timestamp,
      mid: ev.reaction.mid ? String(ev.reaction.mid) : null,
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
    return {
      kind: 'postback',
      channel,
      externalId,
      senderId,
      recipientId,
      timestamp,
      text: pbText != null ? String(pbText) : null,
      mid: ev.postback.mid ? String(ev.postback.mid) : null,
      contentType: 'text',
      raw: ev,
    };
  }

  const msg = ev?.message;
  if (msg) {
    const attachment = Array.isArray(msg.attachments) ? msg.attachments[0] : null;
    const contentType =
      attachment?.type === 'image' ? 'image' : attachment ? 'document' : 'text';
    const kind: MetaEventKind = msg.is_echo ? 'echo' : 'message';
    return {
      kind,
      channel,
      externalId,
      senderId,
      recipientId,
      timestamp,
      text: typeof msg.text === 'string' ? msg.text : msg.text != null ? String(msg.text) : null,
      mid: msg.mid ? String(msg.mid) : null,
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
    const messaging = Array.isArray(entry?.messaging) ? entry.messaging : [];
    for (const ev of messaging) {
      const normalized = normalizeMessagingEvent(channel, externalId, ev);
      if (normalized) out.push(normalized);
    }
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      const senderId = value?.from?.id
        ? String(value.from.id)
        : value?.sender?.id
          ? String(value.sender.id)
          : null;
      if (!senderId) continue;
      const changeText = value?.message ?? value?.text ?? null;
      out.push({
        kind: 'message',
        channel,
        externalId,
        senderId,
        recipientId: value?.to?.id ? String(value.to.id) : undefined,
        timestamp: typeof value?.timestamp === 'number' ? value.timestamp : undefined,
        text: changeText != null ? String(changeText) : null,
        mid: value?.mid ? String(value.mid) : null,
        contentType: 'text',
        raw: change,
      });
    }
  }
  return out;
}