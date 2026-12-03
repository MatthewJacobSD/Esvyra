import { prisma } from "../db.js";
import { HttpError } from "./errors.js";
import { supabase } from "./supabase.js";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Verifies the Supabase access token and makes sure a matching User row exists.
export async function requireUser(req, _res, next) {
  const header = req.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, "Sign in required"));
  if (!supabase) return next(new HttpError(500, "Auth is not configured"));

  let claims;
  try {
    const { data, error } = await supabase.auth.getClaims(token);
    claims = error ? null : data?.claims;
  } catch {
    claims = null; // malformed token
  }
  if (!claims?.sub || claims.is_anonymous) {
    return next(new HttpError(401, "Invalid or expired session"));
  }

  // The name from Google is only a starting value for display; people can edit it.
  const metaName = claims.user_metadata?.full_name || claims.user_metadata?.name || null;
  req.user = await prisma.user.upsert({
    where: { id: claims.sub },
    update: { email: claims.email },
    create: { id: claims.sub, email: claims.email, name: metaName },
  });
  next();
}

// Loads the workspace from :workspaceId and the caller's membership in it.
// Role checks live in lib/permissions.js (requirePermission).
export function requireMember() {
  return async (req, _res, next) => {
    const workspaceId = req.params.workspaceId;
    if (!UUID.test(workspaceId ?? "")) return next(new HttpError(404, "Workspace not found"));
    const membership = await prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: req.user.id } },
      include: { workspace: true },
    });
    // 404 rather than 403 so ids of other workspaces are not confirmed.
    if (!membership) return next(new HttpError(404, "Workspace not found"));
    req.membership = membership;
    req.workspace = membership.workspace;
    next();
  };
}
