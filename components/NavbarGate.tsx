"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * The rider PWA has its own branded header and bottom navigation. Hide the
 * storefront navbar there so riders never see two stacked headers.
 */
export default function NavbarGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (pathname === "/rider" || pathname?.startsWith("/rider/")) {
    return null;
  }

  return <>{children}</>;
}
