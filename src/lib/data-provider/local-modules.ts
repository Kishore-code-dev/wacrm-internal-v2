import { idbGet, idbSet } from './indexeddb';
import { DUMMY_ACCOUNT_ID, DUMMY_SEED_VERSION, DUMMY_USER_ID, getDummyState, resetDummyState } from '../supabase/dummy-store';
import {
  DEFAULT_WIDGET_CONFIG,
  buildWhatsAppHandoffUrl,
  generateContextualMarketingReply,
  normalizeWidgetConfig,
  type WidgetConfig,
} from '../widget/shared';
import { classifyLeadIntent, type LeadClassification } from '../leads/intent-classifier';
import { analyzeAndModerateText } from '../ai/moderation';

const IDB_DUMMY_TABLES_KEY = 'wacrm:supabase_dummy_tables';
const IDB_DUMMY_SEED_VERSION_KEY = 'wacrm:supabase_dummy_seed_version';
const IDB_WIDGET_CONFIG_KEY = 'wacrm:widget_config';
const IDB_COST_SETTINGS_KEY = 'wacrm:content_cost_settings';
const IDB_QUICK_REPLIES_KEY = 'wacrm:quick_replies';
const IDB_AI_PLAYGROUND_KEY = 'wacrm:ai_playground_turns';

export type LocalAssetType = 'caption' | 'description' | 'image' | 'thumbnail' | 'campaign_pack';
export type LocalAssetStatus = 'draft' | 'approved' | 'archived' | 'failed';

export interface LocalContentAsset {
  id: string;
  account_id?: string;
  created_by?: string;
  type: LocalAssetType;
  title: string | null;
  prompt: string | null;
  content_text: string | null;
  media_url: string | null;
  provider: string | null;
  model: string | null;
  status: LocalAssetStatus;
  metadata: Record<string, unknown> | null;
  estimated_cost_usd: number | null;
  created_at: string;
  updated_at?: string;
}

export interface LocalCostSettings {
  daily_budget_usd: number;
  monthly_token_budget: number;
  monthly_request_budget: number;
  max_output_tokens: number;
  max_context_messages: number;
  response_cache_ttl_seconds: number;
  enable_response_cache: boolean;
  prefer_cheap_for_classification: boolean;
  block_expensive_on_budget_exceeded: boolean;
}

export const DEFAULT_LOCAL_COST_SETTINGS: LocalCostSettings = {
  daily_budget_usd: 15,
  monthly_token_budget: 500000,
  monthly_request_budget: 5000,
  max_output_tokens: 512,
  max_context_messages: 20,
  response_cache_ttl_seconds: 3600,
  enable_response_cache: true,
  prefer_cheap_for_classification: true,
  block_expensive_on_budget_exceeded: false,
};

export interface LocalQuickReply {
  id: string;
  shortcut: string;
  title: string;
  body: string;
  category: string;
  usage_count: number;
  created_at: string;
}

export interface LocalPlaygroundTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  provider?: string;
  model?: string;
  mode?: string;
  latencyMs?: number;
  flagged?: boolean;
  createdAt: string;
}

export interface SimulationStepResult {
  step: number;
  nodeKey: string;
  nodeType: string;
  summary: string;
}

export interface SimulationExecutionResult {
  ok: boolean;
  targetName: string;
  steps: SimulationStepResult[];
  warnings: string[];
  executedAt: string;
}

const DEFAULT_QUICK_REPLIES: LocalQuickReply[] = [
  {
    id: 'qr-1',
    shortcut: 'pricing',
    title: 'Pricing & Plans Overview',
    body: 'Thanks for asking! Our omnichannel CRM plans start at ₹6,499/mo for up to 15 seats with WhatsApp, Instagram, and Facebook routing included.',
    category: 'sales',
    usage_count: 18,
    created_at: new Date(Date.now() - 86400_000 * 4).toISOString(),
  },
  {
    id: 'qr-2',
    shortcut: 'demo',
    title: 'Book 15-min Live Walkthrough',
    body: 'Happy to show you a live walkthrough! Let me know what day and timezone works best for your team.',
    category: 'sales',
    usage_count: 11,
    created_at: new Date(Date.now() - 86400_000 * 2).toISOString(),
  },
];

function nowIso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function hydrateTables(): Promise<ReturnType<typeof getDummyState>['tables']> {
  const [saved, savedVersion] = await Promise.all([
    idbGet<Record<string, unknown[]>>(IDB_DUMMY_TABLES_KEY),
    idbGet<number>(IDB_DUMMY_SEED_VERSION_KEY),
  ]);
  if (saved && typeof saved === 'object' && savedVersion === DUMMY_SEED_VERSION) {
    const state = getDummyState();
    for (const [table, rows] of Object.entries(saved)) {
      if (Array.isArray(rows)) {
        state.tables[table] = rows as Record<string, unknown>[];
      }
    }
    return state.tables;
  }
  if (savedVersion !== DUMMY_SEED_VERSION) {
    resetDummyState();
    const state = getDummyState();
    await saveTables();
    return state.tables;
  }
  return getDummyState().tables;
}

async function saveTables(): Promise<void> {
  const state = getDummyState();
  await Promise.all([
    idbSet(IDB_DUMMY_TABLES_KEY, state.tables),
    idbSet(IDB_DUMMY_SEED_VERSION_KEY, DUMMY_SEED_VERSION),
  ]);
}

// ---------- Cross-Module Lead -> Deal Conversion ----------

export async function convertLeadToDealLocal(args: {
  leadId: string;
  contactId: string;
  contactName: string;
  intent: string;
  value?: number;
}): Promise<{ dealId: string; pipelineId: string; stageId: string }> {
  const tables = await hydrateTables();
  const pipelines = (tables.pipelines ??= []);
  const stages = (tables.pipeline_stages ??= []);
  const deals = (tables.deals ??= []);
  const leads = (tables.lead_signals ??= []);

  const defaultPipeline =
    pipelines.find((p) => p.is_default === true) ?? pipelines[0] ?? { id: 'pipeline-1' };
  const pipelineId = String(defaultPipeline.id ?? 'pipeline-1');
  const pipelineStages = stages
    .filter((s) => String(s.pipeline_id) === pipelineId)
    .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
  const firstStageId = String(pipelineStages[0]?.id ?? 'stage-1');

  const now = nowIso();
  const dealId = makeId('deal');
  const estimatedValue =
    typeof args.value === 'number' && args.value > 0
      ? args.value
      : args.intent === 'purchase'
        ? 3200
        : args.intent === 'demo'
          ? 2000
          : 1500;

  deals.unshift({
    id: dealId,
    account_id: DUMMY_ACCOUNT_ID,
    pipeline_id: pipelineId,
    stage_id: firstStageId,
    contact_id: args.contactId,
    assigned_to: DUMMY_USER_ID,
    title: `${args.contactName} — ${args.intent.toUpperCase()} Opportunity`,
    value: estimatedValue,
    currency: 'INR',
    status: 'open',
    created_at: now,
    updated_at: now,
  });

  for (let i = 0; i < leads.length; i++) {
    if (String(leads[i].id) === args.leadId) {
      leads[i] = { ...leads[i], status: 'converted', updated_at: now };
    }
  }

  await saveTables();
  return { dealId, pipelineId, stageId: firstStageId };
}

// ---------- Channels Local Sync + Simulated Inbound ----------

export async function loadLocalChannels(): Promise<Record<string, unknown>[]> {
  const tables = await hydrateTables();
  return [...(tables.channel_connections ?? [])];
}

export async function saveLocalChannel(row: Record<string, unknown>): Promise<Record<string, unknown>> {
  const tables = await hydrateTables();
  const rows = (tables.channel_connections ??= []);
  const now = nowIso();
  const existingIdx = row.id ? rows.findIndex((r) => r.id === row.id) : -1;
  if (existingIdx >= 0) {
    rows[existingIdx] = { ...rows[existingIdx], ...row, updated_at: now };
    await saveTables();
    return rows[existingIdx];
  }
  const created = {
    account_id: DUMMY_ACCOUNT_ID,
    user_id: DUMMY_USER_ID,
    last_error: null,
    metadata: {},
    connected_at: now,
    created_at: now,
    updated_at: now,
    ...row,
    id: String(row.id || makeId('conn')),
  };
  rows.push(created);
  await saveTables();
  return created;
}

export async function toggleLocalChannelStatus(id: string): Promise<Record<string, unknown> | null> {
  const tables = await hydrateTables();
  const rows = (tables.channel_connections ??= []);
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const nextStatus = rows[idx].status === 'connected' ? 'disconnected' : 'connected';
  rows[idx] = { ...rows[idx], status: nextStatus, updated_at: nowIso() };
  await saveTables();
  return rows[idx];
}

export async function deleteLocalChannel(id: string): Promise<void> {
  const tables = await hydrateTables();
  tables.channel_connections = (tables.channel_connections ?? []).filter((r) => r.id !== id);
  await saveTables();
}

export async function simulateLocalChannelInbound(args: {
  channel: 'instagram' | 'facebook' | 'whatsapp';
  senderName: string;
  senderHandle: string;
  text: string;
}): Promise<{ contactId: string; conversationId: string; leadScore: number }> {
  const tables = await hydrateTables();
  const now = nowIso();
  const contacts = (tables.contacts ??= []);
  const convs = (tables.conversations ??= []);
  const msgs = (tables.messages ??= []);
  const leads = (tables.lead_signals ??= []);

  const cleanName = args.senderName.trim() || 'Inbound Visitor';
  const cleanHandle = args.senderHandle.trim() || '@visitor';
  const contactId = makeId('contact');
  const normalizedDigits = cleanHandle.replace(/[^0-9]/g, '') || String(Date.now()).slice(-10);

  contacts.unshift({
    id: contactId,
    account_id: DUMMY_ACCOUNT_ID,
    user_id: DUMMY_USER_ID,
    name: cleanName,
    phone: args.channel === 'whatsapp' ? `+${normalizedDigits}` : `+1555${normalizedDigits.slice(-7)}`,
    phone_normalized: normalizedDigits,
    email: null,
    avatar_url: null,
    company: null,
    primary_channel: args.channel,
    ig_user_id: args.channel === 'instagram' ? cleanHandle : null,
    fb_user_id: args.channel === 'facebook' ? cleanHandle : null,
    custom_fields: { source: 'simulated_channel_inbound' },
    created_at: now,
    updated_at: now,
  });

  const conversationId = makeId('conv');
  convs.unshift({
    id: conversationId,
    account_id: DUMMY_ACCOUNT_ID,
    user_id: DUMMY_USER_ID,
    contact_id: contactId,
    channel: args.channel,
    channel_external_id: cleanHandle,
    channel_metadata: { simulated: true, handle: cleanHandle },
    status: 'open',
    unread_count: 1,
    last_message_at: now,
    last_inbound_at: now,
    last_reply_at: null,
    last_message_text: args.text,
    assigned_agent_id: null,
    ai_autoreply_disabled: false,
    ai_reply_count: 0,
    ai_handoff_summary: null,
    created_at: now,
    updated_at: now,
  });

  const messageId = makeId('msg');
  msgs.push({
    id: messageId,
    conversation_id: conversationId,
    channel: args.channel,
    sender_type: 'customer',
    sender_id: null,
    content_type: 'text',
    content_text: args.text,
    media_url: null,
    message_id: `sim.${messageId}`,
    status: 'delivered',
    ai_generated: false,
    metadata: { simulated: true },
    created_at: now,
  });

  const lead = classifyLeadIntent(args.text);
  leads.unshift({
    id: makeId('lead-sig'),
    account_id: DUMMY_ACCOUNT_ID,
    contact_id: contactId,
    conversation_id: conversationId,
    source_message_id: messageId,
    score: lead.score,
    intent: lead.intent,
    confidence: lead.confidence,
    qualification: { reasons: lead.reasons, source: args.channel },
    signals: [args.channel, lead.intent],
    recommended_action: lead.recommendedAction,
    status: lead.score >= 60 ? 'qualified' : 'new',
    created_by: 'simulator',
    created_at: now,
  });

  await saveTables();
  return { contactId, conversationId, leadScore: lead.score };
}

// ---------- Content Studio Local Store ----------

export async function loadLocalContentAssets(): Promise<LocalContentAsset[]> {
  const tables = await hydrateTables();
  const rows = (tables.content_assets ?? []) as unknown as LocalContentAsset[];
  return [...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export async function saveLocalContentAsset(asset: LocalContentAsset): Promise<LocalContentAsset> {
  const tables = await hydrateTables();
  const rows = (tables.content_assets ??= []) as unknown as LocalContentAsset[];
  const now = nowIso();
  const idx = rows.findIndex((r) => r.id === asset.id);
  const record: LocalContentAsset = {
    ...asset,
    account_id: asset.account_id ?? DUMMY_ACCOUNT_ID,
    created_by: asset.created_by ?? DUMMY_USER_ID,
    updated_at: now,
  };
  if (idx >= 0) {
    rows[idx] = { ...rows[idx], ...record };
  } else {
    rows.unshift(record);
  }
  await saveTables();
  return record;
}

export async function deleteLocalContentAsset(id: string): Promise<void> {
  const tables = await hydrateTables();
  tables.content_assets = (tables.content_assets ?? []).filter((r) => r.id !== id);
  await saveTables();
}

export function generateLocalContentDraft(args: {
  type: LocalAssetType;
  platform: 'omnichannel' | 'instagram' | 'facebook';
  prompt: string;
  title?: string;
}): LocalContentAsset {
  const cleanPrompt = args.prompt.trim();
  const channelLabel =
    args.platform === 'instagram'
      ? 'Instagram'
      : args.platform === 'facebook'
        ? 'Facebook'
        : 'WhatsApp, Instagram & Facebook';

  let contentText = '';
  if (args.type === 'image' || args.type === 'thumbnail') {
    contentText = `[Simulated Visual Brief — ${args.type === 'image' ? '1080x1080 Square Graphic' : '1200x630 Banner'}]\nHeadline: Ready to turn ${channelLabel} chats into closed deals?\nVisual Concept: ${cleanPrompt}\nPalette: Dark Charcoal (#0F1115) with Emerald Accent (#16A34A) and Crisp Sans Typography.`;
  } else if (args.type === 'campaign_pack') {
    contentText = `Headline: Turn ${channelLabel} conversations into qualified revenue.\n\nBody Copy: ${cleanPrompt}. Capture high-intent replies in one team inbox and auto-route qualified leads straight to your sales pipeline.\n\nCall To Action: Tap "Send Message" on ${channelLabel} to book a 15-minute live demo.`;
  } else if (args.type === 'description') {
    contentText = `${cleanPrompt}\n\nBuilt for teams selling on ${channelLabel}—instant lead qualification, shared team inbox, and zero-markup broadcast workflows.`;
  } else {
    contentText = `Stop losing warm ${channelLabel} inquiries between disconnected tools. ${cleanPrompt}\n\nReply "DEMO" below or send us a quick DM to get started.\n\n#OmnichannelCRM #WhatsAppMarketing #LeadGeneration`;
  }

  return {
    id: makeId('asset'),
    type: args.type,
    title: args.title?.trim() || `${channelLabel} ${args.type.replace('_', ' ')}`,
    prompt: cleanPrompt,
    content_text: contentText,
    media_url: null,
    provider: 'local-simulator',
    model: 'wacrm-copy-simulator',
    status: 'draft',
    metadata: { platform: args.platform, simulated: true },
    estimated_cost_usd: 0,
    created_at: nowIso(),
  };
}

export async function loadLocalCostSettings(): Promise<LocalCostSettings> {
  const saved = await idbGet<Partial<LocalCostSettings>>(IDB_COST_SETTINGS_KEY);
  return { ...DEFAULT_LOCAL_COST_SETTINGS, ...(saved ?? {}) };
}

export async function saveLocalCostSettings(
  next: Partial<LocalCostSettings>,
): Promise<LocalCostSettings> {
  const current = await loadLocalCostSettings();
  const merged = { ...current, ...next };
  await idbSet(IDB_COST_SETTINGS_KEY, merged);
  return merged;
}

// ---------- Widget Config + Visitor Lead Sync ----------

export async function loadLocalWidgetConfig(): Promise<WidgetConfig> {
  const saved = await idbGet<Partial<WidgetConfig>>(IDB_WIDGET_CONFIG_KEY);
  if (saved) return normalizeWidgetConfig(saved, DEFAULT_WIDGET_CONFIG);
  return { ...DEFAULT_WIDGET_CONFIG };
}

export async function saveLocalWidgetConfig(patch: Partial<WidgetConfig>): Promise<WidgetConfig> {
  const current = await loadLocalWidgetConfig();
  const next = normalizeWidgetConfig(patch, current);
  await idbSet(IDB_WIDGET_CONFIG_KEY, next);
  return next;
}

export async function resetLocalWidgetConfig(): Promise<WidgetConfig> {
  const next = { ...DEFAULT_WIDGET_CONFIG };
  await idbSet(IDB_WIDGET_CONFIG_KEY, next);
  return next;
}

export async function simulateLocalWidgetInquiry(args: {
  message: string;
  visitorName?: string;
  visitorPhone?: string;
  visitorEmail?: string;
  config: WidgetConfig;
}): Promise<{
  reply: string;
  whatsappUrl: string;
  lead: LeadClassification;
  contactId: string;
  conversationId: string;
  dealId: string | null;
}> {
  const tables = await hydrateTables();
  const now = nowIso();
  const lead = classifyLeadIntent(args.message);
  const reply = generateContextualMarketingReply({
    message: args.message,
    config: args.config,
    lead,
  });
  const whatsappUrl = buildWhatsAppHandoffUrl(
    args.config.whatsappNumber,
    `Hi ${args.config.brandName}, following up from your website widget: ${args.message}`,
  );

  const contacts = (tables.contacts ??= []);
  const convs = (tables.conversations ??= []);
  const msgs = (tables.messages ??= []);
  const leads = (tables.lead_signals ??= []);
  const deals = (tables.deals ??= []);

  const name = args.visitorName?.trim() || 'Website Visitor';
  const contactId = makeId('contact');
  const cleanPhone = args.visitorPhone?.trim() || `+1555${String(Date.now()).slice(-7)}`;

  contacts.unshift({
    id: contactId,
    account_id: DUMMY_ACCOUNT_ID,
    user_id: DUMMY_USER_ID,
    name,
    phone: cleanPhone,
    phone_normalized: cleanPhone.replace(/[^0-9]/g, ''),
    email: args.visitorEmail?.trim() || null,
    avatar_url: null,
    company: null,
    primary_channel: 'whatsapp',
    ig_user_id: null,
    fb_user_id: null,
    custom_fields: { source: 'website_widget_preview' },
    created_at: now,
    updated_at: now,
  });

  const conversationId = makeId('conv');
  convs.unshift({
    id: conversationId,
    account_id: DUMMY_ACCOUNT_ID,
    user_id: DUMMY_USER_ID,
    contact_id: contactId,
    channel: 'whatsapp',
    channel_external_id: cleanPhone.replace(/[^0-9]/g, ''),
    channel_metadata: { source: 'website_widget' },
    status: 'open',
    unread_count: 1,
    last_message_at: now,
    last_inbound_at: now,
    last_reply_at: now,
    last_message_text: args.message,
    assigned_agent_id: null,
    ai_autoreply_disabled: false,
    ai_reply_count: 1,
    ai_handoff_summary: null,
    created_at: now,
    updated_at: now,
  });

  const visitorMsgId = makeId('msg');
  msgs.push(
    {
      id: visitorMsgId,
      conversation_id: conversationId,
      channel: 'whatsapp',
      sender_type: 'customer',
      sender_id: null,
      content_type: 'text',
      content_text: args.message,
      media_url: null,
      message_id: `widget.${visitorMsgId}`,
      status: 'delivered',
      ai_generated: false,
      metadata: { source: 'website_widget' },
      created_at: now,
    },
    {
      id: makeId('msg'),
      conversation_id: conversationId,
      channel: 'whatsapp',
      sender_type: 'bot',
      sender_id: DUMMY_USER_ID,
      content_type: 'text',
      content_text: reply,
      media_url: null,
      message_id: `widget.bot.${Date.now().toString(36)}`,
      status: 'sent',
      ai_generated: true,
      metadata: { source: 'website_widget' },
      created_at: nowIso(100),
    },
  );

  leads.unshift({
    id: makeId('lead-sig'),
    account_id: DUMMY_ACCOUNT_ID,
    contact_id: contactId,
    conversation_id: conversationId,
    source_message_id: visitorMsgId,
    score: lead.score,
    intent: lead.intent,
    confidence: lead.confidence,
    qualification: { reasons: lead.reasons, source: 'website_widget' },
    signals: ['widget', lead.intent],
    recommended_action: lead.recommendedAction,
    status: lead.score >= 50 ? 'qualified' : 'new',
    created_by: 'widget-simulator',
    created_at: now,
  });

  let dealId: string | null = null;
  if (args.config.autoCreateDeal && lead.score >= 25) {
    dealId = makeId('deal');
    deals.unshift({
      id: dealId,
      account_id: DUMMY_ACCOUNT_ID,
      pipeline_id: 'pipeline-1',
      stage_id: 'stage-1',
      contact_id: contactId,
      assigned_to: DUMMY_USER_ID,
      title: `${name} — Widget ${lead.intent.toUpperCase()}`,
      value: lead.intent === 'purchase' ? 2800 : 1600,
      currency: 'INR',
      status: 'open',
      created_at: now,
      updated_at: now,
    });
  }

  await saveTables();
  return { reply, whatsappUrl, lead, contactId, conversationId, dealId };
}

// ---------- Quick Replies Local Store ----------

export async function loadLocalQuickReplies(): Promise<LocalQuickReply[]> {
  const saved = await idbGet<LocalQuickReply[]>(IDB_QUICK_REPLIES_KEY);
  if (saved) return saved;
  await idbSet(IDB_QUICK_REPLIES_KEY, DEFAULT_QUICK_REPLIES);
  return [...DEFAULT_QUICK_REPLIES];
}

export async function saveLocalQuickReply(
  input: Omit<LocalQuickReply, 'id' | 'usage_count' | 'created_at'> & { id?: string },
): Promise<LocalQuickReply> {
  const list = await loadLocalQuickReplies();
  const cleanShortcut = input.shortcut.trim().replace(/^\/+/, '').toLowerCase();
  if (input.id) {
    const idx = list.findIndex((r) => r.id === input.id);
    if (idx >= 0) {
      const updated: LocalQuickReply = {
        ...list[idx],
        ...input,
        shortcut: cleanShortcut,
      };
      const next = list.map((item, i) => (i === idx ? updated : item));
      await idbSet(IDB_QUICK_REPLIES_KEY, next);
      return updated;
    }
  }
  const created: LocalQuickReply = {
    id: makeId('qr'),
    shortcut: cleanShortcut,
    title: input.title.trim(),
    body: input.body.trim(),
    category: input.category.trim() || 'general',
    usage_count: 0,
    created_at: nowIso(),
  };
  await idbSet(IDB_QUICK_REPLIES_KEY, [created, ...list]);
  return created;
}

export async function deleteLocalQuickReply(id: string): Promise<void> {
  const list = await loadLocalQuickReplies();
  await idbSet(
    IDB_QUICK_REPLIES_KEY,
    list.filter((r) => r.id !== id),
  );
}

// ---------- AI Playground & Moderation Local Simulator ----------

export async function loadLocalAiTranscript(): Promise<LocalPlaygroundTurn[]> {
  const saved = await idbGet<LocalPlaygroundTurn[]>(IDB_AI_PLAYGROUND_KEY);
  return Array.isArray(saved) ? saved : [];
}

export async function saveLocalAiTranscript(turns: LocalPlaygroundTurn[]): Promise<void> {
  await idbSet(IDB_AI_PLAYGROUND_KEY, turns.slice(-40));
}

export async function simulateLocalAiPlaygroundReply(args: {
  message: string;
  provider?: string;
  model?: string;
  companyProfile?: string | null;
  blockedTerms?: string[];
}): Promise<{
  reply: string;
  flagged: boolean;
  provider: string;
  model: string;
  mode: string;
  latencyMs: number;
}> {
  const t0 = Date.now();
  const tables = await hydrateTables();
  const mod = analyzeAndModerateText({
    text: args.message,
    customBlockedTerms: args.blockedTerms,
  });

  let reply = '';
  const flagged = !mod.safeToAutoReply;

  if (!mod.safeToAutoReply) {
    reply = `[Safety Guard Triggered — ${mod.categories.join(', ')}] This message was held for human agent review because it matched restricted terms (${mod.blockedHits.join(', ')}). Polite customer escalation has been queued.`;
  } else {
    const lead = classifyLeadIntent(args.message);
    const brandNote = args.companyProfile?.trim()
      ? args.companyProfile.split('.')[0].trim()
      : 'WACRM Omnichannel SaaS';
    if (lead.intent === 'pricing') {
      reply = `Hi there! At ${brandNote}, plans include WhatsApp, Instagram, and Facebook routing in one shared workspace. Would you like a quick tailored quote based on your team size?`;
    } else if (lead.intent === 'demo') {
      reply = `We would love to show you ${brandNote} live! Share two time windows that suit you tomorrow and we will confirm your 15-minute walkthrough.`;
    } else {
      reply = `Thanks for messaging ${brandNote}! Happy to help with "${args.message.trim().slice(0, 80)}". Let us know your goal or preferred channel and our team will assist right away.`;
    }
  }

  const logs = (tables.ai_usage_log ??= []);
  logs.unshift({
    id: makeId('log'),
    account_id: DUMMY_ACCOUNT_ID,
    conversation_id: null,
    mode: flagged ? 'blocked' : 'local_simulator',
    task_type: 'playground',
    provider: args.provider || 'local-simulator',
    model: args.model || 'wacrm-safety-sim',
    prompt_tokens: Math.max(12, Math.ceil(args.message.length / 4)),
    completion_tokens: Math.max(16, Math.ceil(reply.length / 4)),
    total_tokens: Math.max(28, Math.ceil((args.message.length + reply.length) / 4)),
    estimated_cost_usd: 0,
    cache_hit: false,
    created_at: nowIso(),
  });
  await saveTables();

  return {
    reply,
    flagged,
    provider: args.provider || 'local-simulator',
    model: args.model || 'wacrm-safety-sim',
    mode: flagged ? 'moderated_escalation' : 'local_simulation',
    latencyMs: Math.max(12, Date.now() - t0),
  };
}

// ---------- Automations & Flows Simulation Runners ----------

export async function simulateAutomationExecution(args: {
  automationId: string;
  sampleMessage?: string;
}): Promise<SimulationExecutionResult> {
  const tables = await hydrateTables();
  const automations = (tables.automations ??= []);
  const logs = (tables.automation_logs ??= []);
  const idx = automations.findIndex((a) => String(a.id) === args.automationId);
  const auto = idx >= 0 ? automations[idx] : null;
  const now = nowIso();

  if (!auto) {
    return {
      ok: false,
      targetName: 'Unknown automation',
      steps: [],
      warnings: ['Automation not found in local store.'],
      executedAt: now,
    };
  }

  const actions = Array.isArray(auto.actions) ? (auto.actions as Array<Record<string, unknown>>) : [];
  const steps: SimulationStepResult[] = [
    {
      step: 1,
      nodeKey: 'trigger',
      nodeType: String(auto.trigger_type || 'trigger'),
      summary: args.sampleMessage?.trim()
        ? `Matched trigger "${String(auto.trigger_type)}" against "${args.sampleMessage.trim().slice(0, 60)}"`
        : `Triggered "${String(auto.trigger_type)}" on simulated inbound contact Elena Rostova`,
    },
    ...actions.map((act, index) => ({
      step: index + 2,
      nodeKey: `action-${index + 1}`,
      nodeType: String(act.type || 'action'),
      summary: `Executed action "${String(act.type || 'step')}" in simulated local mode`,
    })),
  ];

  const prevCount = Number(auto.execution_count ?? auto.run_count ?? 0);
  automations[idx] = {
    ...auto,
    run_count: prevCount + 1,
    execution_count: prevCount + 1,
    last_executed_at: now,
    updated_at: now,
  };

  logs.unshift({
    id: makeId('alog'),
    account_id: DUMMY_ACCOUNT_ID,
    automation_id: String(auto.id),
    contact_id: 'contact-1',
    status: 'success',
    trigger_event: String(auto.trigger_type || 'manual_simulation'),
    steps_executed: steps.map((s) => ({
      step_index: s.step - 1,
      type: s.nodeType,
      status: 'completed',
    })),
    error_message: null,
    created_at: now,
  });

  await saveTables();
  return {
    ok: true,
    targetName: String(auto.name || 'Automation'),
    steps,
    warnings: [],
    executedAt: now,
  };
}

export async function simulateFlowExecution(args: {
  flowId: string;
  sampleInput?: string;
}): Promise<SimulationExecutionResult> {
  const tables = await hydrateTables();
  const flows = (tables.flows ??= []);
  const nodes = (tables.flow_nodes ??= []);
  const idx = flows.findIndex((f) => String(f.id) === args.flowId);
  const flow = idx >= 0 ? flows[idx] : null;
  const now = nowIso();

  if (!flow) {
    return {
      ok: false,
      targetName: 'Unknown flow',
      steps: [],
      warnings: ['Flow not found in local store.'],
      executedAt: now,
    };
  }

  const flowNodes = nodes.filter((n) => String(n.flow_id) === args.flowId);
  const byKey = new Map<string, Record<string, unknown>>();
  for (const n of flowNodes) {
    byKey.set(String(n.node_key), n);
  }

  const steps: SimulationStepResult[] = [];
  const warnings: string[] = [];
  const visited = new Set<string>();
  let currentKey: string | null = String(flow.entry_node_id || 'start');

  if (!byKey.has(currentKey) && flowNodes.length > 0) {
    const startNode = flowNodes.find((n) => n.node_type === 'start') ?? flowNodes[0];
    currentKey = String(startNode.node_key);
    warnings.push(`Entry node "${String(flow.entry_node_id)}" was missing; started at "${currentKey}".`);
  }

  while (currentKey && steps.length < 15) {
    if (visited.has(currentKey)) {
      warnings.push(`Stopped traversal to prevent loop at "${currentKey}".`);
      break;
    }
    visited.add(currentKey);
    const node = byKey.get(currentKey);
    if (!node) {
      warnings.push(`Missing target node "${currentKey}".`);
      break;
    }

    const cfg = (node.config && typeof node.config === 'object' ? node.config : {}) as Record<
      string,
      unknown
    >;
    const nodeType = String(node.node_type || 'node');
    let summary = `Visited ${nodeType}`;
    let nextKey: string | null =
      typeof cfg.next_node_key === 'string' && cfg.next_node_key ? cfg.next_node_key : null;

    if (nodeType === 'send_buttons') {
      const buttons = Array.isArray(cfg.buttons) ? (cfg.buttons as Array<Record<string, unknown>>) : [];
      const needle = (args.sampleInput || '').trim().toLowerCase();
      const chosen =
        (needle
          ? buttons.find((b) => String(b.title || '').toLowerCase().includes(needle))
          : null) ?? buttons[0];
      summary = `Sent "${String(cfg.text || 'Menu').slice(0, 48)}" -> simulated option "${String(chosen?.title || 'None')}"`;
      if (chosen && typeof chosen.next_node_key === 'string' && chosen.next_node_key) {
        nextKey = chosen.next_node_key;
      }
    } else if (nodeType === 'send_message' || nodeType === 'ask_question') {
      summary = `Sent "${String(cfg.text || cfg.prompt || nodeType).slice(0, 60)}"`;
    } else if (nodeType === 'handoff') {
      summary = `Handed off to human team (${String(cfg.note || 'Agent queue')})`;
      nextKey = null;
    }

    steps.push({
      step: steps.length + 1,
      nodeKey: currentKey,
      nodeType,
      summary,
    });
    currentKey = nextKey;
  }

  const prevCount = Number(flow.execution_count ?? 0);
  flows[idx] = {
    ...flow,
    execution_count: prevCount + 1,
    last_executed_at: now,
    updated_at: now,
  };
  await saveTables();

  return {
    ok: steps.length > 0 && warnings.length === 0,
    targetName: String(flow.name || 'Flow'),
    steps,
    warnings,
    executedAt: now,
  };
}
