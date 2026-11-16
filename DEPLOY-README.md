# QFC Portal Server — DEPLOY README

Server version of the Quick Funds Capital Admin & Signing Portal, built
2026-11-16. The portal's data (clients, applications, signed copies) now
lives in a Vercel Blob store behind a small serverless API, so a client
who submits from their own phone saves **directly into the portal** —
no more email + return-file import.

**Do not deploy for a real client until the verification in §5 is done on
the live site.**

## 1. What this is (and what it replaces)

- Replaces the static `admin.html` portal (artifact
  `qfc-admin-and-signing-portal`, v3) as the live system. The static
  version kept data only in the admin's browser; a remote client's
  submission could only reach Mark by email + a return file he imported.
- This version: admin logs in with a server-checked passcode, creates
  clients/applications, sends a client link
  (`/apply.html?app=QFC-1001&t=<token>`); the client fills the full
  merchant application (business / owner / funding — **no landlord, rent,
  or mortgage section anywhere**) and signs by drawing or typing; on
  submit the completed signed application is saved in the Blob store and
  appears in the admin's portal as Signed, ready to download. A copy is
  also emailed to `customerservice@quickfundscapital.com` as a backup
  notification (best-effort; the portal save is the primary path).
- Same QFC branding (green `#008F5F` / navy `#0b2a44`), same fields and
  wording as the v3 portal and the QFC merchant-application PDF, except
  the signing wording now truthfully says the application is **saved in
  the portal** instead of "on this device".

## 2. Exact files to add to the repo

Repo: `bescobar9910/qfc`, branch `main` — the repo Vercel project `qfc`
deploys from. **Do not touch `index.html` or `portal.html`.**

As of the last check (2026-11-02) the repo root held only `index.html`
and `portal.html`, so everything below is a **new file**. If a
`package.json` or `vercel.json` exists in the repo by deploy time,
merge the settings below into it instead of replacing the file.

Copy the whole contents of
`workspace/goals/quick-funds-capital-website/files/qfc-portal-server/`
into the repo root, preserving paths:

| Path | Purpose |
|---|---|
| `admin.html` | Admin portal (login, dashboard, clients, applications, in-person signing, backup). Uploads as `admin.html` → `https://www.quickfundscapital.com/admin.html` |
| `apply.html` | Public client application + signing page (no login, no admin UI). Uploads as `apply.html` → `https://www.quickfundscapital.com/apply.html` |
| `package.json` | Declares the `@vercel/blob` dependency |
| `vercel.json` | `functions: { "api/**/*.js": { "maxDuration": 10 } }` — no rewrites |
| `api/health.js` | `GET /api/health` → `{ok, blobConfigured}` |
| `api/auth/login.js`, `logout.js`, `me.js` | Admin login / logout / session check |
| `api/clients/index.js`, `api/clients/[id].js` | Admin client list / create / get / update |
| `api/applications/index.js`, `api/applications/[id].js` | Admin application list / create / get |
| `api/applications/[id]/sign.js` | Admin in-person signing |
| `api/applications/[id]/download.js` | Admin signed-copy download (printable HTML) |
| `api/public/application.js` | Token-gated prefill for the client link |
| `api/public/submit.js` | Token-gated client submit + FormSubmit email backup |
| `api/public/download.js` | Token-gated signed-copy download for the client |
| `api/backup/export.js`, `api/backup/import.js` | Whole-store backup export / import |
| `api/lib/auth.js` | HMAC session tokens, admin gate |
| `api/lib/store.js` | Blob store (+ local filesystem stub when no token) |
| `api/lib/validate.js` | Signature rules, HTML escaping, form whitelist |
| `api/lib/respond.js` | JSON responses, method checks |
| `api/lib/render.js` | Printable signed-copy HTML |
| `api/lib/clientFields.js` | Client record rules (CA/NY = 4 months statements, else 3) |
| `test/run-local.js` | Local end-to-end harness (do **not** deploy; harmless if it ships, but it is test-only — leave it out of the repo if you prefer) |
| `README.md` | Developer notes for this folder (env vars, caveats) |
| `DEPLOY-README.md` | This file |

Do **not** link `admin.html` from the homepage. Keep the URL unlinked:
the admin passcode is a single shared secret, not per-user security.

## 3. Environment variables — set in the Vercel dashboard first

In the Vercel dashboard, project `qfc`, **before** the first deploy:

| Variable | Value | Notes |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | (set automatically) | Storage → Create store → **Blob** → link it to project `qfc`. Vercel adds the token to the project's env vars when you link the store. **Check the Blob pricing in the dashboard before creating it. Do not add a paid plan or paid storage.** If the dashboard asks for payment or a paid plan, stop and get a quote first — the store can be created later without any code changes. |
| `ADMIN_PASSCODE` | Pick a passcode | The admin passcode. Only in the dashboard — it is never in the code, never logged, never returned by the API. The old "1234" is gone; there is no prefilled passcode. |
| `SESSION_SECRET` | Long random string, 32+ characters | Signs admin sessions. Generate one (password generator, or `openssl rand -hex 32`). If it is missing, admin login fails with a server error — the API never falls back to a default. |
| `BLOB_LOCAL_DIR` | — (do not set) | Local-test only. Leave unset on Vercel. |

Scope: set all three for **Production** (and Preview if you want
previews to work the same way).

Note: the Vercel connector in Muse currently returns 403 for the
`bescobar9910-7581s-projects` team scope, so these steps are done in
the Vercel dashboard by Mark (signed in with Google, as usual), not
through Muse.

## 4. Deploy steps

1. **Set the env vars (§3)** in the Vercel dashboard, project `qfc`.
2. **Add the files (§2)** to repo `bescobar9910/qfc` on `main`.
   Mark signs in to GitHub himself as `bescobar9910` and uploads them
   (same route as `portal.html` used). Do not touch `index.html` or
   `portal.html`.
3. **Wait for Vercel to auto-deploy** on the push to `main`. In the
   Vercel dashboard, confirm the new deployment shows **Ready**.
   If the build fails, check the deployment logs — a missing env var
   shows up as a failed login, not a failed build.
4. **Check the API:** open
   `https://www.quickfundscapital.com/api/health` — it should return
   `{"ok":true,"blobConfigured":true}`. If `blobConfigured` is `false`,
   the Blob store is not linked yet (see §3).
5. **Run the live smoke test (§5)** before sending a real client a link.

Rollback: delete the added files from the repo (or revert the commit)
and push — Vercel redeploys the previous static site. The Blob store
keeps its data until deleted in the dashboard, so a re-deploy later
picks up where it left off. The old static `admin.html` (v3 export) is
kept at `workspace/your_files/qfc-admin-and-signing-portal/qfc-admin-and-signing-portal.html`
if it is ever needed again.

## 5. Verify on the live site (do this before real use)

1. Open `https://www.quickfundscapital.com/admin.html`, log in with
   the `ADMIN_PASSCODE` you set. Wrong passcode must fail; empty
   passcode field, nothing prefilled.
2. Create a **TEST** client (e.g. business "TEST — delete me", state
   FL) and confirm the checklist says 3 months of statements; create
   a second TEST client with state CA and confirm it says 4 months.
3. Create an application for the TEST client (e.g. $60,000), tap
   **Client link**, copy the link.
4. Open the link in a private/incognito window (or another phone, not
   signed in as admin). Confirm the prefilled business/owner/amount
   show up, there is **no landlord / rent / mortgage section**, and
   the form is the full merchant application.
5. Fill the remaining fields, draw a signature with a finger (or type
   it), tick consent, submit. Confirm the success panel says the
   application is saved in the Quick Funds Capital portal.
6. Back in the admin portal, confirm the application now shows
   **Signed**, with the client's submitted answers and signature, and
   that **Download** gives a printable signed copy.
7. Check `customerservice@quickfundscapital.com` for the backup email
   copy. The first emailed submission may need the one-time
   **Activate Form** click in that inbox (FormSubmit); the portal
   save does not depend on it.
8. Clean up the TEST records: there is no delete button in the portal.
   Export a backup (Dashboard → Export backup), remove the TEST
   entries from the JSON, and import it back — or leave the TEST
   client clearly named and delete it that way later.

## 6. How it was verified before delivery (local only)

- `node --check` passes on all 22 `.js` files (`api/` + `test/`).
- `node test/run-local.js` (filesystem Blob stub, stubbed email):
  **35/35 steps pass** — wrong-passcode 401, login + session cookie,
  CA → 4 months / FL → 3 months, application numbering from QFC-1001,
  token-gated prefill (bad token/app both 404, no token leaked),
  signature validation, public submit saving the signed application,
  admin list showing it signed, admin + public download HTML,
  in-person drawn-signature sign, backup export/import incl. rejection
  of an invalid import with the store untouched, logout clearing the
  cookie.
- Coordinator patch checks (after reconciling frontend ↔ backend):
  **5/5 pass** — `cleanForm` preserves `signerName` sent inside the
  form, typed signatures compare case-insensitively (matching the
  frontend check), a public submit succeeds when the printed signer
  name differs from the owner name, and a signature matching no name
  is still rejected.
- Greps over the whole work directory: zero hits for `1234`,
  `localStorage`, `sessionStorage`, `United Capital`, `UCS`,
  `Colleen`. The only landlord/rent/mortgage hit is the sentence in
  `apply.html` stating there is **no** landlord / rent / mortgage
  section on the application.
- **Not verified (needs the live deploy):** the real Blob store path
  (`put`/`list`) was written but only the filesystem stub was exercised
  end-to-end; the first deploy must be smoke-tested per §5. No live
  Vercel deployment was attempted and no Vercel API calls were made
  (connector 403 on the team scope; dashboard route instead).

## 7. Honest limits (keep these in mind)

- Application numbers come from a read-increment-write counter
  (starts QFC-1001). Two simultaneous creates could collide — accepted
  for a single admin; do not have two people create applications at
  the same second.
- Backup import on Blob is an upsert, not a strict replace: records
  not in the backup are not deleted from the store. (On the local
  stub it is a true replace.)
- The admin passcode is one shared secret for the whole portal, not
  per-user accounts. Keep `admin.html` unlinked and do not share the
  passcode with clients — clients use only their `apply.html` link.
- The FormSubmit email backup is best-effort only and needs the
  one-time Activate Form click; the portal save is the primary path.
- Typed signatures must match the printed legal name (case does not
  matter); drawn signatures must be PNG data URLs under ~500KB.
- No paid Vercel plan, storage, or add-on was bought or provisioned
  during this build. If Blob asks for payment at creation, stop and
  get a quote first.
