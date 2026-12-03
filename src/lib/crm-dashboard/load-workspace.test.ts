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
});
