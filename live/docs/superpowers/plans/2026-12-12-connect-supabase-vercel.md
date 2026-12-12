# Connect Supabase + Vercel, remove bots: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The live auction runs only on the real Supabase database, with no simulated bidders, and is served from the bought domain through Vercel.

**Architecture:** The pages are static (no build). `config.js` holds the Supabase Project URL and the public anon key. `js/backend.js` talks to Supabase through RPC functions and Realtime. The in-browser mock database and its bots (`js/mock-live.js`) are deleted, so Supabase is the only source of truth. Vercel serves the repo with `cleanUrls`, and the domain's DNS points at Vercel.

**Tech Stack:** Vanilla JS ES modules, supabase-js 2.45.4 (UMD from jsDelivr), Supabase Postgres + Realtime, Vercel static hosting.

**Spec:** `docs/superpowers/specs/2026-12-12-live-auction-design.md`. The SQL is already written: `supabase/migrations/20261212000000_live_auction.sql`, checked by `supabase/smoke_test.sql`.

## Global Constraints

- "No bots. Only real bids appear." (spec, Mechanics)
- Opening bid ≥ 500 €, steps of 10 €, 45 s duration, anti-snipe 10 s, budget 1,000–5,000 € in 100 € steps. These live in the SQL; the browser never decides them.
- Only the **anon public** key goes in `config.js`. The **presenter key** and any Supabase access token or database password never go in the repo.
- The QR points at `https://<domain>/bid` (`PUBLIC_URL` in `config.js`).
- No build step and no new dependencies.

## Review Focus

1. **`config.js` empty, or the Supabase script blocked by the network.** Expect a visible "Not connected" state on both pages, never a blank page and never fake bidders. (Task 1, Step 4)
2. **Phone reloads mid-auction.** Expect the same bidder back, through the token kept in `localStorage`. (Task 3, Step 4)
3. **Realtime publication missing.** Updates would arrive only through the 5 s safety-net poll. The smoke test's last query must list exactly `auction`, `bidders`, `bids`. (Task 2, Step 4)
4. **New-style `sb_publishable_…` key instead of the legacy anon JWT.** supabase-js 2.45.4 may reject it on Realtime. Use the legacy anon key, or bump supabase-js if only the new key exists. (Task 3, Step 2)
5. **DNS not ready at show time.** Leave `PUBLIC_URL` empty until the domain serves HTTPS, so the QR uses the `*.vercel.app` URL the projector is actually on. (Task 5, Step 4)

---

### Task 1: Delete the bots and the in-browser mock database

**Files:**
- Delete: `js/mock-live.js`
- Modify: `js/backend.js`, `js/phone.js`, `js/screen.js`, `js/core.js`, `config.js`, `common.js`, `bid.html`

**Interfaces:**
- Produces: `pickBackend()` in `js/backend.js`, no arguments. Returns the Supabase backend `{ kind: 'live', snapshot, join, bid, start, close, reset, subscribe, onStatus }`, or, when `config.js` has no keys or `window.supabase` is missing, a stub with the same surface whose calls reject with `Error('NOT_CONFIGURED')` and whose `onStatus` reports `'offline'`.
- Produces: `ERRORS.NOT_CONFIGURED` copy in `js/core.js`.

- [x] **Step 1:** Delete `js/mock-live.js`. In `js/backend.js`, drop the import, the `?demo` switch and the `demoOpts` parameter, and add the not-configured stub.
- [x] **Step 2:** In `js/phone.js` and `js/screen.js`, remove every `kind === 'demo'` branch: the projector is presenter only with `?key=`, the phone always restores its saved identity, the "Play again" handler goes. Remove the three "Play again" buttons from `bid.html`.
- [x] **Step 3:** In `config.js`, remove `BOTS`, `CHANNEL`, `AUCTION_SECONDS` and the "simulated brand auto-bids" comment. In `common.js`, remove the dead `HD.connect` (old broadcast realtime, no callers).
- [x] **Step 4:** When the first snapshot fails, the phone shows the Join view with the error under the input, and the projector shows a toast. Both clear once a snapshot succeeds.
- [x] **Step 5: Verify.**
  Run: `grep -rniE "bot|mock|demo|BOTS|HD\.connect|AUCTION_SECONDS" js config.js common.js bid.html screen.html`
  Expected: no matches.
  Run: `for f in js/*.js; do node --check "$f"; done`
  Expected: no output.
  Open `bid.html` locally with empty keys: chip says "Offline", the Join view shows "The auction isn't connected yet."

### Task 2: Supabase project and database (needs you)

- [x] **Step 1 (you):** Create a Supabase project, free tier, EU (Frankfurt) region. Save the database password in your password manager.
- [x] **Step 2:** Run `supabase/migrations/20261212000000_live_auction.sql`, either in Supabase → SQL Editor, or by Claude through the Management API with a personal access token.
- [x] **Step 3:** Insert a long random presenter key: `insert into presenter_key values ('<key>');`. Keep it out of git.
- [x] **Step 4: Verify.** Run `supabase/smoke_test.sql`.
  Expected: notice `SMOKE TEST PASSED`, and the last query lists `auction`, `bidders`, `bids`.

### Task 3: Connect the code to Supabase

**Files:** Modify `config.js`

- [x] **Step 1:** Fill `SUPABASE_URL` (`https://<ref>.supabase.co`) and `SUPABASE_KEY` (anon public key) in `config.js`.
- [x] **Step 2: Verify the key.**
  Run: `curl -s -X POST "$URL/rest/v1/rpc/get_state" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{}'`
  Expected: JSON with `"auction":{"id":1,"status":"lobby",…}`.
- [ ] **Step 3: Verify realtime.** Serve locally (`npx serve .` or `python3 -m http.server`), open `screen.html?key=<presenter key>` and two `bid.html` windows. Both chips say "Live". Join twice, Space on the projector, bid from each window: every bid shows in the other window within about 1 s.
- [ ] **Step 4: Verify rejoin.** Reload one phone window during the round: it comes back as the same nickname with the same budget.
- [ ] **Step 5:** Shift+R on the projector to reset. Commit `config.js`.

### Task 4: Deploy on Vercel (needs you)

> Status 2026-12-12: the Vercel project already deploys `main` to production. `main` has none of this branch (no `vercel.json`, so `/bid` is a 404). Merging conflicts in `bid.html`, `config.js` and `screen.html` with the teammates' stage cam / brand logo commits on `main`.

- [x] **Step 1 (you):** Vercel → Add New → Project → import `gekoness/HypeDrop`. Framework preset "Other", no build command, output directory `.` (root).
- [ ] **Step 2:** Push the `live-auction` branch. Vercel builds a preview URL.
- [ ] **Step 3: Verify.** On your phone over mobile data, open `<preview>/bid` (clean URL, no `.html`) and `<preview>/screen?key=…` on the laptop. One full round works.
- [ ] **Step 4:** Merge to `main` (or promote the deployment) for production.

### Task 5: Connect the domain (needs you)

> Status 2026-12-12: DNS is already correct. Namecheap `A @ 216.198.79.1`, `www` CNAME to Vercel, apex 308s to `https://www.hypedrop.online`, valid certificate. Steps 1–3 are done. Only Step 4 is left, after the merge.

- [x] **Step 1 (you):** Vercel → Project → Settings → Domains → add `yourdomain.com` and `www.yourdomain.com`, redirect `www` to the apex.
- [x] **Step 2 (you):** At the registrar, set the records Vercel shows. Usually: `A  @  76.76.21.21` and `CNAME  www  cname.vercel-dns.com`. Delete any old `A`/`AAAA` records on `@` (parking page).
- [x] **Step 3: Verify.** Vercel shows "Valid Configuration" and `https://yourdomain.com/bid` loads with a valid certificate.
- [ ] **Step 4:** Set `PUBLIC_URL: 'https://yourdomain.com'` in `config.js`, push, and check the projector QR opens `/bid` on the domain.

### Task 6: Rehearse

- [ ] **Step 1:** Two full rounds with 2–3 real phones on mobile data, from `https://yourdomain.com/screen?key=…` in full screen.
- [ ] **Step 2:** Screen-record one good round as the backup video.
- [ ] **Step 3:** Shift+R so the auction is in the lobby before going on stage.
