"use client";

import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  Send,
} from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { friendlyAuthError } from "@/lib/auth/errors";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email address.");
      return;
    }

    setIsPending(true);

    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/update-password")}`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        { redirectTo },
      );

      if (resetError) {
        setError(friendlyAuthError(resetError.message));
        return;
      }

      setSentTo(trimmedEmail);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  if (sentTo) {
    return (
      <div className="space-y-5 text-center">
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900">
          <CheckCircle2 size={30} aria-hidden="true" />
        </span>
        <div>
          <p className="text-base font-bold text-content">Check your inbox</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            If an account exists for{" "}
            <span className="font-semibold text-content">{sentTo}</span>, we
            sent a password reset link. Open it to choose a new password.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-subtle">
            Nothing arrived? Check your spam folder, or wait a minute and try
            again.
          </p>
        </div>
        <Link href="/login" className="btn btn-md btn-primary btn-block">
          Back to login
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="alert alert-error items-start text-sm">
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <p className="text-sm leading-relaxed text-muted">
        Enter the email you use to log in and we will send you a link to reset
        your password.
      </p>

      <div>
        <label htmlFor="forgot-email" className="label">
          Email
        </label>
        <div className="relative">
          <Mail
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            id="forgot-email"
            type="email"
            required
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="field pl-11"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="btn btn-md btn-primary btn-block min-h-[3rem]"
      >
        {isPending ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <Send size={16} aria-hidden="true" />
        )}
        {isPending ? "Sending..." : "Send reset link"}
      </button>
    </form>
  );
}
