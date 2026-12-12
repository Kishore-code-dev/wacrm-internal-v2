import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Check,
  Database,
  MessageSquare,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
} from "lucide-react";
import { SAAS_PLANS } from "@/lib/saas/plans";
import { formatCurrency } from "@/lib/currency";

const CAPABILITIES = [
  {
    icon: MessageSquare,
    title: "Unified Omnichannel Inbox",
    description:
      "Handle WhatsApp Cloud API, Instagram DM, Facebook Messenger, and Web Chat threads in one team workspace.",
  },
  {
    icon: Workflow,
    title: "Visual Flow Builder",
    description:
      "Automate lead qualification, interactive buttons, conditional branching, and human agent handoff visually.",
  },
  {
    icon: Bot,
    title: "AI Auto-Reply & Knowledge RAG",
    description:
      "Ground AI responses in your product catalog and workspace knowledge base with built-in token budgets.",
  },
  {
    icon: Radio,
    title: "Compliant Broadcast Campaigns",
    description:
      "Send personalized Meta-approved WhatsApp templates with delivery, read-receipt, and reply attribution.",
  },
  {
    icon: Users,
    title: "Multi-Tenant RBAC & Invites",
    description:
      "Isolate customer data per tenant with Owner, Admin, Agent, and Viewer permissions plus live seat presence.",
  },
  {
    icon: Database,
    title: "100% Self-Hosted MySQL",
    description:
      "Every message, contact, pipeline deal, and media upload lives cleanly inside your own MySQL Community server.",
  },
] as const;

export function SaasLanding() {
  return (
    <div className="min-h-screen bg-[#07111a] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07111a]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
              <MessageSquare className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight">WACRM</span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm text-white/75 md:flex">
            <a href="#features" className="transition-colors hover:text-white">
              Features
            </a>
            <a href="#pricing" className="transition-colors hover:text-white">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-xl border border-white/15 px-3.5 py-2 text-sm font-medium text-white/90 transition-colors hover:bg-white/10"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              Start free trial
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 lg:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              14-Day Free Trial · Multi-Tenant SaaS on MySQL
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Turn WhatsApp & Social Conversations into Revenue.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-white/70 sm:text-lg">
              WACRM combines an omnichannel team inbox, visual flow automation, AI auto-reply
              agents, sales pipelines, and WhatsApp broadcast analytics in one workspace you control.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/signup"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-500 px-6 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                Create your workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-11 items-center rounded-xl border border-white/15 bg-white/5 px-6 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                Sign in to workspace
              </Link>
            </div>
          </div>
        </section>

        <section id="features" className="border-t border-white/10 bg-white/[0.02] py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Built for high-velocity sales and support teams
              </h2>
              <p className="mt-3 text-sm text-white/70 sm:text-base">
                Every workflow from first inbound message to closed deal and post-sale recovery lives in one place.
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {CAPABILITIES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 transition-colors hover:border-emerald-400/30"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-white/70">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section id="pricing" className="border-t border-white/10 py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Simple, transparent workspace pricing
              </h2>
              <p className="mt-3 text-sm text-white/70 sm:text-base">
                Every new account starts with a 14-day free trial. Upgrade anytime from Billing & Plan.
              </p>
            </div>

            <div className="mt-12 grid gap-6 lg:grid-cols-3">
              {SAAS_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={`flex flex-col justify-between rounded-2xl border p-6 ${
                    plan.highlighted
                      ? "border-emerald-400/50 bg-gradient-to-b from-emerald-500/15 to-white/[0.04]"
                      : "border-white/10 bg-white/[0.04]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold">{plan.name}</h3>
                      {plan.highlighted && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                          <Sparkles className="h-3 w-3" /> Popular
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-white/70">{plan.tagline}</p>
                    <div className="mt-5 flex items-baseline gap-1">
                      <span className="text-4xl font-bold tabular-nums">
                        {formatCurrency(plan.monthlyPriceInr, "INR")}
                      </span>
                      <span className="text-sm text-white/60">/ month</span>
                    </div>

                    <ul className="mt-6 space-y-2.5 text-sm text-white/85">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href={`/signup?plan=${plan.id}`}
                    className={`mt-8 inline-flex h-10 w-full items-center justify-center rounded-xl text-sm font-semibold transition-colors ${
                      plan.highlighted
                        ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                        : "border border-white/15 bg-white/5 text-white hover:bg-white/10"
                    }`}
                  >
                    Start 14-day free trial
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-8 text-center text-xs text-white/50">
        WACRM Omnichannel Revenue Workspace
      </footer>
    </div>
  );
}
