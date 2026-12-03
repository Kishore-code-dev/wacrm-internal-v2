import { test } from 'vitest';
import assert from "node:assert/strict";
import {
  buildWorkspaceAiFallbackReply,
  buildWorkspaceContactsCsv,
  computeInitials,
  computePipelineBarPercent,
  computeTargetPercent,
  filterWorkspaceContacts,
  normalizeChannel,
  type WorkspaceContact,
} from "./data";

const SAMPLE_CONTACTS: WorkspaceContact[] = [
  {
    id: "contact-1",
    name: "Elena Rostova",
    initials: "ER",
    company: "Nordic Retail",
    phone: "+15551234567",
    email: "elena@nordicretail.io",
    channel: "whatsapp",
    tags: ["Inbound Lead"],
    dealValueNumeric: 2400,
    conversationId: "conv-1",
    unreadCount: 2,
    createdAt: "2026-11-29T10:00:00Z",
  },
  {
    id: "contact-2",
    name: "Mateo Silva",
    initials: "MS",
    company: "Lumen Studio",
    phone: "+15559876543",
    email: "mateo@lumenstudio.co",
    channel: "instagram",
    tags: ["VIP"],
    dealValueNumeric: 1500,
    conversationId: "conv-2",
    unreadCount: 1,
    createdAt: "2026-11-29T09:00:00Z",
  },
  {
    id: "contact-3",
    name: "Priya Nair",
    initials: "PN",
    company: "Velora Commerce",
    phone: "+15552223344",
    email: "priya@velora.shop",
    channel: "facebook",
    tags: ["Demo Requested"],
    dealValueNumeric: 4800,
    conversationId: "conv-3",
    unreadCount: 0,
    createdAt: "2026-11-29T08:00:00Z",
  },
];

test("computeInitials handles full, single, and empty names", () => {
  assert.equal(computeInitials("Elena Rostova"), "ER");
  assert.equal(computeInitials("Mateo"), "MA");
  assert.equal(computeInitials("  "), "?");
});

test("normalizeChannel defaults unknown channels to whatsapp", () => {
  assert.equal(normalizeChannel("instagram"), "instagram");
  assert.equal(normalizeChannel("FACEBOOK"), "facebook");
  assert.equal(normalizeChannel("sms"), "whatsapp");
});

test("filterWorkspaceContacts filters by query, tags, and channel", () => {
  assert.equal(filterWorkspaceContacts(SAMPLE_CONTACTS, "", "all").length, 3);
  assert.equal(filterWorkspaceContacts(SAMPLE_CONTACTS, "Elena", "all").length, 1);
  assert.equal(filterWorkspaceContacts(SAMPLE_CONTACTS, "VIP", "all").length, 1);
  assert.equal(filterWorkspaceContacts(SAMPLE_CONTACTS, "", "instagram").length, 1);
  assert.equal(filterWorkspaceContacts(SAMPLE_CONTACTS, "Elena", "facebook").length, 0);
});

test("computeTargetPercent and computePipelineBarPercent handle bounds cleanly", () => {
  assert.equal(computeTargetPercent(98, 136), 72);
  assert.equal(computeTargetPercent(50000, 25000), 100);
  assert.equal(computeTargetPercent(10, 0), 0);
  assert.equal(computePipelineBarPercent(2400, 8700), 28);
  assert.equal(computePipelineBarPercent(10, 10000), 8);
});

test("buildWorkspaceContactsCsv formats header and quoted rows", () => {
  const csv = buildWorkspaceContactsCsv(SAMPLE_CONTACTS.slice(0, 1));
  const lines = csv.split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith("Name,Company,Phone,Email,Channel"));
  assert.ok(lines[1].includes('"Elena Rostova"'));
  assert.ok(lines[1].includes('"WhatsApp"'));
});

test("buildWorkspaceAiFallbackReply answers pipeline, channel, and broadcast queries", () => {
  const ctx = {
    workspaceName: "Local Workspace",
    totalContacts: 3,
    openConversations: 2,
    unreadMessages: 3,
    pipelineTotalValue: 8700,
    medianReplyMinutes: 6,
    replyTargetMinutes: 15,
    connectedChannels: [
      {
        id: "conn-1",
        channel: "whatsapp" as const,
        status: "connected" as const,
        displayName: "Main WhatsApp Business",
        detail: "123456789012345",
      },
    ],
    contacts: SAMPLE_CONTACTS,
    latestBroadcast: {
      id: "b1",
      name: "Spring Omnichannel Campaign",
      status: "sent",
      recipients: 140,
      delivered: 136,
      read: 98,
    },
  };

  const channelReply = buildWorkspaceAiFallbackReply("Which WhatsApp channels are active?", ctx);
  assert.ok(channelReply.includes("Main WhatsApp Business"));

  const broadcastReply = buildWorkspaceAiFallbackReply("How did our latest broadcast do?", ctx);
  assert.ok(broadcastReply.includes("72% read rate"));

  const pipelineReply = buildWorkspaceAiFallbackReply("What is our pipeline value?", ctx);
  assert.ok(pipelineReply.includes("8,700"));
});
