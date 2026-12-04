import { test } from 'vitest';
import assert from "node:assert/strict";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { dummySupabaseFetch } from "../supabase/dummy-fetch";
import { loadWorkspaceDashboardData } from "./load-workspace";

test("loadWorkspaceDashboardData returns populated seeded data from dummy store", async () => {
  const supabase = createSupabaseClient(
    "https://dummy.supabase.co",
    "dummy-anon-key-for-local-testing",
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: dummySupabaseFetch as typeof fetch },
    },
  );

  const data = await loadWorkspaceDashboardData(supabase, 7, "UTC");
  assert.equal(data.range, 7);
  assert.ok(data.contacts.length >= 3, "expected at least 3 seeded contacts");
  assert.ok(data.channels.length >= 3, "expected at least 3 seeded channels");
  assert.ok(data.stages.length >= 4, "expected seeded pipeline stages");
  assert.ok(data.automations.length >= 1, "expected seeded automations");
  assert.ok(data.leadSignals.length >= 1, "expected seeded lead signals");
  assert.ok(data.activities.length >= 1, "expected seeded recent activities");

  const [r1, r7, r15, r30] = await Promise.all([
    loadWorkspaceDashboardData(supabase, 1, "UTC"),
    loadWorkspaceDashboardData(supabase, 7, "UTC"),
    loadWorkspaceDashboardData(supabase, 15, "UTC"),
    loadWorkspaceDashboardData(supabase, 30, "UTC"),
  ]);

  assert.equal(r1.range, 1);
  assert.equal(r15.range, 15);
  assert.equal(r30.range, 30);

  const sumDeals = (stages: typeof r1.stages) =>
    stages.reduce((s, st) => s + st.totalValue, 0);
  const sumRuns = (autos: typeof r1.automations) =>
    autos.reduce((s, a) => s + a.runCount, 0);

  assert.ok(r1.contacts.length < r7.contacts.length, "7d should include more contacts than 24h");
  assert.ok(r7.contacts.length < r15.contacts.length, "15d should include more contacts than 7d");
  assert.ok(r15.contacts.length < r30.contacts.length, "30d should include more contacts than 15d");

  assert.ok(sumDeals(r1.stages) < sumDeals(r7.stages), "7d pipeline value > 24h");
  assert.ok(sumDeals(r7.stages) < sumDeals(r15.stages), "15d pipeline value > 7d");
  assert.ok(sumDeals(r15.stages) < sumDeals(r30.stages), "30d pipeline value > 15d");

  assert.ok(sumRuns(r1.automations) < sumRuns(r7.automations), "7d automation runs > 24h");
  assert.ok(sumRuns(r7.automations) < sumRuns(r15.automations), "15d automation runs > 7d");
  assert.ok(sumRuns(r15.automations) < sumRuns(r30.automations), "30d automation runs > 15d");

  assert.equal(r1.latestBroadcastState, null, "no broadcast sent in past 24h");
  assert.ok(r7.latestBroadcastState !== null, "broadcast sent in past 7d");
});
