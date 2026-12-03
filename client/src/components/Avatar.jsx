import { useState } from "react";

function initials(name, email) {
  const source = (name || email || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

// Shows the Google profile photo when there is one, otherwise initials.
export default function Avatar({ user, name, size = 40 }) {
  const [broken, setBroken] = useState(false);
  const photo = user?.user_metadata?.avatar_url || user?.user_metadata?.picture;
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };

  if (photo && !broken) {
    return (
      <img
        className="avatar"
        src={photo}
        alt=""
        style={style}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="avatar avatar--initials" style={style} aria-hidden="true">
      {initials(name, user?.email)}
    </span>
  );
}
