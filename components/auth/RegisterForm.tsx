"use client";

import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  Phone,
  UserPlus,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import PasswordField from "@/components/auth/PasswordField";
import { friendlyAuthError } from "@/lib/auth/errors";
import { resolveHomePath } from "@/lib/auth/resolve-home";
import { createClient } from "@/lib/supabase/client";
import { normalizeBdPhone } from "@/lib/validation/phone";

export default function RegisterForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const normalizedPhone = normalizeBdPhone(phone);

    if (!trimmedName) {
      setError("Enter your full name.");
      return;
    }

    if (!trimmedEmail) {
      setError("Enter your email address.");
      return;
    }

    if (!normalizedPhone) {
      setError("Enter a valid Bangladeshi mobile number, e.g. 01712345678.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setIsPending(true);

    try {
      const supabase = createClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/`,
          data: {
            full_name: trimmedName,
            phone: normalizedPhone,
          },
        },
      });

      if (signUpError) {
        setError(friendlyAuthError(signUpError.message));
        return;
      }

      // Supabase returns an obfuscated user with no identities when the email
      // is already registered.
      if (data.user && (data.user.identities?.length ?? 1) === 0) {
        setError(
          "An account with this email already exists. Log in, or use “Forgot password?” on the login page.",
        );
        return;
      }

      if (data.session && data.user) {
        const target = await resolveHomePath(supabase, data.user.id);
        router.replace(target);
        router.refresh();
        return;
      }

      setIsSuccess(true);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  if (isSuccess) {
    return (
      <div className="space-y-5 text-center">
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900">
          <CheckCircle2 size={30} aria-hidden="true" />
        </span>
        <div>
          <p className="text-base font-bold text-content">Check your inbox</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            We sent a confirmation link to{" "}
            <span className="font-semibold text-content">{email.trim()}</span>.
            Confirm it, then log in to start ordering.
          </p>
        </div>
        <Link href="/login" className="btn btn-md btn-primary btn-block">
          Go to login
        </Link>
        <p className="text-[11px] leading-relaxed text-subtle">
          Nothing arrived? Check your spam folder. If you already registered
          before, use “Forgot password?” on the login page.
        </p>
      </div>
    );
  }

  const passwordReady = password.length >= 8;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="alert alert-error items-start text-sm">
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label htmlFor="fullName" className="label">
          Full name
        </label>
        <div className="relative">
          <UserRound
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            id="fullName"
            type="text"
            required
            autoComplete="name"
            enterKeyHint="next"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Your full name"
            className="field pl-11"
          />
        </div>
      </div>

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

      <div>
        <label htmlFor="phone" className="label">
          BD phone
        </label>
        <div className="relative">
          <Phone
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            id="phone"
            type="tel"
            required
            inputMode="tel"
            autoComplete="tel"
            enterKeyHint="next"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="01712345678"
            className="field pl-11"
          />
        </div>
        <p className="hint">Chittagong delivery riders will call this number.</p>
      </div>

      <PasswordField
        id="password"
        label="Password"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        placeholder="At least 8 characters"
        minLength={8}
        hint={
          <span
            className={`inline-flex items-center gap-1 ${
              passwordReady
                ? "font-semibold text-brand-700 dark:text-brand-300"
                : ""
            }`}
          >
            {passwordReady && (
              <CheckCircle2 size={12} aria-hidden="true" />
            )}
            At least 8 characters
          </span>
        }
      />

      <button
        type="submit"
        disabled={isPending}
        className="btn btn-md btn-primary btn-block min-h-[3rem]"
      >
        {isPending ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <UserPlus size={16} aria-hidden="true" />
        )}
        {isPending ? "Creating account..." : "Create account"}
      </button>

      <p className="text-center text-[11px] leading-relaxed text-subtle">
        We only use your phone and address to deliver orders. No card details
        are ever collected.
      </p>
    </form>
  );
}
