// Creates the Esvyra products and prices in Stripe (test mode first!).
// Safe to re-run: existing lookup keys are skipped.
// Usage: npm run stripe:setup -w server
import Stripe from "stripe";
import { PLANS, priceFor } from "@esvyra/shared/plans";
import { lookupKey } from "../src/lib/stripe.js";

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.error("Set STRIPE_SECRET_KEY in server/.env first.");
  process.exit(1);
}
if (!key.startsWith("sk_test_")) {
  console.warn("Warning: this is not a test-mode key. Prices will be created in live mode.");
}
const stripe = new Stripe(key);

for (const plan of PLANS.filter((p) => p.priceMonthly > 0)) {
  const existing = await stripe.products.search({ query: `metadata['planId']:'${plan.id}'` });
  const product =
    existing.data[0] ??
    (await stripe.products.create({ name: `Esvyra ${plan.name}`, metadata: { planId: plan.id } }));

  for (const interval of ["MONTHLY", "YEARLY"]) {
    const lk = lookupKey(plan.id, interval);
    const found = await stripe.prices.list({ lookup_keys: [lk] });
    if (found.data.length) {
      console.log(`exists   ${lk}`);
      continue;
    }
    const perMonth = priceFor(plan, interval === "YEARLY" ? "yearly" : "monthly");
    const unitAmount = interval === "YEARLY" ? perMonth * 12 * 100 : perMonth * 100;
    await stripe.prices.create({
      product: product.id,
      currency: "eur",
      unit_amount: unitAmount,
      recurring: { interval: interval === "YEARLY" ? "year" : "month" },
      lookup_key: lk,
      nickname: `${plan.name} ${interval.toLowerCase()}`,
    });
    console.log(`created  ${lk}  €${unitAmount / 100} per seat`);
  }
}
console.log("Done.");
