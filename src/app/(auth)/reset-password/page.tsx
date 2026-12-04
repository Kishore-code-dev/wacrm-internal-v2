"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CheckCircle, KeyRound, Loader2, Lock, MailX } from "lucide-react";

type Status = "checking" | "ready" | "expired" | "done";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordInner />
    </Suspense>
  );
}

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const resetToken = searchParams.get("token")?.trim() || null;
  const supabase = createClient();

  const [status, setStatus] = useState<Status>(resetToken ? "ready" : "checking");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (resetToken) return;
    let cancelled = false;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!cancelled) setStatus(user ? "ready" : "expired");
    });
    return () => {
      cancelled = true;
    };
  }, [supabase, resetToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setSaving(true);
    if (resetToken) {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, password }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      setSaving(false);
      if (!res.ok) {
        setError(payload.error || "Could not reset password.");
        return;
      }
      setStatus("done");
      return;
    }

    const { error: updateErr } = await supabase.auth.updateUser({ password });
    setSaving(false);

    if (updateErr) {
      setError(updateErr.message);
      return;
    }
    setStatus("done");
  };

  if (status === "checking") {
    return (
      <div className="wacrm-auth-root flex min-h-screen items-center justify-center p-6">
        <div className="flex items-center gap-2 text-sm font-medium text-[#3f5c4e]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1fa463]" />
          Verifying reset session…
        </div>
      </div>
    );
  }

  if (status === "expired") {
    return (
      <div className="wacrm-auth-root flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md rounded-[24px] bg-white p-8 text-center shadow-[0_30px_70px_-24px_rgba(14,107,66,0.35),0_0_0_1px_rgba(14,107,66,0.06)]">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-amber-700">
            <MailX className="h-6 w-6" />
          </div>
          <h1 className="mb-2 text-2xl font-extrabold text-[#14231c]">Reset link expired</h1>
          <p className="mb-6 text-sm text-[#66756d]">
            This password reset link is invalid or has expired. Request a new one to continue.
          </p>
          <div className="space-y-3">
            <Link
              href="/forgot-password"
              className="flex h-11 w-full items-center justify-center rounded-[12px] bg-[linear-gradient(135deg,#17a05f,#0e7a4a)] text-sm font-bold text-white shadow-[0_14px_26px_-12px_rgba(14,122,74,0.8)]"
            >
              Request new link
            </Link>
            <Link
              href="/login"
              className="flex h-11 w-full items-center justify-center rounded-[12px] border border-[#e1e9e4] bg-white text-sm font-semibold text-[#14231c] hover:bg-[#f4f8f6]"
            >
              Back to sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (status === "done") {
    return (
      <div className="wacrm-auth-root flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md rounded-[24px] bg-white p-8 text-center shadow-[0_30px_70px_-24px_rgba(14,107,66,0.35),0_0_0_1px_rgba(14,107,66,0.06)]">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#e1f8e9] text-[#1fa463]">
            <CheckCircle className="h-6 w-6" />
          </div>
          <h1 className="mb-2 text-2xl font-extrabold text-[#14231c]">Password updated</h1>
          <p className="mb-6 text-sm text-[#66756d]">
            Your password has been updated and your session is active.
          </p>
          <button
            type="button"
            onClick={() => {
              window.location.href = "/dashboard";
            }}
            className="flex h-11 w-full cursor-pointer items-center justify-center rounded-[12px] border-0 bg-[linear-gradient(135deg,#17a05f,#0e7a4a)] text-sm font-bold text-white shadow-[0_14px_26px_-12px_rgba(14,122,74,0.8)]"
          >
            Continue to dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="wacrm-auth-root flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md rounded-[24px] bg-white p-8 shadow-[0_30px_70px_-24px_rgba(14,107,66,0.35),0_0_0_1px_rgba(14,107,66,0.06)]">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[#e1f8e9] text-[#1fa463]">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="mb-1 text-2xl font-extrabold tracking-[-0.02em] text-[#14231c]">
            Choose a new password
          </h1>
          <p className="text-sm text-[#66756d]">Enter your new password below.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-[#c8372d]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="password" className="mb-1.5 block text-[13px] font-semibold text-[#14231c]">
              New password
            </label>
            <div className="group relative">
              <Lock className="pointer-events-none absolute left-[14px] top-[15px] h-[18px] w-[18px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-12 w-full rounded-[12px] border-[1.5px] border-[#e1e9e4] bg-white pl-[42px] pr-3 text-[14.5px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] transition-all hover:border-[#c8d6ce] focus-visible:border-[#1fa463] focus-visible:shadow-[0_0_0_4px_rgba(31,164,99,0.15)] focus-visible:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="confirmPassword" className="mb-1.5 block text-[13px] font-semibold text-[#14231c]">
              Confirm password
            </label>
            <div className="group relative">
              <Lock className="pointer-events-none absolute left-[14px] top-[15px] h-[18px] w-[18px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="h-12 w-full rounded-[12px] border-[1.5px] border-[#e1e9e4] bg-white pl-[42px] pr-3 text-[14.5px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] transition-all hover:border-[#c8d6ce] focus-visible:border-[#1fa463] focus-visible:shadow-[0_0_0_4px_rgba(31,164,99,0.15)] focus-visible:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex h-12 w-full cursor-pointer items-center justify-center rounded-[12px] border-0 bg-[linear-gradient(135deg,#17a05f,#0e7a4a)] text-[15px] font-bold text-white shadow-[0_14px_26px_-12px_rgba(14,122,74,0.8)] transition-all hover:-translate-y-0.5 disabled:opacity-60"
          >
            {saving ? "Saving…" : "Update password"}
          </button>
        </form>
      </div>
    </div>
  );
}
