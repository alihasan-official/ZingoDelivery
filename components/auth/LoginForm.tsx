"use client";

import { AlertCircle, Loader2, LogIn, Mail, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import PasswordField from "@/components/auth/PasswordField";
import { friendlyAuthError } from "@/lib/auth/errors";
import { resolveHomePath } from "@/lib/auth/resolve-home";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm({
  nextPath,
  initialError,
}: {
  nextPath?: string | null;
  initialError?: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [isPending, setIsPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password) {
      setError("Enter your email and password.");
      return;
    }

    setIsPending(true);

    try {
      const supabase = createClient();
      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

      if (signInError) {
        setError(friendlyAuthError(signInError.message));
        return;
      }

      if (!data.user) {
        setError("Unable to sign in. Please try again.");
        return;
      }

      const target =
        nextPath ?? (await resolveHomePath(supabase, data.user.id));
      router.replace(target);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="alert alert-error items-start text-sm">
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label htmlFor="email" className="label">
          Email
        </label>
        <div className="relative">
          <Mail
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            id="email"
            type="email"
            required
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="field pl-11"
          />
        </div>
      </div>

      <PasswordField
        id="password"
        label="Password"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        placeholder="Your password"
      />

      <div className="-mt-2 flex justify-end">
        <Link
          href="/forgot-password"
          className="inline-flex min-h-11 items-center px-1 text-xs font-bold text-brand-700 transition hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
        >
          Forgot password?
        </Link>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="btn btn-md btn-primary btn-block min-h-[3rem]"
      >
        {isPending ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <LogIn size={16} aria-hidden="true" />
        )}
        {isPending ? "Logging in..." : "Log in"}
      </button>

      <p className="flex items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-subtle">
        <ShieldCheck
          size={13}
          className="shrink-0 text-brand-600 dark:text-brand-400"
          aria-hidden="true"
        />
        Your checkout details and order history stay in one account.
      </p>
    </form>
  );
}
