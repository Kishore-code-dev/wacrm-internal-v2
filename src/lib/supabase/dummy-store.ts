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
        meta_template_id: 'meta-tpl-1',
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
        body_text: 'Hi {{1}}, your CRM walkthrough is scheduled for {{2}}.',
        footer_text: null,
        buttons: null,
        sample_values: { body: ['Elena', 'Tomorrow at 2pm'] },
        meta_template_id: 'meta-tpl-2',
        quality_score: 'GREEN',
        rejection_reason: null,
        submission_error: null,
        components: [
          { type: 'BODY', text: 'Hi {{1}}, your CRM walkthrough is scheduled for {{2}}.' },
        ],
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
        replied_count: 18,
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
        execution_count: 14,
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
    ],
    flows: [],
    flow_nodes: [],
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
      latestBroadcast: broadcasts[0]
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
      automationRuns: (state.tables.automations ?? []).reduce(
        (sum, a) => sum + Number(a.run_count ?? 0),
        0,
      ),
      automationFailed: 0,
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
      hasConversations: conversations.length > 0,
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
      rpcResult = computeDashboardOverview(state);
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
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: wantsObject ? (matched[0] ?? null) : matched,
    };
  }

  return { status: 200, headers: { 'content-type': 'application/json' }, body: [] };
}
