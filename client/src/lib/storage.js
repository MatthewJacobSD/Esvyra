import { supabase } from "./supabase.js";

// Buckets created by supabase/storage.sql. Files live under <user id>/...
export const BUCKETS = { profile: "profile-media", attachments: "attachments" };

export const LIMITS = {
  profileImage: 8 * 1024 * 1024,
  image: 10 * 1024 * 1024,
  video: 50 * 1024 * 1024,
};

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

export function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function kindOf(type = "") {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  return "other";
}

// Returns an error message, or "" when the file is fine to upload.
export function checkFile(file, { allowVideo = true, maxImage = LIMITS.image } = {}) {
  const kind = kindOf(file.type);
  if (kind === "image" && IMAGE_TYPES.includes(file.type)) {
    return file.size > maxImage ? `${file.name} is ${formatBytes(file.size)}. Images can be up to ${formatBytes(maxImage)}.` : "";
  }
  if (kind === "video" && allowVideo && VIDEO_TYPES.includes(file.type)) {
    return file.size > LIMITS.video ? `${file.name} is ${formatBytes(file.size)}. Videos can be up to ${formatBytes(LIMITS.video)}.` : "";
  }
  return allowVideo
    ? `${file.name} isn't supported. Use JPG, PNG, WebP, GIF or AVIF images, or MP4, WebM or MOV videos.`
    : `${file.name} isn't supported. Use a JPG, PNG, WebP, GIF or AVIF image.`;
}

export function friendlyStorageError(err) {
  const msg = String(err?.message ?? err ?? "");
  if (/bucket not found/i.test(msg)) return "Uploads aren't set up on the server yet. Run supabase/storage.sql in Supabase, then try again.";
  if (/row-level security|unauthorized|403/i.test(msg)) return "You don't have permission to upload there. Try signing out and back in.";
  if (/payload too large|exceeded the maximum|413/i.test(msg)) return "That file is too large to upload.";
  if (/mime type|invalid_mime/i.test(msg)) return "That file type isn't allowed.";
  if (/network|failed to fetch/i.test(msg)) return "Couldn't reach file storage. Check your connection and try again.";
  return msg || "The upload failed. Please try again.";
}

function safeName(name) {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  return `${base || "file"}${ext ? `.${ext}` : ""}`;
}

export function objectPath(userId, fileName, prefix = "") {
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return `${userId}/${prefix}${stamp}-${safeName(fileName)}`;
}

/**
 * Uploads straight to Supabase Storage with progress. supabase-js's upload()
 * has no progress events, so this talks to the same REST endpoint over XHR.
 * The user's own access token is sent, so storage RLS applies as usual.
 */
export async function uploadWithProgress({ bucket, path, file, contentType, onProgress, signal, upsert = false }) {
  if (!supabase) throw new Error("Supabase isn't configured for this build.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in to upload files.");

  const base = import.meta.env.VITE_SUPABASE_URL.replace(/\/$/, "");
  const url = `${base}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
    xhr.setRequestHeader("Content-Type", contentType || file.type || "application/octet-stream");
    xhr.setRequestHeader("Cache-Control", "max-age=31536000");
    xhr.setRequestHeader("x-upsert", String(upsert));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve({ path });
      let message = `Upload failed (${xhr.status})`;
      try {
        const body = JSON.parse(xhr.responseText);
        message = body.message || body.error || message;
      } catch {
        /* keep the status message */
      }
      reject(new Error(xhr.status === 413 ? "Payload too large" : message));
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.onabort = () => reject(Object.assign(new Error("Upload cancelled"), { cancelled: true }));
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(file);
  });
}

export function publicUrl(bucket, path) {
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

// Lists the signed-in user's attachments, newest first, with 1-hour signed URLs.
export async function listAttachments(userId) {
  const bucket = supabase.storage.from(BUCKETS.attachments);
  const { data, error } = await bucket.list(userId, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw error;
  const files = (data ?? []).filter((f) => f.id && f.name !== ".emptyFolderPlaceholder");
  if (!files.length) return [];
  const paths = files.map((f) => `${userId}/${f.name}`);
  const { data: signed, error: signError } = await bucket.createSignedUrls(paths, 3600);
  if (signError) throw signError;
  return files.map((f, i) => ({
    path: paths[i],
    name: f.name.replace(/^[a-z0-9]+-/, ""),
    type: f.metadata?.mimetype ?? "",
    size: f.metadata?.size ?? 0,
    createdAt: f.created_at,
    url: signed[i]?.signedUrl,
  }));
}

export async function removeObject(bucket, path) {
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw error;
}
