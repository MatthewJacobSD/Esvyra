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

// Large uploads can skip the web host's proxy and go straight to the API server.
// Set VITE_API_ORIGIN (for example https://esvyra.onrender.com) where a proxy limits body size.
const UPLOAD_ORIGIN = (import.meta.env.VITE_API_ORIGIN ?? "").replace(/\/$/, "");

// Sends multipart form data with upload progress (fetch can't report it).
// Returns { promise, abort }.
export function upload(path, formData, onProgress) {
  const xhr = new XMLHttpRequest();
  const promise = (async () => {
    const { data } = (await supabase?.auth.getSession()) ?? { data: {} };
    const token = data?.session?.access_token;
    return new Promise((resolve, reject) => {
      xhr.open("POST", `${UPLOAD_ORIGIN}/api${path}`);
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
      xhr.onload = () => {
        let payload = {};
        try {
          payload = JSON.parse(xhr.responseText);
        } catch {
          // non-JSON error page from a proxy
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(payload);
        else if (xhr.status === 413 && !payload.error) reject(new Error("That file is too large to upload here."));
        else reject(new Error(payload.error ?? `Upload failed (${xhr.status}). Please try again.`));
      };
      xhr.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
      xhr.onabort = () => reject(Object.assign(new Error("Upload cancelled"), { aborted: true }));
      xhr.send(formData);
    });
  })();
  return { promise, abort: () => xhr.abort() };
}
