import type { ChannelType, ContentType, Conversation, Message } from '@/types';

export interface ComposerSessionState {
  expired: boolean;
  isFreeformAllowed: boolean;
  isWidget: boolean;
  channel: ChannelType;
  channelLabel: string;
  remainingLabel: string;
  /** True only when a WhatsApp thread has a customer message older than 24h. */
  needsTemplateOnly: boolean;
}

export interface ChannelComposerCapabilities {
  channel: ChannelType;
  isWidget: boolean;
  channelLabel: string;
  supportedContentTypes: ReadonlyArray<ContentType>;
  supportsTemplates: boolean;
  supportsInteractive: boolean;
  supportsImage: boolean;
  supportsVideo: boolean;
  supportsDocument: boolean;
  supportsAudio: boolean;
  supportsInternalNotes: boolean;
  policyNote: string;
  isDisconnected: boolean;
  disconnectedReason: string | null;
}

export function isWidgetConversation(
  conversation?: Pick<Conversation, 'channel_external_id' | 'channel_metadata'> | null,
): boolean {
  if (!conversation) return false;
  if (
    typeof conversation.channel_external_id === 'string' &&
    conversation.channel_external_id.startsWith('website-widget-')
  ) {
    return true;
  }
  const meta = conversation.channel_metadata;
  return Boolean(meta && typeof meta === 'object' && meta.source === 'website_widget');
}

export function getChannelDisplayLabel(
  channel?: ChannelType | string | null,
  isWidget = false,
): string {
  if (isWidget) return 'Website Widget';
  switch (channel) {
    case 'instagram':
      return 'Instagram DM';
    case 'facebook':
      return 'Facebook Messenger';
    default:
      return 'WhatsApp';
  }
}

export function getChannelCapabilities(
  channel?: ChannelType | null,
  isWidget = false,
  connectionStatus?: 'connected' | 'disconnected' | 'error' | null,
): ChannelComposerCapabilities {
  const resolvedChannel: ChannelType = channel ?? 'whatsapp';
  const channelLabel = getChannelDisplayLabel(resolvedChannel, isWidget);
  const isDisconnected = !isWidget && (connectionStatus === 'disconnected' || connectionStatus === 'error');
  const disconnectedReason = isDisconnected
    ? `${channelLabel} account is ${connectionStatus}. Reconnect in Channels to send external replies, or log an Internal Note.`
    : null;

  if (isWidget) {
    return {
      channel: resolvedChannel,
      isWidget: true,
      channelLabel,
      supportedContentTypes: ['text', 'image', 'video', 'document'],
      supportsTemplates: false,
      supportsInteractive: false,
      supportsImage: true,
      supportsVideo: true,
      supportsDocument: true,
      supportsAudio: false,
      supportsInternalNotes: true,
      policyNote: 'Website Widget supports live text, image, video, and document replies. Templates are WhatsApp-only.',
      isDisconnected: false,
      disconnectedReason: null,
    };
  }

  if (resolvedChannel === 'instagram') {
    return {
      channel: 'instagram',
      isWidget: false,
      channelLabel,
      supportedContentTypes: ['text', 'image', 'video'],
      supportsTemplates: false,
      supportsInteractive: false,
      supportsImage: true,
      supportsVideo: true,
      supportsDocument: false,
      supportsAudio: false,
      supportsInternalNotes: true,
      policyNote: 'Instagram DM supports text, images, and videos within Meta messaging policy windows. Documents and WA templates are unsupported.',
      isDisconnected,
      disconnectedReason,
    };
  }

  if (resolvedChannel === 'facebook') {
    return {
      channel: 'facebook',
      isWidget: false,
      channelLabel,
      supportedContentTypes: ['text', 'image', 'video', 'document', 'audio'],
      supportsTemplates: false,
      supportsInteractive: false,
      supportsImage: true,
      supportsVideo: true,
      supportsDocument: true,
      supportsAudio: true,
      supportsInternalNotes: true,
      policyNote: 'Facebook Messenger supports text, image, video, audio, and document attachments under Page messaging policies.',
      isDisconnected,
      disconnectedReason,
    };
  }

  return {
    channel: 'whatsapp',
    isWidget: false,
    channelLabel,
    supportedContentTypes: ['text', 'template', 'interactive', 'image', 'video', 'document', 'audio'],
    supportsTemplates: true,
    supportsInteractive: true,
    supportsImage: true,
    supportsVideo: true,
    supportsDocument: true,
    supportsAudio: true,
    supportsInternalNotes: true,
    policyNote: 'WhatsApp Cloud API allows freeform text & media within 24h of customer reply; approved templates are required after 24h.',
    isDisconnected,
    disconnectedReason,
  };
}

export function evaluateComposerSession(args: {
  channel?: ChannelType | null;
  channelExternalId?: string | null;
  channelMetadata?: Record<string, unknown> | null;
  messages: ReadonlyArray<Pick<Message, 'sender_type' | 'created_at' | 'is_internal'>>;
  now?: Date;
  labels?: {
    expired?: string;
    ready?: string;
    openChannel?: string;
    hoursRemaining?: (hours: number) => string;
    minutesRemaining?: (minutes: number) => string;
  };
}): ComposerSessionState {
  const channel: ChannelType = args.channel ?? 'whatsapp';
  const isWidget = isWidgetConversation({
    channel_external_id: args.channelExternalId,
    channel_metadata: args.channelMetadata ?? undefined,
  });
  const channelLabel = getChannelDisplayLabel(channel, isWidget);
  const labels = args.labels ?? {};

  if (isWidget || channel !== 'whatsapp') {
    return {
      expired: false,
      isFreeformAllowed: true,
      isWidget,
      channel,
      channelLabel,
      remainingLabel: labels.openChannel ?? `${channelLabel} open`,
      needsTemplateOnly: false,
    };
  }

  let lastCustomerMsg: Pick<Message, 'sender_type' | 'created_at'> | undefined;
  for (let i = args.messages.length - 1; i >= 0; i--) {
    const m = args.messages[i];
    if (!m.is_internal && m.sender_type === 'customer') {
      lastCustomerMsg = m;
      break;
    }
  }

  if (!lastCustomerMsg) {
    return {
      expired: false,
      isFreeformAllowed: true,
      isWidget: false,
      channel: 'whatsapp',
      channelLabel,
      remainingLabel: labels.ready ?? 'Ready to reply',
      needsTemplateOnly: false,
    };
  }

  const nowMs = (args.now ?? new Date()).getTime();
  const lastMs = new Date(lastCustomerMsg.created_at).getTime();
  const hoursSince = Math.max(0, (nowMs - lastMs) / 3_600_000);

  if (hoursSince >= 24) {
    return {
      expired: true,
      isFreeformAllowed: false,
      isWidget: false,
      channel: 'whatsapp',
      channelLabel,
      remainingLabel: labels.expired ?? '24h window expired',
      needsTemplateOnly: true,
    };
  }

  const hoursLeft = Math.max(0, 24 - hoursSince);
  const remainingLabel =
    hoursLeft >= 1
      ? labels.hoursRemaining
        ? labels.hoursRemaining(Math.floor(hoursLeft))
        : `${Math.floor(hoursLeft)}h left`
      : labels.minutesRemaining
        ? labels.minutesRemaining(Math.max(1, Math.floor(hoursLeft * 60)))
        : `${Math.max(1, Math.floor(hoursLeft * 60))}m left`;

  return {
    expired: false,
    isFreeformAllowed: true,
    isWidget: false,
    channel: 'whatsapp',
    channelLabel,
    remainingLabel,
    needsTemplateOnly: false,
  };
}
