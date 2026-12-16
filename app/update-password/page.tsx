import type { Metadata } from "next";
import Link from "next/link";

import AuthShell from "@/components/auth/AuthShell";
import UpdatePasswordForm from "@/components/auth/UpdatePasswordForm";
import { safeNextPath } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Choose a new password · ZingoDelivery",
  description: "Set a new password for your ZingoDelivery account.",
};

export default async function UpdatePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(next, "/");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <AuthShell
        title="Reset link expired"
        subtitle="This password reset link is invalid or has already been used."
        footer={
          <Link
            href="/login"
            className="font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
          >
            Back to login
          </Link>
        }
      >
        <div className="space-y-4 text-center">
          <p className="text-sm leading-relaxed text-muted">
            Request a fresh reset email and open the newest link in the same
            browser.
          </p>
          <Link
            href="/forgot-password"
            className="btn btn-md btn-primary btn-block"
          >
            Request a new link
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle={`Set a new password for ${user.email ?? "your account"}.`}
      footer={
        <Link
          href="/"
          className="font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
        >
          Back to shop
        </Link>
      }
    >
      <UpdatePasswordForm nextPath={nextPath} />
    </AuthShell>
  );
}
