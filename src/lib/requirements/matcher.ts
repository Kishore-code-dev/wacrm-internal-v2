import type {
  ChannelType,
  Contact,
  CustomerRequirement,
  Lead,
  MemorySourceType,
  Product,
  ProductAvailabilityStatus,
  RecoveryMatchType,
  RecoveryOpportunity,
  RecoveryOpportunityStatus,
  RequirementStatus,
} from '@/types';
import { formatCurrency } from '@/lib/currency';

export const REQUIREMENT_STATUSES: readonly RequirementStatus[] = [
  'detected',
  'pending_verification',
  'qualified',
  'waiting_for_stock',
  'waiting_for_price',
  'waiting_for_supplier',
  'waiting_for_launch',
  'waiting_for_customer',
  'followup_scheduled',
  'matching_opportunity_found',
  'reengagement_recommended',
  'converted',
  'lost',
  'cancelled',
  'expired',
  'on_hold',
] as const;

export const TERMINAL_REQUIREMENT_STATUSES: ReadonlySet<RequirementStatus> = new Set([
  'converted',
  'lost',
  'cancelled',
  'expired',
]);

export const MEMORY_SOURCE_LABELS: Record<MemorySourceType, string> = {
  customer_stated: 'Customer Explicitly Stated',
  ai_extracted: 'AI Extracted',
  employee_verified: 'Employee Verified',
  system_inferred: 'System Inferred',
  uncertain: 'Uncertain · Needs Review',
};

export function isValidRequirementStatus(value: unknown): value is RequirementStatus {
  return (
    typeof value === 'string' &&
    (REQUIREMENT_STATUSES as readonly string[]).includes(value)
  );
}

export function computeProductAvailability(
  product: Pick<Product, 'stock_qty' | 'reserved_qty' | 'availability_status'>,
): {
  availableQty: number;
  status: ProductAvailabilityStatus;
} {
  const stock = Math.max(0, Math.floor(Number(product.stock_qty ?? 0)));
  const reserved = Math.max(0, Math.min(stock, Math.floor(Number(product.reserved_qty ?? 0))));
  const availableQty = Math.max(0, stock - reserved);

  if (product.availability_status === 'discontinued') {
    return { availableQty: 0, status: 'discontinued' };
  }
  if (product.availability_status === 'pre_order' && availableQty === 0) {
    return { availableQty: 0, status: 'pre_order' };
  }
  if (availableQty === 0) {
    return {
      availableQty: 0,
      status: product.availability_status === 'backordered' ? 'backordered' : 'out_of_stock',
    };
  }
  if (availableQty <= 3) {
    return { availableQty, status: 'low_stock' };
  }
  return { availableQty, status: 'in_stock' };
}

function normalizeSpecValue(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

export interface MatchEvaluationResult {
  matched: boolean;
  matchType: RecoveryMatchType | null;
  score: number;
  reason: string;
  availableQty: number;
  withinBudget: boolean;
}

/**
 * Deterministic inventory & specification matching engine.
 * - Never mistakes a 50-inch TV for a 70-inch TV exact match!
 * - Explicitly distinguishes Exact Match, Partial Match, and Alternative Match.
 * - Enforces live stock availability and optional budget cap.
 */
export function classifyInventoryMatch(
  requirement: Pick<
    CustomerRequirement,
    'id' | 'product_id' | 'product_category' | 'title' | 'requested_specs' | 'quantity' | 'max_budget_usd' | 'status'
  >,
  product: Product,
): MatchEvaluationResult {
  const { availableQty, status: stockStatus } = computeProductAvailability(product);
  if (stockStatus === 'discontinued' || availableQty < Math.max(1, requirement.quantity || 1)) {
    return {
      matched: false,
      matchType: null,
      score: 0,
      reason:
        stockStatus === 'discontinued'
          ? 'Product is discontinued'
          : `Insufficient available stock (${availableQty} available, ${requirement.quantity} needed)`,
      availableQty,
      withinBudget: true,
    };
  }

  const maxBudget = requirement.max_budget_usd;
  const withinBudget =
    maxBudget === null ||
    maxBudget === undefined ||
    !Number.isFinite(Number(maxBudget)) ||
    Number(product.price_usd) <= Number(maxBudget);

  const cur = product.currency || 'INR';
  // Direct product link
  if (requirement.product_id && requirement.product_id === product.id) {
    if (withinBudget) {
      return {
        matched: true,
        matchType: 'exact_match',
        score: 100,
        reason: `Exact requested SKU "${product.name}" is back in stock (${availableQty} available at ${formatCurrency(Number(product.price_usd || 0), cur)}).`,
        availableQty,
        withinBudget: true,
      };
    }
    return {
      matched: true,
      matchType: 'partial_match',
      score: 74,
      reason: `Exact SKU "${product.name}" is in stock (${availableQty} available), but price (${formatCurrency(Number(product.price_usd || 0), cur)}) exceeds target budget (${formatCurrency(Number(maxBudget || 0), cur)}).`,
      availableQty,
      withinBudget: false,
    };
  }

  // Category check
  const reqCat = normalizeSpecValue(requirement.product_category);
  const prodCat = normalizeSpecValue(product.category);
  const categoryMatches = !reqCat || !prodCat || reqCat === prodCat || prodCat.includes(reqCat) || reqCat.includes(prodCat);
  if (!categoryMatches) {
    return {
      matched: false,
      matchType: null,
      score: 0,
      reason: 'Product category mismatch',
      availableQty,
      withinBudget,
    };
  }

  // Compare requested specifications
  const reqSpecs = requirement.requested_specs ?? {};
  const specEntries = Object.entries(reqSpecs).filter(([, v]) => Boolean(String(v ?? '').trim()));
  let matchedSpecs = 0;
  let mismatchedSpecs = 0;
  const matchedSpecLabels: string[] = [];
  const mismatchedSpecLabels: string[] = [];

  for (const [key, expectedRaw] of specEntries) {
    const expected = normalizeSpecValue(expectedRaw);
    const prodSpecRaw =
      product.specs?.[key] ??
      product.specs?.[key.toLowerCase()] ??
      (key.toLowerCase() === 'brand' ? product.brand : undefined) ??
      (key.toLowerCase() === 'model' ? product.model : undefined);

    if (prodSpecRaw !== undefined && prodSpecRaw !== null && String(prodSpecRaw).trim() !== '') {
      const actual = normalizeSpecValue(prodSpecRaw);
      if (actual === expected || actual.includes(expected) || expected.includes(actual)) {
        matchedSpecs += 1;
        matchedSpecLabels.push(`${key}: ${prodSpecRaw}`);
      } else {
        mismatchedSpecs += 1;
        mismatchedSpecLabels.push(`requested ${key}=${expectedRaw}, available ${prodSpecRaw}`);
      }
    } else {
      // Fallback search in product name/keywords
      const haystack = `${product.name} ${product.model ?? ''} ${(product.keywords ?? []).join(' ')}`.toLowerCase();
      if (haystack.includes(expected)) {
        matchedSpecs += 1;
        matchedSpecLabels.push(`${key}: ${expectedRaw}`);
      } else {
        mismatchedSpecs += 1;
        mismatchedSpecLabels.push(`missing ${key}=${expectedRaw}`);
      }
    }
  }

  const reqTokens = tokenize(requirement.title);
  const prodHaystack = `${product.name} ${product.brand ?? ''} ${product.model ?? ''} ${(product.keywords ?? []).join(' ')}`.toLowerCase();
  const tokenHits = reqTokens.filter((t) => prodHaystack.includes(t)).length;

  if (specEntries.length > 0 && matchedSpecs === specEntries.length && mismatchedSpecs === 0) {
    if (withinBudget) {
      return {
        matched: true,
        matchType: 'exact_match',
        score: 96,
        reason: `Exact specification match (${matchedSpecLabels.join(', ')}) — ${availableQty} units ready at ${formatCurrency(Number(product.price_usd || 0), cur)}.`,
        availableQty,
        withinBudget: true,
      };
    }
    return {
      matched: true,
      matchType: 'partial_match',
      score: 76,
      reason: `Specs match (${matchedSpecLabels.join(', ')}), price ${formatCurrency(Number(product.price_usd || 0), cur)} above ${formatCurrency(Number(maxBudget || 0), cur)} target.`,
      availableQty,
      withinBudget: false,
    };
  }

  if (matchedSpecs > 0 && mismatchedSpecs > 0) {
    return {
      matched: true,
      matchType: 'alternative_match',
      score: Math.max(45, 70 - mismatchedSpecs * 15),
      reason: `Alternative in ${product.category}: ${mismatchedSpecLabels.join('; ')}.`,
      availableQty,
      withinBudget,
    };
  }

  if (tokenHits >= Math.max(2, Math.ceil(reqTokens.length / 2)) && mismatchedSpecs === 0) {
    return {
      matched: true,
      matchType: withinBudget ? 'partial_match' : 'alternative_match',
      score: 78,
      reason: `Keyword & category match in ${product.category} (${availableQty} available at ${formatCurrency(Number(product.price_usd || 0), cur)}).`,
      availableQty,
      withinBudget,
    };
  }

  // Same category fallback (e.g. 50-inch TV when customer wants 70-inch TV)
  if (categoryMatches && specEntries.length > 0) {
    return {
      matched: true,
      matchType: 'alternative_match',
      score: 52,
      reason: `Same category alternative (${product.name}): ${mismatchedSpecLabels.join('; ') || 'different specification'}.`,
      availableQty,
      withinBudget,
    };
  }

  return {
    matched: false,
    matchType: null,
    score: 0,
    reason: 'Insufficient overlap with customer requirement',
    availableQty,
    withinBudget,
  };
}

export function buildRecoveryIdempotencyKey(
  requirementId: string,
  productId: string,
  matchType: RecoveryMatchType,
): string {
  return `rec:${requirementId}:${productId}:${matchType}`;
}

export function isEligibleForRecoveryMatching(
  requirement: Pick<CustomerRequirement, 'status' | 'expires_at'>,
  nowMs = Date.now(),
): boolean {
  if (TERMINAL_REQUIREMENT_STATUSES.has(requirement.status)) return false;
  if (requirement.status === 'on_hold') return false;
  if (requirement.expires_at) {
    const expMs = Date.parse(requirement.expires_at);
    if (Number.isFinite(expMs) && expMs <= nowMs) return false;
  }
  return true;
}

export function matchRequirementsToProduct(args: {
  product: Product;
  requirements: CustomerRequirement[];
  existingOpportunities: RecoveryOpportunity[];
  triggerEvent: string;
  nowIso?: string;
}): Array<Omit<RecoveryOpportunity, 'contact' | 'requirement' | 'product'>> {
  const now = args.nowIso ?? new Date().toISOString();
  const nowMs = Date.parse(now);
  const existingKeys = new Set(
    args.existingOpportunities
      .filter((o) => o.status !== 'rejected' && o.status !== 'expired')
      .map((o) => o.idempotency_key),
  );

  const created: Array<Omit<RecoveryOpportunity, 'contact' | 'requirement' | 'product'>> = [];

  for (const req of args.requirements) {
    if (!isEligibleForRecoveryMatching(req, nowMs)) continue;

    const evalResult = classifyInventoryMatch(req, args.product);
    if (!evalResult.matched || !evalResult.matchType) continue;

    // Only auto-surface Exact or Partial matches automatically, or alternative if budget fits and high relevance
    if (evalResult.matchType === 'alternative_match' && req.product_id && req.product_id !== args.product.id) {
      // Allow alternative suggestion as low-priority/pending verification
    }

    const key = buildRecoveryIdempotencyKey(req.id, args.product.id, evalResult.matchType);
    if (existingKeys.has(key)) continue;

    const nextStatus: RecoveryOpportunityStatus =
      evalResult.matchType === 'exact_match' && evalResult.withinBudget
        ? 'ready_to_contact'
        : 'pending_verification';

    const estimatedValue = Math.max(
      0,
      Number(args.product.price_usd || 0) * Math.max(1, Number(req.quantity || 1)),
    );

    created.push({
      id: `rop-${req.id}-${args.product.id}-${evalResult.matchType}`,
      account_id: req.account_id,
      requirement_id: req.id,
      contact_id: req.contact_id,
      company_id: req.company_id ?? null,
      conversation_id: req.conversation_id ?? null,
      product_id: args.product.id,
      channel: req.channel,
      match_type: evalResult.matchType,
      match_score: evalResult.score,
      match_reason: evalResult.reason,
      status: nextStatus,
      trigger_event: args.triggerEvent,
      estimated_value_usd: estimatedValue,
      prepared_message: prepareRecoveryMessage({
        contactName: req.contact?.name || 'there',
        productName: args.product.name,
        priceUsd: args.product.price_usd,
        availableQty: evalResult.availableQty,
        matchType: evalResult.matchType,
        channel: req.channel,
      }),
      inventory_verified_at: now,
      inventory_available_qty: evalResult.availableQty,
      assigned_to: req.assigned_to ?? null,
      approved_by: null,
      approved_at: null,
      contacted_at: null,
      converted_deal_id: null,
      lost_reason: null,
      expires_at: req.expires_at ?? null,
      idempotency_key: key,
      created_at: now,
      updated_at: now,
    });

    existingKeys.add(key);
  }

  return created;
}

export function prepareRecoveryMessage(opts: {
  contactName: string;
  productName: string;
  priceUsd: number;
  currency?: string;
  availableQty: number;
  matchType: RecoveryMatchType;
  channel: ChannelType | 'website';
}): string {
  const firstName = opts.contactName.trim().split(/\s+/)[0] || 'there';
  const formattedPrice = formatCurrency(opts.priceUsd, opts.currency || 'INR');
  if (opts.matchType === 'exact_match') {
    return `Hi ${firstName}, great news — the ${opts.productName} you asked about is back in stock (${opts.availableQty} available) at ${formattedPrice}. Would you like me to reserve one for you today?`;
  }
  if (opts.matchType === 'partial_match') {
    return `Hi ${firstName}, the ${opts.productName} matching your requirements is available (${opts.availableQty} in stock at ${formattedPrice}). Let me know if you'd like full specs or a quote.`;
  }
  return `Hi ${firstName}, while we check availability on your exact request, we currently have ${opts.productName} in stock at ${formattedPrice} (${opts.availableQty} units ready). Would you like to compare options?`;
}

export function isValidRequirementTransition(
  from: RequirementStatus,
  to: RequirementStatus,
): boolean {
  if (from === to) return true;
  if (from === 'converted') return to === 'on_hold' || to === 'followup_scheduled';
  return true;
}

export function canConvertLeadToDeal(lead: Pick<Lead, 'id' | 'deal_id' | 'converted_at' | 'stage'>): {
  allowed: boolean;
  reason?: string;
} {
  if (lead.deal_id || lead.converted_at || lead.stage === 'won') {
    return {
      allowed: false,
      reason: 'Lead has already been converted into a pipeline deal.',
    };
  }
  return { allowed: true };
}

export function findDuplicateRequirement(
  existing: CustomerRequirement[],
  candidate: {
    contact_id: string;
    product_id?: string | null;
    title: string;
  },
): CustomerRequirement | null {
  const normalizedTitle = candidate.title.trim().toLowerCase();
  return (
    existing.find((r) => {
      if (TERMINAL_REQUIREMENT_STATUSES.has(r.status)) return false;
      if (r.contact_id !== candidate.contact_id) return false;
      if (candidate.product_id && r.product_id && candidate.product_id === r.product_id) {
        return true;
      }
      return r.title.trim().toLowerCase() === normalizedTitle;
    }) ?? null
  );
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmed = raw.trimStart();
  const safe =
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@')
      ? `'${raw}`
      : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function normalizeContactDisplayName(contact?: Partial<Contact> | null): string {
  if (!contact) return 'Unknown Customer';
  return (
    contact.name?.trim() ||
    contact.ig_username?.trim() ||
    contact.fb_profile_name?.trim() ||
    contact.phone?.trim() ||
    contact.email?.trim() ||
    'Unknown Customer'
  );
}
