import { test } from 'vitest';
import assert from "node:assert/strict";
import { handleDummySupabaseRequest, resetDummyState } from "./dummy-store";
import { encrypt, decrypt } from "@/lib/whatsapp/encryption";

test("filter_contacts_by_tags filters by tag id and search query with total_count", () => {
  resetDummyState();
  const vipRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/filter_contacts_by_tags",
    method: "POST",
    body: {
      p_tag_ids: ["tag-1"],
      p_search: "%%",
      p_limit: 25,
      p_offset: 0,
    },
  });

  assert.equal(vipRes.status, 200);
  const vipRows = vipRes.body as Array<{ contact: { id: string; name: string }; total_count: number }>;
  assert.equal(vipRows.length, 1);
  assert.equal(vipRows[0].contact.id, "contact-2");
  assert.equal(vipRows[0].contact.name, "Mateo Silva");
  assert.equal(vipRows[0].total_count, 1);

  const searchRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/filter_contacts_by_tags",
    method: "POST",
    body: {
      p_tag_ids: ["tag-1", "tag-2"],
      p_search: "%Elena%",
      p_limit: 25,
      p_offset: 0,
    },
  });
  const searchRows = searchRes.body as Array<{ contact: { name: string }; total_count: number }>;
  assert.equal(searchRows.length, 1);
  assert.equal(searchRows[0].contact.name, "Elena Rostova");
  assert.equal(searchRows[0].total_count, 1);
});

test("conversations and deals resolve nested contact_tags, stage, and assignee joins", () => {
  const convRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/conversations?select=*,contact:contacts(*,contact_tags(tag_id,tags(*)))&order=last_message_at.desc",
    method: "GET",
  });

  assert.equal(convRes.status, 200);
  const convs = convRes.body as Array<{
    id: string;
    contact?: {
      name: string;
      contact_tags?: Array<{ tag_id: string; tags?: { name: string } | null }>;
    };
  }>;
  assert.ok(convs.length >= 2);
  const first = convs[0];
  assert.ok(first.contact?.name);
  assert.ok(Array.isArray(first.contact?.contact_tags));
  assert.ok(first.contact?.contact_tags?.[0]?.tags?.name);

  const dealsRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/deals?select=*,contact:contacts(*),stage:pipeline_stages(*),assignee:profiles!assigned_to(*)",
    method: "GET",
  });
  assert.equal(dealsRes.status, 200);
  const deals = dealsRes.body as Array<{
    id: string;
    stage?: { name: string } | null;
    contact?: { name: string } | null;
  }>;
  assert.ok(deals.length >= 1);
  assert.ok(deals[0].stage?.name);
  assert.ok(deals[0].contact?.name);
});

test("notifications keep read and read_at synchronized on PATCH", () => {
  const listBefore = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/notifications?select=*&order=created_at.desc",
    method: "GET",
  });
  assert.equal(listBefore.status, 200);
  const rowsBefore = listBefore.body as Array<{
    id: string;
    read?: boolean;
    read_at?: string | null;
  }>;
  const unread = rowsBefore.find((n) => n.read === false || n.read_at === null);
  assert.ok(unread, "expected at least one unread seeded notification");

  const patchRes = handleDummySupabaseRequest({
    url: `https://dummy.supabase.co/rest/v1/notifications?id=eq.${unread.id}`,
    method: "PATCH",
    body: { read: true },
  });
  assert.equal(patchRes.status, 200);
  const patched = (patchRes.body as Array<{ read: boolean; read_at: string | null }>)[0];
  assert.equal(patched.read, true);
  assert.ok(typeof patched.read_at === "string" && patched.read_at.length > 0);

  const revertRes = handleDummySupabaseRequest({
    url: `https://dummy.supabase.co/rest/v1/notifications?id=eq.${unread.id}`,
    method: "PATCH",
    body: { read_at: null },
  });
  const reverted = (revertRes.body as Array<{ read: boolean; read_at: string | null }>)[0];
  assert.equal(reverted.read, false);
  assert.equal(reverted.read_at, null);
});

test("dashboard_overview RPC populates campaigns latestBroadcast and template counts", () => {
  const overviewRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/dashboard_overview",
    method: "POST",
    body: { p_days: 7, p_tz: "UTC" },
  });
  assert.equal(overviewRes.status, 200);
  const overview = overviewRes.body as {
    days: number;
    unit: string;
    kpis: { newConversations: number; broadcastDelivered: number };
    campaigns: {
      latestBroadcast: { name: string; delivered: number } | null;
      templatesApproved: number;
      automationRuns: number;
    };
  };
  assert.equal(overview.days, 7);
  assert.equal(overview.unit, "day");
  assert.ok(overview.campaigns.latestBroadcast);
  assert.ok(overview.campaigns.latestBroadcast.name.length > 0);
  assert.ok(overview.campaigns.templatesApproved >= 2);

  const dayRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/dashboard_overview",
    method: "POST",
    body: { p_days: 1, p_tz: "UTC" },
  }).body as typeof overview;
  const halfMonthRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/dashboard_overview",
    method: "POST",
    body: { p_days: 15, p_tz: "UTC" },
  }).body as typeof overview;
  const monthRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/dashboard_overview",
    method: "POST",
    body: { p_days: 30, p_tz: "UTC" },
  }).body as typeof overview;

  assert.equal(dayRes.days, 1);
  assert.equal(dayRes.unit, "hour");
  assert.equal(halfMonthRes.days, 15);
  assert.equal(monthRes.days, 30);
  assert.ok(dayRes.campaigns.automationRuns < overview.campaigns.automationRuns);
  assert.ok(overview.campaigns.automationRuns < halfMonthRes.campaigns.automationRuns);
  assert.ok(halfMonthRes.campaigns.automationRuns < monthRes.campaigns.automationRuns);
  assert.ok(dayRes.kpis.broadcastDelivered < overview.kpis.broadcastDelivered);
  assert.ok(overview.kpis.broadcastDelivered < halfMonthRes.kpis.broadcastDelivered);
  assert.ok(halfMonthRes.kpis.broadcastDelivered < monthRes.kpis.broadcastDelivered);
});

test("seeded message_templates include body_text and contact_custom_values include custom_field_id", () => {
  const tplRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/message_templates?select=*",
    method: "GET",
  });
  const templates = tplRes.body as Array<{ body_text?: string; category?: string; meta_template_id?: string }>;
  assert.ok(templates.length >= 2);
  assert.ok(typeof templates[0].body_text === "string" && templates[0].body_text.includes("{{1}}"));
  assert.equal(templates[0].category, "Marketing");
  assert.ok(templates[0].meta_template_id);

  const customValsRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/contact_custom_values?select=contact_id,custom_field_id,value",
    method: "GET",
  });
  const customVals = customValsRes.body as Array<{ custom_field_id?: string; value?: string }>;
  assert.equal(customVals[0].custom_field_id, "cf-1");
});

test("replace_flow_graph persists flow metadata and replaces flow_nodes", () => {
  const created = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/flows",
    method: "POST",
    headers: { accept: "application/vnd.pgrst.object+json" },
    body: { name: "Test Flow", trigger_type: "keyword", status: "draft" },
  });
  assert.equal(created.status, 201);
  const flowId = (created.body as { id: string }).id;

  const rpcRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/replace_flow_graph",
    method: "POST",
    body: {
      p_flow_id: flowId,
      p_flow: { name: "Updated Flow", entry_node_id: "start" },
      p_nodes: [
        { node_key: "start", node_type: "start", config: { next_node_key: "end" }, position_x: 10, position_y: 20 },
        { node_key: "end", node_type: "end", config: {}, position_x: 10, position_y: 120 },
      ],
    },
  });
  assert.equal(rpcRes.status, 200);

  const nodesRes = handleDummySupabaseRequest({
    url: `https://dummy.supabase.co/rest/v1/flow_nodes?flow_id=eq.${flowId}`,
    method: "GET",
  });
  const nodes = nodesRes.body as Array<{ node_key: string }>;
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].node_key, "start");
});

test("broadcast delivery lease RPCs, nested and/or filter, and recipient aggregate sync work end-to-end", () => {
  const createRpc = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/create_broadcast_with_recipients",
    method: "POST",
    body: {
      p_name: "API Test",
      p_template_name: "welcome_lead_followup",
      p_template_language: "en",
      p_total_recipients: 2,
      p_contact_ids: ["contact-1", "contact-2"],
      p_template_params: [["Elena"], ["Mateo"]],
    },
  });
  assert.equal(createRpc.status, 200);
  const created = createRpc.body as Array<{ broadcast_id: string; recipient_id: string }>;
  assert.equal(created.length, 2);
  const bid = created[0].broadcast_id;

  const leaseRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/acquire_broadcast_delivery_lease",
    method: "POST",
    body: { p_broadcast_id: bid },
  });
  assert.equal(typeof leaseRes.body, "string");
  const lease = leaseRes.body as string;

  const renewRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/renew_broadcast_delivery_lease",
    method: "POST",
    body: { p_broadcast_id: bid, p_held: lease },
  });
  assert.equal(typeof renewRes.body, "string");

  const inFlightRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/rpc/broadcast_delivery_in_flight",
    method: "POST",
    body: { p_broadcast_id: bid },
  });
  assert.equal(inFlightRes.body, true);

  // Update recipient statuses and verify parent broadcast counts stay in sync
  handleDummySupabaseRequest({
    url: `https://dummy.supabase.co/rest/v1/broadcast_recipients?id=eq.${created[0].recipient_id}`,
    method: "PATCH",
    body: { status: "sent" },
  });
  handleDummySupabaseRequest({
    url: `https://dummy.supabase.co/rest/v1/broadcast_recipients?id=eq.${created[1].recipient_id}`,
    method: "PATCH",
    body: { status: "failed" },
  });
  const bRes = handleDummySupabaseRequest({
    url: `https://dummy.supabase.co/rest/v1/broadcasts?id=eq.${bid}`,
    method: "GET",
    headers: { accept: "application/vnd.pgrst.object+json" },
  });
  const bRow = bRes.body as { sent_count: number; failed_count: number };
  assert.equal(bRow.sent_count, 1);
  assert.equal(bRow.failed_count, 1);

  // Nested and(or(...),or(...)) filter match
  const futureIso = new Date(Date.now() + 3600_000).toISOString();
  const staleCheck = handleDummySupabaseRequest({
    url: `https://dummy.supabase.co/rest/v1/broadcasts?id=eq.${bid}&or=${encodeURIComponent(`and(or(delivery_locked_at.is.null,delivery_locked_at.lt.${futureIso}),or(delivery_lease_until.is.null,delivery_lease_until.lt.${futureIso}))`)}`,
    method: "GET",
  });
  assert.equal((staleCheck.body as unknown[]).length, 1);
});

test("HEAD count=exact returns content-range header and encrypt/decrypt works without ENCRYPTION_KEY", () => {
  const headRes = handleDummySupabaseRequest({
    url: "https://dummy.supabase.co/rest/v1/message_templates?select=id",
    method: "HEAD",
    headers: { prefer: "count=exact" },
  });
  assert.equal(headRes.status, 200);
  assert.match(headRes.headers["content-range"] || "", /^0-\d+\/\d+$/);

  const cipher = encrypt("local-secret-token");
  assert.equal(decrypt(cipher), "local-secret-token");
});

test("ensureBrowserDummyHydrated discards stale pre-v2 IndexedDB tables and preserves v2 user state", async () => {
  const { idbClearAll, idbGet, idbSet } = await import("@/lib/data-provider/indexeddb");
  const {
    ensureBrowserDummyHydrated,
    isMutatingDummyRequest,
    resetBrowserHydrationStateForTests,
  } = await import("./client");
  const { DUMMY_SEED_VERSION, getDummyState } = await import("./dummy-store");

  assert.equal(
    isMutatingDummyRequest("https://dummy.supabase.co/rest/v1/rpc/dashboard_overview", "POST"),
    false,
  );
  assert.equal(
    isMutatingDummyRequest("https://dummy.supabase.co/rest/v1/contacts", "POST"),
    true,
  );

  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {};
  try {
    await idbClearAll();
    resetBrowserHydrationStateForTests();

    // Simulate stale IndexedDB snapshot from before DUMMY_SEED_VERSION=2
    await idbSet("wacrm:supabase_dummy_tables", {
      contacts: [{ id: "stale-only", name: "Old Seed", created_at: new Date().toISOString() }],
    });

    await ensureBrowserDummyHydrated();
    const freshTables = getDummyState().tables;
    assert.ok(freshTables.contacts.length >= 6, "stale pre-v2 cache should be replaced by fresh seed");
    assert.equal(freshTables.contacts.some((c) => c.id === "stale-only"), false);
    assert.equal(await idbGet<number>("wacrm:supabase_dummy_seed_version"), DUMMY_SEED_VERSION);

    // Once seed version matches, valid persisted tables should be hydrated
    resetBrowserHydrationStateForTests();
    await idbSet("wacrm:supabase_dummy_tables", {
      contacts: [{ id: "v2-custom", name: "User Contact", created_at: new Date().toISOString() }],
    });
    await idbSet("wacrm:supabase_dummy_seed_version", DUMMY_SEED_VERSION);
    await ensureBrowserDummyHydrated();
    assert.equal(getDummyState().tables.contacts.some((c) => c.id === "v2-custom"), true);

    await idbClearAll();
    resetDummyState();
    resetBrowserHydrationStateForTests();
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});
