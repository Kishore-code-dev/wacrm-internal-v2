"use client";

import { Suspense, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
  CheckCircle,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from "lucide-react";

export interface SignupClientProps {
  initialAuthMode?: AuthUiMode;
}

export function SignupClient(props: SignupClientProps) {
  return (
    <Suspense fallback={null}>
      <SignupClientInner {...props} />
    </Suspense>
  );
}

function SignupClientInner({ initialAuthMode = "standard" }: SignupClientProps) {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite");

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

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [includeSampleData, setIncludeSampleData] = useState(true);
  const supabase = createClient();

  const cloudSqlMode = authUiMode === "cloudsql";
  const sqlMode = authUiMode === "cloudsql" || authUiMode === "mysql";
  const next = inviteToken ? `/join/${encodeURIComponent(inviteToken)}` : "/dashboard";

  const handleGoogleSignup = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await fetch("/api/auth/firebase", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken,
          workspaceName: workspaceName.trim() || undefined,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(payload.error || "Google signup failed.");
        setGoogleLoading(false);
        return;
      }
      window.location.href = next;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Google sign-up was canceled or failed.";
      setError(msg);
      setGoogleLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanUsername && !cleanEmail) {
      setError("Enter a username or email address.");
      return;
    }
    if (cleanUsername && !/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      setError("Username must be 3–32 characters (letters, numbers, dots, hyphens, underscores).");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);

    try {
      if (sqlMode) {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: cleanUsername || undefined,
            email: cleanEmail || undefined,
            password,
            fullName: fullName.trim() || undefined,
            workspaceName: workspaceName.trim() || undefined,
            includeSampleData: !inviteToken && includeSampleData,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(payload.error || "Could not create account.");
          setLoading(false);
          return;
        }
        window.location.href = next;
        return;
      }

      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { data, error: sbError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            workspace_name: workspaceName.trim() || undefined,
          },
          emailRedirectTo,
        },
      });

      if (sbError) {
        setError(sbError.message);
        setLoading(false);
        return;
      }

      if (data?.session) {
        window.location.href = next;
        return;
      }

      setSuccess(true);
      setLoading(false);
    } catch {
      setError("Can’t reach the server. Check your connection and try again.");
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="wacrm-auth-root flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md rounded-[24px] bg-white p-8 text-center shadow-[0_30px_70px_-24px_rgba(14,107,66,0.35),0_0_0_1px_rgba(14,107,66,0.06)]">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#e1f8e9] text-[#1fa463]">
            <CheckCircle className="h-6 w-6" />
          </div>
          <h1 className="mb-2 text-2xl font-extrabold text-[#14231c]">Check your email</h1>
          <p className="mb-6 text-sm text-[#66756d]">
            We sent a confirmation link to <strong className="text-[#14231c]">{email}</strong>.
          </p>
          <Link
            href={inviteToken ? `/login?invite=${encodeURIComponent(inviteToken)}` : "/login"}
            className="inline-flex h-11 w-full items-center justify-center rounded-[12px] border border-[#e1e9e4] bg-white text-sm font-semibold text-[#14231c] hover:bg-[#f4f8f6]"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  const inputCls =
    "h-11 w-full rounded-[12px] border-[1.5px] border-[#e1e9e4] bg-white pl-[40px] pr-3 text-[14px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] transition-all hover:border-[#c8d6ce] focus-visible:border-[#1fa463] focus-visible:shadow-[0_0_0_4px_rgba(31,164,99,0.15)] focus-visible:outline-none";

  return (
    <div className="wacrm-auth-root flex min-h-screen items-stretch justify-center overflow-x-hidden p-0 md:items-center md:p-6">
      <div className="wacrm-auth-shell grid min-h-screen w-full max-w-[1120px] grid-cols-1 overflow-hidden bg-white md:min-h-[660px] md:rounded-[28px] md:shadow-[0_40px_90px_-30px_rgba(14,107,66,0.45),0_0_0_1px_rgba(14,107,66,0.06)] lg:grid-cols-[1.08fr_1fr]">
        <WacrmAuthShowcase />

        <main className="flex flex-col px-[clamp(24px,5vw,60px)] py-6">
          <div className="m-auto w-full max-w-[376px]">
            <h1 className="mb-1 mt-0 text-[28px] font-extrabold leading-[1.15] tracking-[-0.03em] text-[#14231c]">
              {inviteToken ? "Join workspace" : "Create your account"}
            </h1>
            <p className="mb-5 mt-0 text-[14px] text-[#66756d]">
              {inviteToken
                ? "Create your account to accept your team invitation."
                : "Set up your WACRM workspace with username & password or Google."}
            </p>

            {error && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-[#c8372d]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {cloudSqlMode && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleSignup}
                  disabled={googleLoading || loading}
                  className="flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-[12px] border border-[#e1e9e4] bg-white text-[14px] font-semibold text-[#14231c] transition-all duration-150 hover:-translate-y-px hover:border-[#b9cfc3] hover:shadow-[0_8px_20px_-10px_rgba(14,107,66,0.35)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <GoogleMark />
                  <span>{googleLoading ? "Creating workspace…" : "Continue with Google"}</span>
                </button>

                <div className="my-4 flex items-center gap-3 text-[12px] text-[#8b9993] before:h-px before:flex-1 before:bg-[#e1e9e4] after:h-px after:flex-1 after:bg-[#e1e9e4]">
                  or sign up with username &amp; email
                </div>
              </>
            )}

            <form onSubmit={handleSignup} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="fullName" className="mb-1 block text-[12.5px] font-semibold text-[#14231c]">
                    Full name
                  </label>
                  <div className="group relative">
                    <User className="pointer-events-none absolute left-3 top-[13px] h-[17px] w-[17px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      id="fullName"
                      type="text"
                      placeholder="Alex Rivera"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="username" className="mb-1 block text-[12.5px] font-semibold text-[#14231c]">
                    Username
                  </label>
                  <div className="group relative">
                    <AtSign className="pointer-events-none absolute left-3 top-[13px] h-[17px] w-[17px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      id="username"
                      type="text"
                      autoComplete="username"
                      placeholder="alex_rivera"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="email" className="mb-1 block text-[12.5px] font-semibold text-[#14231c]">
                  Email {sqlMode ? "(optional if username set)" : ""}
                </label>
                <div className="group relative">
                  <Mail className="pointer-events-none absolute left-3 top-[13px] h-[17px] w-[17px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required={!sqlMode}
                    className={inputCls}
                  />
                </div>
              </div>

              {!inviteToken && (
                <div>
                  <label htmlFor="workspaceName" className="mb-1 block text-[12.5px] font-semibold text-[#14231c]">
                    Workspace name (optional)
                  </label>
                  <div className="group relative">
                    <Building2 className="pointer-events-none absolute left-3 top-[13px] h-[17px] w-[17px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      id="workspaceName"
                      type="text"
                      placeholder="Acme Corp"
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="password" className="mb-1 block text-[12.5px] font-semibold text-[#14231c]">
                    Password
                  </label>
                  <div className="group relative">
                    <Lock className="pointer-events-none absolute left-3 top-[13px] h-[17px] w-[17px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="6+ chars"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className={`${inputCls} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-1 top-1 grid h-9 w-9 cursor-pointer place-items-center rounded-[9px] border-0 bg-transparent text-[#8b9993] hover:bg-[#f1f6f3] hover:text-[#14231c]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="confirmPassword" className="mb-1 block text-[12.5px] font-semibold text-[#14231c]">
                    Confirm
                  </label>
                  <div className="group relative">
                    <Lock className="pointer-events-none absolute left-3 top-[13px] h-[17px] w-[17px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
                    <input
                      id="confirmPassword"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Repeat password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>

              {!inviteToken && sqlMode && (
                <label className="m-0 flex cursor-pointer items-center gap-2 pt-0.5 text-[12.5px] font-medium text-[#42524a]">
                  <input
                    type="checkbox"
                    checked={includeSampleData}
                    onChange={(e) => setIncludeSampleData(e.target.checked)}
                    className="relative m-0 grid h-4 w-4 cursor-pointer appearance-none place-items-center rounded-[5px] border-[1.5px] border-[#bccbc3] bg-white transition-all checked:border-[#1fa463] checked:bg-[#1fa463] after:mt-[-2px] after:h-1 after:w-2 after:scale-0 after:-rotate-45 after:border-b-2 after:border-l-2 after:border-white after:transition-transform after:content-[''] checked:after:scale-100"
                  />
                  <span>Load sample CRM contacts, chats &amp; deals</span>
                </label>
              )}

              <button
                type="submit"
                disabled={loading || googleLoading}
                className="wacrm-auth-shimmer group relative mt-2 flex h-12 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-[12px] border-0 bg-[linear-gradient(135deg,#17a05f,#0e7a4a)] text-[15px] font-bold text-white shadow-[0_14px_26px_-12px_rgba(14,122,74,0.8)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_20px_32px_-12px_rgba(14,122,74,0.85)] disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loading && (
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white border-r-transparent"
                    aria-hidden="true"
                  />
                )}
                <span>{loading ? "Creating account…" : "Create account"}</span>
                {!loading && (
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                )}
              </button>
            </form>

            <p className="mt-4 text-center text-[13.5px] text-[#66756d]">
              Already have an account?{" "}
              <Link
                href={inviteToken ? `/login?invite=${encodeURIComponent(inviteToken)}` : "/login"}
                className="font-semibold text-[#0e6b42] no-underline hover:underline hover:underline-offset-[3px]"
              >
                Sign in
              </Link>
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
