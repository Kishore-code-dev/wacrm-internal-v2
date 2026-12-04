"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { signInWithPopup } from "firebase/auth";
import { auth, googleAuthProvider } from "@/lib/firebase";
import { createClient } from "@/lib/supabase/client";
import { isCloudSqlBrowserMode, isSqlBrowserMode } from "@/lib/supabase/dummy-fetch";
import type { AuthUiMode } from "@/lib/auth/bootstrap-status";
import { GoogleMark, WacrmAuthShowcase } from "@/components/auth/wacrm-auth-showcase";
import {
  AlertTriangle,
  ArrowRight,
  AtSign,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
} from "lucide-react";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

interface RippleItem {
  id: number;
  x: number;
  y: number;
  size: number;
}

export interface LoginClientProps {
  initialAuthMode?: AuthUiMode;
  initialNeedsSetup?: boolean;
}

export function LoginClient(props: LoginClientProps) {
  return (
    <Suspense fallback={null}>
      <LoginClientInner {...props} />
    </Suspense>
  );
}

function LoginClientInner({
  initialAuthMode = "standard",
  initialNeedsSetup = false,
}: LoginClientProps) {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const nextParam = searchParams.get("next");
  const safeNext =
    nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
      ? nextParam
      : "/dashboard";
  const linkError = searchParams.get("error");
  const linkErrorMessage =
    linkError === "link_expired"
      ? "That sign-in link has expired. Please try again."
      : linkError === "link_invalid"
        ? "That sign-in link is invalid. Please try again."
        : null;

  const authUiMode = useSyncExternalStore(
    () => () => {},
    () =>
      initialAuthMode !== "standard"
        ? initialAuthMode
        : isCloudSqlBrowserMode()
          ? "cloudsql"
          : isSqlBrowserMode()
            ? "mysql"
            : "standard",
    () => initialAuthMode,
  );

  const startInClaimMode = Boolean(initialNeedsSetup && !inviteToken);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [identifierError, setIdentifierError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const [needsSetup, setNeedsSetup] = useState(startInClaimMode);
  const [claimMode, setClaimMode] = useState(startInClaimMode);
  const [claimUsername, setClaimUsername] = useState("");
  const [claimEmail, setClaimEmail] = useState("");
  const [claimWorkspace, setClaimWorkspace] = useState("");
  const [claimPassword, setClaimPassword] = useState("");
  const [claimSampleData, setClaimSampleData] = useState(true);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimLoading, setClaimLoading] = useState(false);

  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const supabase = createClient();

  const cloudSqlMode = authUiMode === "cloudsql";
  const sqlMode = authUiMode === "cloudsql" || authUiMode === "mysql";
  const emailValid = EMAIL_RE.test(identifier.trim());
  const destination = inviteToken ? `/join/${encodeURIComponent(inviteToken)}` : safeNext;

  useEffect(() => {
    if (inviteToken) return;
    let active = true;
    fetch("/api/auth/bootstrap", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { enabled?: boolean; needsSetup?: boolean } | null) => {
        if (!active || !data) return;
        const openSetup = Boolean(data.enabled && data.needsSetup);
        setNeedsSetup(openSetup);
        if (!openSetup) {
          setClaimMode(false);
        } else {
          setClaimMode(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [inviteToken]);

  const triggerShake = () => {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) / 4;
    const id = Date.now() + Math.random();
    const x = e.clientX - rect.left - size / 2;
    const y = e.clientY - rect.top - size / 2;
    setRipples((prev) => [...prev, { id, x, y, size }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 650);
  };

  const handleGoogleLogin = async () => {
    setGoogleError(null);
    setPasswordError(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await fetch("/api/auth/firebase", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setGoogleError(payload.error || "Google sign-in failed.");
        setGoogleLoading(false);
        return;
      }

      setDone(true);
      window.location.href = destination;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Google sign-in was canceled or failed.";
      setGoogleError(msg);
      setGoogleLoading(false);
    }
  };

  const handleCapsCheck = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  };

  const handleBootstrapClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    const cleanUser = claimUsername.trim().toLowerCase();
    const cleanEmail = claimEmail.trim().toLowerCase();
    if (!cleanUser && !cleanEmail) {
      setClaimError("Choose a username or enter your email address.");
      triggerShake();
      return;
    }
    if (cleanUser && !/^[a-z0-9._-]{3,32}$/.test(cleanUser)) {
      setClaimError("Username must be 3–32 characters (letters, numbers, dots, hyphens, underscores).");
      triggerShake();
      return;
    }
    if (claimPassword.length < 6) {
      setClaimError("Password must be at least 6 characters.");
      triggerShake();
      return;
    }

    setClaimLoading(true);
    try {
      const res = await fetch("/api/auth/bootstrap", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: cleanUser || undefined,
          email: cleanEmail || undefined,
          password: claimPassword,
          workspaceName: claimWorkspace.trim() || undefined,
          includeSampleData: claimSampleData,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        if (res.status === 409) {
          setNeedsSetup(false);
          setClaimMode(false);
          setPasswordError(payload.error || "Workspace already claimed. Please sign in.");
        } else {
          setClaimError(payload.error || "Could not create owner account.");
        }
        setClaimLoading(false);
        return;
      }
      setDone(true);
      window.location.href = destination;
    } catch {
      setClaimError("Can’t reach the server. Check your connection and try again.");
      setClaimLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    setGoogleError(null);

    if (!trimmed) {
      setIdentifierError("Enter your email or username.");
      identifierRef.current?.focus();
      triggerShake();
      return;
    }
    if (trimmed.includes("@") && !EMAIL_RE.test(trimmed)) {
      setIdentifierError("That email doesn’t look right. Check it and try again.");
      identifierRef.current?.focus();
      triggerShake();
      return;
    }
    if (!password) {
      setPasswordError("Enter your password.");
      passwordRef.current?.focus();
      triggerShake();
      return;
    }

    setIdentifierError(null);
    setPasswordError(null);
    setLoading(true);

    try {
      if (sqlMode) {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: trimmed,
            email: trimmed,
            password,
            remember,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.ok) {
          setDone(true);
          setTimeout(() => {
            window.location.href = destination;
          }, 900);
          return;
        }
        if (res.status === 401) {
          setPasswordError("Email, username, or password is incorrect. Check both and try again.");
        } else {
          setPasswordError(payload.error || "Sign in failed. Try again in a moment.");
        }
        passwordRef.current?.focus();
        triggerShake();
        setLoading(false);
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: trimmed,
        password,
      });

      if (error) {
        setPasswordError(error.message || "Sign in failed. Try again in a moment.");
        passwordRef.current?.focus();
        triggerShake();
        setLoading(false);
        return;
      }

      setDone(true);
      setTimeout(() => {
        window.location.href = destination;
      }, 900);
    } catch {
      setPasswordError("Can’t reach the server. Check your connection and try again.");
      triggerShake();
      setLoading(false);
    }
  };

  return (
    <div className="wacrm-auth-root flex min-h-screen items-stretch justify-center overflow-x-hidden p-0 md:items-center md:p-6">
      <div className="wacrm-auth-shell grid min-h-screen w-full max-w-[1120px] grid-cols-1 overflow-hidden bg-white md:min-h-[660px] md:rounded-[28px] md:shadow-[0_40px_90px_-30px_rgba(14,107,66,0.45),0_0_0_1px_rgba(14,107,66,0.06)] lg:grid-cols-[1.08fr_1fr]">
        <WacrmAuthShowcase />

        <main className="flex flex-col px-[clamp(26px,5.5vw,68px)] pb-6 pt-6 md:pt-[34px]">
          <div className="m-auto w-full max-w-[352px]">
            <h1 className="wacrm-auth-up mb-1.5 mt-0 text-[31px] font-extrabold leading-[1.15] tracking-[-0.03em] text-[#14231c]">
              {claimMode
                ? "Claim your workspace"
                : inviteToken
                  ? "Accept invitation"
                  : "Welcome back"}
            </h1>
            <p className="wacrm-auth-up mb-6 mt-0 text-[14.5px] text-[#66756d]">
              {claimMode
                ? "No account exists yet — choose any username and password below to log in with sample CRM data."
                : inviteToken
                  ? "Sign in to join your team workspace on WACRM."
                  : "Sign in to manage your customer conversations."}
            </p>

            {linkErrorMessage && !googleError && !passwordError && !claimError && (
              <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[13px] font-medium text-amber-900">
                {linkErrorMessage}
              </div>
            )}

            {googleError && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-[#c8372d]">
                {googleError}
              </div>
            )}

            {cloudSqlMode && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={googleLoading || loading || claimLoading || done}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-[12px] border border-[#e1e9e4] bg-white text-[14.5px] font-semibold text-[#14231c] transition-all duration-150 hover:-translate-y-px hover:border-[#b9cfc3] hover:shadow-[0_8px_20px_-10px_rgba(14,107,66,0.35)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <GoogleMark />
                  <span>{googleLoading ? "Signing in…" : "Continue with Google"}</span>
                </button>

                <div className="my-5 flex items-center gap-3 text-[12.5px] text-[#8b9993] before:h-px before:flex-1 before:bg-[#e1e9e4] after:h-px after:flex-1 after:bg-[#e1e9e4]">
                  {claimMode ? "or create your owner login" : "or sign in with email"}
                </div>
              </>
            )}

            {claimMode ? (
              <form
                onSubmit={handleBootstrapClaim}
                noValidate
                className={`space-y-3 ${shaking ? "wacrm-auth-shake" : ""}`}
              >
                {claimError && (
                  <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12.5px] font-medium text-[#c8372d]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{claimError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="claim-username"
                    className="mb-1 block text-[13px] font-semibold text-[#14231c]"
                  >
                    Choose a username
                  </label>
                  <div className="group relative">
                    <AtSign className="pointer-events-none absolute left-[14px] top-[14px] h-[17px] w-[17px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      id="claim-username"
                      type="text"
                      autoComplete="username"
                      placeholder="e.g. owner_admin"
                      value={claimUsername}
                      onChange={(e) => {
                        setClaimUsername(e.target.value);
                        setClaimError(null);
                      }}
                      className="h-11 w-full rounded-[12px] border-[1.5px] border-[#e1e9e4] bg-white pl-[42px] pr-3 text-[14px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] transition-all hover:border-[#c8d6ce] focus-visible:border-[#1fa463] focus-visible:shadow-[0_0_0_4px_rgba(31,164,99,0.15)] focus-visible:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="claim-pw"
                    className="mb-1 block text-[13px] font-semibold text-[#14231c]"
                  >
                    Choose a password
                  </label>
                  <div className="group relative">
                    <Lock className="pointer-events-none absolute left-[14px] top-[14px] h-[17px] w-[17px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      id="claim-pw"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Enter any password (6+ chars)"
                      value={claimPassword}
                      onChange={(e) => {
                        setClaimPassword(e.target.value);
                        setClaimError(null);
                      }}
                      className="h-11 w-full rounded-[12px] border-[1.5px] border-[#e1e9e4] bg-white pl-[42px] pr-[44px] text-[14px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] transition-all hover:border-[#c8d6ce] focus-visible:border-[#1fa463] focus-visible:shadow-[0_0_0_4px_rgba(31,164,99,0.15)] focus-visible:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-1.5 top-1 grid h-9 w-9 cursor-pointer place-items-center rounded-[9px] border-0 bg-transparent text-[#8b9993] hover:bg-[#f1f6f3] hover:text-[#14231c]"
                    >
                      {showPassword ? <EyeOff className="h-[17px] w-[17px]" /> : <Eye className="h-[17px] w-[17px]" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="claim-email"
                      className="mb-1 block text-[12px] font-semibold text-[#14231c]"
                    >
                      Email (optional)
                    </label>
                    <div className="group relative">
                      <Mail className="pointer-events-none absolute left-3 top-[13px] h-4 w-4 text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                      <input
                        id="claim-email"
                        type="email"
                        placeholder="you@company.com"
                        value={claimEmail}
                        onChange={(e) => setClaimEmail(e.target.value)}
                        className="h-10 w-full rounded-[11px] border-[1.5px] border-[#e1e9e4] bg-white pl-9 pr-2.5 text-[13px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] focus-visible:border-[#1fa463] focus-visible:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="claim-ws"
                      className="mb-1 block text-[12px] font-semibold text-[#14231c]"
                    >
                      Workspace (optional)
                    </label>
                    <div className="group relative">
                      <Building2 className="pointer-events-none absolute left-3 top-[13px] h-4 w-4 text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                      <input
                        id="claim-ws"
                        type="text"
                        placeholder="My Business"
                        value={claimWorkspace}
                        onChange={(e) => setClaimWorkspace(e.target.value)}
                        className="h-10 w-full rounded-[11px] border-[1.5px] border-[#e1e9e4] bg-white pl-9 pr-2.5 text-[13px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] focus-visible:border-[#1fa463] focus-visible:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <label className="m-0 flex cursor-pointer items-center gap-[9px] pt-1 text-[13px] font-medium text-[#42524a]">
                  <input
                    type="checkbox"
                    checked={claimSampleData}
                    onChange={(e) => setClaimSampleData(e.target.checked)}
                    className="relative m-0 grid h-[17px] w-[17px] cursor-pointer appearance-none place-items-center rounded-[5px] border-[1.5px] border-[#bccbc3] bg-white transition-all checked:border-[#1fa463] checked:bg-[#1fa463] after:mt-[-2px] after:h-1 after:w-2 after:scale-0 after:-rotate-45 after:border-b-2 after:border-l-2 after:border-white after:transition-transform after:content-[''] checked:after:scale-100"
                  />
                  <span>Load sample CRM contacts, chats &amp; deals</span>
                </label>

                <button
                  type="submit"
                  disabled={claimLoading || googleLoading || done}
                  onPointerDown={handlePointerDown}
                  className="wacrm-auth-shimmer group relative mt-2 flex h-[48px] w-full cursor-pointer items-center justify-center gap-[9px] overflow-hidden rounded-[12px] border-0 bg-[linear-gradient(135deg,#17a05f,#0e7a4a)] text-[15px] font-bold text-white shadow-[0_14px_26px_-12px_rgba(14,122,74,0.8)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_20px_32px_-12px_rgba(14,122,74,0.85)] disabled:cursor-not-allowed disabled:opacity-80"
                >
                  {claimLoading && (
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-white border-r-transparent"
                      aria-hidden="true"
                    />
                  )}
                  <span>{claimLoading ? "Setting up workspace…" : "Create Owner Account"}</span>
                  {!claimLoading && (
                    <ArrowRight className="h-[17px] w-[17px] transition-transform duration-200 group-hover:translate-x-1" />
                  )}
                </button>

                <p className="pt-1 text-center text-[13px] text-[#66756d]">
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => setClaimMode(false)}
                    className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-[#0e6b42] hover:underline"
                  >
                    Sign in instead
                  </button>
                </p>
              </form>
            ) : (
              <form
                onSubmit={handleLogin}
                noValidate
                className={shaking ? "wacrm-auth-shake" : undefined}
              >
                <div className="mb-[15px]">
                  <label
                    htmlFor="identifier"
                    className="mb-1.5 block text-[13px] font-semibold text-[#14231c]"
                  >
                    Email or username
                  </label>
                  <div className="group relative">
                    <Mail className="pointer-events-none absolute left-[14px] top-[15px] h-[18px] w-[18px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      ref={identifierRef}
                      id="identifier"
                      type="text"
                      autoComplete="username"
                      placeholder="you@company.com or username"
                      value={identifier}
                      aria-invalid={identifierError ? "true" : undefined}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        setIdentifierError(null);
                      }}
                      onBlur={() => {
                        const trimmed = identifier.trim();
                        if (trimmed && trimmed.includes("@") && !EMAIL_RE.test(trimmed)) {
                          setIdentifierError(
                            "That email doesn’t look right. Check it and try again.",
                          );
                        }
                      }}
                      required
                      className={`h-12 w-full rounded-[12px] border-[1.5px] bg-white pl-[42px] pr-[44px] text-[14.5px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] transition-all focus-visible:outline-none ${
                        identifierError
                          ? "border-[#c8372d] shadow-[0_0_0_4px_rgba(200,55,45,0.1)]"
                          : "border-[#e1e9e4] hover:border-[#c8d6ce] focus-visible:border-[#1fa463] focus-visible:shadow-[0_0_0_4px_rgba(31,164,99,0.15)]"
                      }`}
                    />
                    <CheckCircle2
                      className={`pointer-events-none absolute right-[14px] top-[15px] h-[18px] w-[18px] text-[#1fa463] transition-all duration-300 ${
                        emailValid ? "scale-100 opacity-100" : "scale-[0.4] opacity-0"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <div
                    className="mt-[5px] flex min-h-[18px] items-center gap-[5px] px-0.5 text-[12px] text-[#c8372d]"
                    aria-live="polite"
                  >
                    {identifierError && (
                      <>
                        <AlertTriangle className="h-[14px] w-[14px] shrink-0" />
                        <span>{identifierError}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="mb-[15px]">
                  <label
                    htmlFor="pw"
                    className="mb-1.5 block text-[13px] font-semibold text-[#14231c]"
                  >
                    Password
                  </label>
                  <div className="group relative">
                    <Lock className="pointer-events-none absolute left-[14px] top-[15px] h-[18px] w-[18px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      ref={passwordRef}
                      id="pw"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      aria-invalid={passwordError ? "true" : undefined}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setPasswordError(null);
                      }}
                      onKeyDown={handleCapsCheck}
                      onKeyUp={handleCapsCheck}
                      onBlur={() => setCapsLockOn(false)}
                      required
                      className={`h-12 w-full rounded-[12px] border-[1.5px] bg-white pl-[42px] pr-[44px] text-[14.5px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] transition-all focus-visible:outline-none ${
                        passwordError
                          ? "border-[#c8372d] shadow-[0_0_0_4px_rgba(200,55,45,0.1)]"
                          : "border-[#e1e9e4] hover:border-[#c8d6ce] focus-visible:border-[#1fa463] focus-visible:shadow-[0_0_0_4px_rgba(31,164,99,0.15)]"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      className="absolute right-1.5 top-1.5 grid h-9 w-9 cursor-pointer place-items-center rounded-[9px] border-0 bg-transparent text-[#8b9993] transition-colors hover:bg-[#f1f6f3] hover:text-[#14231c]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-[18px] w-[18px]" />
                      ) : (
                        <Eye className="h-[18px] w-[18px]" />
                      )}
                    </button>
                  </div>
                  <div
                    className={`mt-[5px] flex min-h-[18px] items-center gap-[5px] px-0.5 text-[12px] ${
                      passwordError ? "text-[#c8372d]" : "text-[#a06a00]"
                    }`}
                    aria-live="polite"
                  >
                    {passwordError ? (
                      <>
                        <AlertTriangle className="h-[14px] w-[14px] shrink-0" />
                        <span>{passwordError}</span>
                      </>
                    ) : capsLockOn ? (
                      <>
                        <AlertTriangle className="h-[14px] w-[14px] shrink-0" />
                        <span>Caps Lock is on</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="mb-[18px] mt-0.5 flex items-center justify-between text-[13.5px]">
                  <label className="m-0 flex cursor-pointer items-center gap-[9px] font-medium text-[#42524a]">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      className="relative m-0 grid h-[18px] w-[18px] cursor-pointer appearance-none place-items-center rounded-[6px] border-[1.5px] border-[#bccbc3] bg-white transition-all checked:border-[#1fa463] checked:bg-[#1fa463] after:mt-[-2px] after:h-1 after:w-2 after:scale-0 after:-rotate-45 after:border-b-2 after:border-l-2 after:border-white after:transition-transform after:content-[''] checked:after:scale-100"
                    />
                    <span>Keep me signed in</span>
                  </label>
                  <Link
                    href="/forgot-password"
                    className="font-semibold text-[#0e6b42] no-underline hover:underline hover:underline-offset-[3px]"
                  >
                    Forgot password?
                  </Link>
                </div>

                <button
                  type="submit"
                  disabled={loading || googleLoading || done}
                  onPointerDown={handlePointerDown}
                  className={`wacrm-auth-shimmer group relative flex h-[50px] w-full cursor-pointer items-center justify-center gap-[9px] overflow-hidden rounded-[12px] border-0 text-[15.5px] font-bold text-white shadow-[0_14px_26px_-12px_rgba(14,122,74,0.8)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_20px_32px_-12px_rgba(14,122,74,0.85)] disabled:cursor-not-allowed disabled:opacity-80 ${
                    done
                      ? "bg-[#12904f]"
                      : "bg-[linear-gradient(135deg,#17a05f,#0e7a4a)]"
                  }`}
                >
                  {ripples.map((r) => (
                    <span
                      key={r.id}
                      className="pointer-events-none absolute animate-ping rounded-full bg-white/35"
                      style={{
                        width: r.size,
                        height: r.size,
                        left: r.x,
                        top: r.y,
                      }}
                    />
                  ))}
                  {loading && !done && (
                    <span
                      className="h-[17px] w-[17px] animate-spin rounded-full border-[2.5px] border-white border-r-transparent"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {done ? "Welcome back ✓" : loading ? "Signing in…" : "Sign in"}
                  </span>
                  {!loading && !done && (
                    <ArrowRight className="h-[17px] w-[17px] transition-transform duration-200 group-hover:translate-x-1" />
                  )}
                </button>
              </form>
            )}

            {!claimMode && (
              <p className="mt-5 text-center text-[14px] text-[#66756d]">
                {needsSetup ? (
                  <>
                    First time here?{" "}
                    <button
                      type="button"
                      onClick={() => setClaimMode(true)}
                      className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-[#0e6b42] hover:underline"
                    >
                      Claim owner workspace
                    </button>
                  </>
                ) : (
                  <>
                    New to WACRM?{" "}
                    <Link
                      href={
                        inviteToken
                          ? `/signup?invite=${encodeURIComponent(inviteToken)}`
                          : "/signup"
                      }
                      className="font-semibold text-[#0e6b42] no-underline hover:underline hover:underline-offset-[3px]"
                    >
                      Create an account
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
