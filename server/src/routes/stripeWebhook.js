import express, { Router } from "express";
import { prisma } from "../db.js";
import { getPlan } from "@esvyra/shared/plans";
import { parseLookupKey, stripe } from "../lib/stripe.js";

export const stripeWebhook = Router();

const STATUS = {
  trialing: "TRIALING",
  active: "ACTIVE",
  past_due: "PAST_DUE",
  unpaid: "PAST_DUE",
  incomplete: "PAST_DUE",
  paused: "PAST_DUE",
  canceled: "CANCELED",
  incomplete_expired: "CANCELED",
};

const toDate = (seconds) => (seconds ? new Date(seconds * 1000) : null);

// Always re-reads the subscription from Stripe, so retried or out-of-order
// events converge on the same state.
async function syncSubscription(subscriptionId) {
  const sub = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: ["items.data.price"],
  });
  const item = sub.items.data[0];
  const parsed = parseLookupKey(item?.price?.lookup_key);
  if (parsed && getPlan(parsed.plan).id !== parsed.plan) {
    console.warn(`[stripe] unknown plan in lookup key ${item.price.lookup_key}`);
  }
  const status = STATUS[sub.status] ?? "PAST_DUE";
  const ended = status === "CANCELED";

  const where = sub.metadata?.workspaceId
    ? { id: sub.metadata.workspaceId }
    : { stripeCustomerId: String(sub.customer) };

  const result = await prisma.workspace.updateMany({
    where,
    data: {
      stripeCustomerId: String(sub.customer),
      stripeSubscriptionId: sub.id,
      subscriptionStatus: status,
      plan: ended || !parsed ? "FREE" : parsed.plan,
      billingInterval: parsed?.interval ?? "MONTHLY",
      trialEndsAt: toDate(sub.trial_end),
      currentPeriodEnd: toDate(item?.current_period_end ?? sub.current_period_end),
      cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    },
  });
  if (result.count === 0) {
    console.warn(`[stripe] no workspace for subscription ${sub.id}`);
  }
}

stripeWebhook.post("/", express.raw({ type: "application/json" }), async (req, res) => {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(500).json({ error: "Billing is not configured" });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.get("stripe-signature"),
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (err) {
    console.warn("[stripe] signature check failed:", err.message);
    return res.status(400).json({ error: "Invalid signature" });
  }

  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
      if (obj.mode === "subscription" && obj.subscription) await syncSubscription(obj.subscription);
      break;
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.trial_will_end":
      await syncSubscription(obj.id);
      break;
    default:
      break;
  }
  console.log(`[stripe] handled ${event.type} (${event.id})`);
  res.json({ received: true });
});
