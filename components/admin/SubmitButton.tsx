"use client";

import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

import {
  adminButton,
  adminButtonDanger,
  adminButtonSecondary,
} from "@/lib/ui/admin";

const VARIANTS = {
  primary: adminButton,
  secondary: adminButtonSecondary,
  danger: adminButtonDanger,
} as const;

export default function SubmitButton({
  children,
  pendingLabel,
  variant = "primary",
  disabled = false,
  className = "",
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: keyof typeof VARIANTS;
  disabled?: boolean;
  className?: string;
}) {
  const { pending } = useFormStatus();
  const busy = pending || disabled;

  return (
    <button
      type="submit"
      disabled={busy}
      className={`${VARIANTS[variant]} ${className}`}
    >
      {pending && (
        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
      )}
      {pending ? (pendingLabel ?? children) : children}
    </button>
  );
}
