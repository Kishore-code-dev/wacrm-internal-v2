import type { ChannelType, ContentType, Conversation, Message } from '@/types';

export interface ComposerSessionState {
  expired: boolean;
  isFreeformAllowed: boolean;
  isWidget: boolean;
  channel: ChannelType;
  channelLabel: string;
  remainingLabel: string;
  /** Always false now — WhatsApp freeform and local templates stay unlocked anytime. */
  needsTemplateOnly: boolean;
  isDisabled?: boolean;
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
  isDisabled: boolean;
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
      isDisabled: false,
      disconnectedReason: null,
    };
  }

  if (resolvedChannel === 'instagram' || resolvedChannel === 'facebook') {
    return {
      channel: resolvedChannel,
      isWidget: false,
      channelLabel,
      supportedContentTypes: [],
      supportsTemplates: false,
      supportsInteractive: false,
      supportsImage: false,
      supportsVideo: false,
      supportsDocument: false,
      supportsAudio: false,
      supportsInternalNotes: true,
      policyNote: `${channelLabel} is disabled. Only WhatsApp and Internal Notes are active.`,
      isDisconnected: true,
      isDisabled: true,
      disconnectedReason: `${channelLabel} is disabled in this workspace. Switch to Internal Note or message this contact on WhatsApp.`,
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
    policyNote: 'WhatsApp active — send freeform text, media, interactive replies, or local templates anytime.',
    isDisconnected,
    isDisabled: false,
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

  if (isWidget) {
    return {
      expired: false,
      isFreeformAllowed: true,
      isWidget: true,
      channel,
      channelLabel,
      remainingLabel: labels.openChannel ?? `${channelLabel} open`,
      needsTemplateOnly: false,
      isDisabled: false,
    };
  }

  if (channel === 'instagram' || channel === 'facebook') {
    return {
      expired: false,
      isFreeformAllowed: false,
      isWidget: false,
      channel,
      channelLabel,
      remainingLabel: 'Disabled',
      needsTemplateOnly: false,
      isDisabled: true,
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
      isDisabled: false,
    };
  }

  const nowMs = (args.now ?? new Date()).getTime();
  const lastMs = new Date(lastCustomerMsg.created_at).getTime();
  const hoursSince = Math.max(0, (nowMs - lastMs) / 3_600_000);

  if (hoursSince >= 24) {
    return {
      expired: false,
      isFreeformAllowed: true,
      isWidget: false,
      channel: 'whatsapp',
      channelLabel,
      remainingLabel: labels.openChannel ?? 'WhatsApp active',
      needsTemplateOnly: false,
      isDisabled: false,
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
    isDisabled: false,
  };
}
