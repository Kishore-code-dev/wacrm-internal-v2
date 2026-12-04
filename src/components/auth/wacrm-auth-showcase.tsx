"use client";

import { useEffect, useState } from "react";

const SLIDES = [
  {
    title: "One inbox for every chat",
    body: "Your whole team replies from one shared WhatsApp inbox, with chats assigned to the right person.",
  },
  {
    title: "Know every customer",
    body: "Tags, notes and full chat history live on each contact, so you can find anyone in seconds.",
  },
  {
    title: "Campaigns that get replies",
    body: "Send approved offers to thousands of contacts and track delivery, reads and replies live.",
  },
] as const;

const BAR_HEIGHTS = ["35%", "55%", "45%", "70%", "60%", "88%", "100%"] as const;
const BAR_DELAYS = ["0.4s", "0.5s", "0.6s", "0.7s", "0.8s", "0.9s", "1s"] as const;

export function GoogleMark() {
  return (
    <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"
      />
      <path
        fill="#FBBC05"
        d="M10.5 28.5c-.5-1.5-.8-3-.8-4.5s.3-3.1.8-4.5l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.7l7.9-6.2z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}

function SidebarIcons({ active }: { active: "inbox" | "users" | "send" | "chart" }) {
  const iconCls = (name: string) =>
    active === name
      ? "h-[26px] w-[26px] rounded-[8px] bg-[#1fa463] p-[5px] text-white"
      : "h-4 w-4 text-[#7fb79d]";

  return (
    <nav className="flex w-[42px] shrink-0 flex-col items-center gap-[13px] bg-[#0f3b2b] pt-[13px]">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={iconCls("inbox")}
      >
        <path d="M4 5h16v11h-5l-3 3-3-3H4z" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={iconCls("users")}
      >
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={iconCls("send")}
      >
        <path d="M21 3L10 14M21 3l-7 18-4-7-7-4z" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={iconCls("chart")}
      >
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    </nav>
  );
}

function BrowserChrome({ url }: { url: string }) {
  return (
    <div className="flex items-center gap-[5px] border-b border-[#e4ece8] bg-[#f3f7f5] px-3 py-[9px]">
      <i className="h-2 w-2 rounded-full bg-[#ff6159]" />
      <i className="h-2 w-2 rounded-full bg-[#ffc02f]" />
      <i className="h-2 w-2 rounded-full bg-[#2bc840]" />
      <span className="ml-2.5 h-[17px] max-w-[210px] flex-1 rounded-[9px] border border-[#e1e9e4] bg-white px-2.5 text-[9.5px] leading-[15px] text-[#8a9892]">
        {url}
      </span>
    </div>
  );
}

function AnimatedCounter({ target, active }: { target: number; active: boolean }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!active) {
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const id = requestAnimationFrame(() => setDisplay(target));
      return () => cancelAnimationFrame(id);
    }

    let rafId = 0;
    const start = performance.now() + 400;
    const tick = (now: number) => {
      const k = Math.max(0, Math.min(1, (now - start) / 2200));
      setDisplay(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, target]);

  return <b className="text-[14px] tracking-[-0.02em] text-[#14231c]">{(active ? display : 0).toLocaleString("en-US")}</b>;
}

export function WacrmAuthShowcase() {
  const [cur, setCur] = useState(0);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const timer = setTimeout(() => {
      setCur((prev) => (prev + 1) % SLIDES.length);
    }, 5500);
    return () => clearTimeout(timer);
  }, [cur]);

  const activeSlide = SLIDES[cur];

  return (
    <section
      className="relative hidden flex-col overflow-hidden bg-[linear-gradient(160deg,#dcf7e5,#c6f0d6_70%,#b9ebcd)] px-[34px] pb-7 pt-[34px] lg:flex"
      aria-label="About WACRM"
    >
      <div
        className="wacrm-auth-orb pointer-events-none absolute -right-[120px] -top-[120px] h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.7),transparent_65%)]"
        aria-hidden="true"
      />

      <div className="relative flex flex-1 flex-col justify-center">
        <div className="relative mb-[18px] mt-2.5 h-[330px]">
          {/* Slide 0: Shared Inbox */}
          <div
            className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
              cur === 0
                ? "visible translate-y-0 scale-100 opacity-100"
                : "invisible translate-y-[18px] scale-[0.97] opacity-0"
            }`}
          >
            <div key={`slide-0-${cur === 0 ? "on" : "off"}`} className="relative w-full max-w-[430px]">
              <div className="wacrm-auth-float absolute -top-1 -right-0.5 z-[3] flex items-center gap-[9px] whitespace-nowrap rounded-[13px] bg-white py-2 pl-[9px] pr-3 text-[11.5px] font-semibold text-[#14231c] shadow-[0_16px_34px_-10px_rgba(8,70,42,0.5)]">
                <em className="grid h-[26px] w-[26px] place-items-center rounded-[8px] bg-[#e2f6ea] text-[13px] not-italic">
                  💬
                </em>
                <div>
                  New message
                  <small className="block text-[10px] font-medium leading-[1.1] text-[#8a9892]">
                    Priya Nair · just now
                  </small>
                </div>
              </div>

              <div
                className="wacrm-auth-win w-full overflow-hidden rounded-[16px] bg-white text-[11px] shadow-[0_30px_60px_-20px_rgba(8,70,42,0.45),0_0_0_1px_rgba(14,107,66,0.08)]"
                aria-hidden="true"
              >
                <BrowserChrome url="app.wacrm.com/inbox" />
                <div className="flex h-[236px]">
                  <SidebarIcons active="inbox" />
                  <div className="flex min-w-0 flex-1">
                    <div className="flex w-[128px] shrink-0 flex-col gap-[3px] border-r border-[#edf2ef] px-1.5 py-2">
                      <div className="flex items-center gap-[7px] rounded-[9px] bg-[#eaf9f0] p-1.5">
                        <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ffd79a] text-[9.5px] font-bold text-[#0a2a1d]">
                          P
                        </div>
                        <div className="min-w-0">
                          <b className="block text-[10.5px] leading-[1.2] text-[#14231c]">Priya</b>
                          <small className="block max-w-[62px] truncate text-[9px] text-[#8a9892]">
                            Invoice please?
                          </small>
                        </div>
                        <span className="wacrm-auth-pulse ml-auto h-[14px] min-w-[14px] rounded-[7px] bg-[#25d366] text-center text-[8.5px] font-bold leading-[14px] text-[#04301c]">
                          3
                        </span>
                      </div>
                      <div className="flex items-center gap-[7px] rounded-[9px] p-1.5">
                        <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#a9e6ff] text-[9.5px] font-bold text-[#0a2a1d]">
                          R
                        </div>
                        <div className="min-w-0">
                          <b className="block text-[10.5px] leading-[1.2] text-[#14231c]">Rahul</b>
                          <small className="block max-w-[62px] truncate text-[9px] text-[#8a9892]">
                            Order received
                          </small>
                        </div>
                      </div>
                      <div className="flex items-center gap-[7px] rounded-[9px] p-1.5">
                        <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#d3c4ff] text-[9.5px] font-bold text-[#0a2a1d]">
                          S
                        </div>
                        <div className="min-w-0">
                          <b className="block text-[10.5px] leading-[1.2] text-[#14231c]">Sana</b>
                          <small className="block max-w-[62px] truncate text-[9px] text-[#8a9892]">
                            Thanks! ✓✓
                          </small>
                        </div>
                      </div>
                      <div className="flex items-center gap-[7px] rounded-[9px] p-1.5">
                        <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ffc4d4] text-[9.5px] font-bold text-[#0a2a1d]">
                          A
                        </div>
                        <div className="min-w-0">
                          <b className="block text-[10.5px] leading-[1.2] text-[#14231c]">Arun</b>
                          <small className="block max-w-[62px] truncate text-[9px] text-[#8a9892]">
                            Price list
                          </small>
                        </div>
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col bg-[#f6faf8]">
                      <div className="flex items-center gap-[7px] border-b border-[#edf2ef] bg-white px-2.5 py-2">
                        <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ffd79a] text-[9.5px] font-bold text-[#0a2a1d]">
                          P
                        </div>
                        <b className="text-[11px] text-[#14231c]">Priya Nair</b>
                        <span className="ml-auto rounded-[9px] bg-[#e2f6ea] px-2 py-[2px] text-[9px] font-semibold text-[#12804b]">
                          Assigned: Rahul
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-end gap-1.5 p-2.5">
                        <div className="wacrm-auth-bubble wacrm-auth-bubble-1 max-w-[82%] self-start rounded-[10px] rounded-bl-[3px] bg-white px-[9px] py-1.5 text-[10.5px] leading-[1.3] text-[#14231c] shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
                          Can you resend my invoice?
                        </div>
                        <div className="wacrm-auth-bubble wacrm-auth-bubble-2 max-w-[82%] self-end rounded-[10px] rounded-br-[3px] bg-[#d8f8c8] px-[9px] py-1.5 text-[10.5px] leading-[1.3] text-[#14231c]">
                          Sure, sending it now 📄
                        </div>
                        <div className="wacrm-auth-bubble wacrm-auth-bubble-3 max-w-[82%] self-start rounded-[10px] rounded-bl-[3px] bg-white px-[9px] py-1.5 text-[10.5px] leading-[1.3] text-[#14231c] shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
                          Got it, thank you!
                        </div>
                        <div className="wacrm-auth-typing flex gap-[3px] self-start rounded-[10px] bg-white px-2.5 py-[7px]">
                          <i className="wacrm-auth-typing-dot h-1 w-1 rounded-full bg-[#8a9892]" />
                          <i className="wacrm-auth-typing-dot wacrm-auth-typing-dot-2 h-1 w-1 rounded-full bg-[#8a9892]" />
                          <i className="wacrm-auth-typing-dot wacrm-auth-typing-dot-3 h-1 w-1 rounded-full bg-[#8a9892]" />
                        </div>
                      </div>
                      <div className="mx-2.5 mb-[9px] h-6 rounded-[12px] border border-[#e1e9e4] bg-white px-[11px] text-[9.5px] leading-[22px] text-[#9aa8a1]">
                        Type a reply…
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Slide 1: Contacts */}
          <div
            className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
              cur === 1
                ? "visible translate-y-0 scale-100 opacity-100"
                : "invisible translate-y-[18px] scale-[0.97] opacity-0"
            }`}
          >
            <div key={`slide-1-${cur === 1 ? "on" : "off"}`} className="relative w-full max-w-[430px]">
              <div className="wacrm-auth-float absolute -top-1 -right-0.5 z-[3] flex items-center gap-[9px] whitespace-nowrap rounded-[13px] bg-white py-2 pl-[9px] pr-3 text-[11.5px] font-semibold text-[#14231c] shadow-[0_16px_34px_-10px_rgba(8,70,42,0.5)]">
                <em className="grid h-[26px] w-[26px] place-items-center rounded-[8px] bg-[#e2f6ea] text-[13px] not-italic">
                  🏷️
                </em>
                <div>
                  Tag added
                  <small className="block text-[10px] font-medium leading-[1.1] text-[#8a9892]">
                    Priya Nair → VIP
                  </small>
                </div>
              </div>

              <div
                className="wacrm-auth-win w-full overflow-hidden rounded-[16px] bg-white text-[11px] shadow-[0_30px_60px_-20px_rgba(8,70,42,0.45),0_0_0_1px_rgba(14,107,66,0.08)]"
                aria-hidden="true"
              >
                <BrowserChrome url="app.wacrm.com/contacts" />
                <div className="flex h-[236px]">
                  <SidebarIcons active="users" />
                  <div className="flex flex-1 flex-col gap-1.5 px-3 py-2.5">
                    <div className="mb-[3px] flex gap-1.5">
                      <span className="rounded-[9px] bg-[#1fa463] px-[9px] py-[3px] text-[9.5px] font-semibold text-white">
                        All 2,480
                      </span>
                      <span className="rounded-[9px] bg-[#f0f4f2] px-[9px] py-[3px] text-[9.5px] font-semibold text-[#5b6a63]">
                        VIP
                      </span>
                      <span className="rounded-[9px] bg-[#f0f4f2] px-[9px] py-[3px] text-[9.5px] font-semibold text-[#5b6a63]">
                        New leads
                      </span>
                      <span className="rounded-[9px] bg-[#f0f4f2] px-[9px] py-[3px] text-[9.5px] font-semibold text-[#5b6a63]">
                        Customers
                      </span>
                    </div>

                    <div className="wacrm-auth-row-1 flex items-center gap-2 rounded-[9px] px-2 py-[7px]">
                      <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ffd79a] text-[9.5px] font-bold text-[#0a2a1d]">
                        P
                      </div>
                      <div>
                        <b className="block text-[10.5px] leading-[1.2] text-[#14231c]">Priya Nair</b>
                        <small className="text-[9px] text-[#8a9892]">+91 98•••• 4210</small>
                      </div>
                      <span className="ml-auto rounded-[9px] bg-[#e2f6ea] px-2 py-[2px] text-[9px] font-semibold text-[#12804b]">
                        VIP
                      </span>
                    </div>

                    <div className="wacrm-auth-row-2 flex items-center gap-2 rounded-[9px] px-2 py-[7px]">
                      <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#a9e6ff] text-[9.5px] font-bold text-[#0a2a1d]">
                        R
                      </div>
                      <div>
                        <b className="block text-[10.5px] leading-[1.2] text-[#14231c]">Rahul Menon</b>
                        <small className="text-[9px] text-[#8a9892]">+91 97•••• 1183</small>
                      </div>
                      <span className="ml-auto rounded-[9px] bg-[#e3ecff] px-2 py-[2px] text-[9px] font-semibold text-[#2f55c4]">
                        New lead
                      </span>
                    </div>

                    <div className="wacrm-auth-row-3 flex items-center gap-2 rounded-[9px] px-2 py-[7px]">
                      <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#d3c4ff] text-[9.5px] font-bold text-[#0a2a1d]">
                        S
                      </div>
                      <div>
                        <b className="block text-[10.5px] leading-[1.2] text-[#14231c]">Sana Traders</b>
                        <small className="text-[9px] text-[#8a9892]">+91 90•••• 7752</small>
                      </div>
                      <span className="ml-auto rounded-[9px] bg-[#fff0cf] px-2 py-[2px] text-[9px] font-semibold text-[#a06a00]">
                        Wholesale
                      </span>
                    </div>

                    <div className="flex items-center gap-2 rounded-[9px] px-2 py-[7px]">
                      <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ffc4d4] text-[9.5px] font-bold text-[#0a2a1d]">
                        A
                      </div>
                      <div>
                        <b className="block text-[10.5px] leading-[1.2] text-[#14231c]">Arun Kumar</b>
                        <small className="text-[9px] text-[#8a9892]">+91 99•••• 6034</small>
                      </div>
                      <span className="ml-auto rounded-[9px] bg-[#e2f6ea] px-2 py-[2px] text-[9px] font-semibold text-[#12804b]">
                        Customer
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Slide 2: Campaigns */}
          <div
            className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
              cur === 2
                ? "visible translate-y-0 scale-100 opacity-100"
                : "invisible translate-y-[18px] scale-[0.97] opacity-0"
            }`}
          >
            <div key={`slide-2-${cur === 2 ? "on" : "off"}`} className="relative w-full max-w-[430px]">
              <div className="wacrm-auth-float absolute -top-1 -right-0.5 z-[3] flex items-center gap-[9px] whitespace-nowrap rounded-[13px] bg-white py-2 pl-[9px] pr-3 text-[11.5px] font-semibold text-[#14231c] shadow-[0_16px_34px_-10px_rgba(8,70,42,0.5)]">
                <em className="grid h-[26px] w-[26px] place-items-center rounded-[8px] bg-[#e2f6ea] text-[13px] not-italic">
                  ✅
                </em>
                <div>
                  Campaign delivered
                  <small className="block text-[10px] font-medium leading-[1.1] text-[#8a9892]">
                    1,240 contacts reached
                  </small>
                </div>
              </div>

              <div
                className="wacrm-auth-win w-full overflow-hidden rounded-[16px] bg-white text-[11px] shadow-[0_30px_60px_-20px_rgba(8,70,42,0.45),0_0_0_1px_rgba(14,107,66,0.08)]"
                aria-hidden="true"
              >
                <BrowserChrome url="app.wacrm.com/campaigns" />
                <div className="flex h-[236px]">
                  <SidebarIcons active="send" />
                  <div className="flex flex-1 flex-col gap-[9px] px-3.5 py-3">
                    <div className="flex items-center">
                      <b className="text-[12.5px] text-[#14231c]">Festival offer · 20% off</b>
                      <span className="ml-auto rounded-[9px] bg-[#fff0cf] px-2 py-[2px] text-[9px] font-semibold text-[#a06a00]">
                        Sending
                      </span>
                    </div>
                    <div className="h-[7px] overflow-hidden rounded-[4px] bg-[#e8efeb]">
                      <i className="wacrm-auth-progress block h-full rounded-[4px] bg-[linear-gradient(90deg,#1fa463,#25d366)]" />
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      <div className="rounded-[9px] bg-[#f4f8f6] px-2 py-[7px]">
                        <small className="block text-[9px] text-[#8a9892]">Sent</small>
                        <AnimatedCounter target={1240} active={cur === 2} />
                      </div>
                      <div className="rounded-[9px] bg-[#f4f8f6] px-2 py-[7px]">
                        <small className="block text-[9px] text-[#8a9892]">Delivered</small>
                        <AnimatedCounter target={1196} active={cur === 2} />
                      </div>
                      <div className="rounded-[9px] bg-[#f4f8f6] px-2 py-[7px]">
                        <small className="block text-[9px] text-[#8a9892]">Read</small>
                        <AnimatedCounter target={1033} active={cur === 2} />
                      </div>
                      <div className="rounded-[9px] bg-[#f4f8f6] px-2 py-[7px]">
                        <small className="block text-[9px] text-[#8a9892]">Replied</small>
                        <AnimatedCounter target={214} active={cur === 2} />
                      </div>
                    </div>
                    <div className="flex flex-1 items-end gap-1.5 pt-0.5">
                      {BAR_HEIGHTS.map((h, idx) => (
                        <i
                          key={idx}
                          className="wacrm-auth-bar flex-1 rounded-t-[4px] rounded-b-[2px] bg-[linear-gradient(180deg,#3ad67d,#1fa463)]"
                          style={{
                            ["--bar-h" as string]: h,
                            animationDelay: BAR_DELAYS[idx],
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div key={`caption-${cur}`} className="min-h-[98px] text-center">
          <h2 className="wacrm-auth-up mb-1.5 mt-0 text-[24px] font-extrabold leading-[1.2] tracking-[-0.025em] text-[#0d3a28]">
            {activeSlide.title}
          </h2>
          <p className="wacrm-auth-up-delay mx-auto my-0 max-w-[42ch] text-[14px] text-[#3f5c4e]">
            {activeSlide.body}
          </p>
        </div>

        <div className="mt-3.5 flex justify-center gap-2">
          {SLIDES.map((s, idx) => {
            const isOn = idx === cur;
            return (
              <button
                key={s.title}
                type="button"
                onClick={() => setCur(idx)}
                aria-label={`Show slide ${idx + 1}: ${s.title}`}
                className={`relative h-2 cursor-pointer overflow-hidden rounded-[4px] border-0 p-0 transition-all duration-300 ${
                  isOn ? "w-[34px] bg-[rgba(14,107,66,0.22)]" : "w-2 bg-[rgba(14,107,66,0.25)]"
                }`}
              >
                {isOn && (
                  <i
                    key={`dot-${cur}`}
                    className="wacrm-auth-dot-fill absolute inset-0 w-0 rounded-[4px] bg-[#0e6b42]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
