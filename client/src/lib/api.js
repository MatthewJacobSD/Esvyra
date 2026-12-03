import { supabase } from "./supabase.js";

// Calls the Esvyra API with the signed-in user's access token.
export async function api(path, { method = "GET", body } = {}) {
  const { data } = (await supabase?.auth.getSession()) ?? { data: {} };
  const token = data?.session?.access_token;

  let res;
  try {
    res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the Esvyra server. Check your connection and try again.");
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    if ([502, 503, 504].includes(res.status) && !payload.error) {
      throw new Error(
        import.meta.env.DEV
          ? "The Esvyra API server isn't responding. Make sure it's running (npm run dev) and check its terminal for errors."
          : "Esvyra's server is waking up. Give it a few seconds and try again.",
      );
    }
    throw new Error(payload.error ?? `Something went wrong (${res.status}). Please try again.`);
  }
  return payload;
}
