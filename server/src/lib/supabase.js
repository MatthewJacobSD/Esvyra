import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  console.warn("[auth] SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is not set; sign-in will fail.");
}

// Used only to verify access tokens sent by the browser. No secret key needed.
export const supabase =
  url && key
    ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;
