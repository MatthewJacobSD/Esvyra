import { Router } from "express";
import { PLANS } from "@esvyra/shared/plans";
import { prisma } from "../db.js";
import { requireMember, requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { requirePermission } from "../lib/permissions.js";
import { isSelfServe, lookupKey, stripe } from "../lib/stripe.js";

export const billing = Router({ mergeParams: true });
billing.use(requireUser, requireMember(), requirePermission("billing.manage"));

const TRIAL_DAYS = 14;
const appUrl = () => process.env.APP_URL ?? "http://localhost:5173";

function requireStripe() {
  if (!stripe) throw new HttpError(500, "Billing is not configured");
  return stripe;
}

async function ensureCustomer(workspace, user) {
  if (workspace.stripeCustomerId) return workspace.stripeCustomerId;
  const customer = await requireStripe().customers.create(
    { email: user.email, name: workspace.name, metadata: { workspaceId: workspace.id } },
    { idempotencyKey: `customer-${workspace.id}` },
  );
  await prisma.workspace.update({
    where: { id: workspace.id },
    data: { stripeCustomerId: customer.id },
  });
  return customer.id;
}

// Starts Stripe Checkout for any paid, self-serve plan in shared/plans.js. Seats = current member count.
billing.post("/checkout", async (req, res) => {
  const s = requireStripe();
  const plan = String(req.body?.plan ?? "").toUpperCase();
  const interval = String(req.body?.interval ?? "MONTHLY").toUpperCase();
  if (!isSelfServe(PLANS.find((p) => p.id === plan))) {
    throw new HttpError(422, "This plan can't be bought online");
  }
  if (!["MONTHLY", "YEARLY"].includes(interval)) throw new HttpError(422, "Invalid billing interval");

  const { workspace } = req;
  if (workspace.stripeSubscriptionId && workspace.subscriptionStatus !== "CANCELED") {
    throw new HttpError(409, "This workspace already has a subscription. Use Manage billing to change it.");
  }

  const prices = await s.prices.list({ lookup_keys: [lookupKey(plan, interval)], active: true });
  const price = prices.data[0];
  if (!price) throw new HttpError(500, "Stripe prices are missing. Run npm run stripe:setup.");

  const seats = await prisma.membership.count({ where: { workspaceId: workspace.id } });
  const customer = await ensureCustomer(workspace, req.user);
  const firstSubscription = !workspace.stripeSubscriptionId;

  const session = await s.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: workspace.id,
    line_items: [{ price: price.id, quantity: Math.max(seats, 1) }],
    subscription_data: {
      metadata: { workspaceId: workspace.id },
      ...(firstSubscription ? { trial_period_days: TRIAL_DAYS } : {}),
    },
    allow_promotion_codes: true,
    success_url: `${appUrl()}/app/workspace?checkout=success`,
    cancel_url: `${appUrl()}/app/workspace?checkout=canceled`,
  });

  res.json({ url: session.url });
});

// Opens the Stripe customer portal to change plan, payment method or cancel.
billing.post("/portal", async (req, res) => {
  const s = requireStripe();
  if (!req.workspace.stripeCustomerId) throw new HttpError(409, "No billing account yet");
  const session = await s.billingPortal.sessions.create({
    customer: req.workspace.stripeCustomerId,
    return_url: `${appUrl()}/app/workspace`,
  });
  res.json({ url: session.url });
});
