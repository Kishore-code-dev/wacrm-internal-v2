import type { ChannelCapabilityItem, ChannelConnection } from '@/types';

export const CHANNEL_CAPABILITY_MATRIX: ChannelCapabilityItem[] = [
  {
    id: 'wa-cloud-messaging',
    channel: 'whatsapp',
    feature: 'WhatsApp Messaging, Media & Local Templates',
    status: 'supported',
    details: 'Full Cloud API support for freeform messages, media, interactive buttons, lists, and instant workspace templates anytime without Meta template review.',
    requiredPermissions: ['whatsapp_business_messaging'],
  },
  {
    id: 'ig-dm-sync',
    channel: 'instagram',
    feature: 'Instagram Direct Messaging (Disabled)',
    status: 'not_supported',
    details: 'Instagram DM is disabled in this workspace. Only WhatsApp Business messaging is active.',
    requiredPermissions: ['instagram_basic', 'instagram_manage_messages'],
  },
  {
    id: 'ig-comment-mgmt',
    channel: 'instagram',
    feature: 'Instagram Post Comments Monitoring & Replies (Disabled)',
    status: 'not_supported',
    details: 'Instagram comments automation is disabled in this workspace. Only WhatsApp is active.',
    requiredPermissions: ['instagram_manage_comments'],
  },
  {
    id: 'ig-content-publish',
    channel: 'instagram',
    feature: 'Instagram Feed / Reel Scheduling & Publishing (Disabled)',
    status: 'not_supported',
    details: 'Instagram publishing is disabled in this workspace. Only WhatsApp is active.',
    requiredPermissions: ['instagram_content_publish', 'pages_read_engagement'],
  },
  {
    id: 'ig-documents',
    channel: 'instagram',
    feature: 'Instagram DM PDF / Document Attachments & Templates (Disabled)',
    status: 'not_supported',
    details: 'Instagram DM is disabled in this workspace.',
  },
  {
    id: 'fb-messenger',
    channel: 'facebook',
    feature: 'Facebook Messenger (Disabled)',
    status: 'not_supported',
    details: 'Facebook Messenger is disabled in this workspace. Only WhatsApp Business messaging is active.',
    requiredPermissions: ['pages_messaging', 'pages_manage_metadata'],
  },
  {
    id: 'fb-lead-ads',
    channel: 'facebook',
    feature: 'Facebook Lead Ads Instant Webhook Capture (Disabled)',
    status: 'not_supported',
    details: 'Facebook Lead Ads capture is disabled in this workspace.',
    requiredPermissions: ['leads_retrieval', 'pages_manage_ads'],
  },
  {
    id: 'fb-page-posts',
    channel: 'facebook',
    feature: 'Facebook Page Publishing & Comment Moderation (Disabled)',
    status: 'not_supported',
    details: 'Facebook Page publishing is disabled in this workspace.',
    requiredPermissions: ['pages_manage_posts', 'pages_read_engagement'],
  },
  {
    id: 'web-enquiry',
    channel: 'website',
    feature: 'Website Widget & Landing-Page Lead Intake',
    status: 'supported',
    details: 'First-party chat widget and signed /api/leads/enquiry intake with duplicate contact resolution.',
  },
];

export interface ConnectionHealthSummary {
  connectionId: string;
  channel: ChannelConnection['channel'];
  displayName: string;
  status: ChannelConnection['status'];
  healthLabel: 'Healthy' | 'Expiring Soon' | 'Action Required' | 'Disconnected';
  daysUntilExpiry: number | null;
  webhookSubscribed: boolean;
  missingPermissions: string[];
  eligibilityStatus: string;
  canPublish: boolean;
  canManageComments: boolean;
  canCaptureLeadAds: boolean;
}

const EXPECTED_PERMISSIONS: Record<ChannelConnection['channel'], string[]> = {
  whatsapp: ['whatsapp_business_messaging', 'whatsapp_business_management'],
  instagram: ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments', 'instagram_content_publish'],
  facebook: ['pages_messaging', 'pages_manage_metadata', 'pages_read_engagement', 'pages_manage_posts', 'leads_retrieval'],
};

export function evaluateConnectionHealth(
  conn: ChannelConnection,
  now = new Date(),
): ConnectionHealthSummary {
  if (conn.channel === 'instagram' || conn.channel === 'facebook') {
    return {
      connectionId: conn.id,
      channel: conn.channel,
      displayName: conn.display_name || conn.external_id || conn.channel,
      status: 'disconnected',
      healthLabel: 'Disconnected',
      daysUntilExpiry: null,
      webhookSubscribed: false,
      missingPermissions: [],
      eligibilityStatus: 'disabled',
      canPublish: false,
      canManageComments: false,
      canCaptureLeadAds: false,
    };
  }

  const granted = new Set(Array.isArray(conn.permissions) ? conn.permissions : []);
  const expected = EXPECTED_PERMISSIONS[conn.channel] ?? [];
  const missingPermissions = expected.filter((p) => !granted.has(p));

  let daysUntilExpiry: number | null = null;
  if (conn.token_expires_at) {
    const diffMs = new Date(conn.token_expires_at).getTime() - now.getTime();
    daysUntilExpiry = Math.ceil(diffMs / 86_400_000);
  }

  const webhookSubscribed = Boolean(conn.webhook_subscribed);
  const eligibilityStatus = conn.eligibility_status || 'verified';

  let healthLabel: ConnectionHealthSummary['healthLabel'] = 'Healthy';
  if (conn.status === 'disconnected') {
    healthLabel = 'Disconnected';
  } else if (conn.status === 'error' || !webhookSubscribed || (daysUntilExpiry !== null && daysUntilExpiry <= 0)) {
    healthLabel = 'Action Required';
  } else if (daysUntilExpiry !== null && daysUntilExpiry <= 14) {
    healthLabel = 'Expiring Soon';
  }

  const isConnected = conn.status === 'connected';
  const canPublish = false;
  const canManageComments = false;
  const canCaptureLeadAds = false;

  return {
    connectionId: conn.id,
    channel: conn.channel,
    displayName: conn.display_name || conn.external_id || conn.channel,
    status: isConnected ? conn.status : 'disconnected',
    healthLabel,
    daysUntilExpiry,
    webhookSubscribed,
    missingPermissions,
    eligibilityStatus,
    canPublish,
    canManageComments,
    canCaptureLeadAds,
  };
}
