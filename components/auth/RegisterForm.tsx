"use client";

import {
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  Phone,
  UserPlus,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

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

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setIsPending(true);

    try {
      const supabase = createClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            full_name: trimmedName,
            phone: normalizedPhone,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      // Supabase returns an obfuscated user with no identities when the email
      // is already registered.
      if (data.user && (data.user.identities?.length ?? 1) === 0) {
        setError("An account with this email already exists. Try logging in.");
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
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 size={30} aria-hidden="true" />
        </span>
        <div>
          <p className="text-base font-bold text-content">Check your inbox</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Account created. Confirm your email address, then log in to start
            ordering.
          </p>
        </div>
        <Link href="/login" className="btn btn-md btn-primary btn-block">
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p role="alert" className="alert alert-error text-sm">
          {error}
        </p>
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
            autoComplete="email"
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
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="01712345678"
            className="field pl-11"
          />
        </div>
        <p className="hint">Chittagong delivery riders will call this number.</p>
      </div>

      <div>
        <label htmlFor="password" className="label">
          Password
        </label>
        <div className="relative">
          <Lock
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            id="password"
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 6 characters"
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
          <UserPlus size={16} aria-hidden="true" />
        )}
        {isPending ? "Creating account..." : "Create account"}
      </button>
    </form>
  );
}
