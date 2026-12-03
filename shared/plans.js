// Single source of truth for Esvyra's subscription plans.
// Used by the landing page (pricing) and the API (limits / GET /api/plans).
// Prices are in EUR per user per month. `null` in limits means unlimited.

export const YEARLY_DISCOUNT = 0.2;

export const PLANS = [
  {
    id: "FREE",
    name: "Free",
    tagline: "For freelancers trying Esvyra out.",
    priceMonthly: 0,
    limits: { seats: 1, clients: 3, activeCampaigns: 5, automationRunsPerMonth: 0 },
    features: [
      "1 user",
      "Up to 3 clients",
      "Up to 5 active campaigns",
      "Campaign board and tasks",
      "Basic reports",
    ],
    cta: "Start free",
  },
  {
    id: "PRO",
    name: "Pro",
    tagline: "For small teams running client work every day.",
    priceMonthly: 19,
    highlighted: true,
    limits: { seats: 10, clients: null, activeCampaigns: null, automationRunsPerMonth: 1000 },
    features: [
      "Up to 10 users",
      "Unlimited clients and campaigns",
      "Branded client reports",
      "Performance tracking",
      "1,000 automation runs a month",
    ],
    cta: "Start 14-day trial",
  },
  {
    id: "BUSINESS",
    name: "Business",
    tagline: "For agencies that need control at scale.",
    priceMonthly: 49,
    limits: { seats: null, clients: null, activeCampaigns: null, automationRunsPerMonth: null },
    features: [
      "Unlimited users",
      "Everything in Pro",
      "Roles and permissions",
      "Unlimited automation",
      "API access and priority support",
    ],
    cta: "Start 14-day trial",
  },
];

export function priceFor(plan, billing) {
  if (billing === "yearly") {
    return Math.round(plan.priceMonthly * (1 - YEARLY_DISCOUNT));
  }
  return plan.priceMonthly;
}

export function getPlan(id) {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}
