import { getPlan } from "@esvyra/shared/plans";
import { prisma } from "../db.js";
import { HttpError } from "./errors.js";
import { stripe } from "./stripe.js";

// Members plus open invites, so invites can't overshoot the plan.
export async function seatsInUse(workspaceId, db = prisma) {
  const [members, invites] = await Promise.all([
    db.membership.count({ where: { workspaceId } }),
    db.invite.count({ where: { workspaceId } }),
  ]);
  return members + invites;
}

export async function assertSeatAvailable(workspace, db = prisma) {
  const limit = getPlan(workspace.plan).limits.seats;
  if (limit == null) return;
  if ((await seatsInUse(workspace.id, db)) >= limit) {
    throw new HttpError(409, `Your ${getPlan(workspace.plan).name} plan includes ${limit} team members. Upgrade to add more people.`);
  }
}

// Keeps the Stripe seat count equal to the member count. Best effort: billing
// mistakes are logged, never shown as a failed team change.
export async function syncStripeSeats(workspaceId) {
  try {
    const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!stripe || !workspace?.stripeSubscriptionId || workspace.subscriptionStatus === "CANCELED") return;
    const quantity = await prisma.membership.count({ where: { workspaceId } });
    const sub = await stripe.subscriptions.retrieve(workspace.stripeSubscriptionId);
    const item = sub.items.data[0];
    if (!item || item.quantity === quantity) return;
    await stripe.subscriptions.update(sub.id, {
      items: [{ id: item.id, quantity }],
      proration_behavior: "create_prorations",
    });
  } catch (err) {
    console.error("[billing] seat sync failed:", err.message);
  }
}
