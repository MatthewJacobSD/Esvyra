// Static test data. Swapped for real API data later.

export const WORKSPACE = { name: "Northlight Studio", plan: "Pro", seats: 6 };

export const TEAM = [
  { name: "Ava Mensah", role: "Owner", email: "ava@northlight.example", initials: "AM", color: "#f29ab6" },
  { name: "Leo Hartmann", role: "Admin", email: "leo@northlight.example", initials: "LH", color: "#ffd39a" },
  { name: "Priya Nair", role: "Member", email: "priya@northlight.example", initials: "PN", color: "#b79cff" },
  { name: "Jonas Weber", role: "Member", email: "jonas@northlight.example", initials: "JW", color: "#8fe0b0" },
];

export const CLIENTS = [
  { id: "lumen", name: "Lumen Co.", industry: "Beauty", owner: "Ava Mensah", campaigns: 4, health: "good", mrr: 4800, progress: 82, stage: "Report", since: "2025-03", color: "#f29ab6" },
  { id: "harbor", name: "Harbor & Pine", industry: "Hospitality", owner: "Leo Hartmann", campaigns: 2, health: "good", mrr: 3200, progress: 64, stage: "Yield", since: "2025-07", color: "#ffd39a" },
  { id: "orbit", name: "Orbit Fitness", industry: "Fitness", owner: "Priya Nair", campaigns: 3, health: "watch", mrr: 2600, progress: 41, stage: "Visualize", since: "2025-11", color: "#b79cff" },
  { id: "kite", name: "Kite Mobility", industry: "Transport", owner: "Jonas Weber", campaigns: 1, health: "risk", mrr: 1900, progress: 18, stage: "Strategize", since: "2026-09", color: "#8fd3ff" },
  { id: "saffron", name: "Saffron Table", industry: "Food & drink", owner: "Ava Mensah", campaigns: 2, health: "good", mrr: 2200, progress: 71, stage: "Yield", since: "2026-01", color: "#ffb98a" },
  { id: "verde", name: "Verde Home", industry: "Retail", owner: "Leo Hartmann", campaigns: 3, health: "watch", mrr: 2900, progress: 55, stage: "Visualize", since: "2026-04", color: "#8fe0b0" },
  { id: "nova", name: "Nova Audio", industry: "Electronics", owner: "Priya Nair", campaigns: 1, health: "good", mrr: 1500, progress: 30, stage: "Engage", since: "2026-11", color: "#ff9ab0" },
];

export const HEALTH = {
  good: { label: "On track", tone: "ok" },
  watch: { label: "Watch", tone: "warn" },
  risk: { label: "At risk", tone: "bad" },
};

// Monthly recurring revenue, euros.
export const REVENUE_MONTHS = [
  { m: "Jan", v: 11200 }, { m: "Feb", v: 11900 }, { m: "Mar", v: 12600 }, { m: "Apr", v: 13800 },
  { m: "May", v: 13500 }, { m: "Jun", v: 14900 }, { m: "Jul", v: 15600 }, { m: "Aug", v: 15200 },
  { m: "Sep", v: 16800 }, { m: "Oct", v: 17400 }, { m: "Nov", v: 18300 }, { m: "Dec", v: 19100 },
];

export const INVOICES = [
  { id: "INV-2026-118", client: "Lumen Co.", amount: 4800, due: "Dec 05", status: "paid" },
  { id: "INV-2026-117", client: "Harbor & Pine", amount: 3200, due: "Dec 08", status: "sent" },
  { id: "INV-2026-116", client: "Verde Home", amount: 2900, due: "Dec 01", status: "overdue" },
  { id: "INV-2026-115", client: "Saffron Table", amount: 2200, due: "Nov 28", status: "paid" },
  { id: "INV-2026-114", client: "Orbit Fitness", amount: 2600, due: "Dec 12", status: "draft" },
  { id: "INV-2026-113", client: "Kite Mobility", amount: 1900, due: "Nov 30", status: "paid" },
];

export const INVOICE_STATUS = {
  paid: { label: "Paid", tone: "ok" },
  sent: { label: "Sent", tone: "info" },
  overdue: { label: "Overdue", tone: "bad" },
  draft: { label: "Draft", tone: "muted" },
};

export const INTEGRATIONS = [
  { id: "shopify", name: "Shopify", cat: "Commerce", desc: "Orders, products and inventory.", connected: true, kind: "Connected", color: "#95bf47" },
  { id: "ga4", name: "Google Analytics", cat: "Analytics", desc: "Traffic and conversion reports.", connected: true, kind: "Connected", color: "#f9ab00" },
  { id: "slack", name: "Slack", cat: "Messaging", desc: "Post updates and alerts to channels.", connected: true, kind: "Connected", color: "#e01e5a" },
  { id: "stripe", name: "Stripe", cat: "Payments", desc: "Invoices, payouts and subscriptions.", connected: true, kind: "Connected", color: "#635bff" },
  { id: "meta", name: "Meta Ads", cat: "Advertising", desc: "Campaign spend and results.", connected: false, kind: "Connected", color: "#0866ff" },
  { id: "tiktok", name: "TikTok Ads", cat: "Advertising", desc: "Campaign spend and creative results.", connected: false, kind: "Connected", color: "#25f4ee" },
  { id: "notion", name: "Notion", cat: "Docs", desc: "Briefs and client wikis.", connected: false, kind: "Virtual instance", color: "#e8e3dc" },
  { id: "hubspot", name: "HubSpot", cat: "CRM", desc: "Contacts, deals and notes.", connected: false, kind: "Virtual instance", color: "#ff7a59" },
  { id: "android", name: "Android agent", cat: "Devices", desc: "Install and drive apps on Android devices.", connected: true, kind: "On-device", color: "#3ddc84" },
  { id: "ios", name: "iOS agent (macOS host)", cat: "Devices", desc: "Run apps on iOS simulators and devices.", connected: false, kind: "On-device", color: "#0a84ff" },
  { id: "gmail", name: "Gmail", cat: "Messaging", desc: "Send reports from your own address.", connected: false, kind: "Connected", color: "#ea4335" },
  { id: "drive", name: "Google Drive", cat: "Docs", desc: "Store and share deliverables.", connected: false, kind: "Connected", color: "#1fa463" },
];

export const TASKS = [
  { id: 1, text: "Approve Spring launch visuals", client: "Lumen Co.", due: "Today", done: false },
  { id: 2, text: "Fix the Verde Home overdue invoice", client: "Verde Home", due: "Today", done: false },
  { id: 3, text: "Send Lumen Co. monthly report", client: "Lumen Co.", due: "Fri", done: false },
  { id: 4, text: "Kick-off call with Nova Audio", client: "Nova Audio", due: "Mon", done: true },
  { id: 5, text: "Review Orbit Fitness ad results", client: "Orbit Fitness", due: "Tue", done: false },
];

export const FEED = [
  { t: "12 min ago", who: "Priya", text: "moved Orbit Fitness to Visualize" },
  { t: "48 min ago", who: "Automation", text: "posted the low-stock alert to Slack" },
  { t: "2 h ago", who: "Leo", text: "sent invoice INV-2026-117 to Harbor & Pine" },
  { t: "Yesterday", who: "Ava", text: "added Nova Audio as a client" },
];

export const euro = (n) => new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
