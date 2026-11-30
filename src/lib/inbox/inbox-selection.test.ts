import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Conversation } from "@/types";
import {
  buildInboxThreadUrl,
  pickInitialDesktopConversation,
  resolveDeepLinkTarget,
} from "./inbox-selection";

function makeConv(overrides: Partial<Conversation> & { id: string }): Conversation {
  return {
    user_id: "user-1",
    contact_id: "contact-1",
    channel: "whatsapp",
    status: "open",
    unread_count: 0,
    last_message_at: "2026-01-01T10:00:00.000Z",
    created_at: "2026-01-01T09:00:00.000Z",
    updated_at: "2026-01-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("resolveDeepLinkTarget", () => {
  const conv1 = makeConv({
    id: "conv-1",
    contact_id: "contact-1",
    last_message_at: "2026-01-01T10:00:00.000Z",
  });
  const conv2Old = makeConv({
    id: "conv-2-old",
    contact_id: "contact-2",
    last_message_at: "2026-01-01T08:00:00.000Z",
  });
  const conv2New = makeConv({
    id: "conv-2-new",
    contact_id: "contact-2",
    last_message_at: "2026-01-01T12:00:00.000Z",
  });

  it("prioritizes matching convId over contactId", () => {
    const match = resolveDeepLinkTarget({
      conversations: [conv1, conv2Old, conv2New],
      convId: "conv-1",
      contactId: "contact-2",
    });
    assert.equal(match?.id, "conv-1");
  });

  it("picks the most recent conversation when resolved via contactId", () => {
    const match = resolveDeepLinkTarget({
      conversations: [conv1, conv2Old, conv2New],
      convId: null,
      contactId: "contact-2",
    });
    assert.equal(match?.id, "conv-2-new");
  });

  it("returns null when neither convId nor contactId matches", () => {
    const match = resolveDeepLinkTarget({
      conversations: [conv1],
      convId: "missing-conv",
      contactId: "missing-contact",
    });
    assert.equal(match, null);
  });
});

describe("pickInitialDesktopConversation", () => {
  const conv1 = makeConv({ id: "conv-1" });
  const conv2 = makeConv({ id: "conv-2" });

  it("returns explicit target on both mobile and desktop", () => {
    assert.equal(
      pickInitialDesktopConversation({
        conversations: [conv1, conv2],
        target: conv2,
        isDesktop: false,
      })?.id,
      "conv-2"
    );
  });

  it("defaults to first conversation on desktop when no target exists", () => {
    assert.equal(
      pickInitialDesktopConversation({
        conversations: [conv1, conv2],
        target: null,
        isDesktop: true,
      })?.id,
      "conv-1"
    );
  });

  it("stays unselected on mobile when no target exists", () => {
    assert.equal(
      pickInitialDesktopConversation({
        conversations: [conv1, conv2],
        target: null,
        isDesktop: false,
      }),
      null
    );
  });
});

describe("buildInboxThreadUrl", () => {
  it("encodes conversation ID safely into query string", () => {
    assert.equal(buildInboxThreadUrl("conv-1"), "/inbox?c=conv-1");
    assert.equal(buildInboxThreadUrl("a b"), "/inbox?c=a%20b");
  });
});
