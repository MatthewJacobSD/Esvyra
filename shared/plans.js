// Single source of truth for Esvyra's subscription plans.
// Used by the landing page (pricing), the dashboard and the API (limits, Stripe checkout).
//
// Each tier includes everything in the tier before it (see `includes`).
// priceMonthly: EUR per user per month. 0 = free. null = contact sales (no online checkout).
// limits: `null` means unlimited.

export const YEARLY_DISCOUNT = 0.2;

export const SALES_CONTACT_URL = "mailto:sales@esvyra.com";

export const PLANS = [
  {
    id: "FREE",
    name: "Free",
    tagline: "Everything a freelancer or small team needs to run real client work.",
    priceMonthly: 0,
    limits: { seats: 15, clients: 5, activeCampaigns: 10, automationRunsPerMonth: 100, storageGb: 1 },
    includes: null,
    features: [
      "Up to 15 team members",
      "Up to 5 clients",
      "Task board with roles and deadlines",
      "Client hub with contacts and files (1 GB)",
      "Basic reports you can export",
      "100 automation runs a month",
    ],
    cta: "Start free",
  },
  {
    id: "PRO",
    name: "Pro",
    tagline: "For growing teams that run client work every day.",
    priceMonthly: 19,
    highlighted: true,
    limits: { seats: 50, clients: null, activeCampaigns: null, automationRunsPerMonth: 2000, storageGb: 50 },
    includes: "FREE",
    features: [
      "Up to 50 team members",
      "Unlimited clients",
      "Branded client reports",
      "Performance tracking: spend, reach and results",
      "Read-only client portal",
      "2,000 automation runs a month",
      "50 GB storage and email support",
    ],
    cta: "Start 14-day trial",
  },
  {
    id: "BUSINESS",
    name: "Business",
    tagline: "For agencies that need control, insight and scale.",
    priceMonthly: 49,
    limits: { seats: 250, clients: null, activeCampaigns: null, automationRunsPerMonth: null, storageGb: 500 },
    includes: "PRO",
    features: [
      "Up to 250 team members",
      "Unlimited automation runs",
      "Roles, permissions and approval flows",
      "Advanced analytics and custom dashboards",
      "White-label client portal on your own domain",
      "API access and integrations",
      "Audit log, 500 GB storage and priority support",
    ],
    cta: "Start 14-day trial",
  },
  {
    id: "ENTERPRISE",
    name: "Enterprise",
    tagline: "For large agencies and groups with custom needs.",
    priceMonthly: null,
    contactUrl: SALES_CONTACT_URL,
    limits: { seats: null, clients: null, activeCampaigns: null, automationRunsPerMonth: null, storageGb: null },
    includes: "BUSINESS",
    features: [
      "Unlimited team members",
      "Single sign-on (SAML) and user provisioning",
      "Multiple workspaces under one account",
      "Dedicated success manager and onboarding",
      "Uptime SLA written into your contract",
      "Custom integrations and data residency",
      "Custom contract and invoice billing",
      "Unlimited storage",
    ],
    cta: "Contact sales",
  },
];

export function isContactSales(plan) {
  return typeof plan?.priceMonthly !== "number";
}

// Price per user per month for the chosen billing period, or null for contact-sales plans.
export function priceFor(plan, billing) {
  if (isContactSales(plan)) return null;
  if (billing === "yearly") {
    return Math.round(plan.priceMonthly * (1 - YEARLY_DISCOUNT));
  }
  return plan.priceMonthly;
}

export function getPlan(id) {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}
