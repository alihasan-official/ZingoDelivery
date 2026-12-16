import type { Metadata } from "next";
import Link from "next/link";

import AuthShell from "@/components/auth/AuthShell";
import LoginForm from "@/components/auth/LoginForm";
import { safeNextPath } from "@/lib/auth/safe-next";

export const metadata: Metadata = {
  title: "Log in · ZingoDelivery",
  description: "Log in to your ZingoDelivery account.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const safeNext = safeNextPath(next, "");
  const initialError =
    error === "link"
      ? "That link is invalid or has expired. Request a new reset email and try again."
      : null;

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to order, track deliveries, and manage your account."
      footer={
        <>
          New to Zingo?{" "}
          <Link
            href="/register"
            className="font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
          >
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm
        nextPath={safeNext === "" ? null : safeNext}
        initialError={initialError}
      />
    </AuthShell>
  );
}
