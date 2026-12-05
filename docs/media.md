# Media: from uploads to posts

Esvyra has two sources of post media. Both end in the same brand post queue
and follow the same plan, schedule and publish steps.

| Source | Where the file lives | How it's read | Gets into the queue by |
| --- | --- | --- | --- |
| Brand folder | The brand's Drive folder, shared with the server's service account | Service account | **Sync** (or the `brand.sync` workflow), with captions from the brand's Sheet |
| Approved uploads | The workspace's own Drive, connected on the Uploads page | The workspace's Drive connection | **Add to post queue** on an approved upload, the `queue-uploads` API, or the `media.queue` workflow |

## Approved uploads

- Only uploads with status Approved can be queued, and only into brands of the
  same workspace. Mentors and above (`scheduler.publish`) can queue.
- The caption is the one typed in the form, otherwise the upload's note,
  otherwise its title (up to 2,200 characters). Brand caption styling and the
  AI disclosure still apply when the post is scheduled.
- An upload is queued at most once per brand. It can go into several brands.
- The post publishes as the brand's linked Instagram account when one is
  linked (see `docs/accounts.md`), otherwise through the brand's publisher as
  before. The Uploads page shows which account each brand posts as.
- Metricool and Meta fetch the file through the same signed, expiring media
  link as brand-folder posts. For upload posts the server streams it from the
  workspace Drive.
- After publishing, upload files stay where they are. Only brand-folder files
  move to the brand's posted folder.
- Deleting an upload skips its posts that haven't gone out yet, with the
  reason "The upload was deleted." A post already handed to Metricool must
  also be removed there.
- The `media.queue` workflow only picks uploads approved after the workflow was
  created, oldest first, up to its "most uploads per run" setting. Older
  approvals are added by hand from the Uploads page.

## API

`POST /api/workspaces/:id/scheduler/brands/:brandId/queue-uploads`

```json
{ "submissionIds": ["<uuid>", "..."], "caption": "optional, applies to all" }
```

Returns `{ added, skipped: [{ id, reason }], posts }`. 1 to 50 uploads per call.
`GET /api/workspaces/:id/submissions` includes `queuedIn` on each upload and,
for people who can schedule, `queueTargets` (brands with their linked account).
