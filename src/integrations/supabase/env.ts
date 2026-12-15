/**
 * Supabase connection settings. The browser reads the VITE_ values baked in at
 * build time; the server can also read the plain names at runtime.
 */
export function supabaseUrl(): string {
  const value =
    import.meta.env["VITE_SUPABASE_URL"] ||
    (typeof process !== "undefined" ? process.env["SUPABASE_URL"] : undefined);
  if (!value) throw new Error("Supabase is not configured: set VITE_SUPABASE_URL.");
  return value;
}

export function supabasePublishableKey(): string {
  const value =
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
    (typeof process !== "undefined" ? process.env["SUPABASE_PUBLISHABLE_KEY"] : undefined);
  if (!value) throw new Error("Supabase is not configured: set VITE_SUPABASE_PUBLISHABLE_KEY.");
  return value;
}
