export const DUMMY_USER_ID = '00000000-0000-0000-0000-000000000000';
export const DUMMY_ACCOUNT_ID = '00000000-0000-0000-0000-000000000001';
export const DUMMY_SEED_VERSION = 2;

type Row = Record<string, unknown>;

interface DummyDbState {
  tables: Record<string, Row[]>;
  storage: Record<string, { contentType: string; dataUrl: string }>;
  widgetConfigs: Record<string, Row>;
  seq: number;
}

function nowIso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function createSeedState(): DummyDbState {
  const t0 = nowIso(-1000 * 60 * 180);
  const t1 = nowIso(-1000 * 60 * 42);
  const t2 = nowIso(-1000 * 60 * 14);
  const t3 = nowIso(-1000 * 60 * 5);
  const d4 = nowIso(-1000 * 60 * 60 * 24 * 4);
  const d10 = nowIso(-1000 * 60 * 60 * 24 * 10);
  const d22 = nowIso(-1000 * 60 * 60 * 24 * 22);

  const tables: Record<string, Row[]> = {
    accounts: [
      {
        id: DUMMY_ACCOUNT_ID,
        name: 'Local Workspace',
        default_currency: 'INR',
        reply_target_minutes: 15,
        created_at: t0,
        updated_at: t3,
      },
    ],
    profiles: [
      {
        id: '00000000-0000-0000-0000-000000000010',
        user_id: DUMMY_USER_ID,
        account_id: DUMMY_ACCOUNT_ID,
        full_name: 'Local User',
        email: 'local@localhost',
        avatar_url: null,
        role: 'owner',
        account_role: 'owner',
        beta_features: [],
        created_at: t0,
        updated_at: t3,
      },
    ],
    account_members: [
      {
        id: 'member-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        role: 'owner',
        full_name: 'Local User',
        email: 'local@localhost',
        created_at: t0,
      },
      {
        id: 'member-2',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: '00000000-0000-0000-0000-000000000022',
        role: 'agent',
        full_name: 'Maya Lin',
        email: 'maya@localworkspace.io',
        created_at: t0,
      },
    ],
    whatsapp_config: [
      {
        id: 'wa-cfg-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        phone_number_id: '123456789012345',
        waba_id: '987654321098765',
        access_token: 'dummy-encrypted-token',
        verify_token: 'wacrm-verify-token',
        status: 'connected',
        webhook_verified: true,
        registered_at: t0,
        connected_at: t0,
        created_at: t0,
        updated_at: t3,
      },
    ],
    channel_connections: [
      {
        id: 'conn-wa-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        channel: 'whatsapp',
        status: 'connected',
        display_name: 'Main WhatsApp Business',
        external_id: '123456789012345',
        external_account_id: '987654321098765',
        config: { phone_number_id: '123456789012345', business_account_id: '987654321098765' },
        metadata: { quality_rating: 'GREEN', verification_status: 'verified' },
        last_error: null,
        token_expires_at: nowIso(1000 * 60 * 60 * 24 * 52),
        permissions: ['whatsapp_business_messaging', 'whatsapp_business_management'],
        webhook_subscribed: true,
        eligibility_status: 'verified',
        connected_at: t0,
        created_at: t0,
        updated_at: t3,
      },
      {
        id: 'conn-ig-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        channel: 'instagram',
        status: 'disconnected',
        display_name: '@wacrm.studio',
        external_id: 'ig_biz_17841400991',
        external_account_id: 'page_1022003344',
        config: { ig_account_id: 'ig_biz_17841400991' },
        metadata: { handle: '@wacrm.studio', account_type: 'BUSINESS' },
        last_error: 'Channel disabled — WhatsApp active',
        token_expires_at: nowIso(1000 * 60 * 60 * 24 * 45),
        permissions: ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments', 'instagram_content_publish'],
        webhook_subscribed: false,
        eligibility_status: 'disabled',
        connected_at: t0,
        created_at: t0,
        updated_at: t2,
      },
      {
        id: 'conn-fb-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        channel: 'facebook',
        status: 'disconnected',
        display_name: 'WACRM Official Page',
        external_id: 'page_1022003344',
        external_account_id: 'fb_app_884422',
        config: { page_id: 'page_1022003344' },
        metadata: { page_name: 'WACRM Official Page', category: 'Software Company' },
        last_error: 'Channel disabled — WhatsApp active',
        token_expires_at: nowIso(1000 * 60 * 60 * 24 * 12),
        permissions: ['pages_messaging', 'pages_manage_metadata', 'pages_read_engagement', 'pages_manage_posts', 'leads_retrieval'],
        webhook_subscribed: false,
        eligibility_status: 'disabled',
        connected_at: t0,
        created_at: t0,
        updated_at: t1,
      },
    ],
    tags: [
      { id: 'tag-1', account_id: DUMMY_ACCOUNT_ID, name: 'VIP', color: '#dc2626', created_at: t0 },
      { id: 'tag-2', account_id: DUMMY_ACCOUNT_ID, name: 'Inbound Lead', color: '#2563eb', created_at: t0 },
      { id: 'tag-3', account_id: DUMMY_ACCOUNT_ID, name: 'Demo Requested', color: '#16a34a', created_at: t0 },
    ],
    contacts: [
      {
        id: 'contact-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Elena Rostova',
        phone: '+15551234567',
        phone_normalized: '15551234567',
        email: 'elena@nordicretail.io',
        avatar_url: null,
        company: 'Nordic Retail',
        primary_channel: 'whatsapp',
        ig_user_id: null,
        fb_user_id: null,
        ig_username: null,
        fb_profile_name: null,
        linked_contact_ids: [],
        owner_user_id: DUMMY_USER_ID,
        lifecycle_stage: 'customer',
        archived_at: null,
        custom_fields: {},
        created_at: t0,
        updated_at: t3,
      },
      {
        id: 'contact-2',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Mateo Silva',
        phone: '+15559876543',
        phone_normalized: '15559876543',
        email: 'mateo@lumenstudio.co',
        avatar_url: null,
        company: 'Lumen Studio',
        primary_channel: 'instagram',
        ig_user_id: 'ig_sender_9012',
        fb_user_id: null,
        ig_username: 'mateo.lumen',
        fb_profile_name: null,
        linked_contact_ids: [],
        owner_user_id: '00000000-0000-0000-0000-000000000022',
        lifecycle_stage: 'opportunity',
        archived_at: null,
        custom_fields: {},
        created_at: t0,
        updated_at: t2,
      },
      {
        id: 'contact-3',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Priya Nair',
        phone: '+15552223344',
        phone_normalized: '15552223344',
        email: 'priya@velora.shop',
        avatar_url: null,
        company: 'Velora Commerce',
        primary_channel: 'facebook',
        ig_user_id: null,
        fb_user_id: 'fb_psid_7781',
        ig_username: null,
        fb_profile_name: 'Priya Nair',
        linked_contact_ids: [],
        owner_user_id: DUMMY_USER_ID,
        lifecycle_stage: 'customer',
        archived_at: null,
        custom_fields: {},
        created_at: d4,
        updated_at: d4,
      },
      {
        id: 'contact-4',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Sofia Chen',
        phone: '+15557654321',
        phone_normalized: '15557654321',
        email: 'sofia@auramed.io',
        avatar_url: null,
        company: 'AuraMed Clinics',
        primary_channel: 'whatsapp',
        ig_user_id: null,
        fb_user_id: null,
        ig_username: null,
        fb_profile_name: null,
        linked_contact_ids: [],
        owner_user_id: DUMMY_USER_ID,
        lifecycle_stage: 'lead',
        archived_at: null,
        custom_fields: {},
        created_at: t1,
        updated_at: t3,
      },
      {
        id: 'contact-5',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Elena Rostova (IG)',
        phone: '',
        phone_normalized: '',
        email: 'elena@nordicretail.io',
        avatar_url: null,
        company: 'Nordic Retail',
        primary_channel: 'instagram',
        ig_user_id: 'ig_elena_dupl_44',
        fb_user_id: null,
        ig_username: 'elena.nordic',
        fb_profile_name: null,
        linked_contact_ids: [],
        owner_user_id: DUMMY_USER_ID,
        lifecycle_stage: 'lead',
        archived_at: null,
        custom_fields: {},
        created_at: d10,
        updated_at: d10,
      },
      {
        id: 'contact-6',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Marcus Vance',
        phone: '+15558889900',
        phone_normalized: '15558889900',
        email: 'marcus@horizonlabs.io',
        avatar_url: null,
        company: 'Horizon Labs',
        primary_channel: 'facebook',
        ig_user_id: null,
        fb_user_id: 'fb_marcus_889',
        ig_username: null,
        fb_profile_name: 'Marcus Vance',
        linked_contact_ids: [],
        owner_user_id: null,
        lifecycle_stage: 'lead',
        archived_at: null,
        custom_fields: {},
        created_at: d22,
        updated_at: d22,
      },
    ],
    contact_tags: [
      { id: 'ct-1', contact_id: 'contact-1', tag_id: 'tag-2', created_at: t0 },
      { id: 'ct-2', contact_id: 'contact-2', tag_id: 'tag-1', created_at: t0 },
      { id: 'ct-3', contact_id: 'contact-3', tag_id: 'tag-3', created_at: t0 },
    ],
    contact_notes: [
      {
        id: 'note-1',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-1',
        user_id: DUMMY_USER_ID,
        note_text: 'Asked about multi-agent WhatsApp + IG routing for 15 seats.',
        content: 'Asked about multi-agent WhatsApp + IG routing for 15 seats.',
        created_at: t2,
      },
    ],
    custom_fields: [
      {
        id: 'cf-1',
        account_id: DUMMY_ACCOUNT_ID,
        field_name: 'Monthly Ad Spend',
        field_type: 'text',
        created_at: t0,
      },
    ],
    contact_custom_values: [
      {
        id: 'ccv-1',
        contact_id: 'contact-1',
        field_id: 'cf-1',
        custom_field_id: 'cf-1',
        value: '₹4L–₹12L/mo',
      },
    ],
    conversations: [
      {
        id: 'conv-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-1',
        channel: 'whatsapp',
        channel_external_id: '15551234567',
        channel_metadata: { source: 'whatsapp_cloud' },
        status: 'open',
        priority: 'high',
        archived_at: null,
        unread_count: 2,
        last_message_at: t3,
        last_inbound_at: t3,
        last_reply_at: t2,
        last_message_text: 'Hi! Can you share pricing for WhatsApp + Instagram automation?',
        assigned_agent_id: null,
        ai_autoreply_disabled: false,
        ai_reply_count: 1,
        ai_handoff_summary: null,
        created_at: t0,
        updated_at: t3,
      },
      {
        id: 'conv-2',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-2',
        channel: 'instagram',
        channel_external_id: 'ig_sender_9012',
        channel_metadata: { handle: '@mateo.lumen', account_id: 'ig_biz_17841400991' },
        status: 'open',
        priority: 'urgent',
        archived_at: null,
        unread_count: 1,
        last_message_at: t2,
        last_inbound_at: t2,
        last_reply_at: t1,
        last_message_text: 'Saw your reel ad — can we book a quick demo tomorrow?',
        assigned_agent_id: null,
        ai_autoreply_disabled: false,
        ai_reply_count: 1,
        ai_handoff_summary: null,
        created_at: t0,
        updated_at: t2,
      },
      {
        id: 'conv-3',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-3',
        channel: 'facebook',
        channel_external_id: 'fb_psid_7781',
        channel_metadata: { page_id: 'page_1022003344', page_name: 'WACRM Official Page' },
        status: 'closed',
        priority: 'normal',
        archived_at: null,
        unread_count: 0,
        last_message_at: d4,
        last_inbound_at: d4,
        last_reply_at: d4,
        last_message_text: 'Awesome, thank you! We connected our Facebook catalog.',
        assigned_agent_id: DUMMY_USER_ID,
        ai_autoreply_disabled: false,
        ai_reply_count: 1,
        ai_handoff_summary: null,
        created_at: d4,
        updated_at: d4,
      },
      {
        id: 'conv-4',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-4',
        channel: 'whatsapp',
        channel_external_id: 'website-widget-contact-4',
        channel_metadata: { source: 'website_widget', page_url: 'https://wacrm.studio/pricing' },
        status: 'pending',
        priority: 'high',
        archived_at: null,
        unread_count: 1,
        last_message_at: t3,
        last_inbound_at: t3,
        last_reply_at: t2,
        last_message_text: 'Looking for HIPAA-ready patient reminders on WhatsApp + Website chat.',
        assigned_agent_id: '00000000-0000-0000-0000-000000000022',
        ai_autoreply_disabled: false,
        ai_reply_count: 0,
        ai_handoff_summary: null,
        created_at: t1,
        updated_at: t3,
      },
      {
        id: 'conv-5',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-6',
        channel: 'whatsapp',
        channel_external_id: '15558889900',
        channel_metadata: { source: 'whatsapp_cloud' },
        status: 'open',
        priority: 'high',
        archived_at: null,
        unread_count: 1,
        last_message_at: d22,
        last_inbound_at: d22,
        last_reply_at: d22,
        last_message_text: 'Hi! Looking for a 70-inch QLED 4K Smart TV for our showroom — please let me know as soon as it is back in stock.',
        assigned_agent_id: DUMMY_USER_ID,
        ai_autoreply_disabled: false,
        ai_reply_count: 0,
        ai_handoff_summary: null,
        created_at: d22,
        updated_at: d22,
      },
      {
        id: 'conv-6',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-5',
        channel: 'instagram',
        channel_external_id: 'ig_elena_dupl_44',
        channel_metadata: { handle: '@elena.nordic', account_id: 'ig_biz_17841400991' },
        status: 'open',
        priority: 'high',
        archived_at: null,
        unread_count: 1,
        last_message_at: d10,
        last_inbound_at: d10,
        last_reply_at: d10,
        last_message_text: 'Can we sync IG DMs with our WhatsApp enterprise routing queue?',
        assigned_agent_id: DUMMY_USER_ID,
        ai_autoreply_disabled: false,
        ai_reply_count: 0,
        ai_handoff_summary: null,
        created_at: d10,
        updated_at: d10,
      },
    ],
    messages: [
      {
        id: 'msg-1',
        conversation_id: 'conv-1',
        channel: 'whatsapp',
        sender_type: 'customer',
        sender_id: null,
        content_type: 'text',
        content_text: 'Hello! We run paid social campaigns driving clicks to WhatsApp.',
        media_url: null,
        message_id: 'wamid.demo.1',
        status: 'read',
        ai_generated: false,
        metadata: {},
        created_at: t2,
      },
      {
        id: 'msg-2',
        conversation_id: 'conv-1',
        channel: 'whatsapp',
        sender_type: 'bot',
        sender_id: DUMMY_USER_ID,
        content_type: 'text',
        content_text: 'Welcome Elena! We unify WhatsApp, Instagram DMs, and Facebook Messenger in one team inbox with AI replies.',
        media_url: null,
        message_id: 'wamid.demo.2',
        status: 'read',
        ai_generated: true,
        metadata: {},
        created_at: t2,
      },
      {
        id: 'msg-3',
        conversation_id: 'conv-1',
        channel: 'whatsapp',
        sender_type: 'customer',
        sender_id: null,
        content_type: 'text',
        content_text: 'Hi! Can you share pricing for WhatsApp + Instagram automation?',
        media_url: null,
        message_id: 'wamid.demo.3',
        status: 'delivered',
        ai_generated: false,
        metadata: {},
        created_at: t3,
      },
      {
        id: 'msg-4a',
        conversation_id: 'conv-2',
        channel: 'instagram',
        sender_type: 'customer',
        sender_id: null,
        content_type: 'text',
        content_text: 'Hey! Just checked out your reel about WhatsApp + IG DM automation. How does pricing work for a 10-seat agency?',
        media_url: null,
        message_id: 'igmid.demo.0a',
        status: 'read',
        ai_generated: false,
        metadata: {},
        created_at: t1,
      },
      {
        id: 'msg-4b',
        conversation_id: 'conv-2',
        channel: 'instagram',
        sender_type: 'bot',
        sender_id: DUMMY_USER_ID,
        content_type: 'template',
        template_name: 'pricing_tiers',
        content_text: 'Hi Mateo, our omnichannel plans use flat seat-based Workspace pricing covering WhatsApp, Instagram DMs, and Facebook Messenger with zero per-message markup. Would you like a 10-seat quote or a quick demo?',
        media_url: null,
        message_id: 'igmid.demo.0b',
        status: 'read',
        ai_generated: true,
        metadata: {},
        created_at: t1,
      },
      {
        id: 'msg-4',
        conversation_id: 'conv-2',
        channel: 'instagram',
        sender_type: 'customer',
        sender_id: null,
        content_type: 'text',
        content_text: 'Saw your reel ad — can we book a quick demo tomorrow?',
        media_url: null,
        message_id: 'igmid.demo.1',
        status: 'delivered',
        ai_generated: false,
        metadata: {},
        created_at: t2,
      },
      {
        id: 'msg-5',
        conversation_id: 'conv-3',
        channel: 'facebook',
        sender_type: 'customer',
        sender_id: null,
        content_type: 'text',
        content_text: 'Awesome, thank you! We connected our Facebook catalog.',
        media_url: null,
        message_id: 'fbmid.demo.1',
        status: 'read',
        ai_generated: false,
        is_internal: false,
        metadata: {},
        created_at: d4,
      },
      {
        id: 'msg-6',
        conversation_id: 'conv-1',
        channel: 'whatsapp',
        sender_type: 'agent',
        sender_id: DUMMY_USER_ID,
        content_type: 'text',
        content_text: 'Internal note: Nordic Retail needs 15 seats + IG routing. Prepare annual volume discount.',
        media_url: null,
        message_id: null,
        status: 'sent',
        ai_generated: false,
        is_internal: true,
        metadata: {},
        created_at: t3,
      },
      {
        id: 'msg-7',
        conversation_id: 'conv-4',
        channel: 'whatsapp',
        sender_type: 'customer',
        sender_id: null,
        content_type: 'text',
        content_text: 'Looking for HIPAA-ready patient reminders on WhatsApp + Website chat.',
        media_url: null,
        message_id: 'widget.demo.1',
        status: 'delivered',
        ai_generated: false,
        is_internal: false,
        metadata: {},
        created_at: t3,
      },
      {
        id: 'msg-8',
        conversation_id: 'conv-5',
        channel: 'whatsapp',
        sender_type: 'customer',
        sender_id: null,
        content_type: 'text',
        content_text: 'Hi! Looking for a 70-inch QLED 4K Smart TV for our showroom — please let me know as soon as it is back in stock.',
        media_url: null,
        message_id: 'wamid.demo.tv70.1',
        status: 'delivered',
        ai_generated: false,
        is_internal: false,
        metadata: {},
        created_at: d22,
      },
      {
        id: 'msg-9',
        conversation_id: 'conv-5',
        channel: 'whatsapp',
        sender_type: 'agent',
        sender_id: DUMMY_USER_ID,
        content_type: 'text',
        content_text: 'Thanks Marcus! The 70-inch QLED 4K Smart TV is currently out of stock, while the 50-inch model is available. We saved your 70-inch requirement and will alert you immediately upon restock.',
        media_url: null,
        message_id: 'wamid.demo.tv70.2',
        status: 'read',
        ai_generated: false,
        is_internal: false,
        metadata: {},
        created_at: d22,
      },
      {
        id: 'msg-10',
        conversation_id: 'conv-6',
        channel: 'instagram',
        sender_type: 'customer',
        sender_id: null,
        content_type: 'text',
        content_text: 'Can we sync IG DMs with our WhatsApp enterprise routing queue?',
        media_url: null,
        message_id: 'igmid.demo.2',
        status: 'delivered',
        ai_generated: false,
        is_internal: false,
        metadata: {},
        created_at: d10,
      },
    ],
    message_templates: [
      {
        id: 'tpl-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'welcome_lead_followup',
        language: 'en',
        status: 'APPROVED',
        category: 'Marketing',
        header_type: null,
        header_content: null,
        header_media_url: null,
        header_handle: null,
        body_text: 'Hi {{1}}, thanks for reaching out! Would you like pricing or a quick demo?',
        footer_text: null,
        buttons: null,
        sample_values: { body: ['Elena'] },
        meta_template_id: 'local-tpl-1',
        quality_score: 'GREEN',
        rejection_reason: null,
        submission_error: null,
        components: [
          { type: 'BODY', text: 'Hi {{1}}, thanks for reaching out! Would you like pricing or a quick demo?' },
        ],
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'tpl-2',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'demo_confirmation',
        language: 'en',
        status: 'APPROVED',
        category: 'Utility',
        header_type: null,
        header_content: null,
        header_media_url: null,
        header_handle: null,
        body_text: 'Hi {{1}}, your omnichannel CRM walkthrough is open for {{2}} — let us know if that time works for you!',
        footer_text: null,
        buttons: null,
        sample_values: { body: ['Mateo', 'Tomorrow at 2:00 PM'] },
        meta_template_id: 'local-tpl-2',
        quality_score: 'GREEN',
        rejection_reason: null,
        submission_error: null,
        components: [
          { type: 'BODY', text: 'Hi {{1}}, your omnichannel CRM walkthrough is open for {{2}} — let us know if that time works for you!' },
        ],
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'tpl-3',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'pricing_tiers',
        language: 'en',
        status: 'APPROVED',
        category: 'Marketing',
        header_type: null,
        header_content: null,
        header_media_url: null,
        header_handle: null,
        body_text: 'Hi {{1}}, our omnichannel plans start with seat-based Workspace pricing covering WhatsApp, Instagram DMs, Facebook Messenger, and AI replies with zero per-message markup. Want a tailored quote?',
        footer_text: null,
        buttons: null,
        sample_values: { body: ['Elena'] },
        meta_template_id: 'local-tpl-3',
        quality_score: 'GREEN',
        rejection_reason: null,
        submission_error: null,
        components: [
          { type: 'BODY', text: 'Hi {{1}}, our omnichannel plans start with seat-based Workspace pricing covering WhatsApp, Instagram DMs, Facebook Messenger, and AI replies with zero per-message markup. Want a tailored quote?' },
        ],
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'tpl-4',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'product_availability',
        language: 'en',
        status: 'APPROVED',
        category: 'Utility',
        header_type: null,
        header_content: null,
        header_media_url: null,
        header_handle: null,
        body_text: 'Hi {{1}}, thanks for asking about {{2}}! We checked our live inventory and can reserve stock or share pricing right away.',
        footer_text: null,
        buttons: null,
        sample_values: { body: ['Marcus', 'our QLED Smart TV catalog'] },
        meta_template_id: 'local-tpl-4',
        quality_score: 'GREEN',
        rejection_reason: null,
        submission_error: null,
        components: [
          { type: 'BODY', text: 'Hi {{1}}, thanks for asking about {{2}}! We checked our live inventory and can reserve stock or share pricing right away.' },
        ],
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'tpl-5',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'omnichannel_setup_guide',
        language: 'en',
        status: 'APPROVED',
        category: 'Utility',
        header_type: null,
        header_content: null,
        header_media_url: null,
        header_handle: null,
        body_text: 'Hi {{1}}, you can unify Instagram DMs, WhatsApp Business, and Facebook Messenger into one shared AI routing queue in Channels. Want our onboarding engineer to configure your rules?',
        footer_text: null,
        buttons: null,
        sample_values: { body: ['Elena'] },
        meta_template_id: 'local-tpl-5',
        quality_score: 'GREEN',
        rejection_reason: null,
        submission_error: null,
        components: [
          { type: 'BODY', text: 'Hi {{1}}, you can unify Instagram DMs, WhatsApp Business, and Facebook Messenger into one shared AI routing queue in Channels. Want our onboarding engineer to configure your rules?' },
        ],
        created_at: t0,
        updated_at: t0,
      },
    ],
    quick_replies: [
      {
        id: 'qr-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        title: 'Instagram Demo Slot',
        kind: 'text',
        content_text: 'We have a 15-minute live walkthrough available tomorrow at 2:00 PM or 4:30 PM. Which works best for you?',
        interactive_payload: null,
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'qr-2',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        title: 'Pricing & Seat Breakdown',
        kind: 'text',
        content_text: 'Plans include WhatsApp, Instagram Direct, and Facebook Messenger in one shared inbox with BYO Gemini/AI keys and no per-message markup.',
        interactive_payload: null,
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'qr-3',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        title: 'IG + WhatsApp Sync',
        kind: 'text',
        content_text: 'Both Instagram Direct and WhatsApp sync into the same multi-agent queue with automated lead scoring and instant templates.',
        interactive_payload: null,
        created_at: t0,
        updated_at: t0,
      },
    ],
    pipelines: [
      {
        id: 'pipeline-1',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Omnichannel Sales Pipeline',
        is_default: true,
        created_at: t0,
        updated_at: t3,
      },
    ],
    pipeline_stages: [
      { id: 'stage-1', pipeline_id: 'pipeline-1', name: 'New Lead', color: '#dc2626', position: 0, is_won: false, is_lost: false, created_at: t0 },
      { id: 'stage-2', pipeline_id: 'pipeline-1', name: 'Qualified', color: '#d97706', position: 1, is_won: false, is_lost: false, created_at: t0 },
      { id: 'stage-3', pipeline_id: 'pipeline-1', name: 'Proposal Sent', color: '#2563eb', position: 2, is_won: false, is_lost: false, created_at: t0 },
      { id: 'stage-4', pipeline_id: 'pipeline-1', name: 'Closed Won', color: '#16a34a', position: 3, is_won: true, is_lost: false, created_at: t0 },
    ],
    deals: [
      {
        id: 'deal-1',
        account_id: DUMMY_ACCOUNT_ID,
        pipeline_id: 'pipeline-1',
        stage_id: 'stage-2',
        contact_id: 'contact-1',
        assigned_to: DUMMY_USER_ID,
        title: 'Nordic Retail — Growth Stack',
        value: 2400,
        currency: 'INR',
        status: 'open',
        created_at: t1,
        updated_at: t3,
      },
      {
        id: 'deal-2',
        account_id: DUMMY_ACCOUNT_ID,
        pipeline_id: 'pipeline-1',
        stage_id: 'stage-1',
        contact_id: 'contact-2',
        assigned_to: DUMMY_USER_ID,
        title: 'Lumen Studio — IG DM Funnel',
        value: 1500,
        currency: 'INR',
        status: 'open',
        created_at: t2,
        updated_at: t2,
      },
      {
        id: 'deal-3',
        account_id: DUMMY_ACCOUNT_ID,
        pipeline_id: 'pipeline-1',
        stage_id: 'stage-4',
        contact_id: 'contact-3',
        assigned_to: DUMMY_USER_ID,
        title: 'Velora Commerce — Annual Team',
        value: 4800,
        currency: 'INR',
        status: 'won',
        won_at: d4,
        created_at: d4,
        updated_at: d4,
      },
      {
        id: 'deal-4',
        account_id: DUMMY_ACCOUNT_ID,
        pipeline_id: 'pipeline-1',
        stage_id: 'stage-3',
        contact_id: 'contact-5',
        assigned_to: DUMMY_USER_ID,
        title: 'Nordic Retail IG — Omnichannel Rollout',
        value: 3200,
        currency: 'INR',
        status: 'open',
        created_at: d10,
        updated_at: d10,
      },
      {
        id: 'deal-5',
        account_id: DUMMY_ACCOUNT_ID,
        pipeline_id: 'pipeline-1',
        stage_id: 'stage-3',
        contact_id: 'contact-6',
        assigned_to: DUMMY_USER_ID,
        title: 'Horizon Labs — Showroom Fleet Display',
        value: 6100,
        currency: 'INR',
        status: 'open',
        created_at: d22,
        updated_at: d22,
      },
    ],
    broadcasts: [
      {
        id: 'bcast-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Spring Omnichannel Campaign',
        template_name: 'welcome_lead_followup',
        template_language: 'en',
        status: 'sent',
        total_recipients: 140,
        sent_count: 140,
        delivered_count: 136,
        read_count: 98,
        replied_count: 18,
        failed_count: 4,
        created_at: d4,
        sent_at: d4,
      },
      {
        id: 'bcast-2',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Retargeting Sequence Wave 1',
        template_name: 'welcome_lead_followup',
        template_language: 'en',
        status: 'sent',
        total_recipients: 90,
        sent_count: 88,
        delivered_count: 84,
        read_count: 58,
        replied_count: 11,
        failed_count: 2,
        created_at: d10,
        sent_at: d10,
      },
      {
        id: 'bcast-3',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Monthly VIP Catalog Drop',
        template_name: 'demo_confirmation',
        template_language: 'en',
        status: 'sent',
        total_recipients: 110,
        sent_count: 108,
        delivered_count: 104,
        read_count: 74,
        replied_count: 15,
        failed_count: 2,
        created_at: d22,
        sent_at: d22,
      },
    ],
    broadcast_recipients: [],
    automations: [
      {
        id: 'auto-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Pricing Keyword Lead Tagging',
        trigger_type: 'keyword_match',
        trigger_config: { keywords: ['pricing', 'quote', 'cost'] },
        actions: [{ type: 'add_tag', tag_id: 'tag-2' }],
        is_active: true,
        run_count: 14,
        execution_count: 14,
        created_at: t0,
        updated_at: t2,
      },
      {
        id: 'auto-restock-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Inventory Restock -> Match Customer Requirements & Surface Recovery',
        trigger_type: 'time_based',
        trigger_config: { event: 'product_restocked', auto_create_opportunity: true },
        actions: [{ type: 'create_recovery_opportunity' }, { type: 'notify_owner' }],
        is_active: true,
        run_count: 3,
        execution_count: 3,
        created_at: t0,
        updated_at: t2,
      },
    ],
    automation_runs: [],
    automation_logs: [
      {
        id: 'alog-1',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-1',
        contact_id: 'contact-1',
        status: 'success',
        trigger_event: 'keyword_match',
        steps_executed: [{ step_index: 0, type: 'add_tag', status: 'completed' }],
        error_message: null,
        created_at: t3,
      },
      {
        id: 'alog-2',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-1',
        contact_id: 'contact-2',
        status: 'success',
        trigger_event: 'keyword_match',
        steps_executed: [{ step_index: 0, type: 'add_tag', status: 'completed' }],
        error_message: null,
        created_at: d4,
      },
      {
        id: 'alog-3',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-restock-1',
        contact_id: 'contact-3',
        status: 'success',
        trigger_event: 'product_restocked',
        steps_executed: [{ step_index: 0, type: 'create_recovery_opportunity', status: 'completed' }],
        error_message: null,
        created_at: d4,
      },
      {
        id: 'alog-4',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-1',
        contact_id: 'contact-5',
        status: 'success',
        trigger_event: 'keyword_match',
        steps_executed: [{ step_index: 0, type: 'add_tag', status: 'completed' }],
        error_message: null,
        created_at: d10,
      },
      {
        id: 'alog-5',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-1',
        contact_id: 'contact-4',
        status: 'success',
        trigger_event: 'keyword_match',
        steps_executed: [{ step_index: 0, type: 'add_tag', status: 'completed' }],
        error_message: null,
        created_at: d10,
      },
      {
        id: 'alog-6',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-restock-1',
        contact_id: 'contact-5',
        status: 'success',
        trigger_event: 'product_restocked',
        steps_executed: [{ step_index: 0, type: 'create_recovery_opportunity', status: 'completed' }],
        error_message: null,
        created_at: d10,
      },
      {
        id: 'alog-7',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-1',
        contact_id: 'contact-6',
        status: 'success',
        trigger_event: 'keyword_match',
        steps_executed: [{ step_index: 0, type: 'add_tag', status: 'completed' }],
        error_message: null,
        created_at: d22,
      },
      {
        id: 'alog-8',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-1',
        contact_id: 'contact-6',
        status: 'success',
        trigger_event: 'keyword_match',
        steps_executed: [{ step_index: 0, type: 'add_tag', status: 'completed' }],
        error_message: null,
        created_at: d22,
      },
      {
        id: 'alog-9',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-restock-1',
        contact_id: 'contact-6',
        status: 'success',
        trigger_event: 'product_restocked',
        steps_executed: [{ step_index: 0, type: 'create_recovery_opportunity', status: 'completed' }],
        error_message: null,
        created_at: d22,
      },
      {
        id: 'alog-10',
        account_id: DUMMY_ACCOUNT_ID,
        automation_id: 'auto-1',
        contact_id: 'contact-3',
        status: 'success',
        trigger_event: 'keyword_match',
        steps_executed: [{ step_index: 0, type: 'add_tag', status: 'completed' }],
        error_message: null,
        created_at: d22,
      },
    ],
    flows: [
      {
        id: 'flow-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        name: 'Pricing & Demo Qualification Flow',
        description: 'Interactive welcome menu that qualifies inbound pricing & demo requests.',
        trigger_type: 'keyword',
        trigger_config: { keywords: ['pricing', 'demo', 'hi'] },
        status: 'active',
        entry_node_id: 'start',
        execution_count: 18,
        last_executed_at: t2,
        created_at: t0,
        updated_at: t2,
      },
    ],
    flow_nodes: [
      {
        id: 'fn-1',
        flow_id: 'flow-1',
        node_key: 'start',
        node_type: 'start',
        config: { next_node_key: 'menu' },
        position_x: 80,
        position_y: 120,
      },
      {
        id: 'fn-2',
        flow_id: 'flow-1',
        node_key: 'menu',
        node_type: 'send_buttons',
        config: {
          text: 'Hi! Thanks for reaching out — what would you like to explore?',
          buttons: [
            { id: 'btn-1', title: 'Pricing & demo', next_node_key: 'done' },
            { id: 'btn-2', title: 'Talk to sales', next_node_key: 'done' },
          ],
          next_node_key: 'done',
        },
        position_x: 340,
        position_y: 120,
      },
      {
        id: 'fn-3',
        flow_id: 'flow-1',
        node_key: 'done',
        node_type: 'end',
        config: {},
        position_x: 620,
        position_y: 120,
      },
    ],
    flow_runs: [],
    message_reactions: [],
    lead_signals: [
      {
        id: 'lead-sig-1',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-1',
        conversation_id: 'conv-1',
        source_message_id: 'msg-3',
        score: 86,
        intent: 'pricing',
        confidence: 0.91,
        qualification: { reasons: ['Matched pricing inquiry keywords'], source: 'whatsapp' },
        signals: ['whatsapp', 'pricing'],
        recommended_action: 'Send pricing tiers and create qualified deal',
        status: 'qualified',
        created_by: 'system',
        created_at: t3,
      },
      {
        id: 'lead-sig-2',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-2',
        conversation_id: 'conv-2',
        source_message_id: 'msg-4',
        score: 78,
        intent: 'demo',
        confidence: 0.85,
        qualification: { reasons: ['Requested product walkthrough'], source: 'instagram' },
        signals: ['instagram', 'demo'],
        recommended_action: 'Propose 15-minute live demo slot',
        status: 'new',
        created_by: 'system',
        created_at: t2,
      },
      {
        id: 'lead-sig-3',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-3',
        conversation_id: 'conv-3',
        source_message_id: 'msg-5',
        score: 82,
        intent: 'catalog_sync',
        confidence: 0.88,
        qualification: { reasons: ['Facebook catalog integration request'], source: 'facebook' },
        signals: ['facebook', 'catalog'],
        recommended_action: 'Confirm catalog webhook sync',
        status: 'qualified',
        created_by: 'system',
        created_at: d4,
      },
      {
        id: 'lead-sig-4',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-5',
        conversation_id: 'conv-6',
        source_message_id: 'msg-10',
        score: 88,
        intent: 'enterprise_routing',
        confidence: 0.92,
        qualification: { reasons: ['Requested multi-channel queue sync'], source: 'instagram' },
        signals: ['instagram', 'routing'],
        recommended_action: 'Schedule multi-channel enterprise rollout',
        status: 'qualified',
        created_by: 'system',
        created_at: d10,
      },
      {
        id: 'lead-sig-5',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-6',
        conversation_id: 'conv-5',
        source_message_id: 'msg-8',
        score: 91,
        intent: 'hardware_order',
        confidence: 0.94,
        qualification: { reasons: ['High-value showroom display inquiry'], source: 'whatsapp' },
        signals: ['whatsapp', 'qled'],
        recommended_action: 'Reserve showroom stock upon restock',
        status: 'qualified',
        created_by: 'system',
        created_at: d22,
      },
    ],
    content_assets: [
      {
        id: 'asset-1',
        account_id: DUMMY_ACCOUNT_ID,
        created_by: DUMMY_USER_ID,
        type: 'caption',
        title: 'WhatsApp Click-to-Chat Ad Copy',
        prompt: 'Write high-converting Instagram + Facebook ad copy with WhatsApp CTA',
        content_text:
          'Turn every ad click into an instant WhatsApp conversation. Qualify leads automatically and close deals faster with zero SaaS lock-in.',
        media_url: null,
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        status: 'approved',
        metadata: { channel: 'instagram' },
        estimated_cost_usd: 0,
        created_at: t1,
        updated_at: t1,
      },
    ],
    campaigns: [
      {
        id: 'camp-1',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Click-to-WhatsApp Meta Retargeting',
        channel: 'instagram',
        status: 'active',
        objective: 'Generate qualified demo bookings from high-intent cart abandoners',
        audience_segment_id: 'seg-1',
        audience_count: 142,
        content_text: 'Reply DEMO on WhatsApp for a 15-minute omnichannel workflow walkthrough.',
        approval_status: 'approved',
        approved_by: DUMMY_USER_ID,
        approved_at: d4,
        budget_usd: 800,
        spent_usd: 215,
        leads_count: 34,
        qualified_enquiries: 18,
        conversions: 6,
        attributed_revenue: 4800,
        start_date: d4,
        end_date: nowIso(1000 * 60 * 60 * 24 * 14),
        created_at: d4,
        updated_at: d4,
      },
      {
        id: 'camp-2',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Q4 WhatsApp VIP Renewal Push',
        channel: 'whatsapp',
        status: 'pending_approval',
        objective: 'Re-engage VIP accounts ahead of annual billing cycle',
        audience_segment_id: 'seg-2',
        audience_count: 28,
        content_text: 'Hi {{1}}, lock in multi-agent WhatsApp + AI priority routing before month-end.',
        approval_status: 'pending',
        approved_by: null,
        approved_at: null,
        budget_usd: 450,
        spent_usd: 0,
        leads_count: 0,
        qualified_enquiries: 0,
        conversions: 0,
        attributed_revenue: 0,
        start_date: nowIso(1000 * 60 * 60 * 24 * 2),
        end_date: nowIso(1000 * 60 * 60 * 24 * 16),
        created_at: d10,
        updated_at: d10,
      },
    ],
    ai_configs: [
      {
        id: 'ai-cfg-1',
        account_id: DUMMY_ACCOUNT_ID,
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        base_url: null,
        api_key: '',
        system_prompt:
          'You are a concise, high-converting customer messaging assistant across Instagram Direct, WhatsApp, and Facebook Messenger. Match approved templates when relevant and directly answer each customer inquiry.',
        is_active: true,
        auto_reply_enabled: true,
        auto_reply_max_per_conversation: 5,
        handoff_agent_id: null,
        embeddings_api_key: null,
        cheap_provider: 'gemini',
        cheap_model: 'gemini-4-hydrogen',
        cheap_base_url: null,
        cheap_api_key: null,
        enable_response_cache: true,
        response_cache_ttl_seconds: 3600,
        monthly_token_budget: 500000,
        monthly_request_budget: 5000,
        max_context_messages: 20,
        max_output_tokens: 512,
        created_at: t0,
        updated_at: t3,
      },
    ],
    ai_usage_log: [
      {
        id: 'log-1',
        account_id: DUMMY_ACCOUNT_ID,
        conversation_id: 'conv-1',
        mode: 'auto_reply',
        task_type: 'reply',
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        prompt_tokens: 180,
        completion_tokens: 64,
        total_tokens: 244,
        estimated_cost_usd: 0,
        cache_hit: false,
        created_at: t2,
      },
    ],
    ai_response_cache: [],
    notifications: [
      {
        id: 'notif-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        actor_user_id: DUMMY_USER_ID,
        contact_id: 'contact-1',
        conversation_id: 'conv-1',
        type: 'conversation_assigned',
        title: 'New WhatsApp lead',
        body: 'Elena Rostova asked about WhatsApp + Instagram pricing',
        read: false,
        read_at: null,
        data: { conversation_id: 'conv-1' },
        created_at: t3,
      },
    ],
    member_presence: [
      {
        user_id: DUMMY_USER_ID,
        account_id: DUMMY_ACCOUNT_ID,
        status: 'online',
        last_seen_at: t3,
        updated_at: t3,
      },
    ],
    api_keys: [],
    webhook_endpoints: [],
    webhook_deliveries: [],
    leads: [
      {
        id: 'lead-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-1',
        conversation_id: 'conv-1',
        deal_id: 'deal-1',
        name: 'Elena Rostova',
        company: 'Nordic Retail',
        role_title: 'Head of Growth',
        email: 'elena@nordicretail.io',
        phone: '+15551234567',
        industry: 'E-Commerce Retail',
        location: 'Stockholm, SE',
        source: 'whatsapp',
        stage: 'qualified',
        score: 86,
        score_reasons: ['Has work email (+20)', 'Has phone (+25)', 'Retail/E-Commerce ICP (+30)', 'Active pricing inquiry (+11)'],
        qualification_summary: 'Asked for multi-agent WhatsApp + IG routing pricing for 15 seats.',
        assigned_to: DUMMY_USER_ID,
        discovery_job_id: null,
        notes: 'High urgency — migrating from legacy shared inbox.',
        tags: ['Inbound Lead', 'High Intent'],
        ai_generated: false,
        last_contacted_at: t2,
        converted_at: null,
        created_at: t1,
        updated_at: t3,
      },
      {
        id: 'lead-2',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-2',
        conversation_id: 'conv-2',
        deal_id: 'deal-2',
        name: 'Mateo Silva',
        company: 'Lumen Studio',
        role_title: 'Founder',
        email: 'mateo@lumenstudio.co',
        phone: '+15559876543',
        industry: 'Creative Agency',
        location: 'Austin, US',
        source: 'instagram',
        stage: 'contacted',
        score: 78,
        score_reasons: ['Has work email (+20)', 'Has phone (+25)', 'Requested live demo (+33)'],
        qualification_summary: 'Saw reel ad and requested a product demo tomorrow.',
        assigned_to: '00000000-0000-0000-0000-000000000022',
        discovery_job_id: null,
        notes: 'Interested in IG DM automation + CRM sync.',
        tags: ['Demo Requested'],
        ai_generated: false,
        last_contacted_at: t2,
        converted_at: null,
        created_at: t2,
        updated_at: t2,
      },
      {
        id: 'lead-3',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: null,
        conversation_id: null,
        deal_id: null,
        name: 'Hannah Brooks',
        company: 'Kestrel Logistics',
        role_title: 'VP Operations',
        email: 'hannah@kestrellogistics.com',
        phone: '+15554433221',
        industry: 'Logistics & Supply Chain',
        location: 'Chicago, US',
        source: 'csv_import',
        source_platform: 'website',
        connected_account_id: null,
        enquiry_details: { form_name: 'Logistics Bulk Import' },
        external_event_id: null,
        stage: 'new',
        score: 68,
        score_reasons: ['Has work email (+20)', 'Has phone (+25)', 'VP Operations seniority (+23)'],
        qualification_summary: 'Imported B2B prospect needing shipment notification workflows on WhatsApp.',
        assigned_to: null,
        discovery_job_id: null,
        notes: 'Unassigned inbound CSV import — ready for outreach.',
        tags: ['B2B', 'Logistics'],
        ai_generated: false,
        last_contacted_at: null,
        converted_at: null,
        created_at: d4,
        updated_at: d4,
      },
      {
        id: 'lead-4',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-4',
        conversation_id: 'conv-4',
        deal_id: null,
        name: 'Sofia Chen',
        company: 'AuraMed Clinics',
        role_title: 'Clinic Operations Lead',
        email: 'sofia@auramed.io',
        phone: '+15557654321',
        industry: 'Healthcare',
        location: 'Seattle, US',
        source: 'website_enquiry',
        source_platform: 'website',
        connected_account_id: 'widget-main',
        enquiry_details: {
          page_url: 'https://wacrm.studio/pricing',
          campaign: 'organic_pricing',
          team_size: '25 clinics',
        },
        external_event_id: 'web_enq_auramed_01',
        stage: 'qualified',
        score: 82,
        score_reasons: ['Has work email (+20)', 'Has phone (+25)', 'Multi-clinic requirement (+37)'],
        qualification_summary: 'Website pricing enquiry for automated appointment reminders.',
        assigned_to: '00000000-0000-0000-0000-000000000022',
        discovery_job_id: null,
        notes: 'Requested security whitepaper and WhatsApp template walkthrough.',
        tags: ['Website Enquiry', 'Healthcare'],
        ai_generated: false,
        last_contacted_at: t2,
        converted_at: null,
        created_at: t2,
        updated_at: t3,
      },
      {
        id: 'lead-5',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        contact_id: 'contact-3',
        conversation_id: 'conv-3',
        deal_id: 'deal-3',
        name: 'Priya Nair',
        company: 'Velora Commerce',
        role_title: 'Head of Retention',
        email: 'priya@velora.shop',
        phone: '+15552223344',
        industry: 'D2C Retail',
        location: 'Toronto, CA',
        source: 'facebook_lead_ad',
        source_platform: 'facebook',
        connected_account_id: 'page_1022003344',
        enquiry_details: {
          form_id: 'fb_form_99412',
          ad_name: 'Spring Catalog Retargeting',
        },
        external_event_id: 'fb_leadgen_99412',
        stage: 'won',
        score: 94,
        score_reasons: ['Facebook Lead Ad (+20)', 'Email + Phone (+45)', 'Closed annual plan (+29)'],
        qualification_summary: 'Converted via Facebook Lead Ads form into Annual Team plan.',
        assigned_to: DUMMY_USER_ID,
        discovery_job_id: null,
        notes: 'Connected Facebook catalog + WhatsApp order updates.',
        tags: ['Facebook Lead Ad'],
        ai_generated: false,
        last_contacted_at: d4,
        converted_at: d4,
        created_at: d4,
        updated_at: d4,
      },
    ],
    lead_discovery_jobs: [
      {
        id: 'djob-1',
        account_id: DUMMY_ACCOUNT_ID,
        created_by: DUMMY_USER_ID,
        name: 'Nordic & EU D2C Retail Teams',
        industry: 'E-Commerce Retail',
        company_size: '11-50 employees',
        location: 'Nordics & UK',
        keywords: ['shopify', 'whatsapp support', 'omnichannel'],
        source_provider: 'external_b2b_enrichment',
        status: 'paused',
        discovered_count: 0,
        qualified_count: 0,
        provider_configured: false,
        notice: 'External B2B enrichment provider API key not configured. Connect Apollo/Clearbit or import CSV leads manually.',
        created_at: t1,
        updated_at: t1,
      },
    ],
    lead_scoring_rules: [
      {
        id: 'rule-1',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Valid Business Email',
        field: 'email',
        operator: 'exists',
        match_value: '',
        points: 20,
        is_active: true,
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'rule-2',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Direct Phone / WhatsApp Reachable',
        field: 'phone',
        operator: 'exists',
        match_value: '',
        points: 25,
        is_active: true,
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'rule-3',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'E-Commerce & Retail ICP Fit',
        field: 'industry',
        operator: 'contains',
        match_value: 'retail',
        points: 30,
        is_active: true,
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'rule-4',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Inbound WhatsApp/IG Enquiry',
        field: 'source',
        operator: 'contains',
        match_value: 'whatsapp',
        points: 15,
        is_active: true,
        created_at: t0,
        updated_at: t0,
      },
    ],
    tasks: [
      {
        id: 'task-1',
        account_id: DUMMY_ACCOUNT_ID,
        title: 'Send custom 15-seat pricing deck to Elena Rostova',
        description: 'Follow up on WhatsApp inquiry covering multi-agent routing and AI auto-reply quotas.',
        status: 'open',
        priority: 'urgent',
        due_at: nowIso(-1000 * 60 * 90),
        snoozed_until: null,
        completed_at: null,
        assigned_to: DUMMY_USER_ID,
        created_by: DUMMY_USER_ID,
        escalated: false,
        escalated_at: null,
        contact_id: 'contact-1',
        lead_id: 'lead-1',
        deal_id: 'deal-1',
        conversation_id: 'conv-1',
        campaign_id: null,
        ai_followup_draft: null,
        created_at: t2,
        updated_at: t3,
      },
      {
        id: 'task-2',
        account_id: DUMMY_ACCOUNT_ID,
        title: 'Confirm tomorrow 2pm IG DM walkthrough with Mateo Silva',
        description: 'Share calendar booking link and confirm Meta page permissions.',
        status: 'open',
        priority: 'high',
        due_at: nowIso(1000 * 60 * 60 * 6),
        snoozed_until: null,
        completed_at: null,
        assigned_to: '00000000-0000-0000-0000-000000000022',
        created_by: DUMMY_USER_ID,
        escalated: false,
        escalated_at: null,
        contact_id: 'contact-2',
        lead_id: 'lead-2',
        deal_id: 'deal-2',
        conversation_id: 'conv-2',
        campaign_id: null,
        ai_followup_draft: null,
        created_at: d10,
        updated_at: d10,
      },
      {
        id: 'task-3',
        account_id: DUMMY_ACCOUNT_ID,
        title: 'Onboarding check-in with Velora Commerce',
        description: 'Verify catalog webhook delivery rates after annual plan activation.',
        status: 'completed',
        priority: 'medium',
        due_at: d4,
        snoozed_until: null,
        completed_at: d4,
        assigned_to: DUMMY_USER_ID,
        created_by: DUMMY_USER_ID,
        escalated: false,
        escalated_at: null,
        contact_id: 'contact-3',
        lead_id: null,
        deal_id: 'deal-3',
        conversation_id: 'conv-3',
        campaign_id: null,
        ai_followup_draft: null,
        created_at: d4,
        updated_at: d4,
      },
    ],
    segments: [
      {
        id: 'seg-1',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'High-Intent Messaging Leads',
        description: 'Contacts active on WhatsApp or Instagram with open pipeline value',
        criteria: { channel: 'whatsapp' },
        contact_count: 142,
        created_by: DUMMY_USER_ID,
        created_at: t0,
        updated_at: t1,
      },
      {
        id: 'seg-2',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'VIP Customers',
        description: 'Tagged VIP accounts eligible for priority renewal offers',
        criteria: { tagIds: ['tag-1'] },
        contact_count: 28,
        created_by: DUMMY_USER_ID,
        created_at: t0,
        updated_at: t1,
      },
    ],
    marketing_strategies: [
      {
        id: 'strat-1',
        account_id: DUMMY_ACCOUNT_ID,
        title: 'Click-to-WhatsApp Retention & Demo Acceleration',
        objective: 'Increase qualified demo conversion across Instagram Reels & WhatsApp follow-ups',
        target_audience: 'Multi-channel e-commerce & agency teams (10–100 seats)',
        channels: ['whatsapp', 'instagram'],
        summary: 'Pair high-intent Instagram retargeting ads with automated WhatsApp qualification flows and 15-minute SLA human handoff.',
        action_plan: [
          'Approve Q4 WhatsApp VIP Renewal Push for segmented customers',
          'Route pricing keyword inquiries directly to Qualified stage & assign task',
          'Follow up demo requests within 15 minutes via template + human check-in',
        ],
        ai_generated: true,
        status: 'approved',
        created_by: DUMMY_USER_ID,
        created_at: t1,
        updated_at: t2,
      },
    ],
    ai_recommendations: [
      {
        id: 'rec-1',
        account_id: DUMMY_ACCOUNT_ID,
        title: 'Assign unassigned hot lead Hannah Brooks',
        category: 'leads',
        summary: 'Hannah Brooks (VP Operations, Kestrel Logistics) scored 68/100 and currently has no assigned owner.',
        rationale: 'Unassigned inbound B2B leads lose conversion momentum if not claimed within 2 hours.',
        suggested_action_type: 'assign_lead_and_task',
        suggested_payload: { lead_id: 'lead-3', assign_to: DUMMY_USER_ID, task_title: 'Reach out to Hannah Brooks (Kestrel Logistics)' },
        impact_label: 'Faster first touch',
        status: 'pending',
        ai_generated: true,
        acted_by: null,
        acted_at: null,
        created_at: d4,
        updated_at: d4,
      },
      {
        id: 'rec-2',
        account_id: DUMMY_ACCOUNT_ID,
        title: 'Create urgent follow-up for Elena Rostova pricing request',
        category: 'sales',
        summary: 'Elena Rostova asked for 15-seat WhatsApp + IG pricing and has an open ₹2,400 deal in Qualified.',
        rationale: 'Pricing inquiries from multi-seat accounts have the highest close velocity when answered with a tailored quote.',
        suggested_action_type: 'create_followup_task',
        suggested_payload: { contact_id: 'contact-1', deal_id: 'deal-1', task_title: 'Deliver multi-seat quote to Elena Rostova' },
        impact_label: '₹2,400 pipeline',
        status: 'pending',
        ai_generated: true,
        acted_by: null,
        acted_at: null,
        created_at: t3,
        updated_at: t3,
      },
    ],
    ai_workforce_tasks: [
      {
        id: 'aitask-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        prompt: 'Audit open conversations and summarize immediate follow-up priorities.',
        intent: 'daily_priorities_audit',
        action_plan: [
          'Inspect open unread conversations across WhatsApp, Instagram, and Facebook',
          'Check overdue follow-up tasks and unassigned leads',
          'Surface highest-urgency action items in Today’s Priorities',
        ],
        executed_tools: [
          { tool: 'query_unread_conversations', summary: 'Found 2 open unread threads (Elena Rostova, Mateo Silva)', ok: true },
          { tool: 'query_leads_and_tasks', summary: 'Found 1 overdue task and 1 unassigned lead', ok: true },
        ],
        result_summary: 'Prioritized Elena Rostova (pricing inquiry), Mateo Silva (demo booking), and Hannah Brooks (unassigned B2B lead).',
        status: 'completed',
        ai_generated: true,
        created_at: t2,
      },
    ],
    audit_logs: [
      {
        id: 'audit-1',
        account_id: DUMMY_ACCOUNT_ID,
        actor_user_id: DUMMY_USER_ID,
        actor_role: 'owner',
        action: 'campaign.approved',
        entity_type: 'campaign',
        entity_id: 'camp-1',
        summary: 'Approved Click-to-WhatsApp Meta Retargeting campaign (₹800 budget)',
        metadata: { channel: 'instagram' },
        created_at: t0,
      },
      {
        id: 'audit-2',
        account_id: DUMMY_ACCOUNT_ID,
        actor_user_id: DUMMY_USER_ID,
        actor_role: 'owner',
        action: 'deal.won',
        entity_type: 'deal',
        entity_id: 'deal-3',
        summary: 'Closed won Velora Commerce — Annual Team (₹4,800)',
        metadata: { value: 4800 },
        created_at: t1,
      },
    ],
    platform_tenants: [
      {
        id: DUMMY_ACCOUNT_ID,
        name: 'Local Workspace',
        plan: 'Growth AI',
        status: 'active',
        monthly_ai_token_limit: 500000,
        monthly_broadcast_limit: 5000,
        seat_limit: 15,
        created_at: t0,
        updated_at: t3,
      },
    ],
    webhook_receipts: [],
    contact_merge_history: [],
    social_posts: [
      {
        id: 'spost-1',
        account_id: DUMMY_ACCOUNT_ID,
        channel: 'instagram',
        connection_id: 'conn-ig-1',
        title: 'Omnichannel Inbox Launch Reel',
        caption: 'Manage WhatsApp, Instagram DMs, and Facebook Messenger from one unified workspace. Reply faster with AI routing.',
        media_url: null,
        status: 'published',
        scheduled_at: t0,
        published_at: t1,
        external_post_id: 'ig_media_17990122',
        likes_count: 342,
        comments_count: 19,
        shares_count: 48,
        reach_count: 6840,
        created_by: DUMMY_USER_ID,
        created_at: t0,
        updated_at: t1,
      },
      {
        id: 'spost-2',
        account_id: DUMMY_ACCOUNT_ID,
        channel: 'facebook',
        connection_id: 'conn-fb-1',
        title: 'Click-to-WhatsApp Lead Playbook',
        caption: 'Capture high-intent leads directly from Facebook Lead Ads and route them to your sales reps in seconds.',
        media_url: null,
        status: 'scheduled',
        scheduled_at: nowIso(1000 * 60 * 60 * 24),
        published_at: null,
        external_post_id: null,
        likes_count: 0,
        comments_count: 0,
        shares_count: 0,
        reach_count: 0,
        created_by: DUMMY_USER_ID,
        created_at: t2,
        updated_at: t2,
      },
    ],
    social_comments: [
      {
        id: 'scom-1',
        account_id: DUMMY_ACCOUNT_ID,
        channel: 'instagram',
        post_id: 'spost-1',
        external_post_id: 'ig_media_17990122',
        external_comment_id: 'ig_cmt_5001',
        author_external_id: 'ig_sender_9012',
        author_name: '@mateo.lumen',
        comment_text: 'Does this support multi-agent assignment for IG + WhatsApp?',
        status: 'open',
        reply_text: null,
        replied_at: null,
        replied_by: null,
        contact_id: 'contact-2',
        created_at: t2,
        updated_at: t2,
      },
      {
        id: 'scom-2',
        account_id: DUMMY_ACCOUNT_ID,
        channel: 'facebook',
        post_id: 'spost-2',
        external_post_id: 'fb_post_4410',
        external_comment_id: 'fb_cmt_8802',
        author_external_id: 'fb_psid_7781',
        author_name: 'Priya Nair',
        comment_text: 'We connected our catalog last week and response times dropped by half!',
        status: 'replied',
        reply_text: 'Thrilled to hear that, Priya! Reach out anytime if you want to automate follow-ups too.',
        replied_at: t1,
        replied_by: DUMMY_USER_ID,
        contact_id: 'contact-3',
        created_at: t1,
        updated_at: t1,
      },
    ],
    companies: [
      {
        id: 'comp-1',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Nordic Retail Group',
        industry: 'E-Commerce Retail',
        website: 'https://nordicretail.io',
        phone: '+15551234567',
        email: 'procurement@nordicretail.io',
        location: 'Stockholm, SE',
        employee_band: '50-200',
        annual_revenue_usd: 14500000,
        owner_user_id: DUMMY_USER_ID,
        relationship_health: 'expansion_ready',
        contacts_links: [
          {
            contact_id: 'contact-1',
            name: 'Elena Rostova',
            email: 'elena@nordicretail.io',
            phone: '+15551234567',
            role: 'Purchasing Lead',
            department: 'Revenue & Operations',
            designation: 'Head of Growth',
            is_decision_maker: true,
          },
          {
            contact_id: 'contact-5',
            name: 'Elena Rostova (IG)',
            email: 'elena@nordicretail.io',
            phone: '',
            role: 'Social Stakeholder',
            department: 'Digital Marketing',
            designation: 'IG Channel Owner',
            is_decision_maker: false,
          },
        ],
        contracts: [
          {
            id: 'ctr-1',
            title: 'Enterprise Omnichannel Messaging MSA',
            value_usd: 18000,
            status: 'active',
            start_date: nowIso(-1000 * 60 * 60 * 24 * 120),
            end_date: nowIso(1000 * 60 * 60 * 24 * 245),
          },
        ],
        notes: 'Multi-region retail account expanding WhatsApp + IG automated support.',
        created_at: t0,
        updated_at: t3,
      },
      {
        id: 'comp-2',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Horizon Labs & Showrooms',
        industry: 'Commercial Electronics',
        website: 'https://horizonlabs.io',
        phone: '+15558889900',
        email: 'ops@horizonlabs.io',
        location: 'Chicago, US',
        employee_band: '20-50',
        annual_revenue_usd: 4200000,
        owner_user_id: DUMMY_USER_ID,
        relationship_health: 'healthy',
        contacts_links: [
          {
            contact_id: 'contact-6',
            name: 'Marcus Vance',
            email: 'marcus@horizonlabs.io',
            phone: '+15558889900',
            role: 'Showroom Buyer',
            department: 'Procurement',
            designation: 'Facilities Director',
            is_decision_maker: true,
          },
        ],
        contracts: [
          {
            id: 'ctr-2',
            title: 'Commercial Display Hardware Supply',
            value_usd: 9600,
            status: 'renewal_due',
            start_date: nowIso(-1000 * 60 * 60 * 24 * 330),
            end_date: nowIso(1000 * 60 * 60 * 24 * 35),
          },
        ],
        notes: 'Key display hardware buyer — requested 70-inch QLED unit for flagship room.',
        created_at: t0,
        updated_at: t2,
      },
      {
        id: 'comp-3',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'Velora Commerce',
        industry: 'D2C Retail',
        website: 'https://velora.shop',
        phone: '+15552223344',
        email: 'priya@velora.shop',
        location: 'Toronto, CA',
        employee_band: '25-100',
        annual_revenue_usd: 7800000,
        owner_user_id: DUMMY_USER_ID,
        relationship_health: 'at_risk',
        contacts_links: [
          {
            contact_id: 'contact-3',
            name: 'Priya Nair',
            email: 'priya@velora.shop',
            phone: '+15552223344',
            role: 'Executive Sponsor',
            department: 'Customer Retention',
            designation: 'Head of Retention',
            is_decision_maker: true,
          },
        ],
        contracts: [
          {
            id: 'ctr-3',
            title: 'Annual Team Messaging + Catalog Plan',
            value_usd: 4800,
            status: 'active',
            start_date: t1,
            end_date: nowIso(1000 * 60 * 60 * 24 * 360),
          },
        ],
        notes: 'Requires prompt follow-up on open catalog sync ticket.',
        created_at: t0,
        updated_at: t1,
      },
    ],
    products: [
      {
        id: 'prod-tv-70',
        account_id: DUMMY_ACCOUNT_ID,
        sku: 'TV-70-QLED',
        name: '70-inch QLED 4K Smart TV',
        category: 'Smart TVs',
        brand: 'ApexVision',
        model: 'AV-Q70-4K',
        specs: { size: '70-inch', resolution: '4K QLED', refresh_rate: '120Hz' },
        keywords: ['70-inch', '70 inch', 'qled', '4k', 'tv', 'smart tv'],
        price_usd: 1299,
        currency: 'INR',
        stock_qty: 0,
        reserved_qty: 0,
        available_qty: 0,
        supplier_name: 'Apex Display Corp',
        lead_time_days: 5,
        availability_status: 'out_of_stock',
        restocked_at: null,
        created_at: t0,
        updated_at: t1,
      },
      {
        id: 'prod-tv-50',
        account_id: DUMMY_ACCOUNT_ID,
        sku: 'TV-50-QLED',
        name: '50-inch QLED 4K Smart TV',
        category: 'Smart TVs',
        brand: 'ApexVision',
        model: 'AV-Q50-4K',
        specs: { size: '50-inch', resolution: '4K QLED', refresh_rate: '60Hz' },
        keywords: ['50-inch', '50 inch', 'qled', '4k', 'tv', 'smart tv'],
        price_usd: 649,
        currency: 'INR',
        stock_qty: 14,
        reserved_qty: 2,
        available_qty: 12,
        supplier_name: 'Apex Display Corp',
        lead_time_days: 2,
        availability_status: 'in_stock',
        restocked_at: t0,
        created_at: t0,
        updated_at: t2,
      },
      {
        id: 'prod-soundbar',
        account_id: DUMMY_ACCOUNT_ID,
        sku: 'SND-ATMOS-PRO',
        name: 'Dolby Atmos Soundbar Pro',
        category: 'Audio Systems',
        brand: 'LumenAudio',
        model: 'LA-900',
        specs: { channels: '5.1.2 Dolby Atmos', power: '480W' },
        keywords: ['soundbar', 'atmos', 'audio', 'speaker'],
        price_usd: 399,
        currency: 'INR',
        stock_qty: 6,
        reserved_qty: 1,
        available_qty: 5,
        supplier_name: 'SoundTech Supply',
        lead_time_days: 3,
        availability_status: 'in_stock',
        restocked_at: t2,
        created_at: t0,
        updated_at: t2,
      },
      {
        id: 'prod-crm-seat',
        account_id: DUMMY_ACCOUNT_ID,
        sku: 'SW-OMNI-SEAT',
        name: 'WACRM Omnichannel Enterprise Pack (15 Seats)',
        category: 'CRM Software',
        brand: 'WACRM',
        model: 'ENT-15',
        specs: { seats: '15', channels: 'WhatsApp + Instagram + Facebook' },
        keywords: ['15 seats', 'whatsapp', 'instagram', 'routing', 'enterprise'],
        price_usd: 2400,
        currency: 'INR',
        stock_qty: 50,
        reserved_qty: 0,
        available_qty: 50,
        supplier_name: 'Internal SaaS Licensing',
        lead_time_days: 0,
        availability_status: 'in_stock',
        restocked_at: t0,
        created_at: t0,
        updated_at: t3,
      },
    ],
    customer_requirements: [
      {
        id: 'req-tv-70',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-6',
        company_id: 'comp-2',
        conversation_id: 'conv-5',
        channel: 'whatsapp',
        product_id: 'prod-tv-70',
        product_category: 'Smart TVs',
        title: '70-inch QLED 4K Smart TV for Horizon Showroom',
        requested_specs: { size: '70-inch', resolution: '4K QLED' },
        quantity: 2,
        max_budget_usd: 1500,
        urgency: 'high',
        desired_by: nowIso(1000 * 60 * 60 * 24 * 7),
        expires_at: nowIso(1000 * 60 * 60 * 24 * 30),
        status: 'waiting_for_stock',
        reason_unavailable: 'Out of stock when customer inquired; customer declined 50-inch alternative and requested alert on 70-inch restock.',
        memory_source: 'customer_stated',
        confidence: 1,
        source_quote: 'Looking for a 70-inch QLED 4K Smart TV for our showroom — please let me know as soon as it is back in stock.',
        verified_by: DUMMY_USER_ID,
        verified_at: d22,
        assigned_to: DUMMY_USER_ID,
        audit_history: [
          {
            id: 'raud-1',
            action: 'created',
            actor_user_id: DUMMY_USER_ID,
            actor_name: 'Local User',
            previous_value: null,
            new_value: 'waiting_for_stock (70-inch QLED 4K Smart TV, Qty 2)',
            note: 'Captured directly from WhatsApp conversation conv-5',
            created_at: d22,
          },
        ],
        created_at: d22,
        updated_at: d22,
      },
      {
        id: 'req-audio-1',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-2',
        company_id: null,
        conversation_id: 'conv-2',
        channel: 'instagram',
        product_id: 'prod-soundbar',
        product_category: 'Audio Systems',
        title: 'Dolby Atmos Soundbar Pro under ₹420',
        requested_specs: { channels: '5.1.2 Dolby Atmos' },
        quantity: 1,
        max_budget_usd: 420,
        urgency: 'medium',
        desired_by: nowIso(1000 * 60 * 60 * 24 * 10),
        expires_at: nowIso(1000 * 60 * 60 * 24 * 25),
        status: 'matching_opportunity_found',
        reason_unavailable: 'Customer waited for price drop below ₹420.',
        memory_source: 'employee_verified',
        confidence: 0.96,
        source_quote: 'Let me know if the Dolby Atmos Soundbar drops under ₹420.',
        verified_by: DUMMY_USER_ID,
        verified_at: d4,
        assigned_to: DUMMY_USER_ID,
        audit_history: [
          {
            id: 'raud-2',
            action: 'verified',
            actor_user_id: DUMMY_USER_ID,
            actor_name: 'Local User',
            previous_value: 'waiting_for_price',
            new_value: 'matching_opportunity_found (₹399 price matches)',
            note: 'Verified price drop to ₹399 fits customer target.',
            created_at: d4,
          },
        ],
        created_at: d4,
        updated_at: d4,
      },
      {
        id: 'req-uncertain-1',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-1',
        company_id: 'comp-1',
        conversation_id: 'conv-1',
        channel: 'whatsapp',
        product_id: 'prod-crm-seat',
        product_category: 'CRM Software',
        title: '15-Seat WhatsApp + Instagram Enterprise Routing',
        requested_specs: { seats: '15', channels: 'WhatsApp + Instagram' },
        quantity: 1,
        max_budget_usd: 2500,
        urgency: 'high',
        desired_by: nowIso(1000 * 60 * 60 * 24 * 5),
        expires_at: nowIso(1000 * 60 * 60 * 24 * 20),
        status: 'pending_verification',
        reason_unavailable: 'AI extracted from message text; seat expansion timing requires employee confirmation.',
        memory_source: 'ai_extracted',
        confidence: 0.78,
        source_quote: 'Hi! Can you share pricing for WhatsApp + Instagram automation?',
        verified_by: null,
        verified_at: null,
        assigned_to: DUMMY_USER_ID,
        audit_history: [
          {
            id: 'raud-3',
            action: 'ai_detected',
            actor_user_id: null,
            actor_name: 'WACRM AI Extractor',
            previous_value: null,
            new_value: 'pending_verification (confidence 78%)',
            note: 'Requires employee verification before automated quote dispatch.',
            created_at: t3,
          },
        ],
        created_at: t3,
        updated_at: t3,
      },
    ],
    recovery_opportunities: [
      {
        id: 'rop-audio-1',
        account_id: DUMMY_ACCOUNT_ID,
        requirement_id: 'req-audio-1',
        contact_id: 'contact-2',
        company_id: null,
        conversation_id: 'conv-2',
        product_id: 'prod-soundbar',
        channel: 'instagram',
        match_type: 'exact_match',
        match_score: 98,
        match_reason: 'Exact requested SKU "Dolby Atmos Soundbar Pro" is in stock (5 available) at ₹399 (below ₹420 budget).',
        status: 'ready_to_contact',
        trigger_event: 'price_drop_below_budget',
        estimated_value_usd: 399,
        prepared_message: 'Hi Mateo, great news — Dolby Atmos Soundbar Pro is now ₹399 (under your ₹420 budget) with 5 units in stock. Want me to reserve one?',
        inventory_verified_at: d4,
        inventory_available_qty: 5,
        assigned_to: DUMMY_USER_ID,
        approved_by: null,
        approved_at: null,
        contacted_at: null,
        converted_deal_id: null,
        lost_reason: null,
        expires_at: nowIso(1000 * 60 * 60 * 24 * 12),
        idempotency_key: 'rec:req-audio-1:prod-soundbar:exact_match',
        created_at: d4,
        updated_at: d4,
      },
      {
        id: 'rop-tv-50',
        account_id: DUMMY_ACCOUNT_ID,
        requirement_id: 'req-tv-70',
        contact_id: 'contact-6',
        company_id: 'comp-2',
        conversation_id: 'conv-5',
        product_id: 'prod-tv-50',
        channel: 'whatsapp',
        match_type: 'alternative_match',
        match_score: 84,
        match_reason: '50-inch QLED 4K Smart TV is in stock (12 available) at ₹649 while 70-inch QLED awaits restock.',
        status: 'ready_to_contact',
        trigger_event: 'inventory_revalidation',
        estimated_value_usd: 649,
        prepared_message: 'Hi Marcus, while the 70-inch QLED awaits restock, we have 12 units of the 50-inch QLED 4K Smart TV in stock at ₹649.',
        inventory_verified_at: d10,
        inventory_available_qty: 12,
        assigned_to: DUMMY_USER_ID,
        approved_by: null,
        approved_at: null,
        contacted_at: null,
        converted_deal_id: null,
        lost_reason: null,
        expires_at: nowIso(1000 * 60 * 60 * 24 * 18),
        idempotency_key: 'rec:req-tv-70:prod-tv-50:alternative_match',
        created_at: d10,
        updated_at: d10,
      },
    ],
    after_sales_records: [
      {
        id: 'as-1',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-3',
        company_id: 'comp-3',
        product_id: 'prod-crm-seat',
        deal_id: 'deal-3',
        conversation_id: 'conv-3',
        record_type: 'complaint',
        title: 'Facebook catalog webhook delay on order sync',
        description: 'Customer reported intermittent 8-minute delay on Facebook catalog item sync after bulk update.',
        status: 'open',
        priority: 'urgent',
        purchase_value_usd: 4800,
        warranty_expires_at: nowIso(1000 * 60 * 60 * 24 * 320),
        next_service_at: nowIso(1000 * 60 * 60 * 4),
        assigned_to: DUMMY_USER_ID,
        csat_score: 3,
        resolution_notes: null,
        resolved_at: null,
        created_at: t2,
        updated_at: t3,
      },
      {
        id: 'as-2',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-6',
        company_id: 'comp-2',
        product_id: 'prod-tv-50',
        deal_id: null,
        conversation_id: 'conv-5',
        record_type: 'warranty',
        title: '50-inch QLED Lobby Display — 12M Commercial Warranty',
        description: 'Annual display calibration & commercial warranty expiring in 21 days; replacement/upgrade opportunity to 70-inch unit.',
        status: 'active',
        priority: 'medium',
        purchase_value_usd: 1298,
        warranty_expires_at: nowIso(1000 * 60 * 60 * 24 * 21),
        next_service_at: nowIso(1000 * 60 * 60 * 24 * 14),
        assigned_to: DUMMY_USER_ID,
        csat_score: 5,
        resolution_notes: null,
        resolved_at: null,
        created_at: d10,
        updated_at: d10,
      },
      {
        id: 'as-3',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-1',
        company_id: 'comp-1',
        product_id: 'prod-crm-seat',
        deal_id: 'deal-1',
        conversation_id: 'conv-1',
        record_type: 'installation',
        title: 'Nordic Retail 15-Seat Routing Onboarding & SLA Audit',
        description: 'Quarterly maintenance & WhatsApp + Instagram routing check completed with 99.9% delivery.',
        status: 'resolved',
        priority: 'low',
        purchase_value_usd: 18000,
        warranty_expires_at: nowIso(1000 * 60 * 60 * 24 * 245),
        next_service_at: nowIso(1000 * 60 * 60 * 24 * 45),
        assigned_to: DUMMY_USER_ID,
        csat_score: 5,
        resolution_notes: 'All 15 agent seats verified across WhatsApp and Instagram Direct.',
        resolved_at: d22,
        created_at: d22,
        updated_at: d22,
      },
      {
        id: 'as-4',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-5',
        company_id: 'comp-1',
        product_id: 'prod-crm-seat',
        deal_id: 'deal-4',
        conversation_id: 'conv-6',
        record_type: 'service_request',
        title: 'Instagram Direct SLA routing queue audit',
        description: 'Verify multi-agent handoff rules between WhatsApp and Instagram Direct.',
        status: 'in_progress',
        priority: 'high',
        purchase_value_usd: 3200,
        warranty_expires_at: nowIso(1000 * 60 * 60 * 24 * 180),
        next_service_at: nowIso(1000 * 60 * 60 * 24 * 3),
        assigned_to: DUMMY_USER_ID,
        csat_score: 4,
        resolution_notes: null,
        resolved_at: null,
        created_at: d10,
        updated_at: d10,
      },
      {
        id: 'as-5',
        account_id: DUMMY_ACCOUNT_ID,
        contact_id: 'contact-6',
        company_id: 'comp-2',
        product_id: 'prod-tv-70',
        deal_id: 'deal-5',
        conversation_id: 'conv-5',
        record_type: 'renewal_check',
        title: 'Horizon Labs commercial hardware renewal review',
        description: 'Showroom display contract renewal approaching within 35 days; pending 70-inch restock.',
        status: 'churn_risk',
        priority: 'high',
        purchase_value_usd: 9600,
        warranty_expires_at: nowIso(1000 * 60 * 60 * 24 * 18),
        next_service_at: nowIso(1000 * 60 * 60 * 24 * 5),
        assigned_to: DUMMY_USER_ID,
        csat_score: 4,
        resolution_notes: null,
        resolved_at: null,
        created_at: d22,
        updated_at: d22,
      },
    ],
  };

  return {
    tables,
    storage: {},
    widgetConfigs: {},
    seq: 100,
  };
}

const g = globalThis as unknown as {
  __wacrmDummyState?: DummyDbState;
  __wacrmDummyPersist?: () => void;
};

export function getDummyState(): DummyDbState {
  if (!g.__wacrmDummyState) {
    g.__wacrmDummyState = createSeedState();
  }
  return g.__wacrmDummyState;
}

export function resetDummyState(): void {
  g.__wacrmDummyState = createSeedState();
}

function nextId(prefix: string): string {
  const state = getDummyState();
  state.seq += 1;
  return `${prefix}-${state.seq}`;
}

function parseFilterValue(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function matchCondition(rowValue: unknown, expr: string): boolean {
  if (expr.startsWith('not.')) {
    return !matchCondition(rowValue, expr.slice(4));
  }
  if (expr.startsWith('eq.')) {
    const target = parseFilterValue(expr.slice(3));
    if (typeof rowValue === 'boolean') return String(rowValue) === target;
    return String(rowValue ?? '') === target;
  }
  if (expr.startsWith('neq.')) {
    const target = parseFilterValue(expr.slice(4));
    return String(rowValue ?? '') !== target;
  }
  if (expr.startsWith('gt.') || expr.startsWith('gte.') || expr.startsWith('lt.') || expr.startsWith('lte.')) {
    if (rowValue === null || rowValue === undefined) return false;
    const op = expr.slice(0, expr.indexOf('.'));
    const target = parseFilterValue(expr.slice(op.length + 1));
    const cmp =
      typeof rowValue === 'number' && target !== '' && !Number.isNaN(Number(target))
        ? rowValue - Number(target)
        : String(rowValue) < target
          ? -1
          : String(rowValue) > target
            ? 1
            : 0;
    if (op === 'gt') return cmp > 0;
    if (op === 'gte') return cmp >= 0;
    if (op === 'lt') return cmp < 0;
    return cmp <= 0;
  }
  if (expr === 'is.null') {
    return rowValue === null || rowValue === undefined;
  }
  if (expr.startsWith('in.(') && expr.endsWith(')')) {
    const inner = expr.slice(4, -1).trim();
    if (!inner) return false;
    const items = inner
      .split(',')
      .map((s) => s.trim().replace(/^"|"$/g, ''));
    return items.includes(String(rowValue ?? ''));
  }
  if (expr.startsWith('ilike.')) {
    const pattern = parseFilterValue(expr.slice(6)).replace(/\*/g, '').replace(/%/g, '').toLowerCase();
    return String(rowValue ?? '').toLowerCase().includes(pattern);
  }
  if (expr.startsWith('like.')) {
    const pattern = parseFilterValue(expr.slice(5)).replace(/\*/g, '').replace(/%/g, '');
    return String(rowValue ?? '').includes(pattern);
  }
  return true;
}

function splitTopLevelClauses(inner: string): string[] {
  const clauses: string[] = [];
  let depth = 0;
  let inQuotes = false;
  let start = 0;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '"' && inner[i - 1] !== '\\') {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const part = inner.slice(start, i).trim();
      if (part) clauses.push(part);
      start = i + 1;
    }
  }
  const tail = inner.slice(start).trim();
  if (tail) clauses.push(tail);
  return clauses;
}

function evaluateFilterExpr(row: Row, expr: string): boolean {
  const trimmed = expr.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('and(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(4, -1);
    return splitTopLevelClauses(inner).every((c) => evaluateFilterExpr(row, c));
  }
  if (trimmed.startsWith('or(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(3, -1);
    return splitTopLevelClauses(inner).some((c) => evaluateFilterExpr(row, c));
  }
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx === -1) return true;
  const col = trimmed.slice(0, dotIdx);
  const cond = trimmed.slice(dotIdx + 1);
  return matchCondition(row[col], cond);
}

function applySearchParamsFilters(rows: Row[], params: URLSearchParams): Row[] {
  const ignoredKeys = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);
  let filtered = rows;

  for (const [key, val] of params.entries()) {
    if (ignoredKeys.has(key)) continue;
    if ((key === 'or' || key === 'and') && val.startsWith('(') && val.endsWith(')')) {
      const clauses = splitTopLevelClauses(val.slice(1, -1));
      filtered = filtered.filter((row) =>
        key === 'or'
          ? clauses.some((clause) => evaluateFilterExpr(row, clause))
          : clauses.every((clause) => evaluateFilterExpr(row, clause)),
      );
      continue;
    }
    filtered = filtered.filter((row) => matchCondition(row[key], val));
  }

  return filtered;
}

function enrichContactWithTags(contact: Row, state: DummyDbState): Row {
  const clone: Row = { ...contact };
  const links = (state.tables.contact_tags ?? []).filter((ct) => ct.contact_id === clone.id);
  const resolved = links
    .map((l) => (state.tables.tags ?? []).find((t) => t.id === l.tag_id) ?? null)
    .filter(Boolean) as Row[];
  clone.tags = resolved;
  clone.contact_tags = links.map((l) => {
    const tagObj = (state.tables.tags ?? []).find((t) => t.id === l.tag_id) ?? null;
    return {
      ...l,
      tag: tagObj,
      tags: tagObj,
    };
  });
  return clone;
}

function enrichRow(table: string, row: Row, selectExpr: string, state: DummyDbState): Row {
  const clone: Row = { ...row };
  const needsContact =
    selectExpr.includes('contact') ||
    table === 'conversations' ||
    table === 'lead_signals' ||
    table === 'deals';
  if (needsContact && clone.contact_id && !clone.contact) {
    const c = (state.tables.contacts ?? []).find((x) => x.id === clone.contact_id);
    if (c) {
      clone.contact =
        selectExpr.includes('contact_tags') || selectExpr.includes('tags')
          ? enrichContactWithTags(c, state)
          : { ...c };
    }
  }
  const needsConversation = selectExpr.includes('conversation') || table === 'lead_signals';
  if (needsConversation && clone.conversation_id) {
    const conv = (state.tables.conversations ?? []).find((x) => x.id === clone.conversation_id);
    if (conv) {
      const convContact = conv.contact_id
        ? (state.tables.contacts ?? []).find((x) => x.id === conv.contact_id)
        : null;
      const enrichedConv = {
        ...conv,
        contacts: convContact ? { ...convContact } : null,
      };
      if (!clone.conversation) clone.conversation = { ...conv };
      if (selectExpr.includes('conversations') && !clone.conversations) {
        clone.conversations = enrichedConv;
      }
    }
  }
  if (table === 'automation_logs' && selectExpr.includes('automation') && clone.automation_id && !clone.automation) {
    const automation = (state.tables.automations ?? []).find((a) => a.id === clone.automation_id);
    if (automation) clone.automation = { ...automation };
  }
  if (table === 'deals') {
    if (selectExpr.includes('stage') && clone.stage_id && !clone.stage) {
      const stage = (state.tables.pipeline_stages ?? []).find((s) => s.id === clone.stage_id);
      if (stage) clone.stage = { ...stage };
    }
    if (selectExpr.includes('assignee') && clone.assigned_to && !clone.assignee) {
      const assignee = (state.tables.profiles ?? []).find(
        (p) => p.user_id === clone.assigned_to || p.id === clone.assigned_to,
      );
      if (assignee) clone.assignee = { ...assignee };
    }
  }
  if (table === 'leads') {
    if (selectExpr.includes('contact') && clone.contact_id && !clone.contact) {
      const c = (state.tables.contacts ?? []).find((x) => x.id === clone.contact_id);
      if (c) clone.contact = { ...c };
    }
    if (selectExpr.includes('assignee') && clone.assigned_to && !clone.assignee) {
      const m = (state.tables.account_members ?? []).find((x) => x.user_id === clone.assigned_to);
      if (m) clone.assignee = { ...m };
    }
  }
  if (table === 'tasks') {
    if (selectExpr.includes('contact') && clone.contact_id && !clone.contact) {
      const c = (state.tables.contacts ?? []).find((x) => x.id === clone.contact_id);
      if (c) clone.contact = { ...c };
    }
    if (selectExpr.includes('lead') && clone.lead_id && !clone.lead) {
      const l = (state.tables.leads ?? []).find((x) => x.id === clone.lead_id);
      if (l) clone.lead = { ...l };
    }
  }
  if (table === 'contact_tags' && selectExpr.includes('tags') && clone.tag_id) {
    const tagObj = (state.tables.tags ?? []).find((t) => t.id === clone.tag_id) ?? null;
    clone.tags = tagObj;
    clone.tag = tagObj;
  }
  if (table === 'pipelines' && selectExpr.includes('pipeline_stages')) {
    clone.pipeline_stages = (state.tables.pipeline_stages ?? [])
      .filter((s) => s.pipeline_id === clone.id)
      .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
  }
  if (table === 'contacts' && (selectExpr.includes('tags') || selectExpr.includes('contact_tags'))) {
    return enrichContactWithTags(clone, state);
  }
  if (table === 'customer_requirements' || table === 'recovery_opportunities' || table === 'after_sales_records') {
    if (clone.contact_id && !clone.contact) {
      const c = (state.tables.contacts ?? []).find((x) => x.id === clone.contact_id);
      if (c) clone.contact = { ...c };
    }
    if (clone.company_id && !clone.company) {
      const comp = (state.tables.companies ?? []).find((x) => x.id === clone.company_id);
      if (comp) clone.company = { ...comp };
    }
    if (clone.product_id && !clone.product) {
      const prod = (state.tables.products ?? []).find((x) => x.id === clone.product_id);
      if (prod) clone.product = { ...prod };
    }
    if (table === 'recovery_opportunities' && clone.requirement_id && !clone.requirement) {
      const req = (state.tables.customer_requirements ?? []).find((x) => x.id === clone.requirement_id);
      if (req) clone.requirement = { ...req };
    }
  }
  return clone;
}

function computeDashboardOverview(state: DummyDbState, rawDays = 7) {
  const days = rawDays === 1 || rawDays === 7 || rawDays === 15 || rawDays === 30 ? rawDays : 7;
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const cutoffMs = nowMs - days * 86_400_000;
  const prevStartMs = nowMs - days * 2 * 86_400_000;

  const parseIsoMs = (iso: unknown): number => {
    if (typeof iso !== 'string' || !iso) return NaN;
    return Date.parse(iso);
  };
  const inRange = (iso: unknown): boolean => {
    const ms = parseIsoMs(iso);
    return Number.isFinite(ms) && ms >= cutoffMs;
  };
  const inPrevRange = (iso: unknown): boolean => {
    const ms = parseIsoMs(iso);
    return Number.isFinite(ms) && ms >= prevStartMs && ms < cutoffMs;
  };

  const allConversations = state.tables.conversations ?? [];
  const allDeals = state.tables.deals ?? [];
  const stages = state.tables.pipeline_stages ?? [];
  const pipelines = state.tables.pipelines ?? [];
  const allBroadcasts = state.tables.broadcasts ?? [];
  const allMessages = state.tables.messages ?? [];
  const contacts = state.tables.contacts ?? [];
  const templates = state.tables.message_templates ?? [];
  const members = state.tables.account_members ?? [];
  const allAutomationLogs = state.tables.automation_logs ?? [];

  const conversations = allConversations.filter((c) =>
    inRange(c.last_message_at || c.updated_at || c.created_at),
  );
  const prevConversations = allConversations.filter((c) =>
    inPrevRange(c.last_message_at || c.updated_at || c.created_at),
  );
  const deals = allDeals.filter((d) => inRange(d.updated_at || d.created_at));
  const prevDeals = allDeals.filter((d) => inPrevRange(d.updated_at || d.created_at));
  const broadcasts = [...allBroadcasts]
    .filter((b) => inRange(b.sent_at || b.created_at))
    .sort((a, b) =>
      String(b.sent_at ?? b.created_at ?? '').localeCompare(String(a.sent_at ?? a.created_at ?? '')),
    );
  const prevBroadcasts = allBroadcasts.filter((b) => inPrevRange(b.sent_at || b.created_at));
  const messages = allMessages.filter((m) => inRange(m.created_at));
  const automationLogs = allAutomationLogs.filter((l) => inRange(l.created_at));

  const waitingConvs = conversations.filter(
    (c) => (c.status === 'open' || c.status === 'pending') && Number(c.unread_count ?? 0) > 0,
  );
  const openConvs = conversations.filter((c) => c.status === 'open');
  const unassignedCount = openConvs.filter((c) => !c.assigned_agent_id).length;
  const wonDeals = deals.filter((d) => d.status === 'won');
  const wonValue = wonDeals.reduce((sum, d) => sum + Number(d.value ?? 0), 0);
  const medianHumanMinutes =
    days === 1 ? 4 : days === 7 ? 6 : days === 15 ? 8 : 9;

  const bucketCount = days === 1 ? 24 : days;
  const bucketMs = days === 1 ? 3600_000 : 86_400_000;
  const series = Array.from({ length: bucketCount }).map((_, i) => {
    const start = cutoffMs + i * bucketMs;
    const end = start + bucketMs;
    const d = new Date(start);
    const label = days === 1 ? d.toISOString().slice(0, 13) + ':00:00Z' : d.toISOString().slice(0, 10);
    const inBucket = (iso: unknown) => {
      const ms = parseIsoMs(iso);
      return Number.isFinite(ms) && ms >= start && ms < end;
    };
    const bucketMsgs = messages.filter((m) => inBucket(m.created_at));
    const bucketConvs = conversations.filter((c) =>
      inBucket(c.last_message_at || c.updated_at || c.created_at),
    );
    const bucketDealsWon = wonDeals.filter((dl) => inBucket(dl.won_at || dl.updated_at || dl.created_at));
    return {
      t: label,
      incoming: bucketMsgs.filter((m) => m.sender_type === 'customer').length,
      outgoing: bucketMsgs.filter((m) => m.sender_type !== 'customer').length,
      newConversations: bucketConvs.length,
      resolved: bucketConvs.filter((c) => c.status === 'closed').length,
      dealsWon: bucketDealsWon.length,
    };
  });

  const hourly = Array(24)
    .fill(0)
    .map((_, hour) =>
      messages.filter((m) => {
        const ms = parseIsoMs(m.created_at);
        return Number.isFinite(ms) && new Date(ms).getUTCHours() === hour;
      }).length,
    );

  return {
    generatedAt: now,
    timeZone: 'UTC',
    days,
    unit: days === 1 ? 'hour' : 'day',
    periodStart: new Date(cutoffMs).toISOString(),
    previousStart: new Date(prevStartMs).toISOString(),
    previousEnd: new Date(cutoffMs).toISOString(),
    replyTargetMinutes: 15,
    attention: {
      waiting: waitingConvs.length,
      oldestWaitingSince: waitingConvs[0]?.last_inbound_at ?? null,
      waitingOverTarget: waitingConvs.length > 0 ? 1 : 0,
      unassigned: unassignedCount,
      windowsClosing: 0,
      failed: 0,
      failedMessages: [],
      queue: waitingConvs.slice(0, 5).map((c) => {
        const contact = contacts.find((x) => x.id === c.contact_id);
        const waitingSince = String(c.last_inbound_at ?? c.last_message_at ?? now);
        const windowClosesAt = new Date(new Date(waitingSince).getTime() + 24 * 3600_000).toISOString();
        return {
          conversationId: c.id,
          contactId: c.contact_id,
          contactName: contact?.name ?? 'Contact',
          contactPhone: contact?.phone ?? '',
          avatarUrl: contact?.avatar_url ?? null,
          preview: c.last_message_text ? String(c.last_message_text) : null,
          waitingSince,
          windowClosesAt,
          assignedAgentId: c.assigned_agent_id ?? null,
          handedOff: Boolean(c.ai_handoff_summary),
          channel: c.channel ?? 'whatsapp',
        };
      }),
    },
    replies: {
      medianHuman: medianHumanMinutes,
      medianHumanPrevious: medianHumanMinutes + 3,
      team: [
        {
          userId: DUMMY_USER_ID,
          name: 'Local User',
          avatarUrl: null,
          role: 'owner',
          presence: 'online',
          lastSeenAt: now,
          open: openConvs.length,
          replies: messages.filter((m) => m.sender_type === 'agent').length,
          medianMinutes: medianHumanMinutes,
        },
      ],
      ai: {
        replies: messages.filter((m) => m.ai_generated).length,
        medianMinutes: 1,
      },
    },
    volume: {
      series,
      hourly,
    },
    kpis: {
      newConversations: conversations.length,
      newConversationsPrevious: prevConversations.length,
      resolved: conversations.filter((c) => c.status === 'closed').length,
      resolvedPrevious: prevConversations.filter((c) => c.status === 'closed').length,
      dealsWon: wonDeals.length,
      dealsWonPrevious: prevDeals.filter((d) => d.status === 'won').length,
      dealsWonValue: wonValue,
      broadcastDelivered: broadcasts.reduce((s, b) => s + Number(b.delivered_count ?? 0), 0),
      broadcastRead: broadcasts.reduce((s, b) => s + Number(b.read_count ?? 0), 0),
      broadcastDeliveredPrevious: prevBroadcasts.reduce((s, b) => s + Number(b.delivered_count ?? 0), 0),
      broadcastReadPrevious: prevBroadcasts.reduce((s, b) => s + Number(b.read_count ?? 0), 0),
    },
    pipeline: {
      pipelines: pipelines.map((p) => ({ id: p.id, name: p.name })),
      stages: stages.map((s) => {
        const stageDeals = deals.filter((d) => d.stage_id === s.id);
        return {
          id: s.id,
          pipelineId: s.pipeline_id,
          name: s.name,
          color: s.color,
          dealCount: stageDeals.length,
          totalValue: stageDeals.reduce((sum, d) => sum + Number(d.value ?? 0), 0),
        };
      }),
      stats: pipelines.map((p) => ({
        pipelineId: p.id,
        won: deals.filter((d) => d.pipeline_id === p.id && d.status === 'won').length,
        lost: deals.filter((d) => d.pipeline_id === p.id && d.status === 'lost').length,
        avgDaysToWin: 4,
        idleDeals: 0,
      })),
    },
    campaigns: {
      latestBroadcast: broadcasts[0]
        ? {
            id: broadcasts[0].id,
            name: broadcasts[0].name,
            status: broadcasts[0].status,
            at: broadcasts[0].sent_at ?? broadcasts[0].created_at,
            recipients: broadcasts[0].total_recipients ?? 0,
            delivered: broadcasts[0].delivered_count ?? 0,
            read: broadcasts[0].read_count ?? 0,
            replied: broadcasts[0].replied_count ?? 0,
            failed: broadcasts[0].failed_count ?? 0,
          }
        : null,
      automationRuns: automationLogs.length,
      automationFailed: automationLogs.filter((l) => l.status === 'failed').length,
      flowFailed: 0,
      topFailingFlow: null,
      templatesApproved: templates.filter((t) => t.status === 'APPROVED').length,
      templatesRejected: templates.filter((t) => t.status === 'REJECTED').length,
    },
    setup: {
      whatsappConnected: true,
      hasContacts: contacts.length > 0,
      hasApprovedTemplate: templates.length > 0,
      memberCount: Math.max(1, members.length),
      hasConversations: allConversations.length > 0,
    },
  };
}

function syncBroadcastCounts(state: DummyDbState, broadcastIds: Iterable<string>) {
  const broadcasts = state.tables.broadcasts ?? [];
  const recipients = state.tables.broadcast_recipients ?? [];
  const seen = new Set<string>();
  for (const bid of broadcastIds) {
    if (!bid || seen.has(bid)) continue;
    seen.add(bid);
    const b = broadcasts.find((row) => row.id === bid);
    if (!b) continue;
    const rows = recipients.filter((r) => r.broadcast_id === bid);
    const sent = rows.filter((r) => r.status === 'sent' || r.status === 'delivered' || r.status === 'read').length;
    const delivered = rows.filter((r) => r.status === 'delivered' || r.status === 'read').length;
    const read = rows.filter((r) => r.status === 'read').length;
    const failed = rows.filter((r) => r.status === 'failed').length;
    const replied = rows.filter((r) => r.status === 'replied').length;
    b.total_recipients = rows.length || Number(b.total_recipients ?? 0);
    b.sent_count = sent;
    b.delivered_count = delivered;
    b.read_count = read;
    b.failed_count = failed;
    b.replied_count = replied;
  }
}

export interface DummyRequestPayload {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

export function handleDummySupabaseRequest(req: DummyRequestPayload): {
  status: number;
  headers: Record<string, string>;
  body: unknown;
} {
  const state = getDummyState();
  const parsedUrl = new URL(req.url, 'https://dummy.supabase.co');
  const pathname = parsedUrl.pathname;
  const method = (req.method || 'GET').toUpperCase();
  const headersLower: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers ?? {})) {
    headersLower[k.toLowerCase()] = String(v);
  }
  const accept = headersLower['accept'] || '';
  const prefer = headersLower['prefer'] || '';
  const wantsObject = accept.includes('vnd.pgrst.object+json');
  const wantsCount = prefer.includes('count=exact');

  let parsedBody: unknown = req.body;
  if (typeof parsedBody === 'string' && parsedBody.trim()) {
    try {
      parsedBody = JSON.parse(parsedBody) as unknown;
    } catch {
      // keep raw string
    }
  }

  // Auth endpoints
  if (pathname.includes('/auth/v1/')) {
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: {
        user: { id: DUMMY_USER_ID, email: 'local@localhost', role: 'authenticated' },
        session: {
          access_token: 'dummy-access-token',
          user: { id: DUMMY_USER_ID, email: 'local@localhost' },
        },
      },
    };
  }

  // Storage endpoints
  if (pathname.includes('/storage/v1/')) {
    const objectMatch = pathname.match(/\/storage\/v1\/object\/(?:public\/)?([^/]+)\/(.+)$/);
    if (objectMatch && method === 'POST') {
      const key = `${objectMatch[1]}/${objectMatch[2]}`;
      state.storage[key] = {
        contentType: headersLower['content-type'] || 'application/octet-stream',
        dataUrl: typeof req.body === 'string' ? req.body : '',
      };
      return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: { Key: key, Id: key, id: key, name: objectMatch[2], path: objectMatch[2] },
      };
    }
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { Key: '', Id: '', id: '', name: '', path: '' },
    };
  }

  // RPC endpoints
  if (pathname.includes('/rest/v1/rpc/')) {
    const rpcName = pathname.split('/rest/v1/rpc/')[1]?.split('?')[0] ?? '';
    const rpcObj = (parsedBody && typeof parsedBody === 'object' ? parsedBody : {}) as Record<
      string,
      unknown
    >;
    let rpcResult: unknown = null;
    if (rpcName === 'dashboard_overview') {
      rpcResult = computeDashboardOverview(state, Number(rpcObj.p_days ?? 7));
    } else if (rpcName === 'touch_presence') {
      rpcResult = null;
    } else if (rpcName === 'claim_ai_reply_slot') {
      const convId = rpcObj.conversation_id;
      const maxReplies = Number(rpcObj.max_replies ?? 5);
      const conv = (state.tables.conversations ?? []).find((c) => c.id === convId);
      if (conv && Number(conv.ai_reply_count ?? 0) < maxReplies) {
        conv.ai_reply_count = Number(conv.ai_reply_count ?? 0) + 1;
        rpcResult = true;
      } else {
        rpcResult = false;
      }
    } else if (rpcName === 'filter_contacts_by_tags') {
      const tagIds = Array.isArray(rpcObj.p_tag_ids)
        ? rpcObj.p_tag_ids.map((id) => String(id))
        : [];
      const rawSearch = typeof rpcObj.p_search === 'string' ? rpcObj.p_search : '';
      const searchClean = rawSearch.replace(/[%*]/g, '').trim().toLowerCase();
      const limit = Number.isFinite(Number(rpcObj.p_limit)) ? Number(rpcObj.p_limit) : 25;
      const offset = Number.isFinite(Number(rpcObj.p_offset)) ? Number(rpcObj.p_offset) : 0;

      const contactTags = state.tables.contact_tags ?? [];
      const matchingContactIds = new Set(
        contactTags
          .filter((ct) => tagIds.length === 0 || tagIds.includes(String(ct.tag_id)))
          .map((ct) => String(ct.contact_id)),
      );

      let filtered = (state.tables.contacts ?? []).filter((c) => {
        if (tagIds.length > 0 && !matchingContactIds.has(String(c.id))) return false;
        if (searchClean) {
          const haystack = `${c.name ?? ''} ${c.phone ?? ''} ${c.email ?? ''}`.toLowerCase();
          if (!haystack.includes(searchClean)) return false;
        }
        return true;
      });

      filtered = [...filtered].sort((a, b) =>
        String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
      );
      const totalCount = filtered.length;
      const sliced = filtered.slice(Math.max(0, offset), Math.max(0, offset) + Math.max(1, limit));
      rpcResult = sliced.map((c) => ({
        contact: c,
        total_count: totalCount,
      }));
    } else if (rpcName === 'get_account_members') {
      rpcResult = state.tables.account_members ?? [];
    } else if (rpcName === 'replace_flow_graph') {
      const flowId = String(rpcObj.p_flow_id ?? '');
      const flowPatch =
        rpcObj.p_flow && typeof rpcObj.p_flow === 'object' ? (rpcObj.p_flow as Row) : {};
      const nodesInput = Array.isArray(rpcObj.p_nodes) ? rpcObj.p_nodes : [];
      const now = nowIso();
      if (!state.tables.flows) state.tables.flows = [];
      if (!state.tables.flow_nodes) state.tables.flow_nodes = [];

      const flowRow = state.tables.flows.find((f) => f.id === flowId);
      if (flowRow) {
        Object.assign(flowRow, flowPatch, { updated_at: now });
      }
      state.tables.flow_nodes = state.tables.flow_nodes.filter((n) => n.flow_id !== flowId);
      for (const rawNode of nodesInput) {
        if (!rawNode || typeof rawNode !== 'object') continue;
        const n = rawNode as Row;
        state.tables.flow_nodes.push({
          id: nextId('fnod'),
          flow_id: flowId,
          node_key: n.node_key,
          node_type: n.node_type,
          config: n.config ?? {},
          position_x: Number(n.position_x ?? 0),
          position_y: Number(n.position_y ?? 0),
          created_at: now,
          updated_at: now,
        });
      }
      rpcResult = null;
    } else if (rpcName === 'acquire_broadcast_delivery_lease') {
      const broadcastId = String(rpcObj.p_broadcast_id ?? '');
      const b = (state.tables.broadcasts ?? []).find((row) => row.id === broadcastId);
      if (b) {
        const lease = new Date(Date.now() + 60_000).toISOString();
        b.delivery_lease_until = lease;
        b.updated_at = nowIso();
        rpcResult = lease;
      } else {
        rpcResult = null;
      }
    } else if (rpcName === 'renew_broadcast_delivery_lease') {
      const broadcastId = String(rpcObj.p_broadcast_id ?? '');
      const held = String(rpcObj.p_held ?? '');
      const b = (state.tables.broadcasts ?? []).find((row) => row.id === broadcastId);
      if (b && (!b.delivery_lease_until || String(b.delivery_lease_until) === held)) {
        const lease = new Date(Date.now() + 60_000).toISOString();
        b.delivery_lease_until = lease;
        b.updated_at = nowIso();
        rpcResult = lease;
      } else {
        rpcResult = null;
      }
    } else if (rpcName === 'broadcast_delivery_in_flight') {
      const broadcastId = String(rpcObj.p_broadcast_id ?? '');
      const b = (state.tables.broadcasts ?? []).find((row) => row.id === broadcastId);
      rpcResult = Boolean(
        b && b.delivery_lease_until && String(b.delivery_lease_until) > nowIso(),
      );
    } else if (rpcName === 'create_broadcast_with_recipients') {
      const now = nowIso();
      if (!state.tables.broadcasts) state.tables.broadcasts = [];
      if (!state.tables.broadcast_recipients) state.tables.broadcast_recipients = [];
      const broadcastId = nextId('bcas');
      const contactIds = Array.isArray(rpcObj.p_contact_ids)
        ? rpcObj.p_contact_ids.map((c) => String(c))
        : [];
      const templateParams = Array.isArray(rpcObj.p_template_params)
        ? rpcObj.p_template_params
        : [];
      state.tables.broadcasts.push({
        id: broadcastId,
        account_id: rpcObj.p_account_id ?? DUMMY_ACCOUNT_ID,
        user_id: rpcObj.p_user_id ?? DUMMY_USER_ID,
        name: rpcObj.p_name ?? 'Broadcast',
        template_name: rpcObj.p_template_name ?? '',
        template_language: rpcObj.p_template_language ?? 'en',
        total_recipients: Number(rpcObj.p_total_recipients ?? contactIds.length),
        status: 'sending',
        sent_count: 0,
        delivered_count: 0,
        read_count: 0,
        replied_count: 0,
        failed_count: 0,
        created_at: now,
        updated_at: now,
      });
      const out: Array<{ broadcast_id: string; recipient_id: string; contact_id: string }> = [];
      for (let i = 0; i < contactIds.length; i++) {
        const contactId = contactIds[i];
        const recipientId = nextId('brec');
        state.tables.broadcast_recipients.push({
          id: recipientId,
          broadcast_id: broadcastId,
          contact_id: contactId,
          status: 'pending',
          template_params: templateParams[i] ?? [],
          created_at: now,
          updated_at: now,
        });
        out.push({
          broadcast_id: broadcastId,
          recipient_id: recipientId,
          contact_id: contactId,
        });
      }
      rpcResult = out;
    } else if (rpcName === 'increment_automation_execution_count') {
      const autoId = String(rpcObj.p_automation_id ?? '');
      const a = (state.tables.automations ?? []).find((row) => row.id === autoId);
      if (a) {
        a.run_count = Number(a.run_count ?? 0) + 1;
        a.execution_count = Number(a.execution_count ?? 0) + 1;
        a.updated_at = nowIso();
      }
      rpcResult = null;
    } else if (rpcName === 'increment_flow_execution_count') {
      const flowId = String(rpcObj.p_flow_id ?? '');
      const f = (state.tables.flows ?? []).find((row) => row.id === flowId);
      if (f) {
        f.execution_count = Number(f.execution_count ?? 0) + 1;
        f.updated_at = nowIso();
      }
      rpcResult = null;
    } else if (rpcName === 'list_timed_out_flow_runs') {
      const pLimit = Number(rpcObj.p_limit ?? 100);
      const flows = state.tables.flows ?? [];
      const waitingStatuses = new Set(['waiting_input', 'waiting_reply', 'active']);
      const rows = (state.tables.flow_runs ?? [])
        .filter((r) => waitingStatuses.has(String(r.status ?? '')))
        .slice(0, pLimit)
        .map((r) => {
          const parentFlow = flows.find((f) => f.id === r.flow_id);
          return {
            id: r.id,
            last_advanced_at: r.last_advanced_at ?? r.updated_at ?? r.created_at,
            fallback_policy: parentFlow?.fallback_policy ?? null,
          };
        });
      rpcResult = rows;
    } else if (rpcName === 'match_ai_knowledge_fts' || rpcName === 'match_ai_knowledge_semantic') {
      const acctId = String(rpcObj.p_account_id ?? DUMMY_ACCOUNT_ID);
      const matchCount = Number(rpcObj.p_match_count ?? 5);
      const q = String(rpcObj.p_query ?? '').toLowerCase();
      const chunks = (state.tables.ai_knowledge_chunks ?? state.tables.ai_knowledge ?? []).filter(
        (c) => String(c.account_id ?? acctId) === acctId,
      );
      const matched = q
        ? chunks.filter((c) => String(c.content ?? '').toLowerCase().includes(q))
        : chunks;
      rpcResult = (matched.length > 0 ? matched : chunks)
        .slice(0, matchCount)
        .map((c) => ({ id: c.id, content: String(c.content ?? '') }));
    } else if (rpcName === 'record_webhook_failure') {
      const endpointId = String(rpcObj.endpoint_id ?? '');
      const maxFailures = Number(rpcObj.max_failures ?? 10);
      const ep = (state.tables.webhook_endpoints ?? []).find((w) => w.id === endpointId);
      if (ep) {
        const nextFails = Number(ep.consecutive_failures ?? 0) + 1;
        ep.consecutive_failures = nextFails;
        if (nextFails >= maxFailures) {
          ep.is_active = false;
          ep.disabled_at = nowIso();
        }
      }
      rpcResult = null;
    }
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: rpcResult,
    };
  }

  // Table REST endpoints
  const restIdx = pathname.indexOf('/rest/v1/');
  const tableName = restIdx !== -1 ? pathname.slice(restIdx + '/rest/v1/'.length).split('/')[0] : '';
  if (!tableName) {
    return { status: 200, headers: { 'content-type': 'application/json' }, body: [] };
  }

  if (!state.tables[tableName]) {
    state.tables[tableName] = [];
  }
  const tableRows = state.tables[tableName];
  const selectExpr = parsedUrl.searchParams.get('select') ?? '*';

  if (method === 'GET' || method === 'HEAD') {
    let result = applySearchParamsFilters(tableRows, parsedUrl.searchParams);

    const orderParam = parsedUrl.searchParams.get('order');
    if (orderParam) {
      const orderSpecs = orderParam
        .split(',')
        .map((part) => {
          const [col, dir] = part.trim().split('.');
          return { col, desc: dir?.startsWith('desc') ?? false };
        })
        .filter((s) => Boolean(s.col));
      if (orderSpecs.length > 0) {
        result = [...result].sort((a, b) => {
          for (const spec of orderSpecs) {
            const av = a[spec.col] ?? '';
            const bv = b[spec.col] ?? '';
            if (av === bv) continue;
            return spec.desc ? (av < bv ? 1 : -1) : (av > bv ? 1 : -1);
          }
          return 0;
        });
      }
    }

    const totalCount = result.length;
    const offsetParam = Number(parsedUrl.searchParams.get('offset') ?? '0');
    const limitParam = parsedUrl.searchParams.get('limit');
    const rangeHeader = headersLower['range'];
    if (offsetParam > 0 || limitParam !== null) {
      if (offsetParam > 0) result = result.slice(offsetParam);
      if (limitParam !== null && Number.isFinite(Number(limitParam))) {
        result = result.slice(0, Number(limitParam));
      }
    } else if (rangeHeader) {
      const m = rangeHeader.match(/^(\d+)-(\d+)$/);
      if (m) {
        const start = Number(m[1]);
        const end = Number(m[2]);
        if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
          result = result.slice(start, end + 1);
        }
      }
    }

    const enriched = result.map((r) => enrichRow(tableName, r, selectExpr, state));
    const responseHeaders: Record<string, string> = { 'content-type': 'application/json' };
    if (wantsCount || rangeHeader) {
      responseHeaders['content-range'] =
        totalCount === 0 ? '*/0' : `0-${Math.max(0, enriched.length - 1)}/${totalCount}`;
    }

    if (method === 'HEAD') {
      return { status: 200, headers: responseHeaders, body: null };
    }
    return {
      status: 200,
      headers: responseHeaders,
      body: wantsObject ? (enriched[0] ?? null) : enriched,
    };
  }

  if (method === 'POST') {
    const incomingRaw = Array.isArray(parsedBody) ? parsedBody : parsedBody ? [parsedBody] : [];
    const incoming = incomingRaw.filter((x): x is Row => Boolean(x && typeof x === 'object'));
    const onConflict = parsedUrl.searchParams.get('on_conflict');
    const isUpsert = prefer.includes('resolution=merge-duplicates') || Boolean(onConflict);
    const conflictCols = onConflict ? onConflict.split(',').map((c) => c.trim()) : ['id'];

    const saved: Row[] = [];
    const affectedBroadcastIds = new Set<string>();
    for (const item of incoming) {
      const now = nowIso();
      if (isUpsert) {
        const existingIdx = tableRows.findIndex((row) =>
          conflictCols.every((col) => item[col] !== undefined && row[col] === item[col]),
        );
        if (existingIdx !== -1) {
          const updated: Row = { ...tableRows[existingIdx], ...item, updated_at: now };
          tableRows[existingIdx] = updated;
          if (tableName === 'broadcast_recipients' && updated.broadcast_id) {
            affectedBroadcastIds.add(String(updated.broadcast_id));
          }
          saved.push(enrichRow(tableName, updated, selectExpr, state));
          continue;
        }
      }
      const normalizedItem = { ...item };
      if (tableName === 'contact_notes') {
        if (normalizedItem.note_text && !normalizedItem.content) {
          normalizedItem.content = normalizedItem.note_text;
        } else if (normalizedItem.content && !normalizedItem.note_text) {
          normalizedItem.note_text = normalizedItem.content;
        }
      }
      if (tableName === 'contact_custom_values') {
        if (normalizedItem.custom_field_id && !normalizedItem.field_id) {
          normalizedItem.field_id = normalizedItem.custom_field_id;
        } else if (normalizedItem.field_id && !normalizedItem.custom_field_id) {
          normalizedItem.custom_field_id = normalizedItem.field_id;
        }
      }
      if (tableName === 'flows') {
        if (normalizedItem.execution_count === undefined) normalizedItem.execution_count = 0;
        if (normalizedItem.entry_node_id === undefined) normalizedItem.entry_node_id = null;
      }
      if (tableName === 'notifications') {
        if (normalizedItem.read_at !== undefined && normalizedItem.read === undefined) {
          normalizedItem.read = Boolean(normalizedItem.read_at);
        } else if (normalizedItem.read !== undefined && normalizedItem.read_at === undefined) {
          normalizedItem.read_at = normalizedItem.read ? now : null;
        } else if (normalizedItem.read === undefined && normalizedItem.read_at === undefined) {
          normalizedItem.read = false;
          normalizedItem.read_at = null;
        }
      }
      const inserted: Row = {
        id: (typeof normalizedItem.id === 'string' && normalizedItem.id) || nextId(tableName.slice(0, 4)),
        created_at: normalizedItem.created_at || now,
        updated_at: normalizedItem.updated_at || now,
        ...normalizedItem,
      };
      tableRows.push(inserted);
      if (tableName === 'broadcast_recipients' && inserted.broadcast_id) {
        affectedBroadcastIds.add(String(inserted.broadcast_id));
      }
      saved.push(enrichRow(tableName, inserted, selectExpr, state));
    }

    if (tableName === 'broadcast_recipients' && affectedBroadcastIds.size > 0) {
      syncBroadcastCounts(state, affectedBroadcastIds);
    }

    g.__wacrmDummyPersist?.();

    return {
      status: 201,
      headers: { 'content-type': 'application/json' },
      body: wantsObject ? (saved[0] ?? null) : saved,
    };
  }

  if (method === 'PATCH') {
    const matched = applySearchParamsFilters(tableRows, parsedUrl.searchParams);
    const matchedSet = new Set(matched);
    const updatedRows: Row[] = [];
    const now = nowIso();
    const patchObj = (parsedBody && typeof parsedBody === 'object' ? parsedBody : {}) as Row;
    const syncedPatch: Row = { ...patchObj };
    if (tableName === 'notifications') {
      if ('read_at' in syncedPatch && !('read' in syncedPatch)) {
        syncedPatch.read = Boolean(syncedPatch.read_at);
      } else if ('read' in syncedPatch && !('read_at' in syncedPatch)) {
        syncedPatch.read_at = syncedPatch.read ? now : null;
      }
    }
    const affectedBroadcastIds = new Set<string>();
    for (let i = 0; i < tableRows.length; i++) {
      if (matchedSet.has(tableRows[i])) {
        tableRows[i] = { ...tableRows[i], ...syncedPatch, updated_at: now };
        if (tableName === 'broadcast_recipients' && tableRows[i].broadcast_id) {
          affectedBroadcastIds.add(String(tableRows[i].broadcast_id));
        }
        updatedRows.push(enrichRow(tableName, tableRows[i], selectExpr, state));
      }
    }
    if (tableName === 'broadcast_recipients' && affectedBroadcastIds.size > 0) {
      syncBroadcastCounts(state, affectedBroadcastIds);
    }
    g.__wacrmDummyPersist?.();
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: wantsObject ? (updatedRows[0] ?? null) : updatedRows,
    };
  }

  if (method === 'DELETE') {
    const matched = applySearchParamsFilters(tableRows, parsedUrl.searchParams);
    const matchedSet = new Set(matched);
    state.tables[tableName] = tableRows.filter((row) => !matchedSet.has(row));
    if (tableName === 'broadcast_recipients') {
      syncBroadcastCounts(
        state,
        matched.map((r) => String(r.broadcast_id ?? '')).filter(Boolean),
      );
    }
    g.__wacrmDummyPersist?.();
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: wantsObject ? (matched[0] ?? null) : matched,
    };
  }

  return { status: 200, headers: { 'content-type': 'application/json' }, body: [] };
}
