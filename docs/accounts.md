# External accounts

An external account is a real account on another app that a workspace has
authorised Esvyra to use. Today that means Instagram professional (Business or
Creator) accounts. A workspace can connect as many as it runs, and each one keeps
its own sign-in, so nobody logs in and out to switch.

It is not the same as:

- a **Creator** (an AI model persona inside Esvyra), or
- an **Integration** (server-side provider setup, one switch per workspace).

## How an account connects

1. A Manager or above clicks **Connect Instagram account** on `/app/accounts`.
2. Esvyra sends them to Instagram's official sign-in (Business Login for
   Instagram) with a signed, 10-minute state token. Instagram always asks for a
   sign-in, so they choose which account to add.
3. Instagram returns to `/api/accounts/callback/instagram`. The server swaps the
   code for a long-lived token (about 60 days), reads the profile, and stores one
   `ExternalAccount` row per Instagram account. The token goes, encrypted, into
   `AccountCredential`. Connecting the same account again updates its row.

Scopes requested: `instagram_business_basic`, `instagram_business_content_publish`.

## Lifecycle

| Status | Meaning |
| --- | --- |
| CONNECTED | Token valid, used for publishing |
| EXPIRED | Token ran out or couldn't be refreshed |
| REVOKED | Instagram says the token is no longer valid |
| ERROR | The last check failed for another reason |
| DISCONNECTED | Someone disconnected it; its token was deleted |

The scheduler worker runs an account step at most once an hour. It marks run-out
tokens EXPIRED and refreshes tokens that are at least a day old and within 10
days of expiry. **Check** on the Accounts page calls Instagram's `/me` and
updates the status. A publish that gets an invalid-token error marks the
account REVOKED and does not retry.

## Publishing

A scheduler brand on the Meta publisher can link one Instagram account (Post
scheduler › Publisher › Instagram account). When linked, Instagram posts go to
`graph.instagram.com` with that account's token. When not linked, nothing
changes: Instagram and Facebook posts use `META_ACCESS_TOKEN` and the brand's
Facebook Page id, as before. Facebook Pages always use the Page path.

A linked account that isn't CONNECTED, or didn't grant the publish scope, fails
the post with a "Reconnect @handle" message instead of retrying.

## Setup

Set `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` and `DRIVE_TOKEN_KEY` on the API
server and register `{APP_URL}/api/accounts/callback/instagram` as a redirect URI
in the Meta app. Until Meta approves the app for
`instagram_business_content_publish`, only accounts added as testers on the app
can connect.

## What Esvyra does not do

Esvyra works with accounts only through official APIs. It does not drive the
Instagram app (or other social apps) on phones or emulators, create or warm up
accounts, extract sessions or cookies, bypass MFA or CAPTCHA, or imitate human
activity. Devices registered in Esvyra are not linked to accounts, and an
account is never shown as running on a phone.
