import { test } from 'vitest';
import assert from "node:assert/strict";
import {
  countLeadsByChannel,
  filterLeadSignals,
  resolveLeadChannel,
  type LeadSignalFilterable,
} from "./filter";
import { summarizeAiUsage } from "../ai/cost-summary";

const SAMPLE_LEADS: LeadSignalFilterable[] = [
  {
    id: "l-wa",
    intent: "pricing",
    score: 85,
    status: "qualified",
    recommended_action: "Send pricing",
    conversation_id: "conv-1",
    signals: ["whatsapp", "pricing"],
    qualification: { source: "whatsapp" },
    created_at: "2026-01-01T00:00:00.000Z",
    contact: { primary_channel: "whatsapp" },
    conversation: { channel: "whatsapp", channel_metadata: { source: "whatsapp_cloud" } },
  },
  {
    id: "l-ig",
    intent: "demo",
    score: 78,
    status: "new",
    recommended_action: "Book demo",
    conversation_id: "conv-2",
    signals: ["instagram", "demo"],
    qualification: { source: "instagram" },
    created_at: "2026-01-01T00:00:00.000Z",
    contact: { primary_channel: "instagram" },
    conversation: { channel: "instagram", channel_metadata: { handle: "@mateo" } },
  },
  {
    id: "l-widget",
    intent: "purchase",
    score: 92,
    status: "qualified",
    recommended_action: "Create deal",
    conversation_id: "conv-w",
    signals: ["website_widget", "purchase"],
    qualification: { source: "website_widget" },
    created_at: "2026-01-01T00:00:00.000Z",
    contact: { primary_channel: "whatsapp" },
    conversation: {
      channel: "whatsapp",
      channel_metadata: { source: "website_widget" },
    },
  },
];

test("resolveLeadChannel separates website_widget from native WhatsApp leads", () => {
  assert.equal(resolveLeadChannel(SAMPLE_LEADS[0]), "whatsapp");
  assert.equal(resolveLeadChannel(SAMPLE_LEADS[1]), "instagram");
  assert.equal(resolveLeadChannel(SAMPLE_LEADS[2]), "website_widget");

  const counts = countLeadsByChannel(SAMPLE_LEADS);
  assert.equal(counts.all, 3);
  assert.equal(counts.whatsapp, 1);
  assert.equal(counts.instagram, 1);
  assert.equal(counts.website_widget, 1);
  assert.equal(counts.facebook, 0);

  const widgetOnly = filterLeadSignals(SAMPLE_LEADS, "website_widget");
  assert.equal(widgetOnly.length, 1);
  assert.equal(widgetOnly[0].id, "l-widget");
});

test("summarizeAiUsage aggregates tokens, cache hits, and spend by task", () => {
  const summary = summarizeAiUsage(
    [
      {
        task_type: "reply",
        prompt_tokens: 100,
        completion_tokens: 50,
        total_tokens: 150,
        estimated_cost_usd: 0.0012,
        cache_hit: false,
      },
      {
        task_type: "reply",
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
        estimated_cost_usd: 0,
        cache_hit: true,
      },
    ],
    30,
  );

  assert.equal(summary.totals.requests, 2);
  assert.equal(summary.totals.total_tokens, 150);
  assert.equal(summary.totals.cache_hits, 1);
  assert.equal(summary.totals.estimated_cost_usd, 0.0012);
  assert.equal(summary.by_task.reply.requests, 2);
  assert.equal(summary.by_task.reply.cache_hits, 1);
});
