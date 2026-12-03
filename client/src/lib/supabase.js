import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && key);

// PKCE flow: after Google (or an email link) Supabase sends the browser back with
// ?code=..., which supabase-js exchanges for a session automatically.
export const supabase = supabaseConfigured
  ? createClient(url, key, { auth: { flowType: "pkce", detectSessionInUrl: true } })
  : null;
