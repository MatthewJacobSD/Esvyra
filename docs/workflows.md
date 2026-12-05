# Workflows

A workflow is a reusable job that runs on Esvyra's worker, by hand or on a
schedule. The Automations page (`/app/automations`) lists them with their runs
and logs. Model automations on AI models are separate and unchanged.

## Step types

| Type | Does | Needs |
| --- | --- | --- |
| `brand.sync` | Pulls new files from a brand's Drive folder and caption Sheet into its queue (same as **Sync** in the Post scheduler) | A brand; Google on the server |
| `brand.schedule` | Gives queued posts slots on the brand's cadence (same as **Schedule**) | A brand that isn't paused; its publisher connected |
| `media.queue` | Adds uploads approved since the workflow was made to a brand's queue, captioned from their note or title | A brand; Google Drive connected on the Uploads page |
| `accounts.verify` | Checks each connected account's sign-in with its provider and flags failures | Connected accounts |
| `chat.report` | Posts published / scheduled / failed counts per brand to a chat room | A team or group room |

No type needs a device yet. A workflow linked to a device fails preflight
with a clear reason, because devices don't accept work yet.

## Run lifecycle

`QUEUED` → `VALIDATING` (preflight checks) → `RUNNING` → `COMPLETED` or
`FAILED`. Any active run can be `CANCELLED`. Pausing is per workflow: a paused
workflow keeps its history and doesn't start on its schedule.

- **Duplicates and conflicts:** Postgres allows one active run per workflow and
  one per device (partial unique indexes), so double starts fail with 409 even
  across workers.
- **Concurrency:** at most 3 runs in progress per workspace. The worker starts
  up to 5 queued runs per minute, oldest first. **Run now** starts one at once.
- **Retries:** a failed run is retried as a new run, up to the workflow's
  attempts (1 to 5). Validation errors (4xx) and failed preflight don't retry.
- **Timeouts:** each run has a time limit (30 to 1800 s). A step that runs past
  it is marked failed; work already sent to a provider can't be recalled.
- **Cancel:** a queued run never starts. A running step finishes, but its
  result is discarded and the run stays cancelled.
- **Restarts:** runs left in progress by a restart are failed after the
  longest time limit plus two minutes.

Every run writes a log (checks, progress, errors) kept with the run.

## API

All under `/api/workspaces/:workspaceId/workflows`. Managers and above create,
edit, pause and delete; Mentors and above run, check and cancel.

| Method and path | Does |
| --- | --- |
| `GET /` | Workflows with their last run, the step types and what can be linked |
| `POST /` | Create |
| `PATCH /:id` | Edit settings, links, schedule, attempts, time limit, paused |
| `DELETE /:id` | Delete (not while a run is active) |
| `POST /:id/preflight` | Run the checks only |
| `POST /:id/run` | Queue a run and start it |
| `GET /:id/runs` | Last 30 runs |
| `GET /runs/:runId` | One run with its log |
| `POST /runs/:runId/cancel` | Cancel an active run |

## Tests

`npm test` covers validation and scheduling rules. The engine tests run
against a real database:

```bash
TEST_DATABASE_URL=postgresql://... npm test -w server
```
