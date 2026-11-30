import type { ChannelType, Conversation, Message } from '@/types';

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

export function evaluateComposerSession(args: {
  channel?: ChannelType | null;
  channelExternalId?: string | null;
  channelMetadata?: Record<string, unknown> | null;
  messages: ReadonlyArray<Pick<Message, 'sender_type' | 'created_at'>>;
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

  // Non-WhatsApp channels (Instagram DM, Facebook Messenger, Website Widget)
  // never lock behind WhatsApp's 24-hour customer care template window.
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

  // WhatsApp thread: find the most recent inbound customer message.
  let lastCustomerMsg: Pick<Message, 'sender_type' | 'created_at'> | undefined;
  for (let i = args.messages.length - 1; i >= 0; i--) {
    if (args.messages[i].sender_type === 'customer') {
      lastCustomerMsg = args.messages[i];
      break;
    }
  }

  // If the thread is empty or only contains outbound agent/bot messages so far,
  // keep the chat box unlocked instead of locking the agent out.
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
