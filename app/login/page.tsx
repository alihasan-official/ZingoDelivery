import type { Metadata } from "next";
import Link from "next/link";

import AuthShell from "@/components/auth/AuthShell";
import LoginForm from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Log in · ZingoDelivery",
  description: "Log in to your ZingoDelivery account.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const safeNext =
    next &&
    next.startsWith("/") &&
    !next.startsWith("//") &&
    next !== "/login"
      ? next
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
      <LoginForm nextPath={safeNext} />
    </AuthShell>
  );
}
