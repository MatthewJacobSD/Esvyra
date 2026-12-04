// Pings in team chat, written as slash commands.
//
//   /ping <member> [message]     ping one person, for example /ping Dana see the brief
//   /pingme [message]            ping yourself, a note to come back to
//   /pingrole <role>[+] [message] ping everyone with a role; "Mentor+" means Mentor and above
//   /everyone [message]          ping everyone who can read the conversation
//
// The app turns a command into a message body with ping tokens in it, so the
// ping is saved with the message and still shows after a reload:
//   <@user-uuid>   one person (yourself for /pingme)
//   <@&MENTOR>     everyone whose role is Mentor
//   <@&MENTOR+>    everyone whose role is Mentor or higher
//   <@everyone>    everyone in the conversation
// The API reads the tokens back out to work out who to notify.

import { ROLES, rankOf, roleName } from "./roles.js";

export const COMMANDS = [
  { name: "ping", arg: "member", usage: "/ping <member> [message]", summary: "Ping one person" },
  { name: "pingme", arg: null, usage: "/pingme [message]", summary: "Ping yourself, as a reminder" },
  { name: "pingrole", arg: "role", usage: "/pingrole <role>[+] [message]", summary: "Ping a role. Add + for that role and above" },
  { name: "everyone", arg: null, usage: "/everyone [message]", summary: "Ping everyone in this conversation" },
];

const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ROLE_RE = ROLES.map((r) => r.id).join("|");
const TOKEN = new RegExp(`<@(?:(${UUID_RE})|&(${ROLE_RE})(\\+)?|(everyone))>`, "gi");

export const userToken = (id) => `<@${id}>`;
export const roleToken = (role, andAbove = false) => `<@&${role}${andAbove ? "+" : ""}>`;
export const EVERYONE = "<@everyone>";

// Split a body into text and ping parts, for rendering.
//   { type: "text", text } | { type: "user", id } | { type: "role", role, andAbove } | { type: "everyone" }
export function parseBody(body) {
  const parts = [];
  let last = 0;
  for (const m of String(body ?? "").matchAll(TOKEN)) {
    if (m.index > last) parts.push({ type: "text", text: body.slice(last, m.index) });
    if (m[1]) parts.push({ type: "user", id: m[1].toLowerCase() });
    else if (m[2]) parts.push({ type: "role", role: m[2].toUpperCase(), andAbove: Boolean(m[3]) });
    else parts.push({ type: "everyone" });
    last = m.index + m[0].length;
  }
  if (last < String(body ?? "").length) parts.push({ type: "text", text: body.slice(last) });
  return parts;
}

// Who a body pings: { users: [ids], roles: [{ role, andAbove }], everyone }.
export function pingsIn(body) {
  const out = { users: [], roles: [], everyone: false };
  for (const p of parseBody(body)) {
    if (p.type === "user" && !out.users.includes(p.id)) out.users.push(p.id);
    if (p.type === "role" && !out.roles.some((r) => r.role === p.role && r.andAbove === p.andAbove)) out.roles.push({ role: p.role, andAbove: p.andAbove });
    if (p.type === "everyone") out.everyone = true;
  }
  return out;
}

export const hasPings = (body) => {
  const p = pingsIn(body);
  return p.everyone || p.users.length > 0 || p.roles.length > 0;
};

// Does a role ping reach someone holding `role`?
export function roleMatches(ping, role) {
  return ping.andAbove ? rankOf(role) >= rankOf(ping.role) : role === ping.role;
}

// Why `person` ({ userId, role }) is pinged by a body, or null.
// "you" beats "role" beats "everyone" so the alert names the most specific reason.
export function pingReason(body, person) {
  const p = typeof body === "string" ? pingsIn(body) : body;
  if (p.users.includes(String(person.userId).toLowerCase())) return "you";
  if (p.roles.some((r) => roleMatches(r, person.role))) return "role";
  if (p.everyone) return "everyone";
  return null;
}

// Label for a role ping: "@Mentor" or "@Mentor+".
export const roleLabel = (role, andAbove) => `@${roleName(role)}${andAbove ? "+" : ""}`;

// The body with tokens swapped for readable names, for previews and alerts.
// `nameOf(id)` returns a person's display name.
export function plainText(body, nameOf = () => null) {
  return parseBody(body)
    .map((p) => {
      if (p.type === "text") return p.text;
      if (p.type === "user") return `@${nameOf(p.id) ?? "someone"}`;
      if (p.type === "role") return roleLabel(p.role, p.andAbove);
      return "@everyone";
    })
    .join("");
}

const displayName = (m) => m.name || m.email || "";

// Role names people might type: "mentor", "Mentors", "co-ceo", "coceo", "CO_CEO".
function findRole(word) {
  const w = word.toLowerCase().replace(/[\s_-]/g, "");
  const singular = w.endsWith("s") ? w.slice(0, -1) : w;
  return ROLES.find((r) => {
    const ids = [r.id.toLowerCase().replace(/_/g, ""), r.name.toLowerCase().replace(/[\s-]/g, "")];
    return ids.includes(w) || ids.includes(singular);
  });
}

// Find the member a /ping argument names. Tries the longest full name or email
// at the start of `rest`, then a unique match on the first word.
// Returns { member, rest } or { error }.
export function resolveMember(input, members) {
  const text = input.replace(/^@/, "");
  const lower = text.toLowerCase();
  let best = null;
  for (const m of members) {
    for (const label of [displayName(m), m.email].filter(Boolean)) {
      const l = label.toLowerCase();
      const next = lower[l.length];
      if (lower.startsWith(l) && (next === undefined || /\s/.test(next)) && (!best || l.length > best.len)) best = { member: m, len: l.length };
    }
  }
  if (best) return { member: best.member, rest: text.slice(best.len).trim() };
  const word = lower.split(/\s+/)[0];
  if (!word) return { error: "Say who to ping, for example /ping Dana" };
  const hits = members.filter((m) => displayName(m).toLowerCase().split(/\s+/).some((part) => part.startsWith(word)) || (m.email ?? "").toLowerCase().startsWith(word));
  if (hits.length === 1) return { member: hits[0], rest: text.slice(word.length).trim() };
  if (hits.length > 1) return { error: `More than one person matches "${word}". Pick them from the list.` };
  return { error: `No one called "${text.split(/\s+/)[0]}" in this conversation` };
}

// Turn what someone typed into a message body.
// Plain messages pass through. Commands become ping tokens plus the message.
// `members` is who can be pinged ({ userId, name, email, role }); `meId` is the sender.
// Returns { body } or { error }.
export function applyCommand(input, { members = [], meId } = {}) {
  const text = String(input ?? "").trim();
  const m = /^\/(\w+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!m) return { body: text };
  const name = m[1].toLowerCase();
  const rest = (m[2] ?? "").trim();
  const join = (token, msg) => ({ body: msg ? `${token} ${msg}` : token });

  if (name === "pingme") {
    if (!meId) return { error: "Sign in again to ping yourself" };
    return join(userToken(meId), rest);
  }
  if (name === "everyone") return join(EVERYONE, rest);
  if (name === "pingrole") {
    const [word = "", ...more] = rest.split(/\s+/);
    if (!word) return { error: "Say which role, for example /pingrole Mentor+" };
    const andAbove = word.endsWith("+");
    const role = findRole(andAbove ? word.slice(0, -1) : word);
    if (!role) return { error: `"${word}" isn't a role. Try ${ROLES.map((r) => r.name).join(", ")}.` };
    return join(roleToken(role.id, andAbove && role.id !== "CEO"), more.join(" "));
  }
  if (name === "ping") {
    if (!rest) return { error: "Say who to ping, for example /ping Dana" };
    const found = resolveMember(rest, members);
    if (found.error) return found;
    return join(userToken(found.member.userId), found.rest);
  }
  // Not one of ours: send it as written, so "/shrug" style text still works.
  return { body: text };
}
