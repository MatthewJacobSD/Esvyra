import { BUCKETS, LIMITS, publicUrl, removeObject, uploadWithProgress } from "./storage.js";
import { supabase } from "./supabase.js";

// Cover presets: static dusk-palette backdrops for people who haven't uploaded a banner.
export const BANNER_PRESETS = [
  { id: "dusk", label: "Dusk dunes", css: "radial-gradient(circle at 62% 92%, #ffe6c4 0, #ffb98a 6%, transparent 30%), linear-gradient(180deg, #1d2a78 0%, #47358a 32%, #a24f92 58%, #f2708a 80%, #ffb98a 100%)" },
  { id: "sunrise", label: "Sunrise", css: "radial-gradient(circle at 30% 100%, #fff3d6 0, #ffd09a 10%, transparent 40%), linear-gradient(180deg, #4b63a8 0%, #9a9fd0 40%, #f2b8b0 72%, #ffd09a 100%)" },
  { id: "night", label: "Starlit", css: "radial-gradient(1px 1px at 20% 30%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 70% 20%, #fff 50%, transparent 51%), radial-gradient(1.5px 1.5px at 45% 55%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 85% 60%, #fff 50%, transparent 51%), linear-gradient(160deg, #0b1240 0%, #2a1d5c 60%, #6c3a86 100%)" },
  { id: "ember", label: "Ember", css: "linear-gradient(115deg, #2a1d5c 0%, #7a2f78 35%, #c45a8a 62%, #ffb98a 100%)" },
  { id: "mist", label: "Morning mist", css: "linear-gradient(135deg, #e8e2f7 0%, #f6dfe6 50%, #fde9cf 100%)" },
];
export const DEFAULT_PRESET = "dusk";

export function bannerOf(user) {
  const meta = user?.user_metadata ?? {};
  if (meta.esvyra_banner_url) return { type: "image", url: meta.esvyra_banner_url };
  const preset = BANNER_PRESETS.find((p) => p.id === meta.esvyra_banner_preset) ?? BANNER_PRESETS[0];
  return { type: "preset", preset };
}

// Turns a public profile-media URL back into its storage path (to delete the old file).
function pathFromUrl(url) {
  const marker = `/object/public/${BUCKETS.profile}/`;
  const i = url?.indexOf(marker) ?? -1;
  return i === -1 ? null : decodeURIComponent(url.slice(i + marker.length).split("?")[0]);
}

async function saveMeta(data) {
  const { data: res, error } = await supabase.auth.updateUser({ data });
  if (error) throw error;
  return res.user;
}

async function dropOld(url) {
  const path = pathFromUrl(url);
  if (path) await removeObject(BUCKETS.profile, path).catch(() => {});
}

async function uploadProfileImage(user, blob, kind, onProgress) {
  if (blob.size > LIMITS.profileImage) throw new Error("That image is still too large after cropping. Try a smaller one.");
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${user.id}/${kind}-${Date.now().toString(36)}.${ext}`;
  await uploadWithProgress({ bucket: BUCKETS.profile, path, file: blob, contentType: blob.type, onProgress });
  return publicUrl(BUCKETS.profile, path);
}

export async function changeAvatar(user, blob, onProgress) {
  const old = user.user_metadata?.esvyra_avatar_url;
  const url = await uploadProfileImage(user, blob, "avatar", onProgress);
  const updated = await saveMeta({ esvyra_avatar_url: url });
  await dropOld(old);
  return updated;
}

export async function removeAvatar(user) {
  const old = user.user_metadata?.esvyra_avatar_url;
  const updated = await saveMeta({ esvyra_avatar_url: null });
  await dropOld(old);
  return updated;
}

export async function changeBanner(user, blob, onProgress) {
  const old = user.user_metadata?.esvyra_banner_url;
  const url = await uploadProfileImage(user, blob, "banner", onProgress);
  const updated = await saveMeta({ esvyra_banner_url: url });
  await dropOld(old);
  return updated;
}

export async function chooseBannerPreset(user, presetId) {
  const old = user.user_metadata?.esvyra_banner_url;
  const updated = await saveMeta({ esvyra_banner_url: null, esvyra_banner_preset: presetId });
  await dropOld(old);
  return updated;
}
