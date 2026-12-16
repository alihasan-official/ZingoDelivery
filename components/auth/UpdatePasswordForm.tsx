"use client";

import { AlertCircle, CheckCircle2, Loader2, LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import PasswordField from "@/components/auth/PasswordField";
import { friendlyAuthError } from "@/lib/auth/errors";
import { resolveHomePath } from "@/lib/auth/resolve-home";
import { createClient } from "@/lib/supabase/client";

export default function UpdatePasswordForm({
  nextPath,
}: {
  nextPath?: string | null;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }

    setIsPending(true);

    try {
      const supabase = createClient();
      const { data, error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(friendlyAuthError(updateError.message));
        return;
      }

      const target =
        nextPath ??
        (data.user ? await resolveHomePath(supabase, data.user.id) : "/");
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

      <PasswordField
        id="new-password"
        label="New password"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        placeholder="At least 8 characters"
        minLength={8}
        hint={
          <span
            className={`inline-flex items-center gap-1 ${
              password.length >= 8
                ? "font-semibold text-brand-700 dark:text-brand-300"
                : ""
            }`}
          >
            {password.length >= 8 && (
              <CheckCircle2 size={12} aria-hidden="true" />
            )}
            At least 8 characters
          </span>
        }
      />

      <PasswordField
        id="confirm-password"
        label="Confirm new password"
        value={confirmPassword}
        onChange={setConfirmPassword}
        autoComplete="new-password"
        placeholder="Type it again"
        minLength={8}
      />

      <button
        type="submit"
        disabled={isPending}
        className="btn btn-md btn-primary btn-block min-h-[3rem]"
      >
        {isPending ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <LockKeyhole size={16} aria-hidden="true" />
        )}
        {isPending ? "Saving password..." : "Save new password"}
      </button>

      <p className="text-center text-[11px] leading-relaxed text-subtle">
        You will stay signed in on this device after changing your password.
      </p>
    </form>
  );
}
