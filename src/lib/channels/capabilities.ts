import type { ChannelCapabilityItem, ChannelConnection } from '@/types';

export const CHANNEL_CAPABILITY_MATRIX: ChannelCapabilityItem[] = [
  {
    id: 'wa-cloud-messaging',
    channel: 'whatsapp',
    feature: 'WhatsApp Templates, Media & Interactive Buttons',
    status: 'supported',
    details: 'Full Cloud API support for approved templates, reply buttons, lists, and media within 24h windows.',
    requiredPermissions: ['whatsapp_business_messaging'],
  },
  {
    id: 'ig-dm-sync',
    channel: 'instagram',
    feature: 'Instagram Direct Messaging (Text, Image, Video)',
    status: 'supported',
    details: 'Inbound & outbound Instagram DMs via Meta Messaging API within active customer interaction windows.',
    requiredPermissions: ['instagram_basic', 'instagram_manage_messages'],
  },
  {
    id: 'ig-comment-mgmt',
    channel: 'instagram',
    feature: 'Instagram Post Comments Monitoring & Replies',
    status: 'requires_permissions',
    details: 'Requires Meta App Review approval for instagram_manage_comments on an Instagram Professional account.',
    requiredPermissions: ['instagram_manage_comments'],
  },
  {
    id: 'ig-content-publish',
    channel: 'instagram',
    feature: 'Instagram Feed / Reel Scheduling & Publishing',
    status: 'requires_eligibility',
    details: 'Requires Instagram Business (not Creator/Personal) linked to a verified Facebook Page and public media URL.',
    requiredPermissions: ['instagram_content_publish', 'pages_read_engagement'],
  },
  {
    id: 'ig-documents',
    channel: 'instagram',
    feature: 'Instagram DM PDF / Document Attachments & Templates',
    status: 'not_supported',
    details: 'Meta Instagram Messaging API does not support arbitrary PDF document attachments or WhatsApp templates.',
  },
  {
    id: 'fb-messenger',
    channel: 'facebook',
    feature: 'Facebook Messenger (Text, Image, Video, Audio, Files)',
    status: 'supported',
    details: 'Real-time Page inbox sync, attachments, reactions, and delivery watermarks.',
    requiredPermissions: ['pages_messaging', 'pages_manage_metadata'],
  },
  {
    id: 'fb-lead-ads',
    channel: 'facebook',
    feature: 'Facebook Lead Ads Instant Webhook Capture',
    status: 'requires_permissions',
    details: 'Captures leadgen form submissions directly into CRM Leads when leads_retrieval & Page subscription are granted.',
    requiredPermissions: ['leads_retrieval', 'pages_manage_ads'],
  },
  {
    id: 'fb-page-posts',
    channel: 'facebook',
    feature: 'Facebook Page Publishing & Comment Moderation',
    status: 'requires_permissions',
    details: 'Schedule posts and reply to Page comments when pages_manage_posts & pages_read_engagement are granted.',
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
  const canPublish =
    isConnected &&
    ((conn.channel === 'instagram' && granted.has('instagram_content_publish')) ||
      (conn.channel === 'facebook' && granted.has('pages_manage_posts')));
  const canManageComments =
    isConnected &&
    ((conn.channel === 'instagram' && granted.has('instagram_manage_comments')) ||
      (conn.channel === 'facebook' && granted.has('pages_read_engagement')));
  const canCaptureLeadAds = isConnected && conn.channel === 'facebook' && granted.has('leads_retrieval');

  return {
    connectionId: conn.id,
    channel: conn.channel,
    displayName: conn.display_name || conn.external_id || conn.channel,
    status: conn.status,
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
