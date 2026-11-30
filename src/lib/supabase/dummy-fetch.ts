export function isDummySupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY || '';
  return url.includes('dummy') || anon.includes('dummy') || service.includes('dummy');
}

function nowIso() { return new Date().toISOString(); }

function dummyDashboardOverview() {
  const now = nowIso();
  return {
    generatedAt: now,
    timeZone: 'UTC',
    days: 7,
    unit: 'day',
    periodStart: now,
    previousStart: now,
    previousEnd: now,
    replyTargetMinutes: 15,
    attention: { waiting: 2, oldestWaitingSince: now, waitingOverTarget: 1, unassigned: 1, windowsClosing: 0, failed: 0, failedMessages: [], queue: [] },
    replies: { medianHuman: 8, medianHumanPrevious: 12, team: [{ userId: '00000000-0000-0000-0000-000000000000', name: 'Local User', avatarUrl: null, role: 'owner', presence: 'online', lastSeenAt: now, open: 3, replies: 12, medianMinutes: 8 }], ai: { replies: 5, medianMinutes: 1 } },
    volume: { series: Array.from({ length: 7 }).map((_, i) => ({ t: `2026-01-0${i + 1}`, incoming: 8 + i, outgoing: 6 + i, newConversations: 2 + (i % 3), resolved: 1 + (i % 2), dealsWon: i % 2 })), hourly: Array(24).fill(0).map((_, i) => (i % 6 === 0 ? 3 : 0)) },
    kpis: { newConversations: 18, newConversationsPrevious: 12, resolved: 14, resolvedPrevious: 11, dealsWon: 3, dealsWonPrevious: 2, dealsWonValue: 2400, broadcastDelivered: 120, broadcastRead: 86, broadcastDeliveredPrevious: 100, broadcastReadPrevious: 70 },
    pipeline: { pipelines: [{ id: 'p1', name: 'Sales' }], stages: [{ id: 's1', pipelineId: 'p1', name: 'New', color: '#ef4444', dealCount: 4, totalValue: 3200 }, { id: 's2', pipelineId: 'p1', name: 'Qualified', color: '#111827', dealCount: 2, totalValue: 2400 }], stats: [{ pipelineId: 'p1', won: 3, lost: 1, avgDaysToWin: 5, idleDeals: 1 }] },
    campaigns: { latest: { id: 'b1', name: 'Demo Campaign', status: 'sent', at: now, recipients: 120, delivered: 120, read: 86, replied: 12, failed: 0 } },
    setup: { whatsappConnected: true, hasContacts: true, hasApprovedTemplate: true, memberCount: 1, hasConversations: true },
  };
}

function dummyConversations() {
  const now = nowIso();
  return [
    {
      id: 'conv-1',
      account_id: 'acc-1',
      contact_id: 'contact-1',
      channel: 'whatsapp',
      external_thread_id: 'wa-thread-1',
      status: 'open',
      unread_count: 2,
      last_message_at: now,
      last_message_text: 'Hello, I need help with my order',
      last_message_direction: 'inbound',
      assigned_agent_id: null,
      created_at: now,
      updated_at: now,
      contact: {
        id: 'contact-1',
        name: 'John Doe',
        phone: '+15551234567',
        email: 'john@example.com',
        avatar_url: null,
        company: 'Acme Corp',
        tags: [],
        custom_fields: {},
        created_at: now,
        updated_at: now,
      },
    },
    {
      id: 'conv-2',
      account_id: 'acc-1',
      contact_id: 'contact-2',
      channel: 'instagram',
      external_thread_id: 'ig-thread-1',
      status: 'pending',
      unread_count: 0,
      last_message_at: now,
      last_message_text: 'Thanks for reaching out!',
      last_message_direction: 'outbound',
      assigned_agent_id: '00000000-0000-0000-0000-000000000000',
      created_at: now,
      updated_at: now,
      contact: {
        id: 'contact-2',
        name: 'Jane Smith',
        phone: '+15559876543',
        email: 'jane@example.com',
        avatar_url: null,
        company: 'Tech Inc',
        tags: [],
        custom_fields: {},
        created_at: now,
        updated_at: now,
      },
    },
    {
      id: 'conv-3',
      account_id: 'acc-1',
      contact_id: 'contact-3',
      channel: 'facebook',
      external_thread_id: 'fb-thread-1',
      status: 'closed',
      unread_count: 0,
      last_message_at: now,
      last_message_text: 'Issue resolved, thank you!',
      last_message_direction: 'inbound',
      assigned_agent_id: '00000000-0000-0000-0000-000000000000',
      created_at: now,
      updated_at: now,
      contact: {
        id: 'contact-3',
        name: 'Bob Wilson',
        phone: '+15551112222',
        email: 'bob@example.com',
        avatar_url: null,
        company: 'Global Ltd',
        tags: [],
        custom_fields: {},
        created_at: now,
        updated_at: now,
      },
    },
  ];
}

function dummyContacts() {
  const now = nowIso();
  return [
    {
      id: 'contact-1',
      account_id: 'acc-1',
      name: 'John Doe',
      phone: '+15551234567',
      email: 'john@example.com',
      avatar_url: null,
      company: 'Acme Corp',
      tags: [],
      custom_fields: {},
      created_at: now,
      updated_at: now,
    },
    {
      id: 'contact-2',
      account_id: 'acc-1',
      name: 'Jane Smith',
      phone: '+15559876543',
      email: 'jane@example.com',
      avatar_url: null,
      company: 'Tech Inc',
      tags: [],
      custom_fields: {},
      created_at: now,
      updated_at: now,
    },
    {
      id: 'contact-3',
      account_id: 'acc-1',
      name: 'Bob Wilson',
      phone: '+15551112222',
      email: 'bob@example.com',
      avatar_url: null,
      company: 'Global Ltd',
      tags: [],
      custom_fields: {},
      created_at: now,
      updated_at: now,
    },
  ];
}

function dummyTags() {
  const now = nowIso();
  return [
    { id: 'tag-1', account_id: 'acc-1', name: 'VIP', color: '#ef4444', created_at: now },
    { id: 'tag-2', account_id: 'acc-1', name: 'Lead', color: '#111827', created_at: now },
    { id: 'tag-3', account_id: 'acc-1', name: 'Support', color: '#3b82f6', created_at: now },
  ];
}

function dummyChannelConnections() {
  const now = nowIso();
  return [
    {
      id: 'conn-1',
      account_id: 'acc-1',
      channel: 'whatsapp',
      name: 'Main WhatsApp',
      config: { phone_number_id: '123456789', business_account_id: '987654321' },
      status: 'connected',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'conn-2',
      account_id: 'acc-1',
      channel: 'instagram',
      name: 'Instagram Business',
      config: { instagram_business_account_id: 'ig-123', page_id: 'page-123' },
      status: 'connected',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'conn-3',
      account_id: 'acc-1',
      channel: 'facebook',
      name: 'Facebook Page',
      config: { page_id: 'fb-page-123' },
      status: 'disconnected',
      created_at: now,
      updated_at: now,
    },
  ];
}

function dummyLeads() {
  const now = nowIso();
  return [
    {
      id: 'lead-1',
      account_id: 'acc-1',
      contact_id: 'contact-1',
      conversation_id: 'conv-1',
      score: 85,
      intent: 'purchase',
      signals: ['pricing_question', 'urgency'],
      recommended_action: 'send_quote',
      status: 'new',
      created_at: now,
      updated_at: now,
      contact: {
        id: 'contact-1',
        name: 'John Doe',
        phone: '+15551234567',
        email: 'john@example.com',
        avatar_url: null,
        company: 'Acme Corp',
      },
    },
    {
      id: 'lead-2',
      account_id: 'acc-1',
      contact_id: 'contact-2',
      conversation_id: 'conv-2',
      score: 45,
      intent: 'support',
      signals: ['technical_issue'],
      recommended_action: 'create_ticket',
      status: 'contacted',
      created_at: now,
      updated_at: now,
      contact: {
        id: 'contact-2',
        name: 'Jane Smith',
        phone: '+15559876543',
        email: 'jane@example.com',
        avatar_url: null,
        company: 'Tech Inc',
      },
    },
  ];
}

function dummyContentAssets() {
  const now = nowIso();
  return [
    {
      id: 'asset-1',
      account_id: 'acc-1',
      type: 'image',
      title: 'Product Launch Banner',
      prompt: 'Professional product launch banner with modern design',
      url: 'https://via.placeholder.com/800x600',
      thumbnail_url: 'https://via.placeholder.com/200x150',
      status: 'approved',
      tags: ['marketing', 'launch'],
      cost_usd: 0.02,
      model: 'gpt-image-1',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'asset-2',
      account_id: 'acc-1',
      type: 'text',
      title: 'Welcome Message Template',
      prompt: 'Write a friendly welcome message for new customers',
      content: 'Welcome to our service! We\'re excited to have you on board.',
      status: 'approved',
      tags: ['template', 'welcome'],
      cost_usd: 0.001,
      model: 'gpt-4o-mini',
      created_at: now,
      updated_at: now,
    },
  ];
}

function dummyPipelines() {
  const now = nowIso();
  return [
    {
      id: 'pipeline-1',
      account_id: 'acc-1',
      name: 'Sales Pipeline',
      stages: [
        { id: 'stage-1', pipeline_id: 'pipeline-1', name: 'New', color: '#ef4444', position: 0, deal_count: 2, total_value: 5000 },
        { id: 'stage-2', pipeline_id: 'pipeline-1', name: 'Qualified', color: '#f59e0b', position: 1, deal_count: 1, total_value: 3000 },
        { id: 'stage-3', pipeline_id: 'pipeline-1', name: 'Proposal', color: '#3b82f6', position: 2, deal_count: 1, total_value: 10000 },
        { id: 'stage-4', pipeline_id: 'pipeline-1', name: 'Closed Won', color: '#22c55e', position: 3, deal_count: 3, total_value: 15000 },
      ],
      created_at: now,
      updated_at: now,
    },
  ];
}

function dummyDeals() {
  const now = nowIso();
  return [
    { id: 'deal-1', pipeline_id: 'pipeline-1', stage_id: 'stage-1', contact_id: 'contact-1', title: 'Enterprise License', value: 5000, probability: 10, expected_close_date: now, created_at: now, updated_at: now },
    { id: 'deal-2', pipeline_id: 'pipeline-1', stage_id: 'stage-2', contact_id: 'contact-2', title: 'Pro Plan Upgrade', value: 3000, probability: 40, expected_close_date: now, created_at: now, updated_at: now },
    { id: 'deal-3', pipeline_id: 'pipeline-1', stage_id: 'stage-3', contact_id: 'contact-3', title: 'Custom Integration', value: 10000, probability: 70, expected_close_date: now, created_at: now, updated_at: now },
  ];
}

function dummyBroadcasts() {
  const now = nowIso();
  return [
    { id: 'bcast-1', account_id: 'acc-1', name: 'Summer Sale', template_name: 'summer_sale_2024', status: 'sent', recipients: 120, delivered: 115, read: 85, failed: 5, created_at: now, sent_at: now },
    { id: 'bcast-2', account_id: 'acc-1', name: 'New Feature Announcement', template_name: 'feature_announce', status: 'draft', recipients: 0, delivered: 0, read: 0, failed: 0, created_at: now, sent_at: null },
  ];
}

function dummyWhatsAppConfig() {
  return {
    id: 'config-1',
    account_id: 'acc-1',
    phone_number_id: '123456789',
    business_account_id: '987654321',
    access_token: 'dummy-token',
    status: 'connected',
    webhook_verified: true,
    created_at: nowIso(),
    updated_at: nowIso(),
  };
}

function dummyProfile() {
  return {
    id: '00000000-0000-0000-0000-000000000000',
    user_id: '00000000-0000-0000-0000-000000000000',
    account_id: 'acc-1',
    name: 'Local User',
    avatar_url: null,
    role: 'owner',
    created_at: nowIso(),
    updated_at: nowIso(),
  };
}

function dummyMessages() {
  const now = nowIso();
  return [
    { id: 'msg-1', conversation_id: 'conv-1', channel: 'whatsapp', direction: 'inbound', type: 'text', content: 'Hello, I need help with my order', status: 'delivered', external_id: 'wa-msg-1', created_at: now, updated_at: now },
    { id: 'msg-2', conversation_id: 'conv-1', channel: 'whatsapp', direction: 'outbound', type: 'text', content: 'Sure, I can help! What is your order number?', status: 'sent', external_id: 'wa-msg-2', created_at: now, updated_at: now },
  ];
}

function dummyFlowRuns() {
  const now = nowIso();
  return [
    { id: 'run-1', flow_id: 'flow-1', status: 'completed', started_at: now, completed_at: now, current_node: null, context: {} },
  ];
}

function dummyAIModels() {
  return [
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini', provider: 'openai', cost_per_1k_input: 0.00015, cost_per_1k_output: 0.0006, max_tokens: 16384 },
    { id: 'gpt-4o', name: 'GPT-4o', provider: 'openai', cost_per_1k_input: 0.005, cost_per_1k_output: 0.015, max_tokens: 128000 },
    { id: 'claude-3-haiku', name: 'Claude 3 Haiku', provider: 'anthropic', cost_per_1k_input: 0.00025, cost_per_1k_output: 0.00125, max_tokens: 200000 },
  ];
}

function dummyAICostSummary() {
  const now = nowIso();
  return {
    totalRequests: 1250,
    totalTokens: 450000,
    totalCostUsd: 2.34,
    byModel: [
      { model: 'gpt-4o-mini', requests: 800, tokens: 200000, costUsd: 0.85 },
      { model: 'gpt-4o', requests: 300, tokens: 150000, costUsd: 1.20 },
      { model: 'claude-3-haiku', requests: 150, tokens: 100000, costUsd: 0.29 },
    ],
    byDay: Array.from({ length: 7 }).map((_, i) => ({ date: `2026-01-0${i + 1}`, requests: 150 + i * 20, tokens: 50000 + i * 5000, costUsd: 0.3 + i * 0.02 })),
  };
}

function dummyCampaigns() {
  const now = nowIso();
  return [
    { id: 'camp-1', account_id: 'acc-1', name: 'Summer Campaign', status: 'active', budget_usd: 1000, spent_usd: 250, impressions: 15000, clicks: 450, conversions: 23, created_at: now, updated_at: now },
  ];
}

function dummyAutomations() {
  const now = nowIso();
  return [
    { id: 'auto-1', account_id: 'acc-1', name: 'New Lead Auto-Reply', trigger: 'conversation_created', conditions: { channel: 'whatsapp' }, actions: [{ type: 'send_template', template: 'welcome' }], active: true, created_at: now, updated_at: now },
  ];
}

function dummyLeadSignals() {
  const now = nowIso();
  return [
    {
      id: 'lead-sig-1',
      account_id: 'acc-1',
      contact_id: 'contact-1',
      conversation_id: 'conv-1',
      score: 85,
      intent: 'purchase',
      signals: ['pricing_question', 'urgency'],
      recommended_action: 'send_quote',
      status: 'new',
      created_at: now,
      updated_at: now,
      contact: {
        id: 'contact-1',
        name: 'John Doe',
        phone: '+15551234567',
        email: 'john@example.com',
      },
      conversation: {
        id: 'conv-1',
        channel: 'whatsapp',
        status: 'open',
      },
    },
    {
      id: 'lead-sig-2',
      account_id: 'acc-1',
      contact_id: 'contact-2',
      conversation_id: 'conv-2',
      score: 45,
      intent: 'support',
      signals: ['technical_issue'],
      recommended_action: 'create_ticket',
      status: 'contacted',
      created_at: now,
      updated_at: now,
      contact: {
        id: 'contact-2',
        name: 'Jane Smith',
        phone: '+15559876543',
        email: 'jane@example.com',
      },
      conversation: {
        id: 'conv-2',
        channel: 'instagram',
        status: 'pending',
      },
    },
  ];
}

function dummyAIUsageLog() {
  const now = nowIso();
  return [
    { id: 'log-1', account_id: 'acc-1', task_type: 'reply_draft', provider: 'openai', model: 'gpt-4o-mini', prompt_tokens: 150, completion_tokens: 80, total_tokens: 230, estimated_cost_usd: 0.0003, cache_hit: false, created_at: now },
    { id: 'log-2', account_id: 'acc-1', task_type: 'reply_draft', provider: 'openai', model: 'gpt-4o-mini', prompt_tokens: 200, completion_tokens: 100, total_tokens: 300, estimated_cost_usd: 0.0004, cache_hit: true, created_at: now },
    { id: 'log-3', account_id: 'acc-1', task_type: 'lead_classify', provider: 'openai', model: 'gpt-4o', prompt_tokens: 500, completion_tokens: 150, total_tokens: 650, estimated_cost_usd: 0.005, cache_hit: false, created_at: now },
    { id: 'log-4', account_id: 'acc-1', task_type: 'content_generate', provider: 'openai', model: 'gpt-4o-mini', prompt_tokens: 100, completion_tokens: 200, total_tokens: 300, estimated_cost_usd: 0.0004, cache_hit: false, created_at: now },
  ];
}

function dummyAIConfigs() {
  return {
    id: 'config-1',
    account_id: 'acc-1',
    cheap_provider: 'openai',
    cheap_model: 'gpt-4o-mini',
    cheap_base_url: null,
    cheap_api_key: null,
    enable_response_cache: true,
    response_cache_ttl_seconds: 3600,
    monthly_token_budget: 100000,
    monthly_request_budget: 1000,
    max_context_messages: 20,
    max_output_tokens: 512,
    created_at: nowIso(),
    updated_at: nowIso(),
  };
}

function dummyPipelineStages() {
  const now = nowIso();
  return [
    { id: 'stage-1', pipeline_id: 'pipeline-1', name: 'New', color: '#ef4444', position: 0, created_at: now, updated_at: now },
    { id: 'stage-2', pipeline_id: 'pipeline-1', name: 'Qualified', color: '#f59e0b', position: 1, created_at: now, updated_at: now },
    { id: 'stage-3', pipeline_id: 'pipeline-1', name: 'Proposal', color: '#3b82f6', position: 2, created_at: now, updated_at: now },
    { id: 'stage-4', pipeline_id: 'pipeline-1', name: 'Closed Won', color: '#22c55e', position: 3, created_at: now, updated_at: now },
  ];
}

function dummyNotifications() {
  const now = nowIso();
  return [
    { id: 'notif-1', account_id: 'acc-1', user_id: '00000000-0000-0000-0000-000000000000', type: 'new_conversation', title: 'New conversation', body: 'John Doe started a conversation', read: false, data: { conversation_id: 'conv-1' }, created_at: now },
    { id: 'notif-2', account_id: 'acc-1', user_id: '00000000-0000-0000-0000-000000000000', type: 'message_received', title: 'New message', body: 'You have a new message from Jane Smith', read: true, data: { conversation_id: 'conv-2' }, created_at: now },
  ];
}

function dummyMemberPresence() {
  const now = nowIso();
  return [
    { user_id: '00000000-0000-0000-0000-000000000000', account_id: 'acc-1', status: 'online', last_seen_at: now, updated_at: now },
  ];
}

function dummyWhatsAppTemplates() {
  const now = nowIso();
  return [
    { id: 'tpl-1', name: 'welcome', language: 'en', status: 'approved', category: 'marketing', components: [] },
    { id: 'tpl-2', name: 'order_confirmation', language: 'en', status: 'approved', category: 'utility', components: [] },
  ];
}

export function dummySupabaseFetch(input: RequestInfo | URL, init?: RequestInit) {
  const reqUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url;
  const method = (init?.method || 'GET').toUpperCase();
  const isRpc = reqUrl.includes('/rest/v1/rpc/');
  const isStorage = reqUrl.includes('/storage/v1/');
  const isAuth = reqUrl.includes('/auth/v1/');

  let body: any = [];
  if (isRpc) {
    if (reqUrl.includes('/rest/v1/rpc/dashboard_overview')) body = dummyDashboardOverview();
    else if (reqUrl.includes('/rest/v1/rpc/touch_presence')) body = null;
    else if (reqUrl.includes('/rest/v1/rpc/filter_contacts_by_tags')) body = { contact: dummyContacts()[0], total_count: 3 };
    else body = null;
  } else if (isStorage) {
    body = { Key: '', Id: '', id: '', name: '', path: '' };
  } else if (isAuth) {
    body = { user: null, session: null };
  } else if (method !== 'GET') {
    // Handle POST requests for specific tables
    if (reqUrl.includes('/rest/v1/content_assets')) {
      // Return a mock created asset for POST
      const now = nowIso();
      body = {
        id: `asset-${Date.now()}`,
        account_id: 'acc-1',
        created_by: '00000000-0000-0000-0000-000000000000',
        type: 'caption',
        title: 'Generated Content',
        prompt: 'User prompt',
        content_text: 'Generated content text',
        media_url: null,
        provider: 'dummy',
        model: 'placeholder',
        status: 'draft',
        metadata: { generated: true },
        estimated_cost_usd: 0.001,
        created_at: now,
        updated_at: now,
        publish_channels: [],
        published_at: null,
      };
    } else {
      body = [];
    }
  } else {
    // Table queries - match by table name in URL
    if (reqUrl.includes('/rest/v1/conversations')) body = dummyConversations();
    else if (reqUrl.includes('/rest/v1/contacts')) body = dummyContacts();
    else if (reqUrl.includes('/rest/v1/tags')) body = dummyTags();
    else if (reqUrl.includes('/rest/v1/channel_connections')) body = dummyChannelConnections();
    else if (reqUrl.includes('/rest/v1/leads')) body = dummyLeads();
    else if (reqUrl.includes('/rest/v1/content_assets')) body = dummyContentAssets();
    else if (reqUrl.includes('/rest/v1/pipelines')) body = dummyPipelines();
    else if (reqUrl.includes('/rest/v1/deals')) body = dummyDeals();
    else if (reqUrl.includes('/rest/v1/broadcasts')) body = dummyBroadcasts();
    else if (reqUrl.includes('/rest/v1/whatsapp_config')) body = dummyWhatsAppConfig();
    else if (reqUrl.includes('/rest/v1/profiles')) body = dummyProfile();
    else if (reqUrl.includes('/rest/v1/messages')) body = dummyMessages();
    else if (reqUrl.includes('/rest/v1/flow_runs')) body = dummyFlowRuns();
    else if (reqUrl.includes('/rest/v1/ai_models')) body = dummyAIModels();
    else if (reqUrl.includes('/rest/v1/ai_cost_summary')) body = dummyAICostSummary();
    else if (reqUrl.includes('/rest/v1/campaigns')) body = dummyCampaigns();
    else if (reqUrl.includes('/rest/v1/automations')) body = dummyAutomations();
    else if (reqUrl.includes('/rest/v1/lead_signals')) body = dummyLeadSignals();
    else if (reqUrl.includes('/rest/v1/ai_usage_log')) body = dummyAIUsageLog();
    else if (reqUrl.includes('/rest/v1/ai_configs')) body = dummyAIConfigs();
    else if (reqUrl.includes('/rest/v1/pipeline_stages')) body = dummyPipelineStages();
    else if (reqUrl.includes('/rest/v1/notifications')) body = dummyNotifications();
    else if (reqUrl.includes('/rest/v1/member_presence')) body = dummyMemberPresence();
    else if (reqUrl.includes('/rest/v1/whatsapp_templates')) body = dummyWhatsAppTemplates();
    else if (reqUrl.includes('/rest/v1/account_members')) body = [{ id: '00000000-0000-0000-0000-000000000000', account_id: 'acc-1', user_id: '00000000-0000-0000-0000-000000000000', role: 'owner', created_at: nowIso() }];
    else body = [];
  }

  const headers = new Headers((init?.headers as any) || (typeof input !== 'string' && !(input instanceof URL) ? (input as Request).headers : undefined));
  const accept = headers.get('accept') || '';
  const wantsObject = accept.includes('vnd.pgrst.object+json');
  if (!isRpc && !isStorage && !isAuth) {
    if (wantsObject) body = body[0] || null;
    else if (method === 'GET') body = body;
  }

  return Promise.resolve(new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  }));
}