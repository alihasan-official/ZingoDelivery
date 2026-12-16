import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

import { getSupabaseEnv } from "./env";

/**
 * Supabase SSR stores the session in cookies named `sb-<ref>-auth-token`
 * (optionally chunked as `.0`, `.1`, ...). Requests without any of them are
 * guaranteed to be anonymous, so the middleware can skip the auth network
 * round-trip entirely.
 */
function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some(
    (cookie) =>
      cookie.name === "supabase-auth-token" ||
      (cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token")),
  );
}

/**
 * Refreshes the Supabase auth cookies for a middleware request.
 * Returns the client, the response carrying refreshed cookies, and the
 * verified user (always via `getUser()`, never `getSession()`). Cookie-less
 * requests return `user: null` without hitting Supabase Auth.
 */
export async function updateSession(request: NextRequest): Promise<{
  supabase: ReturnType<typeof createServerClient<Database>>;
  response: NextResponse;
  user: User | null;
}> {
  let response = NextResponse.next({ request });
  const { url, key } = getSupabaseEnv();

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  if (!hasSupabaseAuthCookie(request)) {
    return { supabase, response, user: null };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { supabase, response, user };
}
