// Workspace roles and what each one may do. Used by the API (enforcement)
// and the web app (what to show). The API is the authority; the app only hides
// controls a person can't use.
//
// Roles form a ladder, like server roles in a chat app: you can only manage
// people below you, and only hand out roles below your own.

export const ROLES = [
  { id: "CEO", name: "CEO", rank: 5, summary: "Owns the workspace. Billing, Drive, settings and every role." },
  { id: "CO_CEO", name: "Co-CEO", rank: 4, summary: "Runs the workspace with the CEO. Billing, Drive and roles below Co-CEO." },
  { id: "MANAGER", name: "Manager", rank: 3, summary: "Invites people, manages Mentors and Members, runs the task board, models, devices and connected accounts." },
  { id: "MENTOR", name: "Mentor", rank: 2, summary: "Reviews uploads into Google Drive and assigns tasks to Members." },
  { id: "MEMBER", name: "Member", rank: 1, summary: "Picks up tasks and uploads photos and videos for review." },
];

export const ROLE_IDS = ROLES.map((r) => r.id);

export function roleOf(id) {
  return ROLES.find((r) => r.id === id) ?? null;
}

export function rankOf(id) {
  return roleOf(id)?.rank ?? 0;
}

export function roleName(id) {
  return roleOf(id)?.name ?? id;
}

// The lowest role that has each permission.
const MIN_ROLE = {
  "workspace.rename": "CO_CEO",
  "workspace.delete": "CEO",
  "workspace.transfer": "CEO",
  "billing.manage": "CO_CEO",
  "drive.manage": "CO_CEO",
  "members.invite": "MANAGER",
  "members.manage": "MANAGER",
  "submissions.create": "MEMBER",
  "submissions.review": "MENTOR",
  "submissions.viewAll": "MENTOR",
  "submissions.deleteAny": "MANAGER",
  "audit.view": "MANAGER",
  "tasks.create": "MENTOR",
  "tasks.manageAll": "MANAGER",
  "creators.manage": "MANAGER",
  "devices.manage": "MANAGER",
  "accounts.manage": "MANAGER",
  "workflows.manage": "MANAGER",
  "workflows.run": "MENTOR",
  "integrations.manage": "CO_CEO",
  "scheduler.publish": "MENTOR",
  "chat.pingEveryone": "MENTOR",
};

export const PERMISSIONS = Object.keys(MIN_ROLE);

export function can(role, permission) {
  const min = MIN_ROLE[permission];
  if (!min) throw new Error(`Unknown permission: ${permission}`);
  return rankOf(role) >= rankOf(min);
}

// Can `actor` change or remove someone who currently holds `target`?
export function canManageRole(actor, target) {
  return can(actor, "members.manage") && rankOf(actor) > rankOf(target);
}

// Can `actor` give someone the role `next`? The CEO role only moves by transfer.
export function canGrantRole(actor, next) {
  return next !== "CEO" && can(actor, "members.manage") && rankOf(actor) > rankOf(next);
}

// Roles `actor` may hand out, highest first. Used for invite and role menus.
export function grantableRoles(actor) {
  return ROLES.filter((r) => canGrantRole(actor, r.id)).map((r) => r.id);
}

// Uploads from Mentors and above skip review.
export function uploadNeedsReview(role) {
  return !can(role, "submissions.review");
}
