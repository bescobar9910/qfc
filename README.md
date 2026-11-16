# QFC Portal Server

Server-side backend for the Quick Funds Capital admin & signing portal.
Plain Node.js serverless functions (CommonJS, no framework) for Vercel.
Code only — nothing here deploys itself.

## Layout

- `api/lib/` — shared modules: `store` (Blob / filesystem stub), `auth`
  (HMAC session tokens), `validate` (signatures, escaping, forms),
  `respond` (JSON + method helpers), `render` (printable signed copy),
  `clientFields` (client record rules).
- `api/auth/` — login / logout / me.
- `api/clients/`, `api/applications/` — admin CRUD + in-person signing +
  admin download.
- `api/public/` — token-gated client endpoints: fetch prefill, submit a
  signed application, download the signed copy.
- `api/backup/` — export / import the whole store.
- `api/health.js` — liveness + whether Blob is configured.
- `test/run-local.js` — end-to-end harness (filesystem stub, no network).

## Environment variables (set in the Vercel dashboard)

| Variable | Required | Notes |
|---|---|---|
| `ADMIN_PASSCODE` | yes | The admin passcode. Never committed, never logged, never returned. |
| `SESSION_SECRET` | yes | Long random string (16+ chars). Signs session tokens. If missing, admin auth fails closed with 500. |
| `BLOB_READ_WRITE_TOKEN` | yes on Vercel | Created when the Blob store is provisioned in the Vercel dashboard. Without it the filesystem stub is used. |
| `BLOB_LOCAL_DIR` | no | Stub store directory. Default `/tmp/qfc-blob-stub`. |

## Deploy

1. Copy this folder's contents into the repo root (`bescobar9910/qfc`,
   `main` branch). `vercel.json` and `package.json` merge with the ones
   already there — keep the existing static site config and add the
   `functions.maxDuration` setting and the `@vercel/blob` dependency.
2. In the Vercel dashboard: create a Blob store for project `qfc` (this
   sets `BLOB_READ_WRITE_TOKEN`), and set `ADMIN_PASSCODE` +
   `SESSION_SECRET` (generate a long random value for the secret).
3. Push to `main`; Vercel auto-deploys. The front-end pages
   (`admin.html`, `apply.html`) call these endpoints same-origin.

## Local verification

```
node test/run-local.js
```

Uses the filesystem stub (`BLOB_LOCAL_DIR` under `/tmp`), stubs the
outbound FormSubmit call, and prints PASS/FAIL per step. Last run:
35/35 passed. `node --check` passes on every `.js` file.

## Notes / caveats

- Application numbers start at QFC-1001. The counter is
  read-increment-write; two simultaneous creates could collide. Accepted
  for a single admin (see the comment in `api/lib/store.js`).
- Public client links are `/apply.html?app=<id>&t=<token>` (48-hex-char
  token). `apply.html` is the client-facing page; it is not part of this
  backend.
- The FormSubmit email backup on public submit is best-effort only. The
  portal save is the primary path; a failed email never fails the
  submission. The one-time FormSubmit Activate Form click in the
  customerservice inbox is still needed before those emails arrive.
- Backup import on Blob is an upsert + counter reset, not a strict
  replace (stale Blob records are not deleted); on the filesystem stub
  it is a true replace. See `api/lib/store.js` `replaceAll`.
- No passcode is stored or prefilled anywhere in this code. The admin
  passcode comes only from `ADMIN_PASSCODE`.
