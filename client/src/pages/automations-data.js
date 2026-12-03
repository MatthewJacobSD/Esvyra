// Sample data for the Automations preview. Nothing here talks to a backend yet:
// it shows how the integration, device and automation models fit together.

// The six execution stages map onto the letters of the name.
export const STAGES = [
  { letter: "E", word: "Engage", does: "Connect the application", detail: "Use an authorised integration and its granted scopes." },
  { letter: "S", word: "Strategize", does: "Assign resources", detail: "Pick the device, or run in the cloud when no device is needed." },
  { letter: "V", word: "Visualize", does: "Preflight checks", detail: "Check OS, app availability, permissions and device health." },
  { letter: "Y", word: "Yield", does: "Execute", detail: "The integration or the on-device agent runs the authorised steps." },
  { letter: "R", word: "Report", does: "Record results", detail: "Status, logs, screenshots, errors and metrics are stored." },
  { letter: "A", word: "Automate", does: "Schedule & repeat", detail: "Triggers and schedules keep it running without anyone watching." },
];

export const CONNECTION_KINDS = {
  connected: { label: "Connected", hint: "API or OAuth. Esvyra calls the app's own interface." },
  virtual: { label: "Virtual instance", hint: "A managed copy of the app's configuration and connection state." },
  device: { label: "On-device", hint: "An agent installs or launches the real app on a device." },
};

export const CONNECTIONS = [
  { id: "shopify", name: "Shopify", kind: "connected", scopes: ["orders:read", "inventory:read"], status: "healthy", color: "#95bf47" },
  { id: "ga4", name: "Google Analytics", kind: "connected", scopes: ["reports:read"], status: "healthy", color: "#f9ab00" },
  { id: "slack", name: "Slack", kind: "connected", scopes: ["chat:write"], status: "healthy", color: "#e01e5a" },
  { id: "storefront", name: "Storefront app (Android build)", kind: "device", scopes: ["install", "ui:drive"], status: "healthy", color: "#3ddc84" },
  { id: "testflight", name: "TestFlight build 4.2", kind: "device", scopes: ["install", "ui:drive"], status: "attention", color: "#0a84ff" },
  { id: "crm", name: "Client CRM workspace", kind: "virtual", scopes: ["contacts:read", "notes:write"], status: "healthy", color: "#b79cff" },
];

export const DEVICES = [
  { id: "ESV-AND-000001", profile: "Pixel 8", os: "Android 15", res: "1080 × 2400", platform: "android", kind: "Physical", serial: "Reported by agent", status: "online", battery: 82 },
  { id: "ESV-AND-000002", profile: "Galaxy S23", os: "Android 14", res: "1080 × 2340", platform: "android", kind: "Physical", serial: "Reported by agent", status: "busy", battery: 64 },
  { id: "ESV-AND-000003", profile: "Pixel 6 (emulator)", os: "Android 13", res: "Custom 720 × 1280", platform: "android", kind: "Emulator", serial: "None (virtual)", status: "online", battery: null },
  { id: "ESV-IOS-000001", profile: "iPhone 16 (simulator)", os: "iOS 18", res: "Device native", platform: "ios", kind: "Simulator · macOS host", serial: "None (virtual)", status: "online", battery: null },
  { id: "ESV-IOS-000002", profile: "iPhone 15", os: "iOS 18", res: "Device native", platform: "ios", kind: "Physical", serial: "Reported by agent", status: "offline", battery: null },
];

export const INDUSTRY_PACKS = [
  { name: "Software QA", note: "App testing across models and OS versions" },
  { name: "E-commerce", note: "Orders, inventory and fulfilment" },
  { name: "Digital agencies", note: "Client workflows and reporting" },
  { name: "Creator businesses", note: "Scheduling, campaigns and analytics" },
  { name: "Gaming QA", note: "Compatibility and performance runs" },
  { name: "Enterprise IT", note: "Provisioning, monitoring, maintenance" },
  { name: "Medical technology", note: "Needs a separate compliance review", locked: true },
];

// stage states: done | warn | fail | idle
export const AUTOMATIONS = [
  {
    id: "checkout-regression",
    name: "Nightly checkout regression",
    pack: "Software QA",
    mode: "device",
    app: "storefront",
    device: "ESV-AND-000001",
    trigger: "Every night at 02:00",
    lastRun: "Today, 02:00",
    duration: "6m 41s",
    successRate: 98.6,
    stages: ["done", "done", "done", "done", "done", "done"],
    checks: [
      { ok: true, text: "Android 15 meets the build's minimum (Android 12)" },
      { ok: true, text: "Storefront build 4.2.0 installed on the device" },
      { ok: true, text: "Scopes granted: install, ui:drive" },
      { ok: true, text: "Device online, battery 82%" },
    ],
    runs: [
      { when: "Today 02:00", result: "passed", note: "42 steps, 0 failures" },
      { when: "Yesterday 02:00", result: "passed", note: "42 steps, 0 failures" },
      { when: "2 days ago", result: "failed", note: "Payment sheet took 9s to open (limit 5s)" },
    ],
  },
  {
    id: "client-report",
    name: "Weekly client performance report",
    pack: "Digital agencies",
    mode: "cloud",
    app: "ga4",
    also: ["slack"],
    device: null,
    trigger: "Mondays at 08:00",
    lastRun: "Mon, 08:00",
    duration: "18s",
    successRate: 100,
    stages: ["done", "done", "done", "done", "done", "done"],
    checks: [
      { ok: true, text: "No device needed: runs entirely through the API" },
      { ok: true, text: "Google Analytics scope reports:read granted" },
      { ok: true, text: "Slack scope chat:write granted for #client-updates" },
    ],
    runs: [
      { when: "Mon 08:00", result: "passed", note: "Report sent to 6 clients" },
      { when: "Last Mon", result: "passed", note: "Report sent to 6 clients" },
    ],
  },
  {
    id: "ios-smoke",
    name: "iOS smoke test on new builds",
    pack: "Software QA",
    mode: "device",
    app: "testflight",
    device: "ESV-IOS-000001",
    trigger: "When a new build is uploaded",
    lastRun: "Yesterday, 17:12",
    duration: "3m 05s",
    successRate: 91.2,
    stages: ["done", "done", "warn", "idle", "idle", "done"],
    checks: [
      { ok: true, text: "Simulator iPhone 16 · iOS 18 on the macOS host" },
      { ok: false, text: "Build 4.2 is waiting for TestFlight processing" },
      { ok: true, text: "Scopes granted: install, ui:drive" },
    ],
    runs: [
      { when: "Yesterday 17:12", result: "held", note: "Held at preflight: build not processed yet" },
      { when: "Mon 11:40", result: "passed", note: "18 steps, 0 failures" },
    ],
  },
  {
    id: "low-stock",
    name: "Low-stock alert to the team",
    pack: "E-commerce",
    mode: "cloud",
    app: "shopify",
    also: ["slack"],
    device: null,
    trigger: "When stock drops below 10",
    lastRun: "Today, 14:26",
    duration: "2s",
    successRate: 99.1,
    stages: ["done", "done", "done", "done", "done", "done"],
    checks: [
      { ok: true, text: "No device needed: webhook from Shopify" },
      { ok: true, text: "Shopify scope inventory:read granted" },
    ],
    runs: [
      { when: "Today 14:26", result: "passed", note: "3 products flagged" },
      { when: "Today 09:03", result: "passed", note: "1 product flagged" },
    ],
  },
  {
    id: "fps-benchmark",
    name: "Game frame-rate benchmark",
    pack: "Gaming QA",
    mode: "device",
    app: "storefront",
    device: "ESV-AND-000002",
    trigger: "Manual",
    lastRun: "Running now",
    duration: "—",
    successRate: 87.5,
    stages: ["done", "done", "done", "warn", "idle", "idle"],
    checks: [
      { ok: true, text: "Galaxy S23 · Android 14 meets requirements" },
      { ok: true, text: "Game build installed" },
      { ok: true, text: "Device busy with this run (battery 64%)" },
    ],
    runs: [{ when: "Now", result: "running", note: "Scene 3 of 5" }],
  },
];

export const ACTIVITY = [
  { time: "14:26", text: "Low-stock alert to the team posted 3 products to Slack", tone: "ok" },
  { time: "14:02", text: "ESV-IOS-000002 went offline (agent stopped reporting)", tone: "warn" },
  { time: "13:40", text: "Game frame-rate benchmark started on ESV-AND-000002", tone: "info" },
  { time: "11:15", text: "TestFlight build 4.2 needs processing before it can run", tone: "warn" },
  { time: "02:06", text: "Nightly checkout regression passed: 42 steps", tone: "ok" },
];
