import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  ApiClientError,
  apiRequest,
  createRequestTracker,
  mapHttpStatusToErrorCode,
} from '../api/client';
import {
  buildRecoveryIdempotencyKey,
  canConvertLeadToDeal,
  classifyInventoryMatch,
  computeProductAvailability,
  findDuplicateRequirement,
  isEligibleForRecoveryMatching,
  isValidRequirementTransition,
  matchRequirementsToProduct,
  prepareRecoveryMessage,
  sanitizeCsvCell,
} from '../requirements/matcher';
import { buildPriorityItems } from '../workforce/scoring';
import { computePlatformReports } from '../workforce/analytics';
import type {
  AfterSalesRecord,
  CustomerRequirement,
  Lead,
  Product,
  RecoveryOpportunity,
} from '@/types';

const nowIso = '2026-12-01T12:00:00.000Z';

const tv70ProductOut: Product = {
  id: 'prod-tv-70',
  account_id: 'acc-1',
  sku: 'QLED-70-4K',
  name: '70-inch QLED 4K Smart TV',
  category: 'Television',
  brand: 'VisionPro',
  model: 'VP-70Q',
  specs: { size: '70-inch', display: 'QLED', resolution: '4K' },
  keywords: ['70-inch', 'tv', 'qled', '4k', 'television'],
  price_usd: 1299,
  currency: 'USD',
  stock_qty: 0,
  reserved_qty: 0,
  available_qty: 0,
  availability_status: 'out_of_stock',
  created_at: nowIso,
  updated_at: nowIso,
};

const tv50ProductIn: Product = {
  id: 'prod-tv-50',
  account_id: 'acc-1',
  sku: 'LED-50-4K',
  name: '50-inch 4K Smart TV',
  category: 'Television',
  brand: 'VisionPro',
  model: 'VP-50L',
  specs: { size: '50-inch', display: 'LED', resolution: '4K' },
  keywords: ['50-inch', 'tv', '4k', 'television'],
  price_usd: 549,
  currency: 'USD',
  stock_qty: 12,
  reserved_qty: 0,
  available_qty: 12,
  availability_status: 'in_stock',
  created_at: nowIso,
  updated_at: nowIso,
};

const reqTv70: CustomerRequirement = {
  id: 'req-tv-70',
  account_id: 'acc-1',
  contact_id: 'con-marcus',
  company_id: 'comp-apex',
  conversation_id: 'conv-5',
  product_id: 'prod-tv-70',
  product_category: 'Television',
  title: '70-inch QLED 4K Smart TV',
  source_quote: 'Customer asked specifically for 70-inch QLED 4K TV.',
  requested_specs: { size: '70-inch', display: 'QLED', resolution: '4K' },
  quantity: 1,
  max_budget_usd: 1500,
  channel: 'whatsapp',
  memory_source: 'customer_stated',
  confidence: 0.98,
  status: 'waiting_for_stock',
  urgency: 'high',
  verified_at: nowIso,
  audit_history: [],
  created_at: nowIso,
  updated_at: nowIso,
};

// A & B: API client error classification, retries, timeouts, abort, and race guard
test('apiClient maps HTTP status codes and enforces GET-only retries', async () => {
  assert.equal(mapHttpStatusToErrorCode(401), 'unauthorized');
  assert.equal(mapHttpStatusToErrorCode(403), 'forbidden');
  assert.equal(mapHttpStatusToErrorCode(404), 'not_found');
  assert.equal(mapHttpStatusToErrorCode(409), 'conflict');
  assert.equal(mapHttpStatusToErrorCode(503), 'server_error');

  const originalFetch = globalThis.fetch;
  let getCalls = 0;
  let postCalls = 0;

  try {
    globalThis.fetch = (async (_url, init) => {
      if ((init?.method ?? 'GET') === 'GET') {
        getCalls += 1;
        if (getCalls < 3) {
          return new Response(JSON.stringify({ error: 'Temporary outage' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      postCalls += 1;
      return new Response(JSON.stringify({ error: 'Server failure' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const okResult = await apiRequest<{ ok: boolean }>('http://localhost/test', {
      method: 'GET',
      retries: 2,
    });
    assert.equal(okResult.ok, true);
    assert.equal(getCalls, 3);

    await assert.rejects(
      () =>
        apiRequest('http://localhost/test', {
          method: 'POST',
          body: { hello: 'world' },
        }),
      (err: unknown) => err instanceof ApiClientError && err.code === 'server_error',
    );
    assert.equal(postCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('apiRequest respects external AbortSignal and createRequestTracker discards stale responses', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => apiRequest('http://localhost/aborted', { signal: controller.signal }),
    (err: unknown) => err instanceof ApiClientError && err.code === 'aborted',
  );

  const tracker = createRequestTracker();
  const t1 = tracker.next();
  assert.equal(tracker.isCurrent(t1.token), true);
  assert.equal(t1.signal.aborted, false);

  const t2 = tracker.next();
  assert.equal(t1.signal.aborted, true);
  assert.equal(tracker.isCurrent(t1.token), false);
  assert.equal(tracker.isCurrent(t2.token), true);

  tracker.cancel();
  assert.equal(t2.signal.aborted, true);
  assert.equal(tracker.isCurrent(t2.token), false);
});

// C: Inventory Availability & Spec Matching Precision (Flagship 70-inch vs 50-inch TV)
test('classifyInventoryMatch never mislabels 50-inch TV as exact match for 70-inch request', () => {
  const wrongSizeMatch = classifyInventoryMatch(reqTv70, tv50ProductIn);
  assert.notEqual(wrongSizeMatch.matchType, 'exact_match');
  assert.equal(wrongSizeMatch.matchType, 'alternative_match');

  // Same size/spec without direct product_id still yields exact_match
  const unlinkedReq: CustomerRequirement = { ...reqTv70, product_id: null };
  const restocked70: Product = { ...tv70ProductOut, stock_qty: 8, availability_status: 'in_stock' };
  const exactViaSpecs = classifyInventoryMatch(unlinkedReq, restocked70);
  assert.equal(exactViaSpecs.matched, true);
  assert.equal(exactViaSpecs.matchType, 'exact_match');

  // Out-of-stock or discontinued never matches
  assert.equal(classifyInventoryMatch(reqTv70, tv70ProductOut).matched, false);
  assert.equal(
    classifyInventoryMatch(reqTv70, { ...restocked70, availability_status: 'discontinued' }).matched,
    false,
  );

  // Over budget exact SKU becomes partial_match
  const tightBudgetReq: CustomerRequirement = { ...reqTv70, max_budget_usd: 999 };
  const overBudget = classifyInventoryMatch(tightBudgetReq, restocked70);
  assert.equal(overBudget.matched, true);
  assert.equal(overBudget.matchType, 'partial_match');
  assert.equal(overBudget.withinBudget, false);
});

test('computeProductAvailability & matchRequirementsToProduct handle restock, idempotency, and expiry', () => {
  assert.deepEqual(
    computeProductAvailability({ stock_qty: 10, reserved_qty: 8, availability_status: 'in_stock' }),
    { availableQty: 2, status: 'low_stock' },
  );
  assert.deepEqual(
    computeProductAvailability({ stock_qty: 5, reserved_qty: 5, availability_status: 'in_stock' }),
    { availableQty: 0, status: 'out_of_stock' },
  );

  const restocked70: Product = { ...tv70ProductOut, stock_qty: 8, availability_status: 'in_stock' };
  const expiredReq: CustomerRequirement = {
    ...reqTv70,
    id: 'req-expired',
    expires_at: '2026-11-01T00:00:00.000Z',
  };
  const convertedReq: CustomerRequirement = {
    ...reqTv70,
    id: 'req-converted',
    status: 'converted',
  };

  assert.equal(isEligibleForRecoveryMatching(expiredReq, Date.parse(nowIso)), false);
  assert.equal(isEligibleForRecoveryMatching(convertedReq, Date.parse(nowIso)), false);

  const firstRun = matchRequirementsToProduct({
    product: restocked70,
    requirements: [reqTv70, expiredReq, convertedReq],
    existingOpportunities: [],
    triggerEvent: 'product_restocked',
    nowIso,
  });

  assert.equal(firstRun.length, 1);
  assert.equal(firstRun[0].match_type, 'exact_match');
  assert.equal(firstRun[0].status, 'ready_to_contact');
  assert.equal(firstRun[0].estimated_value_usd, 1299);
  assert.equal(
    firstRun[0].idempotency_key,
    buildRecoveryIdempotencyKey(reqTv70.id, restocked70.id, 'exact_match'),
  );

  // Re-running with existing active opportunity deduplicates cleanly
  const secondRun = matchRequirementsToProduct({
    product: restocked70,
    requirements: [reqTv70],
    existingOpportunities: firstRun as RecoveryOpportunity[],
    triggerEvent: 'product_restocked',
    nowIso,
  });
  assert.equal(secondRun.length, 0);

  const msg = prepareRecoveryMessage({
    contactName: 'Marcus Vance',
    productName: restocked70.name,
    priceUsd: restocked70.price_usd,
    availableQty: 8,
    matchType: 'exact_match',
    channel: 'whatsapp',
  });
  assert.match(msg, /Hi Marcus/);
  assert.match(msg, /70-inch QLED 4K Smart TV/);
});

// D: Duplicate guards & lifecycle transitions
test('findDuplicateRequirement, isValidRequirementTransition, and canConvertLeadToDeal enforce integrity', () => {
  const dup = findDuplicateRequirement([reqTv70], {
    contact_id: 'con-marcus',
    product_id: 'prod-tv-70',
    title: 'Another label',
  });
  assert.equal(dup?.id, 'req-tv-70');

  const noDup = findDuplicateRequirement([reqTv70], {
    contact_id: 'con-other',
    product_id: 'prod-tv-70',
    title: '70-inch QLED 4K Smart TV',
  });
  assert.equal(noDup, null);

  assert.equal(isValidRequirementTransition('converted', 'lost'), false);
  assert.equal(isValidRequirementTransition('converted', 'followup_scheduled'), true);

  const freshLead: Lead = {
    id: 'lead-1',
    account_id: 'acc-1',
    name: 'Alex',
    source: 'whatsapp',
    stage: 'qualified',
    score: 80,
    created_at: nowIso,
    updated_at: nowIso,
  };
  assert.equal(canConvertLeadToDeal(freshLead).allowed, true);
  assert.equal(
    canConvertLeadToDeal({ ...freshLead, deal_id: 'deal-99' }).allowed,
    false,
  );
  assert.equal(
    canConvertLeadToDeal({ ...freshLead, stage: 'won' }).allowed,
    false,
  );
});

// E & F: Priority Queue Ranking & Recovery/Retention Analytics
test('buildPriorityItems & computePlatformReports surface recovery revenue and after-sales health', () => {
  const opp: RecoveryOpportunity = {
    id: 'opp-1',
    account_id: 'acc-1',
    requirement_id: reqTv70.id,
    contact_id: reqTv70.contact_id,
    product_id: 'prod-tv-70',
    channel: 'whatsapp',
    match_type: 'exact_match',
    match_score: 100,
    match_reason: 'Restocked 8 units',
    status: 'ready_to_contact',
    trigger_event: 'product_restocked',
    estimated_value_usd: 1299,
    inventory_available_qty: 8,
    idempotency_key: 'rec:req-tv-70:prod-tv-70:exact_match',
    created_at: nowIso,
    updated_at: nowIso,
  };

  const complaint: AfterSalesRecord = {
    id: 'as-1',
    account_id: 'acc-1',
    contact_id: 'con-1',
    record_type: 'complaint',
    title: 'Damaged HDMI port on delivery',
    status: 'open',
    priority: 'urgent',
    csat_score: 2,
    purchase_value_usd: 899,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const priorities = buildPriorityItems({
    conversations: [],
    leads: [],
    tasks: [],
    campaigns: [],
    recommendations: [],
    recoveryOpportunities: [opp],
    afterSalesRecords: [complaint],
    nowMs: Date.parse(nowIso),
  });
  assert.equal(priorities.some((p) => p.kind === 'recovery_opportunity' && p.urgency === 'critical'), true);
  assert.equal(priorities.some((p) => p.kind === 'after_sales_urgent'), true);

  const report = computePlatformReports({
    contacts: [],
    leads: [],
    deals: [],
    campaigns: [],
    tasks: [],
    automations: [],
    conversations: [],
    members: [],
    requirements: [reqTv70],
    recoveryOpportunities: [{ ...opp, status: 'converted' }],
    afterSalesRecords: [complaint, { ...complaint, id: 'as-2', status: 'resolved', csat_score: 5 }],
    products: [{ ...tv70ProductOut, stock_qty: 7, availability_status: 'in_stock' }, tv50ProductIn],
    days: 30,
    nowMs: Date.parse(nowIso),
  });

  assert.equal(report.recovery.converted, 1);
  assert.equal(report.recovery.recoveredRevenueUsd, 1299);
  assert.equal(report.recovery.recoveryConversionRatePercent, 100);
  assert.equal(report.retention.avgCsat, 3.5);
  assert.equal(report.retention.openTickets, 1);
  assert.equal(report.inventory.totalAvailableUnits, 19);
});

// G: CSV Formula Injection Neutralization & High-Scale Performance
test('sanitizeCsvCell neutralizes spreadsheet formula injection and matching scales cleanly to 2,000 intents', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  assert.equal(sanitizeCsvCell('+1+1'), '"\'+1+1"');
  assert.equal(sanitizeCsvCell('-2+3'), '"\'-2+3"');
  assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), '"\'@SUM(A1:A2)"');
  assert.equal(sanitizeCsvCell('Normal Text'), '"Normal Text"');

  const bulkReqs: CustomerRequirement[] = Array.from({ length: 2000 }, (_, idx) => ({
    ...reqTv70,
    id: `req-bulk-${idx}`,
    product_id: idx % 5 === 0 ? 'prod-tv-70' : null,
  }));

  const restocked: Product = { ...tv70ProductOut, stock_qty: 50, availability_status: 'in_stock' };
  const startMs = performance.now();
  const matched = matchRequirementsToProduct({
    product: restocked,
    requirements: bulkReqs,
    existingOpportunities: [],
    triggerEvent: 'product_restocked',
    nowIso,
  });
  const elapsedMs = performance.now() - startMs;

  assert.equal(matched.length, 2000);
  assert.ok(elapsedMs < 500, `Expected <500ms for 2,000 requirements, took ${elapsedMs.toFixed(1)}ms`);
});
