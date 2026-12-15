import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { supabasePublishableKey, supabaseUrl } from "./env";

let client: SupabaseClient<Database> | undefined;

/** Browser Supabase client. Created lazily so SSR never touches localStorage. */
export function getSupabase(): SupabaseClient<Database> {
  client ??= createClient<Database>(supabaseUrl(), supabasePublishableKey(), {
    auth: {
      persistSession: typeof window !== "undefined",
      autoRefreshToken: typeof window !== "undefined",
    },
  });
  return client;
}

export const supabase = new Proxy({} as SupabaseClient<Database>, {
  get(_, prop) {
    const target = getSupabase();
    const value = Reflect.get(target, prop, target);
    return typeof value === "function" ? value.bind(target) : value;
  },
});
