"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Briefcase,
  MessageSquare,
  Plus,
  Send,
  SlidersHorizontal,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CHANNEL_LABELS,
  buildWorkspaceAiFallbackReply,
  type WorkspaceAiContext,
  type WorkspaceChannel,
  type WorkspaceContact,
  type WorkspaceSlaSettings,
  type WorkspaceStageSummary,
} from "@/lib/crm-dashboard/data";

const GLASS_DIALOG_CLASS =
  "backdrop-blur-2xl bg-popover border border-border rounded-3xl p-6 text-popover-foreground shadow-2xl ring-0 sm:max-w-md [&_[data-slot=dialog-close]]:text-muted-foreground [&_[data-slot=dialog-close]]:hover:text-foreground [&_[data-slot=dialog-close]]:hover:bg-muted";

const GLASS_INPUT_CLASS =
  "bg-muted/50 border-border rounded-xl text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20 h-10";

const GLASS_BUTTON_CLASS =
  "bg-primary hover:bg-primary/90 border border-primary/40 text-primary-foreground transition-all duration-200";

/* ------------------------------------------------------------------ */
/* 1. Add Contact Dialog (writes to Supabase `contacts`)               */
/* ------------------------------------------------------------------ */

export interface NewContactInput {
  name: string;
  phone: string;
  company: string;
  email: string;
  channel: WorkspaceChannel;
}

interface AddContactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddContact: (input: NewContactInput) => Promise<void>;
}

export function AddContactDialog({
  open,
  onOpenChange,
  onAddContact,
}: AddContactDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={GLASS_DIALOG_CLASS}>
        <AddContactForm
          key={open ? "open" : "closed"}
          onCancel={() => onOpenChange(false)}
          onSubmit={async (input) => {
            await onAddContact(input);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function AddContactForm({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void;
  onSubmit: (input: NewContactInput) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [channel, setChannel] = useState<WorkspaceChannel>("whatsapp");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();
    if (!cleanName || !cleanPhone) {
      setError("Full name and phone number are required.");
      return;
    }
    if (cleanPhone.replace(/[^0-9]/g, "").length < 7) {
      setError("Please enter a valid phone number with at least 7 digits.");
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        name: cleanName,
        phone: cleanPhone,
        company: company.trim(),
        email: email.trim(),
        channel,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save contact."
      );
      setSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-xl font-bold text-foreground">
          Add Workspace Contact
        </DialogTitle>
        <DialogDescription className="text-muted-foreground">
          Save a new contact directly to your omnichannel CRM directory.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="mt-2 space-y-4">
        {error && (
          <p className="rounded-xl border border-red-400/30 bg-red-500/20 px-3 py-2 text-xs text-red-200 in-data-[mode=light]:text-red-700">
            {error}
          </p>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="wacrm-contact-name"
            className="text-xs font-medium text-foreground/85"
          >
            Full Name
          </label>
          <Input
            id="wacrm-contact-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Jordan Blake"
            className={GLASS_INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="wacrm-contact-phone"
              className="text-xs font-medium text-foreground/85"
            >
              WhatsApp / Phone
            </label>
            <Input
              id="wacrm-contact-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+15557778899"
              className={GLASS_INPUT_CLASS}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="wacrm-contact-company"
              className="text-xs font-medium text-foreground/85"
            >
              Company
            </label>
            <Input
              id="wacrm-contact-company"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g. Apex Labs"
              className={GLASS_INPUT_CLASS}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="wacrm-contact-email"
            className="text-xs font-medium text-foreground/85"
          >
            Email (optional)
          </label>
          <Input
            id="wacrm-contact-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="jordan@apexlabs.io"
            className={GLASS_INPUT_CLASS}
          />
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-foreground/85">
            Primary Channel
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(["whatsapp", "instagram", "facebook"] as const).map((ch) => {
              const isMuted = ch === "instagram" || ch === "facebook";
              return (
                <button
                  key={ch}
                  type="button"
                  disabled={isMuted}
                  onClick={() => !isMuted && setChannel(ch)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
                    isMuted
                      ? "cursor-not-allowed border-border bg-muted/20 text-muted-foreground opacity-55"
                      : channel === ch
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {isMuted ? `${CHANNEL_LABELS[ch]} (Off)` : CHANNEL_LABELS[ch]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            className="text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className={GLASS_BUTTON_CLASS}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            {submitting ? "Saving..." : "Save Contact"}
          </Button>
        </div>
      </form>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Send Message Dialog (writes to `conversations` + `messages`)      */
/* ------------------------------------------------------------------ */

interface SendMessageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contacts: WorkspaceContact[];
  onSendMessage: (input: {
    contactId: string;
    channel: WorkspaceChannel;
    text: string;
  }) => Promise<void>;
}

export function SendMessageDialog({
  open,
  onOpenChange,
  contacts,
  onSendMessage,
}: SendMessageDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={GLASS_DIALOG_CLASS}>
        <SendMessageForm
          key={open ? "open" : "closed"}
          contacts={contacts}
          onCancel={() => onOpenChange(false)}
          onSubmit={async (input) => {
            await onSendMessage(input);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function SendMessageForm({
  contacts,
  onCancel,
  onSubmit,
}: {
  contacts: WorkspaceContact[];
  onCancel: () => void;
  onSubmit: (input: {
    contactId: string;
    channel: WorkspaceChannel;
    text: string;
  }) => Promise<void>;
}) {
  const [contactId, setContactId] = useState(contacts[0]?.id ?? "");
  const [channel, setChannel] = useState<WorkspaceChannel>("whatsapp");
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!contactId || !text.trim()) {
      setError("Select a contact and enter a message.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({ contactId, channel, text: text.trim() });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send message."
      );
      setSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-xl font-bold text-foreground">
          <MessageSquare className="h-5 w-5 text-emerald-400 in-data-[mode=light]:text-emerald-600" />
          Send Omnichannel Message
        </DialogTitle>
        <DialogDescription className="text-muted-foreground">
          Dispatch a reply and log it in the shared Inbox thread.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="mt-2 space-y-4">
        {error && (
          <p className="rounded-xl border border-red-400/30 bg-red-500/20 px-3 py-2 text-xs text-red-200 in-data-[mode=light]:text-red-700">
            {error}
          </p>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="send-msg-contact"
            className="text-xs font-medium text-foreground/85"
          >
            Contact
          </label>
          <select
            id="send-msg-contact"
            value={contactId}
            onChange={(e) => {
              const id = e.target.value;
              setContactId(id);
              const found = contacts.find((c) => c.id === id);
              if (found) {
                setChannel(
                  found.channel === "instagram" || found.channel === "facebook"
                    ? "whatsapp"
                    : found.channel
                );
              }
            }}
            className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:border-primary"
          >
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {CHANNEL_LABELS[c.channel]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-foreground/85">Channel</span>
          <div className="grid grid-cols-3 gap-2">
            {(["whatsapp", "instagram", "facebook"] as const).map((ch) => {
              const isMuted = ch === "instagram" || ch === "facebook";
              return (
                <button
                  key={ch}
                  type="button"
                  disabled={isMuted}
                  onClick={() => !isMuted && setChannel(ch)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
                    isMuted
                      ? "cursor-not-allowed border-border bg-muted/20 text-muted-foreground opacity-55"
                      : channel === ch
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {isMuted ? `${CHANNEL_LABELS[ch]} (Off)` : CHANNEL_LABELS[ch]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="send-msg-body"
            className="text-xs font-medium text-foreground/85"
          >
            Message
          </label>
          <textarea
            id="send-msg-body"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder="Hi! Here is our pricing & live demo link..."
            className="w-full resize-none rounded-xl border border-border bg-muted/50 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            className="text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className={GLASS_BUTTON_CLASS}
          >
            <Send className="mr-1.5 h-4 w-4" />
            {submitting ? "Sending..." : "Send Reply"}
          </Button>
        </div>
      </form>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Create Deal Dialog (writes to `deals` in Supabase)               */
/* ------------------------------------------------------------------ */

interface CreateDealDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contacts: WorkspaceContact[];
  stages: WorkspaceStageSummary[];
  currency: string;
  onCreateDeal: (input: {
    title: string;
    contactId: string;
    stageId: string;
    value: number;
  }) => Promise<void>;
}

export function CreateDealDialog({
  open,
  onOpenChange,
  contacts,
  stages,
  currency,
  onCreateDeal,
}: CreateDealDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={GLASS_DIALOG_CLASS}>
        <CreateDealForm
          key={open ? "open" : "closed"}
          contacts={contacts}
          stages={stages}
          currency={currency}
          onCancel={() => onOpenChange(false)}
          onSubmit={async (input) => {
            await onCreateDeal(input);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function CreateDealForm({
  contacts,
  stages,
  currency,
  onCancel,
  onSubmit,
}: {
  contacts: WorkspaceContact[];
  stages: WorkspaceStageSummary[];
  currency: string;
  onCancel: () => void;
  onSubmit: (input: {
    title: string;
    contactId: string;
    stageId: string;
    value: number;
  }) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [contactId, setContactId] = useState(contacts[0]?.id ?? "");
  const [stageId, setStageId] = useState(stages[0]?.id ?? "");
  const [value, setValue] = useState("2500");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(value);
    if (!title.trim() || !contactId || !stageId || !Number.isFinite(numeric)) {
      setError("Enter a deal title, contact, stage, and valid value.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        contactId,
        stageId,
        value: Math.max(0, numeric),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create deal."
      );
      setSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-xl font-bold text-foreground">
          <Briefcase className="h-5 w-5 text-amber-400 in-data-[mode=light]:text-amber-600" />
          Create Pipeline Deal
        </DialogTitle>
        <DialogDescription className="text-muted-foreground">
          Add an opportunity directly to your Omnichannel Sales Pipeline.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="mt-2 space-y-4">
        {error && (
          <p className="rounded-xl border border-red-400/30 bg-red-500/20 px-3 py-2 text-xs text-red-200 in-data-[mode=light]:text-red-700">
            {error}
          </p>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="deal-title"
            className="text-xs font-medium text-foreground/85"
          >
            Deal Title
          </label>
          <Input
            id="deal-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Acme Corp — WhatsApp Annual"
            className={GLASS_INPUT_CLASS}
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="deal-contact"
            className="text-xs font-medium text-foreground/85"
          >
            Contact
          </label>
          <select
            id="deal-contact"
            value={contactId}
            onChange={(e) => setContactId(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:border-primary"
          >
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.company ? `(${c.company})` : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="deal-stage"
              className="text-xs font-medium text-foreground/85"
            >
              Stage
            </label>
            <select
              id="deal-stage"
              value={stageId}
              onChange={(e) => setStageId(e.target.value)}
              className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:border-primary"
            >
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="deal-value"
              className="text-xs font-medium text-foreground/85"
            >
              Value ({currency})
            </label>
            <Input
              id="deal-value"
              type="number"
              min="0"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className={GLASS_INPUT_CLASS}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            className="text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className={GLASS_BUTTON_CLASS}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            {submitting ? "Creating..." : "Create Deal"}
          </Button>
        </div>
      </form>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Workspace AI Agent Assistant Dialog (calls /api/ai/playground)    */
/* ------------------------------------------------------------------ */

interface WorkspaceAiDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: WorkspaceAiContext;
  aiModelLabel: string;
  aiHasKey: boolean;
}

export function WorkspaceAiDialog({
  open,
  onOpenChange,
  context,
  aiModelLabel,
  aiHasKey,
}: WorkspaceAiDialogProps) {
  const [messages, setMessages] = useState<
    { id: string; role: "assistant" | "user"; text: string }[]
  >([
    {
      id: "ai-welcome",
      role: "assistant",
      text: `Hi! I'm your ${context.workspaceName} AI Agent (${aiModelLabel}). Ask me about connected WhatsApp/IG/FB channels, broadcast performance, open conversations, or pipeline deals.`,
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, sending, open]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const prompt = input.trim();
    if (!prompt || sending) return;

    const userMsg = { id: `u-${Date.now()}`, role: "user" as const, text: prompt };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    let replyText = "";
    if (aiHasKey) {
      try {
        const res = await fetch("/api/ai/playground", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: nextHistory.slice(-8).map((m) => ({
              role: m.role,
              content: m.text,
            })),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { reply?: string };
          if (data.reply?.trim()) {
            replyText = data.reply.trim();
          }
        }
      } catch {
        // Fall back smoothly to workspace-grounded insights below
      }
    }

    if (!replyText) {
      replyText = buildWorkspaceAiFallbackReply(prompt, context);
    }

    setMessages((prev) => [
      ...prev,
      { id: `a-${Date.now()}`, role: "assistant", text: replyText },
    ]);
    setSending(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={GLASS_DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2 text-xl font-bold text-foreground pr-6">
            <span className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-muted border border-border">
                <Bot className="h-4 w-4 text-foreground" />
              </span>
              AI Agent Assistant
            </span>
            <Link
              href="/agents"
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-muted/60 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
            >
              Configure
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Test your live agent prompt & knowledge base or inspect workspace metrics.
          </DialogDescription>
        </DialogHeader>

        <div ref={scrollRef} className="mt-2 max-h-64 space-y-2.5 overflow-y-auto pr-1">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl border px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === "assistant"
                  ? "border-border bg-muted/50 text-foreground"
                  : "ml-6 border-primary/35 bg-primary/15 text-foreground"
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>

        <form onSubmit={handleSend} className="mt-2 flex items-center gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about channels, broadcasts, or pipeline..."
            className={GLASS_INPUT_CLASS}
          />
          <Button
            type="submit"
            size="icon"
            disabled={sending}
            aria-label="Send message to AI Agent"
            className={`h-10 w-10 shrink-0 rounded-xl ${GLASS_BUTTON_CLASS}`}
          >
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Workspace SLA & Pipeline Goal Settings Dialog                    */
/* ------------------------------------------------------------------ */

interface WorkspaceTargetsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: WorkspaceSlaSettings;
  currency: string;
  onSave: (next: WorkspaceSlaSettings) => Promise<void>;
}

export function WorkspaceTargetsDialog({
  open,
  onOpenChange,
  settings,
  currency,
  onSave,
}: WorkspaceTargetsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={GLASS_DIALOG_CLASS}>
        <WorkspaceTargetsForm
          key={open ? "open" : "closed"}
          settings={settings}
          currency={currency}
          onCancel={() => onOpenChange(false)}
          onSave={async (next) => {
            await onSave(next);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function WorkspaceTargetsForm({
  settings,
  currency,
  onCancel,
  onSave,
}: {
  settings: WorkspaceSlaSettings;
  currency: string;
  onCancel: () => void;
  onSave: (next: WorkspaceSlaSettings) => Promise<void>;
}) {
  const [replyMinutes, setReplyMinutes] = useState(
    String(settings.replyTargetMinutes)
  );
  const [revenueGoal, setRevenueGoal] = useState(
    String(settings.monthlyRevenueGoal)
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        replyTargetMinutes: Math.max(1, Number(replyMinutes) || 15),
        monthlyRevenueGoal: Math.max(1000, Number(revenueGoal) || 25000),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-xl font-bold text-foreground">
          <SlidersHorizontal className="h-5 w-5 text-blue-400 in-data-[mode=light]:text-blue-600" />
          Workspace SLA & Goal Settings
        </DialogTitle>
        <DialogDescription className="text-muted-foreground">
          Set your team reply target (saved to your account) and pipeline goal.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="mt-2 space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="sla-reply-minutes"
            className="text-xs font-medium text-foreground/85"
          >
            Reply SLA Target (minutes)
          </label>
          <Input
            id="sla-reply-minutes"
            type="number"
            min="1"
            value={replyMinutes}
            onChange={(e) => setReplyMinutes(e.target.value)}
            className={GLASS_INPUT_CLASS}
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="pipeline-revenue-goal"
            className="text-xs font-medium text-foreground/85"
          >
            Monthly Pipeline Goal ({currency})
          </label>
          <Input
            id="pipeline-revenue-goal"
            type="number"
            min="500"
            value={revenueGoal}
            onChange={(e) => setRevenueGoal(e.target.value)}
            className={GLASS_INPUT_CLASS}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            className="text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving} className={GLASS_BUTTON_CLASS}>
            {saving ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      </form>
    </>
  );
}
