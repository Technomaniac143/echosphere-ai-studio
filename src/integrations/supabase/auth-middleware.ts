import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { supabasePublishableKey, supabaseUrl } from "./env";

export class UnauthorizedError extends Error {
  statusCode = 401;
  constructor() {
    super("Please sign in to continue.");
  }
}

/**
 * Server-function middleware: requires a valid Supabase session and exposes a
 * Supabase client that acts as that user, so row-level security applies.
 */
export const requireSupabaseAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const header = getRequest()?.headers.get("authorization") ?? "";
    const token = header.replace(/^Bearer\s+/i, "").trim();
    if (!token) throw new UnauthorizedError();

    const supabase = createClient<Database>(supabaseUrl(), supabasePublishableKey(), {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabase.auth.getClaims(token);
    const userId = data?.claims?.sub;
    if (error || !userId) throw new UnauthorizedError();

    return next({ context: { supabase, userId } });
  },
);
