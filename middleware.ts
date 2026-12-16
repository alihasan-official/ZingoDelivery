import { NextResponse, type NextRequest } from "next/server";

import { homePathForRole } from "@/lib/auth/roles";
import { updateSession } from "@/lib/supabase/middleware";

const AUTH_ROUTES = new Set(["/login", "/register"]);
const AUTHENTICATED_PREFIXES = [
  "/checkout",
  "/orders",
  "/profile",
  "/support",
  "/notifications",
  "/favorites",
];

const ROLE_PREFIXES = [
  { prefix: "/admin", role: "admin" },
  { prefix: "/rider", role: "rider" },
  { prefix: "/merchant", role: "merchant" },
  { prefix: "/support-desk", role: "support" },
] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function redirectWithCookies(
  request: NextRequest,
  response: NextResponse,
  pathname: string,
  preserveReturnPath = false,
): NextResponse {
  const url = request.nextUrl.clone();
  const returnPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  url.pathname = pathname;
  url.search = "";
  if (preserveReturnPath) {
    // Send guests back to the page they wanted after login (e.g.
    // /checkout) instead of dropping them on the home screen.
    url.searchParams.set("next", returnPath);
  }

  const redirect = NextResponse.redirect(url);
  response.cookies.getAll().forEach((cookie) => {
    redirect.cookies.set(cookie);
  });

  return redirect;
}

export async function middleware(request: NextRequest) {
  const { supabase, response, user } = await updateSession(request);
  const { pathname } = request.nextUrl;

  const isAuthRoute = AUTH_ROUTES.has(pathname);
  const requiredRole =
    ROLE_PREFIXES.find((entry) => matchesPrefix(pathname, entry.prefix))
      ?.role ?? null;
  const needsAuthenticatedUser = AUTHENTICATED_PREFIXES.some((prefix) =>
    matchesPrefix(pathname, prefix),
  );
  // Only routes that branch on role need the profile lookup. Ordinary
  // storefront requests skip this extra database round-trip.
  const needsRole = isAuthRoute || requiredRole !== null;

  if (!user) {
    if (requiredRole || needsAuthenticatedUser) {
      return redirectWithCookies(request, response, "/login", true);
    }

    return response;
  }

  if (!needsRole) {
    return response;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const role = profile?.role ?? "customer";
  const home = homePathForRole(role);

  if (isAuthRoute) {
    return redirectWithCookies(request, response, home);
  }

  if (requiredRole && role !== requiredRole) {
    return redirectWithCookies(request, response, home);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
