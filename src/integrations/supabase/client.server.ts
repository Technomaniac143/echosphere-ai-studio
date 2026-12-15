import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { supabaseUrl } from "./env";

let admin: SupabaseClient<Database> | undefined;

/**
 * Service-role client. Bypasses row-level security, so use it only on the
 * server and only for writes users must not make themselves (e.g. reports).
 */
export function getSupabaseAdmin(): SupabaseClient<Database> {
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!key) throw new Error("Supabase is not configured: set SUPABASE_SERVICE_ROLE_KEY.");
  admin ??= createClient<Database>(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
