import type { ChannelType } from '@/types';

export interface ChannelInboundMessage {
  channel: ChannelType;
  accountId: string;
  externalMessageId?: string | null;
  externalThreadId?: string | null;
  senderExternalId: string;
  senderName?: string | null;
  senderPhone?: string | null;
  contentType: 'text' | 'image' | 'document' | 'audio' | 'video' | 'location' | 'interactive' | 'unknown';
  contentText?: string | null;
  mediaUrl?: string | null;
  mediaType?: string | null;
  interactiveReplyId?: string | null;
  raw: unknown;
}

export interface ChannelOutboundRequest {
  accountId: string;
  conversationId: string;
  toExternalId: string;
  type: 'text' | 'image' | 'document' | 'audio' | 'video' | 'interactive' | 'template' | 'carousel' | 'quick_replies';
  text?: string | null;
  mediaUrl?: string | null;
  filename?: string | null;
  templateName?: string | null;
  templateLanguage?: string | null;
  templateParams?: unknown;
  interactivePayload?: unknown;
  replyToExternalId?: string | null;
  
  // Structured messages for IG/FB
  carouselCards?: CarouselCard[];
  quickReplies?: QuickReply[];
}

export interface CarouselCard {
  title: string;
  subtitle?: string;
  imageUrl?: string;
  buttons: CarouselButton[];
}

export interface CarouselButton {
  type: 'web_url' | 'postback' | 'phone_number';
  title: string;
  url?: string;
  payload?: string;
  phoneNumber?: string;
}

export interface QuickReply {
  content_type: 'text' | 'user_phone_number' | 'user_email';
  title: string;
  payload: string;
  image_url?: string;
}

export interface ChannelSendResult {
  externalMessageId: string;
  raw?: unknown;
}

export interface ChannelAdapter {
  channel: ChannelType;
  /** Verify webhook request (GET challenge or signature validation). */
  verifyWebhook?(args: { request: Request; rawBody?: string }): Promise<Response | { ok: true } | { ok: false; status: number; message: string }>;
  /** Parse inbound webhook payload into normalized events. */
  parseInbound?(payload: unknown): Promise<ChannelInboundMessage[]>;
  /** Send outbound message through channel API. */
  send?(req: ChannelOutboundRequest): Promise<ChannelSendResult>;
  /** Whether this adapter is configured for an account. */
  isConfigured?(accountId: string): Promise<boolean>;
}

export interface ChannelConnectionConfig {
  id?: string;
  accountId: string;
  channel: ChannelType;
  status: 'connected' | 'disconnected' | 'error';
  displayName?: string | null;
  externalId?: string | null;
  externalAccountId?: string | null;
  config?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}
