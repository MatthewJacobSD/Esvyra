import { can } from "@esvyra/shared/roles";
import { prisma } from "../db.js";
import { HttpError } from "./errors.js";

// Use after requireMember(). Checks the caller's role against shared/roles.js.
export function requirePermission(permission) {
  return (req, _res, next) => {
    if (!can(req.membership?.role, permission)) {
      return next(new HttpError(403, "Your role doesn't allow this"));
    }
    next();
  };
}

export function assertCan(req, permission, message = "Your role doesn't allow this") {
  if (!can(req.membership?.role, permission)) throw new HttpError(403, message);
}

// Writes an audit entry. Pass a transaction client to keep it atomic with the change.
export function audit(db, req, action, { targetUserId = null, targetLabel = null, detail = null } = {}) {
  return (db ?? prisma).auditEvent.create({
    data: {
      workspaceId: req.workspace.id,
      actorId: req.user.id,
      action,
      targetUserId,
      targetLabel,
      detail: detail ?? undefined,
    },
  });
}
