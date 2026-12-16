import type { SupabaseClient } from '@supabase/supabase-js'
import { extractTemplateVariables } from '@/lib/whatsapp/template-validators'
import { renderTemplateBody } from '@/lib/whatsapp/template-body'

export interface WorkspaceTemplateItem {
  id?: string
  name: string
  language?: string | null
  category?: string | null
  status?: string | null
  body_text: string
  header_type?: string | null
  header_media_url?: string | null
  sample_values?: unknown
}

export interface WorkspaceQuickReplyItem {
  id?: string
  title: string
  kind?: string | null
  content_text?: string | null
}

export interface WorkspaceProductItem {
  id?: string
  name: string
  category?: string | null
  price_usd?: number | null
  currency?: string | null
  availability_status?: string | null
  available_qty?: number | null
  keywords?: string[] | null
}

export interface WorkspaceReplyContext {
  templates: WorkspaceTemplateItem[]
  quickReplies: WorkspaceQuickReplyItem[]
  products: WorkspaceProductItem[]
}

export interface MatchedTemplateReply {
  source: 'template' | 'quick_reply'
  templateName: string | null
  templateLanguage: string | null
  headerMediaUrl: string | null
  text: string
  score: number
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are',
  'can', 'have', 'want', 'need', 'please', 'about', 'what', 'how', 'when',
  'could', 'would', 'will', 'they', 'them', 'into', 'here', 'just',
])

const INTENT_BUCKETS: Record<string, string[]> = {
  pricing: ['price', 'pricing', 'cost', 'plan', 'plans', 'quote', 'budget', 'fee', 'inr', 'usd', 'rate', 'seat', 'seats'],
  demo: ['demo', 'walkthrough', 'call', 'book', 'booking', 'meeting', 'schedule', 'slot', 'tomorrow', 'today', 'trial'],
  product: ['stock', 'available', 'availability', 'tv', 'qled', 'soundbar', 'product', 'order', 'buy', 'catalog', 'showroom', 'unit', 'units'],
  routing: ['instagram', 'whatsapp', 'facebook', 'sync', 'route', 'routing', 'queue', 'enterprise', 'omnichannel', 'dm', 'dms', 'setup', 'integrate', 'automation'],
  greeting: ['hi', 'hello', 'hey', 'hii', 'hola', 'namaste', 'start'],
}

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
}

function detectIntents(tokens: string[]): Set<string> {
  const intents = new Set<string>()
  const set = new Set(tokens)
  for (const [intent, words] of Object.entries(INTENT_BUCKETS)) {
    if (words.some((w) => set.has(w))) intents.add(intent)
  }
  return intents
}

function safeSampleBody(sampleValues: unknown): string[] {
  if (!sampleValues || typeof sampleValues !== 'object') return []
  const body = (sampleValues as { body?: unknown }).body
  if (!Array.isArray(body)) return []
  return body.filter((v): v is string => typeof v === 'string')
}

export function renderTemplateWithDefaults(
  template: Pick<WorkspaceTemplateItem, 'body_text' | 'sample_values'>,
  opts: {
    contactName?: string | null
    companyName?: string | null
    matchedProduct?: WorkspaceProductItem | null
  } = {},
): string {
  const vars = extractTemplateVariables(template.body_text)
  if (vars.length === 0) return template.body_text

  const samples = safeSampleBody(template.sample_values)
  const firstName =
    typeof opts.contactName === 'string' && opts.contactName.trim()
      ? opts.contactName.trim().split(/\s+/)[0]
      : 'there'

  const resolved = vars.map((key, idx) => {
    const lower = key.toLowerCase()
    if (
      lower === '1' ||
      lower.includes('name') ||
      lower.includes('customer') ||
      lower.includes('client')
    ) {
      return firstName
    }
    if (lower.includes('company') || lower.includes('brand')) {
      return opts.companyName?.trim() || samples[idx] || 'our team'
    }
    if (lower.includes('product') || lower.includes('item')) {
      return opts.matchedProduct?.name || samples[idx] || 'your requested item'
    }
    if (lower.includes('price') && opts.matchedProduct?.price_usd != null) {
      const curr = opts.matchedProduct.currency === 'INR' ? '₹' : '$'
      return `${curr}${opts.matchedProduct.price_usd}`
    }
    if (lower.includes('time') || lower.includes('slot') || lower.includes('date')) {
      return samples[idx] || 'tomorrow at 2:00 PM'
    }
    return samples[idx] || (idx === 0 ? firstName : 'the details')
  })

  return renderTemplateBody(template.body_text, resolved)
}

export async function loadWorkspaceReplyContext(
  db: SupabaseClient,
  accountId: string,
): Promise<WorkspaceReplyContext> {
  const ctx: WorkspaceReplyContext = {
    templates: [],
    quickReplies: [],
    products: [],
  }

  try {
    const { data } = await db
      .from('message_templates')
      .select('id, name, language, category, status, body_text, header_type, header_media_url, sample_values')
      .eq('account_id', accountId)
      .eq('status', 'APPROVED')
    if (Array.isArray(data)) {
      ctx.templates = (data as WorkspaceTemplateItem[]).filter(
        (r) => typeof r?.name === 'string' && typeof r?.body_text === 'string',
      )
    }
  } catch {
    // Minimal test fakes may not stub message_templates.
  }

  try {
    const { data } = await db
      .from('quick_replies')
      .select('id, title, kind, content_text')
      .eq('account_id', accountId)
    if (Array.isArray(data)) {
      ctx.quickReplies = (data as WorkspaceQuickReplyItem[]).filter(
        (r) => typeof r?.title === 'string' && typeof r?.content_text === 'string' && r.content_text.trim().length > 0,
      )
    }
  } catch {
    // Minimal test fakes may not stub quick_replies.
  }

  try {
    const { data } = await db
      .from('products')
      .select('id, name, category, price_usd, currency, availability_status, available_qty, keywords')
      .eq('account_id', accountId)
    if (Array.isArray(data)) {
      ctx.products = (data as WorkspaceProductItem[]).filter(
        (r) => typeof r?.name === 'string',
      )
    }
  } catch {
    // Minimal test fakes may not stub products.
  }

  return ctx
}

export function matchProductForQuery(
  query: string,
  products: WorkspaceProductItem[],
): WorkspaceProductItem | null {
  if (!query.trim() || products.length === 0) return null
  const qLower = query.toLowerCase()
  const qTokens = new Set(tokenize(query))

  let best: { item: WorkspaceProductItem; score: number } | null = null
  for (const p of products) {
    let score = 0
    const nameTokens = tokenize(p.name)
    for (const nt of nameTokens) {
      if (qTokens.has(nt)) score += 2
    }
    for (const kw of p.keywords ?? []) {
      const kwLower = String(kw).toLowerCase()
      if (qLower.includes(kwLower)) score += 3
    }
    if (p.category && qLower.includes(p.category.toLowerCase())) score += 1
    if (score >= 3 && (!best || score > best.score)) {
      best = { item: p, score }
    }
  }
  return best?.item ?? null
}

export function matchApprovedTemplateReply(args: {
  query: string
  contactName?: string | null
  companyName?: string | null
  channel?: string | null
  context: WorkspaceReplyContext
}): MatchedTemplateReply | null {
  const { query, contactName, companyName, context } = args
  const qLower = query.toLowerCase().trim()
  if (!qLower) return null

  const tokens = tokenize(qLower)
  const intents = detectIntents(tokens)
  const matchedProduct = matchProductForQuery(query, context.products)

  let bestTemplate: { item: WorkspaceTemplateItem; score: number } | null = null

  for (const tpl of context.templates) {
    const hay = `${tpl.name.replace(/_/g, ' ')} ${tpl.category ?? ''} ${tpl.body_text}`.toLowerCase()
    const hayTokens = new Set(tokenize(hay))
    let score = 0

    for (const tok of tokens) {
      if (hayTokens.has(tok)) score += 2
    }

    for (const intent of intents) {
      if (intent === 'greeting') {
        if (tpl.name.toLowerCase().includes('welcome') || tpl.name.toLowerCase().includes('greet')) {
          score += 5
        }
        continue
      }
      const bucketWords = INTENT_BUCKETS[intent] ?? []
      if (bucketWords.some((w) => hayTokens.has(w))) {
        score += 3
      }
      if (tpl.name.toLowerCase().includes(intent)) {
        score += 4
      }
    }

    if (matchedProduct && (tpl.name.toLowerCase().includes('product') || tpl.name.toLowerCase().includes('stock') || hay.includes('{{product}}'))) {
      score += 4
    }

    if (score > (bestTemplate?.score ?? 0)) {
      bestTemplate = { item: tpl, score }
    }
  }

  let bestQuick: { item: WorkspaceQuickReplyItem; score: number } | null = null
  for (const qr of context.quickReplies) {
    if (!qr.content_text) continue
    const hay = `${qr.title} ${qr.content_text}`.toLowerCase()
    const hayTokens = new Set(tokenize(hay))
    let score = 0
    for (const tok of tokens) {
      if (hayTokens.has(tok)) score += 2
    }
    for (const intent of intents) {
      if (intent === 'greeting') continue
      const bucketWords = INTENT_BUCKETS[intent] ?? []
      if (bucketWords.some((w) => hayTokens.has(w))) score += 2
    }
    if (score > (bestQuick?.score ?? 0)) {
      bestQuick = { item: qr, score }
    }
  }

  if (bestTemplate && bestTemplate.score >= 3 && bestTemplate.score >= (bestQuick?.score ?? 0)) {
    const tpl = bestTemplate.item
    let text = renderTemplateWithDefaults(tpl, {
      contactName,
      companyName,
      matchedProduct,
    })

    if (matchedProduct && !text.toLowerCase().includes(matchedProduct.name.toLowerCase())) {
      const curr = matchedProduct.currency === 'INR' ? '₹' : '$'
      const stockInfo =
        matchedProduct.availability_status === 'out_of_stock'
          ? 'currently out of stock (restock alert available)'
          : `in stock (${matchedProduct.available_qty ?? 0} ready to ship)`
      const priceStr =
        matchedProduct.price_usd != null ? ` at ${curr}${matchedProduct.price_usd}` : ''
      text = `${text}\n\n${matchedProduct.name}${priceStr} is ${stockInfo}.`
    }

    return {
      source: 'template',
      templateName: tpl.name,
      templateLanguage: tpl.language ?? 'en',
      headerMediaUrl: tpl.header_media_url ?? null,
      text,
      score: bestTemplate.score,
    }
  }

  if (bestQuick && bestQuick.score >= 3 && bestQuick.item.content_text) {
    return {
      source: 'quick_reply',
      templateName: null,
      templateLanguage: null,
      headerMediaUrl: null,
      text: bestQuick.item.content_text.trim(),
      score: bestQuick.score,
    }
  }

  // Fallback for direct greeting or first approved template when query is short greeting
  if (intents.has('greeting') && context.templates.length > 0) {
    const welcome =
      context.templates.find((t) => t.name.includes('welcome')) ?? context.templates[0]
    return {
      source: 'template',
      templateName: welcome.name,
      templateLanguage: welcome.language ?? 'en',
      headerMediaUrl: welcome.header_media_url ?? null,
      text: renderTemplateWithDefaults(welcome, { contactName, companyName, matchedProduct }),
      score: 2,
    }
  }

  return null
}

export function formatTemplatesForPrompt(
  context: WorkspaceReplyContext,
  opts: { contactName?: string | null; query?: string | null } = {},
): string | null {
  const blocks: string[] = []

  if (opts.query && opts.query.trim()) {
    const matched = matchApprovedTemplateReply({
      query: opts.query,
      contactName: opts.contactName,
      context,
    })
    if (matched) {
      const label = matched.templateName ? `[${matched.templateName}]` : 'Quick Reply'
      blocks.push(
        `Best-matching workspace response for this customer inquiry (${label}):\n${matched.text}\nAdapt this naturally and directly to the client's specific question without raw {{placeholders}}.`,
      )
    }
  }

  if (context.templates.length > 0) {
    const lines = context.templates.slice(0, 8).map((tpl) => {
      const rendered = renderTemplateWithDefaults(tpl, {
        contactName: opts.contactName,
      })
      return `- [${tpl.name}] (${tpl.category ?? 'General'}): ${rendered}`
    })
    blocks.push(
      `Approved message templates available in this workspace (when a template fits the client's inquiry, follow its core message, offer, and CTA naturally without raw {{placeholders}}):\n${lines.join('\n')}`,
    )
  }

  if (context.quickReplies.length > 0) {
    const lines = context.quickReplies.slice(0, 6).map(
      (qr) => `- ${qr.title}: ${qr.content_text}`,
    )
    blocks.push(`Team quick replies:\n${lines.join('\n')}`)
  }

  if (context.products.length > 0) {
    const lines = context.products.slice(0, 8).map((p) => {
      const curr = p.currency === 'INR' ? '₹' : '$'
      const price = p.price_usd != null ? `${curr}${p.price_usd}` : 'contact for pricing'
      const stock =
        p.availability_status === 'out_of_stock'
          ? 'out of stock'
          : `in stock (${p.available_qty ?? 0})`
      return `- ${p.name}: ${price}, ${stock}`
    })
    blocks.push(`Workspace product & plan catalog (reference only for accurate pricing/stock):\n${lines.join('\n')}`)
  }

  return blocks.length > 0 ? blocks.join('\n\n') : null
}
