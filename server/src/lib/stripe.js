import Stripe from "stripe";
import { isContactSales } from "@esvyra/shared/plans";

if (!process.env.STRIPE_SECRET_KEY) {
  console.warn("[billing] STRIPE_SECRET_KEY is not set; billing endpoints will fail.");
}

export const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

// Stripe prices are found by lookup key, e.g. esvyra_pro_monthly.
// Create them with: npm run stripe:setup -w server
export function lookupKey(planId, interval) {
  return `esvyra_${planId.toLowerCase()}_${interval.toLowerCase()}`;
}

export function parseLookupKey(key) {
  const m = /^esvyra_([a-z0-9]+)_(monthly|yearly)$/.exec(key ?? "");
  if (!m) return null;
  return { plan: m[1].toUpperCase(), interval: m[2].toUpperCase() };
}

// A plan can be bought through Checkout only if it has a numeric price above 0.
// Free plans and contact-sales plans (no price) are excluded.
export function isSelfServe(plan) {
  return Boolean(plan) && !isContactSales(plan) && plan.priceMonthly > 0;
}
