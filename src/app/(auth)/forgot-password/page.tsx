"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, CheckCircle, Mail, MessageSquare } from "lucide-react";

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const supabase = createClient();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { error } = await supabase.auth.resetPasswordForEmail(identifier.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    setSuccess(true);
    setLoading(false);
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
            If an account matches <strong className="text-[#14231c]">{identifier}</strong>, password reset instructions have been sent.
          </p>
          <Link
            href="/login"
            className="inline-flex h-11 w-full items-center justify-center rounded-[12px] border border-[#e1e9e4] bg-white text-sm font-semibold text-[#14231c] hover:bg-[#f4f8f6]"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="wacrm-auth-root flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md rounded-[24px] bg-white p-8 shadow-[0_30px_70px_-24px_rgba(14,107,66,0.35),0_0_0_1px_rgba(14,107,66,0.06)]">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[#e1f8e9] text-[#1fa463]">
            <MessageSquare className="h-6 w-6" />
          </div>
          <h1 className="mb-1 text-2xl font-extrabold tracking-[-0.02em] text-[#14231c]">
            Reset password
          </h1>
          <p className="text-sm text-[#66756d]">
            Enter your account email or username to receive reset instructions.
          </p>
        </div>

        <form onSubmit={handleReset} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-[#c8372d]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="identifier" className="mb-1.5 block text-[13px] font-semibold text-[#14231c]">
              Email or username
            </label>
            <div className="group relative">
              <Mail className="pointer-events-none absolute left-[14px] top-[15px] h-[18px] w-[18px] text-[#92a099] transition-colors group-focus-within:text-[#1fa463]" />
              <input
                id="identifier"
                type="text"
                placeholder="you@company.com or username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                className="h-12 w-full rounded-[12px] border-[1.5px] border-[#e1e9e4] bg-white pl-[42px] pr-3 text-[14.5px] font-medium text-[#14231c] placeholder:font-normal placeholder:text-[#a3afa9] transition-all hover:border-[#c8d6ce] focus-visible:border-[#1fa463] focus-visible:shadow-[0_0_0_4px_rgba(31,164,99,0.15)] focus-visible:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex h-12 w-full cursor-pointer items-center justify-center rounded-[12px] border-0 bg-[linear-gradient(135deg,#17a05f,#0e7a4a)] text-[15px] font-bold text-white shadow-[0_14px_26px_-12px_rgba(14,122,74,0.8)] transition-all hover:-translate-y-0.5 disabled:opacity-60"
          >
            {loading ? "Sending…" : "Send reset link"}
          </button>
        </form>

        <Link
          href="/login"
          className="mt-6 flex items-center justify-center gap-2 text-sm font-semibold text-[#0e6b42] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
