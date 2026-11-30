export const DUMMY_USER_ID = '00000000-0000-0000-0000-000000000000';
export const DUMMY_ACCOUNT_ID = '00000000-0000-0000-0000-000000000001';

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

  const tables: Record<string, Row[]> = {
    accounts: [
      {
        id: DUMMY_ACCOUNT_ID,
        name: 'Local Workspace',
        default_currency: 'USD',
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
        metadata: { quality_rating: 'GREEN' },
        last_error: null,
        connected_at: t0,
        created_at: t0,
        updated_at: t3,
      },
      {
        id: 'conn-ig-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        channel: 'instagram',
        status: 'connected',
        display_name: '@wacrm.studio',
        external_id: 'ig_biz_17841400991',
        external_account_id: 'page_1022003344',
        config: { ig_account_id: 'ig_biz_17841400991' },
        metadata: { handle: '@wacrm.studio' },
        last_error: null,
        connected_at: t0,
        created_at: t0,
        updated_at: t2,
      },
      {
        id: 'conn-fb-1',
        account_id: DUMMY_ACCOUNT_ID,
        user_id: DUMMY_USER_ID,
        channel: 'facebook',
        status: 'connected',
        display_name: 'WACRM Official Page',
        external_id: 'page_1022003344',
        external_account_id: 'fb_app_884422',
        config: { page_id: 'page_1022003344' },
        metadata: { page_name: 'WACRM Official Page' },
        last_error: null,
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
        custom_fields: {},
        created_at: t0,
        updated_at: t1,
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
        value: '$5k–$15k/mo',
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
        channel_metadata: { handle: '@mateo.lumen' },
        status: 'open',
        unread_count: 1,
        last_message_at: t2,
        last_inbound_at: t2,
        last_reply_at: t1,
        last_message_text: 'Saw your reel ad — can we book a quick demo tomorrow?',
        assigned_agent_id: DUMMY_USER_ID,
        ai_autoreply_disabled: false,
        ai_reply_count: 0,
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
        channel_metadata: { page_id: 'page_1022003344' },
        status: 'closed',
        unread_count: 0,
        last_message_at: t1,
        last_inbound_at: t1,
        last_reply_at: t1,
        last_message_text: 'Awesome, thank you! We connected our Facebook catalog.',
        assigned_agent_id: DUMMY_USER_ID,
        ai_autoreply_disabled: false,
        ai_reply_count: 1,
        ai_handoff_summary: null,
        created_at: t0,
        updated_at: t1,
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
        metadata: {},
        created_at: t1,
      },
    ],
    message_templates: [
      {
        id: 'tpl-1',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'welcome_lead_followup',
        language: 'en',
        status: 'APPROVED',
        category: 'MARKETING',
        components: [
          { type: 'BODY', text: 'Hi {{1}}, thanks for reaching out! Would you like pricing or a quick demo?' },
        ],
        created_at: t0,
      },
      {
        id: 'tpl-2',
        account_id: DUMMY_ACCOUNT_ID,
        name: 'demo_confirmation',
        language: 'en',
        status: 'APPROVED',
        category: 'UTILITY',
        components: [
          { type: 'BODY', text: 'Hi {{1}}, your CRM walkthrough is scheduled for {{2}}.' },
        ],
        created_at: t0,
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
        currency: 'USD',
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
        currency: 'USD',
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
        currency: 'USD',
        status: 'won',
        won_at: t1,
        created_at: t0,
        updated_at: t1,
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
        failed_count: 4,
        created_at: t0,
        sent_at: t1,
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
        created_at: t0,
        updated_at: t2,
      },
    ],
    automation_runs: [],
    flows: [],
    flow_runs: [],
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
        budget_usd: 800,
        spent_usd: 215,
        leads_count: 34,
        created_at: t0,
        updated_at: t2,
      },
    ],
    ai_configs: [
      {
        id: 'ai-cfg-1',
        account_id: DUMMY_ACCOUNT_ID,
        provider: 'openai_compatible',
        model: 'nvidia/nemotron-3-ultra',
        base_url: 'https://integrate.api.nvidia.com/v1',
        api_key: '',
        system_prompt:
          'You are a concise, high-converting digital marketing and customer support assistant across WhatsApp, Instagram, and Facebook.',
        is_active: true,
        auto_reply_enabled: true,
        auto_reply_max_per_conversation: 5,
        handoff_agent_id: null,
        embeddings_api_key: null,
        cheap_provider: 'openai_compatible',
        cheap_model: 'nvidia/nemotron-3-ultra',
        cheap_base_url: 'https://integrate.api.nvidia.com/v1',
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
        type: 'new_conversation',
        title: 'New WhatsApp lead',
        body: 'Elena Rostova asked about WhatsApp + Instagram pricing',
        read: false,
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
  };

  return {
    tables,
    storage: {},
    widgetConfigs: {},
    seq: 100,
  };
}

const g = globalThis as unknown as { __wacrmDummyState?: DummyDbState };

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
  if (expr.startsWith('eq.')) {
    const target = parseFilterValue(expr.slice(3));
    if (typeof rowValue === 'boolean') return String(rowValue) === target;
    return String(rowValue ?? '') === target;
  }
  if (expr.startsWith('neq.')) {
    const target = parseFilterValue(expr.slice(4));
    return String(rowValue ?? '') !== target;
  }
  if (expr.startsWith('gt.')) {
    return String(rowValue ?? '') > parseFilterValue(expr.slice(3));
  }
  if (expr.startsWith('gte.')) {
    return String(rowValue ?? '') >= parseFilterValue(expr.slice(4));
  }
  if (expr.startsWith('lt.')) {
    return String(rowValue ?? '') < parseFilterValue(expr.slice(3));
  }
  if (expr.startsWith('lte.')) {
    return String(rowValue ?? '') <= parseFilterValue(expr.slice(4));
  }
  if (expr === 'is.null') {
    return rowValue === null || rowValue === undefined;
  }
  if (expr === 'not.is.null') {
    return rowValue !== null && rowValue !== undefined;
  }
  if (expr.startsWith('in.(') && expr.endsWith(')')) {
    const items = expr
      .slice(4, -1)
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

function applySearchParamsFilters(rows: Row[], params: URLSearchParams): Row[] {
  const ignoredKeys = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);
  let filtered = rows;

  for (const [key, val] of params.entries()) {
    if (ignoredKeys.has(key)) continue;
    if (key === 'or' && val.startsWith('(') && val.endsWith(')')) {
      const clauses = val.slice(1, -1).split(',');
      filtered = filtered.filter((row) =>
        clauses.some((clause) => {
          const dotIdx = clause.indexOf('.');
          if (dotIdx === -1) return true;
          const col = clause.slice(0, dotIdx);
          const expr = clause.slice(dotIdx + 1);
          return matchCondition(row[col], expr);
        }),
      );
      continue;
    }
    filtered = filtered.filter((row) => matchCondition(row[key], val));
  }

  return filtered;
}

function enrichRow(table: string, row: Row, selectExpr: string, state: DummyDbState): Row {
  const clone: Row = { ...row };
  const needsContact = selectExpr.includes('contact') || table === 'conversations' || table === 'lead_signals' || table === 'deals';
  if (needsContact && clone.contact_id && !clone.contact) {
    const c = (state.tables.contacts ?? []).find((x) => x.id === clone.contact_id);
    if (c) clone.contact = { ...c };
  }
  const needsConversation = selectExpr.includes('conversation') || table === 'lead_signals';
  if (needsConversation && clone.conversation_id && !clone.conversation) {
    const conv = (state.tables.conversations ?? []).find((x) => x.id === clone.conversation_id);
    if (conv) clone.conversation = { ...conv };
  }
  if (table === 'pipelines' && selectExpr.includes('pipeline_stages')) {
    clone.pipeline_stages = (state.tables.pipeline_stages ?? [])
      .filter((s) => s.pipeline_id === clone.id)
      .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
  }
  if (table === 'contacts' && selectExpr.includes('tags')) {
    const links = (state.tables.contact_tags ?? []).filter((ct) => ct.contact_id === clone.id);
    clone.tags = links
      .map((l) => (state.tables.tags ?? []).find((t) => t.id === l.tag_id))
      .filter(Boolean);
    clone.contact_tags = links.map((l) => ({
      ...l,
      tag: (state.tables.tags ?? []).find((t) => t.id === l.tag_id) ?? null,
    }));
  }
  return clone;
}

function computeDashboardOverview(state: DummyDbState) {
  const now = nowIso();
  const conversations = state.tables.conversations ?? [];
  const deals = state.tables.deals ?? [];
  const stages = state.tables.pipeline_stages ?? [];
  const pipelines = state.tables.pipelines ?? [];
  const broadcasts = state.tables.broadcasts ?? [];
  const messages = state.tables.messages ?? [];
  const contacts = state.tables.contacts ?? [];
  const templates = state.tables.message_templates ?? [];
  const members = state.tables.account_members ?? [];

  const waitingConvs = conversations.filter((c) => c.status === 'open' && Number(c.unread_count ?? 0) > 0);
  const unassignedCount = conversations.filter((c) => c.status === 'open' && !c.assigned_agent_id).length;
  const wonDeals = deals.filter((d) => d.status === 'won');
  const wonValue = wonDeals.reduce((sum, d) => sum + Number(d.value ?? 0), 0);

  return {
    generatedAt: now,
    timeZone: 'UTC',
    days: 7,
    unit: 'day',
    periodStart: nowIso(-7 * 86400_000),
    previousStart: nowIso(-14 * 86400_000),
    previousEnd: nowIso(-7 * 86400_000),
    replyTargetMinutes: 15,
    attention: {
      waiting: waitingConvs.length,
      oldestWaitingSince: waitingConvs[0]?.last_inbound_at ?? now,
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
      medianHuman: 6,
      medianHumanPrevious: 11,
      team: [
        {
          userId: DUMMY_USER_ID,
          name: 'Local User',
          avatarUrl: null,
          role: 'owner',
          presence: 'online',
          lastSeenAt: now,
          open: conversations.filter((c) => c.status === 'open').length,
          replies: Math.max(4, messages.filter((m) => m.sender_type === 'agent').length),
          medianMinutes: 6,
        },
      ],
      ai: {
        replies: Math.max(2, messages.filter((m) => m.ai_generated).length),
        medianMinutes: 1,
      },
    },
    volume: {
      series: Array.from({ length: 7 }).map((_, i) => {
        const d = new Date(Date.now() - (6 - i) * 86400_000);
        return {
          t: d.toISOString().slice(0, 10),
          incoming: i === 6 ? Math.max(4, messages.filter((m) => m.sender_type === 'customer').length) : 5 + i,
          outgoing: i === 6 ? Math.max(3, messages.filter((m) => m.sender_type !== 'customer').length) : 4 + i,
          newConversations: 1 + (i % 3),
          resolved: 1 + (i % 2),
          dealsWon: i === 6 ? wonDeals.length : i % 2,
        };
      }),
      hourly: Array(24)
        .fill(0)
        .map((_, i) => (i >= 9 && i <= 18 ? 3 : 1)),
    },
    kpis: {
      newConversations: Math.max(12, conversations.length),
      newConversationsPrevious: 9,
      resolved: Math.max(8, conversations.filter((c) => c.status === 'closed').length),
      resolvedPrevious: 6,
      dealsWon: wonDeals.length,
      dealsWonPrevious: 1,
      dealsWonValue: wonValue,
      broadcastDelivered: broadcasts.reduce((s, b) => s + Number(b.delivered_count ?? 0), 0),
      broadcastRead: broadcasts.reduce((s, b) => s + Number(b.read_count ?? 0), 0),
      broadcastDeliveredPrevious: 90,
      broadcastReadPrevious: 62,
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
      latest: broadcasts[0]
        ? {
            id: broadcasts[0].id,
            name: broadcasts[0].name,
            status: broadcasts[0].status,
            at: broadcasts[0].sent_at ?? broadcasts[0].created_at,
            recipients: broadcasts[0].total_recipients ?? 0,
            delivered: broadcasts[0].delivered_count ?? 0,
            read: broadcasts[0].read_count ?? 0,
            replied: 14,
            failed: broadcasts[0].failed_count ?? 0,
          }
        : null,
    },
    setup: {
      whatsappConnected: true,
      hasContacts: contacts.length > 0,
      hasApprovedTemplate: templates.length > 0,
      memberCount: Math.max(1, members.length),
      hasConversations: conversations.length > 0,
    },
  };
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
    let rpcResult: unknown = null;
    if (rpcName === 'dashboard_overview') {
      rpcResult = computeDashboardOverview(state);
    } else if (rpcName === 'touch_presence') {
      rpcResult = null;
    } else if (rpcName === 'claim_ai_reply_slot') {
      const rpcObj = (parsedBody && typeof parsedBody === 'object' ? parsedBody : {}) as Record<string, unknown>;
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
      rpcResult = (state.tables.contacts ?? []).map((c) => ({
        contact: c,
        total_count: (state.tables.contacts ?? []).length,
      }));
    } else if (rpcName === 'get_account_members') {
      rpcResult = state.tables.account_members ?? [];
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
      const [col, dir] = orderParam.split('.');
      const desc = dir?.startsWith('desc');
      result = [...result].sort((a, b) => {
        const av = a[col] ?? '';
        const bv = b[col] ?? '';
        if (av === bv) return 0;
        return desc ? (av < bv ? 1 : -1) : (av > bv ? 1 : -1);
      });
    }

    const totalCount = result.length;
    const offsetParam = Number(parsedUrl.searchParams.get('offset') ?? '0');
    const limitParam = parsedUrl.searchParams.get('limit');
    if (offsetParam > 0) result = result.slice(offsetParam);
    if (limitParam !== null && Number.isFinite(Number(limitParam))) {
      result = result.slice(0, Number(limitParam));
    }

    const enriched = result.map((r) => enrichRow(tableName, r, selectExpr, state));
    const responseHeaders: Record<string, string> = { 'content-type': 'application/json' };
    if (wantsCount) {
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
    for (const item of incoming) {
      const now = nowIso();
      if (isUpsert) {
        const existingIdx = tableRows.findIndex((row) =>
          conflictCols.every((col) => item[col] !== undefined && row[col] === item[col]),
        );
        if (existingIdx !== -1) {
          const updated = { ...tableRows[existingIdx], ...item, updated_at: now };
          tableRows[existingIdx] = updated;
          saved.push(enrichRow(tableName, updated, selectExpr, state));
          continue;
        }
      }
      const inserted: Row = {
        id: (typeof item.id === 'string' && item.id) || nextId(tableName.slice(0, 4)),
        created_at: item.created_at || now,
        updated_at: item.updated_at || now,
        ...item,
      };
      tableRows.push(inserted);
      saved.push(enrichRow(tableName, inserted, selectExpr, state));
    }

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
    for (let i = 0; i < tableRows.length; i++) {
      if (matchedSet.has(tableRows[i])) {
        tableRows[i] = { ...tableRows[i], ...patchObj, updated_at: now };
        updatedRows.push(enrichRow(tableName, tableRows[i], selectExpr, state));
      }
    }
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
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: wantsObject ? (matched[0] ?? null) : matched,
    };
  }

  return { status: 200, headers: { 'content-type': 'application/json' }, body: [] };
}
