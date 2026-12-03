import { useState } from "react";

function initials(name, email) {
  const source = (name || email || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

// Photo the person uploaded in Esvyra, else their Google photo, else initials.
// Esvyra's own photo lives under its own key so a Google sign-in never overwrites it.
export function avatarUrl(user) {
  const meta = user?.user_metadata ?? {};
  return meta.esvyra_avatar_url || meta.avatar_url || meta.picture || "";
}

export default function Avatar({ user, name, size = 40, src, className = "" }) {
  const photo = src ?? avatarUrl(user);
  const [broken, setBroken] = useState(false);
  const [lastPhoto, setLastPhoto] = useState(photo);
  if (photo !== lastPhoto) {
    setLastPhoto(photo);
    setBroken(false);
  }
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };

  if (photo && !broken) {
    return (
      <img
        className={`avatar ${className}`}
        src={photo}
        alt=""
        style={style}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className={`avatar avatar--initials ${className}`} style={style} aria-hidden="true">
      {initials(name, user?.email)}
    </span>
  );
}
