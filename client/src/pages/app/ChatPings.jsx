import { COMMANDS, parseBody, roleLabel } from "@esvyra/shared/chatPings";
import { ROLES, can, roleName } from "@esvyra/shared/roles";
import Avatar from "../../components/Avatar.jsx";

const displayName = (m) => m.name || m.email;

// A message body with pings shown as chips. Pings of the reader stand out.
export function MessageBody({ body, nameOf, meId, myRole }) {
  return parseBody(body).map((p, i) => {
    if (p.type === "text") return p.text;
    if (p.type === "user") {
      const mine = p.id === meId;
      return <span key={i} className={`ping${mine ? " is-mine" : ""}`}>@{mine ? "you" : nameOf(p.id) ?? "someone"}</span>;
    }
    if (p.type === "role") {
      const mine = p.andAbove ? ROLES.find((r) => r.id === myRole)?.rank >= ROLES.find((r) => r.id === p.role)?.rank : myRole === p.role;
      return <span key={i} className={`ping ping--role${mine ? " is-mine" : ""}`}>{roleLabel(p.role, p.andAbove)}</span>;
    }
    return <span key={i} className="ping ping--role is-mine">@everyone</span>;
  });
}

// Pings that reach every Member need Mentor or above (the API checks this too).
const canPingAll = (role) => can(role, "chat.pingEveryone");

// What to offer under the composer for what's typed so far.
// Returns [{ key, label, hint, insert, avatar? }] or null.
export function suggest(text, { audience, myRole }) {
  if (!text.startsWith("/")) return null;
  const m = /^\/(\w*)(\s+([\s\S]*))?$/.exec(text);
  if (!m) return null;
  const cmd = m[1].toLowerCase();
  const arg = m[3] ?? "";

  if (!m[2]) {
    const items = COMMANDS.filter((c) => c.name.startsWith(cmd) && (c.name !== "everyone" || canPingAll(myRole))).map((c) => ({
      key: c.name,
      label: c.usage,
      hint: c.summary,
      insert: `/${c.name} `,
    }));
    // Exactly typed and nothing to pick: let Enter send it.
    if (items.length === 1 && items[0].key === cmd && !COMMANDS.find((c) => c.name === cmd).arg) return null;
    return items.length ? items : null;
  }

  const command = COMMANDS.find((c) => c.name === cmd);
  if (command?.arg === "member") {
    const q = arg.replace(/^@/, "").toLowerCase();
    // A full name is in, so the rest is the message.
    if (audience.some((p) => q.startsWith(`${displayName(p).toLowerCase()} `))) return null;
    const items = audience
      .filter((p) => `${displayName(p)} ${p.email}`.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || displayName(p).toLowerCase().startsWith(q))
      .slice(0, 8)
      .map((p) => ({ key: p.userId, label: displayName(p), hint: roleName(p.role), insert: `/ping @${displayName(p)} `, avatar: displayName(p) }));
    return items.length ? items : null;
  }
  if (command?.arg === "role") {
    if (/\s/.test(arg)) return null;
    const q = arg.toLowerCase().replace(/\+$/, "");
    const items = [];
    for (const r of ROLES) {
      if (!r.name.toLowerCase().startsWith(q) && !r.id.toLowerCase().startsWith(q)) continue;
      if (r.id === "MEMBER" && !canPingAll(myRole)) continue;
      items.push({ key: r.id, label: roleLabel(r.id, false), hint: `Everyone who is ${r.name}`, insert: `/pingrole ${r.name} ` });
      if (r.id !== "CEO") items.push({ key: `${r.id}+`, label: roleLabel(r.id, true), hint: `${r.name} and above`, insert: `/pingrole ${r.name}+ ` });
    }
    return items.length ? items : null;
  }
  return null;
}

export function SlashMenu({ items, index, onPick }) {
  return (
    <ul className="slash" role="listbox" aria-label="Ping suggestions">
      {items.map((it, i) => (
        <li key={it.key} role="option" aria-selected={i === index}>
          <button
            type="button"
            className={`slash__item${i === index ? " is-on" : ""}`}
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(it);
            }}
          >
            {it.avatar && <Avatar name={it.avatar} size={24} src="" />}
            <strong>{it.label}</strong>
            <span>{it.hint}</span>
          </button>
        </li>
      ))}
      <li className="slash__foot" aria-hidden="true">↑ ↓ to move · Tab or Enter to pick · Esc to close</li>
    </ul>
  );
}
