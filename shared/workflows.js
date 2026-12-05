// Workflows: reusable automations that run on Esvyra's worker. Shared by the
// API (validation) and the web app (forms and labels).
//
// Every step type here does a real operation through an official API or inside
// Esvyra. None needs a device yet: paired devices don't accept work until a
// device step type exists, and preflight says so if one is ever linked.

export const WORKFLOW_TYPES = [
  {
    id: "brand.sync",
    name: "Sync brand media",
    description: "Pull new files from a brand's Google Drive folder and caption Sheet into its post queue.",
    needs: { brand: true },
    settings: {},
  },
  {
    id: "brand.schedule",
    name: "Schedule brand posts",
    description: "Give queued posts their slots on the brand's cadence, through its publisher.",
    needs: { brand: true },
    settings: { limit: { label: "Most posts per run", min: 1, max: 200, default: 20 } },
  },
  {
    id: "media.queue",
    name: "Queue approved uploads",
    description: "Add uploads approved on the Uploads page since this workflow was made to a brand's post queue, captioned from their note or title.",
    needs: { brand: true },
    settings: { maxPerRun: { label: "Most uploads per run", min: 1, max: 50, default: 10 } },
  },
  {
    id: "accounts.verify",
    name: "Check account sign-ins",
    description: "Ask each connected account's provider if its sign-in still works, and flag the ones that don't.",
    needs: { account: "optional" },
    settings: {},
  },
  {
    id: "chat.report",
    name: "Post a posting report",
    description: "Post a summary of published, scheduled and failed posts per brand to a chat room.",
    needs: { room: true },
    settings: { days: { label: "Days to cover", min: 1, max: 30, default: 7 } },
  },
];

export const workflowType = (id) => WORKFLOW_TYPES.find((t) => t.id === id) ?? null;

export const RUN_STATUSES = {
  QUEUED: { label: "Queued", tone: "muted", active: true },
  VALIDATING: { label: "Checking", tone: "info", active: true },
  RUNNING: { label: "Running", tone: "live", active: true },
  COMPLETED: { label: "Completed", tone: "ok", active: false },
  FAILED: { label: "Failed", tone: "bad", active: false },
  CANCELLED: { label: "Cancelled", tone: "muted", active: false },
};
export const ACTIVE_STATUSES = Object.keys(RUN_STATUSES).filter((s) => RUN_STATUSES[s].active);

export const LIMITS = {
  everyMinutes: { min: 15, max: 7 * 24 * 60 },
  maxAttempts: { min: 1, max: 5 },
  timeoutSeconds: { min: 30, max: 1800 },
  // Runs one workspace may have going at once.
  concurrentRuns: 3,
};

const int = (v) => (typeof v === "number" ? v : Number(String(v ?? "").trim()));

// Validates a workflow's fields. Returns { value, errors }; value only holds what was given.
export function validateWorkflow(input = {}, { partial = false } = {}) {
  const errors = [];
  const value = {};
  if (input.name !== undefined || !partial) {
    const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
    if (!name || name.length > 80) errors.push("Give the workflow a name up to 80 characters.");
    else value.name = name;
  }
  let type = null;
  if (input.type !== undefined || !partial) {
    type = workflowType(input.type);
    if (!type) errors.push("Choose what the workflow does.");
    else value.type = type.id;
  }
  if (input.settings !== undefined) {
    const t = type ?? workflowType(input.typeHint);
    const raw = input.settings && typeof input.settings === "object" ? input.settings : {};
    const out = {};
    for (const [k, spec] of Object.entries(t?.settings ?? {})) {
      const n = raw[k] === undefined || raw[k] === "" ? spec.default : int(raw[k]);
      if (!Number.isInteger(n) || n < spec.min || n > spec.max) errors.push(`${spec.label} must be a whole number from ${spec.min} to ${spec.max}.`);
      else out[k] = n;
    }
    value.settings = out;
  }
  if (input.trigger !== undefined) {
    const t = input.trigger ?? {};
    if (t.kind === "manual") value.trigger = { kind: "manual" };
    else if (t.kind === "interval") {
      const m = int(t.everyMinutes);
      const { min, max } = LIMITS.everyMinutes;
      if (!Number.isInteger(m) || m < min || m > max) errors.push(`Run every ${min} minutes to 7 days.`);
      else value.trigger = { kind: "interval", everyMinutes: m };
    } else errors.push("Choose manual or a repeating schedule.");
  }
  for (const k of ["maxAttempts", "timeoutSeconds"]) {
    if (input[k] === undefined) continue;
    const n = int(input[k]);
    const { min, max } = LIMITS[k];
    if (!Number.isInteger(n) || n < min || n > max) errors.push(`${k === "maxAttempts" ? "Attempts" : "Timeout (seconds)"} must be from ${min} to ${max}.`);
    else value[k] = n;
  }
  if (input.paused !== undefined) value.paused = Boolean(input.paused);
  return { value, errors };
}

// When an interval workflow should next start, counted from `from`.
export function nextRunFor(trigger, from = new Date()) {
  if (trigger?.kind !== "interval") return null;
  return new Date(from.getTime() + trigger.everyMinutes * 60_000);
}

// Whether a failed attempt should be tried again.
export function shouldRetry({ attempt, maxAttempts, retryable }) {
  return Boolean(retryable) && attempt < maxAttempts;
}

export function describeTrigger(trigger) {
  if (trigger?.kind !== "interval") return "Run by hand";
  const m = trigger.everyMinutes;
  if (m % 1440 === 0) return `Every ${m / 1440 === 1 ? "day" : `${m / 1440} days`}`;
  if (m % 60 === 0) return `Every ${m / 60 === 1 ? "hour" : `${m / 60} hours`}`;
  return `Every ${m} minutes`;
}
