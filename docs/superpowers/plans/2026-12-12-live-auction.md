# HypeDrop Live Auction Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployable live auction demo: the projector shows a QR code, people bid fake money from their phones in real time, and the winner is shown big on the projector.

**Architecture:** Static site on Vercel (no build step) with Supabase Postgres as the single source of truth. Every write goes through a `SECURITY DEFINER` RPC that validates the rules under a row lock. Clients load one `get_state()` snapshot, then apply Realtime `postgres_changes`. All rules and view decisions live in a pure ES module tested with `node --test`. The SQL is tested in-process with PGlite (Postgres in WASM, so no Docker).

**Tech Stack:** HTML/CSS/vanilla JS ES modules, `@supabase/supabase-js@2.45.4` (UMD from jsDelivr, already used), `qrcodejs@1.0.0` (cdnjs, used before), Supabase Postgres + Realtime, Node 24 `node --test`, `@electric-sql/pglite` (dev only), Vercel.

**Spec:** `docs/superpowers/specs/2026-12-12-live-auction-design.md`

## Global Constraints

- Work on a new branch `live-auction` off `main`. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No build step. Pages load `config.js` and the Supabase UMD as classic scripts, then one `<script type="module">` per page.
- Auction rules (from the spec): opening bid **500 €**, minimum raise **10 €**, amounts are multiples of **10 €**, duration **45 s**, anti-snipe **10 s**, budget random **1,000–5,000 € in 100 € steps**, nickname **1–16 chars**, the top bidder cannot rebid, one round, highest bid pays its bid.
- Rules are stored once, as column defaults on the `auction` row. Clients read `opening_bid` and `min_raise` from the row and never hard-code them.
- Error codes are exact strings raised by SQL and mapped to copy in JS: `NICK_INVALID`, `NICK_BLOCKED`, `AUCTION_CLOSED`, `UNKNOWN_BIDDER`, `AUCTION_NOT_OPEN`, `AUCTION_ENDED`, `BID_NOT_STEP`, `BID_TOO_LOW`, `OVER_BUDGET`, `ALREADY_TOP`, `BAD_KEY`, `AUCTION_NOT_LOBBY`.
- UI copy in English. Existing look: `style.css` tokens (`--g:#2BFF1C`, Anton display face, Inter body).
- Projector targets 1920×1080 and 1280×720 with no scrolling. Size type in `vh`/`clamp` so the top bid is readable from the back of a room (≥ 12vh).
- Phone page works at 360 px wide with 44 px minimum tap targets.
- The presenter key never appears in the QR URL, in any request other than start/close/reset, or in the repo.

## Review Focus

- **Two phones send the same amount at once:** exactly one is accepted. The other gets `BID_TOO_LOW`, and its stepper jumps to the new minimum without the user retyping. Pinned in Task 2 (`second identical bid rejected`) and Task 5 (stepper bump on reject).
- **Phone clock is wrong, or a bid lands as the timer hits zero:** the countdown uses the server clock offset, and the server decides `AUCTION_ENDED`. Anti-snipe extensions show up on every screen. Pinned in Task 3 (`timeLeftMs uses server offset`) and Task 2 (`bid after ends_at rejected`, `late bid extends`).
- **Projector reloaded or Wi-Fi drops mid-auction:** state comes back from a snapshot, and the countdown and board pick up where they were. Pinned in Task 4 (`resnapshots on every SUBSCRIBED`).
- **Auction closes with zero bids:** the projector shows the unsold state and phones show "No bids". Nothing crashes on a null winner. Pinned in Task 2 (`close with no bids`) and Task 3 (`screenMode unsold`).
- **The public opens `screen.html` or tampers with requests:** without the key, start/close/reset fail with `BAD_KEY`. `anon` cannot read tokens or budgets, or insert rows directly. The QR URL never carries `?key`. Pinned in Task 1 (RLS test), Task 2 (`BAD_KEY`), and Task 3 (`qrUrl drops query`).

---

## File Structure

| Path | Responsibility |
|---|---|
| `package.json` | `"type":"module"`, `"test": "node --test"`, devDependency `@electric-sql/pglite` |
| `supabase/migrations/20261212000000_live_auction.sql` | Tables, RLS, RPC functions, realtime publication |
| `tests/db/harness.js` | `freshDb()` boots PGlite with the migration |
| `tests/db/*.test.js` | SQL behaviour tests |
| `js/auction-core.js` | Pure rules, derived views, view-mode decisions, copy |
| `js/live.js` | Supabase RPC wrapper + snapshot/realtime store |
| `js/phone.js` | `bid.html` DOM glue |
| `js/screen.js` | `screen.html` DOM glue (lobby, live, takeover, presenter keys) |
| `tests/*.test.js` | Unit tests for `js/` modules |
| `bid.html`, `screen.html` | Markup + page CSS (rewritten) |
| `config.js` | `SUPABASE_URL`, `SUPABASE_KEY`, `PUBLIC_URL`, brands (+ `hypedrop`) |
| `vercel.json`, `.vercelignore`, `README.md` | Deploy + setup |

---

### Task 1: Database schema, joining, snapshot

**Files:**
- Create: `package.json`, `.gitignore` (`node_modules/`), `supabase/migrations/20261212000000_live_auction.sql`, `tests/db/harness.js`, `tests/db/join.test.js`

**Interfaces:**
- Produces (SQL):
  - `auction(id int pk check (id=1), status text check in ('lobby','open','closed') default 'lobby', opening_bid int default 500, min_raise int default 10, duration_s int default 45, snipe_s int default 10, started_at timestamptz, ends_at timestamptz, winner_bid_id bigint)`. The single row `id=1` is inserted by the migration.
  - `bidders(id bigint identity pk, nickname text not null, joined_at timestamptz default now())`, unique index on `lower(nickname)`.
  - `bidder_private(bidder_id bigint pk references bidders on delete cascade, token uuid unique not null default gen_random_uuid(), budget int not null)`.
  - `bids(id bigint identity pk, bidder_id bigint not null references bidders on delete cascade, amount int not null, prev_top int, created_at timestamptz default now())`.
  - `presenter_key(key text pk)`.
  - `join_auction(p_nickname text, p_token uuid default null) returns json` → `{bidder_id, nickname, budget, token}`.
  - `get_state() returns json` → `{auction:{…all columns}, bidders:[{id,nickname,joined_at}], bids:[{id,bidder_id,amount,prev_top,created_at}], server_now}`.
- Produces (JS): `freshDb(): Promise<PGlite>` from `tests/db/harness.js`. It creates roles `anon` and `authenticated`, runs the migration and inserts presenter key `'test-key'`.

- [ ] **Step 1: Write the failing tests** in `tests/db/join.test.js` (call via `db.query('select join_auction($1,$2) as r', [...])`):
  - `join assigns budget`: `budget` is between 1000 and 5000 and `budget % 100 === 0`; `token` is a uuid.
  - `join trims nickname`: `'  Alex  '` → `'Alex'`.
  - `join rejects bad names`: `''`, `'   '`, `'x'.repeat(17)` → error message `NICK_INVALID`.
  - `join blocks profanity`: `'xFuckx'` and `'PULA'` → `NICK_BLOCKED`.
  - `duplicate nicknames get suffixes`: `Alex`, `alex`, `ALEX` → `Alex`, `alex 2`, `ALEX 3`. The base is truncated so the result stays ≤ 16 chars.
  - `rejoin with token is idempotent`: a second call with the returned token and a different nickname returns the same `bidder_id`, nickname and budget.
  - `join after close rejected`: set `status='closed'` directly → `AUCTION_CLOSED`.
  - `get_state shape`: after two joins, `bidders.length === 2`, `bids` is `[]`, `auction.status === 'lobby'`, and `server_now` parses as a date.
  - `anon cannot read secrets or write`: after `set role anon`, `select * from bidder_private` returns 0 rows or errors, `insert into bids …` errors, and `select join_auction('Bob')` succeeds.

- [ ] **Step 2: Run them to verify they fail**
  Run: `npm i -D @electric-sql/pglite && npm test`
  Expected: FAIL (migration file missing / functions do not exist).

- [ ] **Step 3: Implement the migration.**
  - All functions are `language plpgsql security definer set search_path = public`, granted `execute` to `anon, authenticated`.
  - Raise errors as `raise exception 'CODE' using errcode = 'P0001'` so `error.message` is the bare code.
  - Enable RLS on every table. Add a `select` policy for `anon, authenticated` on `auction`, `bidders` and `bids` only, and revoke insert/update/delete from both roles.
  - Profanity: a private helper `nickname_blocked(text) returns boolean`. It lowercases the name, strips non-letters and substring-matches against an array of about 30 common English and Romanian profanities kept in the migration.
  - Budget is `1000 + floor(random()*41)::int * 100`.
  - Add the tables to realtime guarded by a check: `do $$ begin if exists (select 1 from pg_publication where pubname='supabase_realtime') then alter publication supabase_realtime add table auction, bidders, bids; end if; end $$;`. PGlite has no such publication.

- [ ] **Step 4: Run tests to verify they pass**
  Run: `npm test`
  Expected: all `join.test.js` tests PASS.

- [ ] **Step 5: Commit**
  `git add .gitignore package.json package-lock.json supabase tests/db && git commit -m "Add live auction schema, join and snapshot RPCs"`

---

### Task 2: Auction lifecycle RPCs

**Files:**
- Modify: `supabase/migrations/20261212000000_live_auction.sql`
- Test: `tests/db/auction.test.js`

**Interfaces:**
- Consumes: Task 1 tables, `freshDb()`, `join_auction`.
- Produces:
  - `start_auction(p_key text) returns json` (auction row). Sets `status='open'`, `started_at=now()`, `ends_at=now()+duration_s`. Errors `BAD_KEY`, `AUCTION_NOT_LOBBY`.
  - `place_bid(p_token uuid, p_amount int) returns json` (bid row). Locks `auction` with `for update`, then checks in this order: `UNKNOWN_BIDDER`, `AUCTION_NOT_OPEN`, `AUCTION_ENDED` (now ≥ ends_at), `BID_NOT_STEP` (amount % 10 ≠ 0), `BID_TOO_LOW` (< opening_bid with no bids, else < top + min_raise), `ALREADY_TOP`, `OVER_BUDGET`. It inserts with `prev_top` = the previous top amount (null for the opening bid). If `ends_at - now() < snipe_s` it sets `ends_at = now() + snipe_s`.
  - `close_auction(p_key text) returns json` (auction row). `BAD_KEY` if the key is wrong. If open and now ≥ ends_at it sets `status='closed'` and `winner_bid_id` = the top bid id (null if no bids). If still running, or already closed, it returns the row unchanged.
  - `reset_auction(p_key text) returns json` (auction row). `BAD_KEY` if the key is wrong. It deletes all bids and bidders and resets the row to `lobby` with null `started_at`, `ends_at` and `winner_bid_id`.

- [ ] **Step 1: Write the failing tests** in `tests/db/auction.test.js`. Helper: `expire(db)` runs `update auction set ends_at = now() - interval '1 second'`.
  - `start requires key`: `start_auction('nope')` → `BAD_KEY`. `start_auction('test-key')` → `status 'open'`, and `ends_at - started_at` is 45 s.
  - `start twice rejected`: second call → `AUCTION_NOT_LOBBY`.
  - `bid before open rejected` → `AUCTION_NOT_OPEN`.
  - `opening bid floor`: 490 → `BID_TOO_LOW`; 500 → accepted, `prev_top` null.
  - `step and raise`: after 500 by A, B bids 505 → `BID_NOT_STEP`; B 500 → `BID_TOO_LOW`; B 510 → accepted with `prev_top` 500.
  - `second identical bid rejected`: A 600 accepted, then B 600 → `BID_TOO_LOW`.
  - `top bidder cannot rebid`: A 700 (top) then A 800 → `ALREADY_TOP`.
  - `over budget`: set the bidder's budget to 1000 directly; a bid of 1010 that is otherwise valid → `OVER_BUDGET`.
  - `unknown token` → `UNKNOWN_BIDDER`.
  - `late bid extends`: set `ends_at = now() + interval '5 seconds'`, place a valid bid → `ends_at` is between now+9.5 s and now+10.5 s. With `ends_at = now()+30s` a bid leaves `ends_at` unchanged.
  - `bid after ends_at rejected`: `expire`, bid → `AUCTION_ENDED`.
  - `close before end is a no-op`: returns `status 'open'`.
  - `close picks highest`: bids 500, 520, 600 → after `expire` + close, `winner_bid_id` is the 600 bid's id. `close_auction('nope')` → `BAD_KEY`.
  - `close with no bids`: `expire` + close → `status 'closed'`, `winner_bid_id` null.
  - `reset clears everything`: after bids → reset → `get_state()` has no bidders and no bids, `status 'lobby'`. The old token's `place_bid` → `UNKNOWN_BIDDER`.

- [ ] **Step 2: Run to verify they fail**
  Run: `npm test`
  Expected: FAIL (`function start_auction does not exist`, etc.).

- [ ] **Step 3: Implement the four functions** in the migration. Grant them to `anon, authenticated` like Task 1's functions.

- [ ] **Step 4: Run to verify they pass**
  Run: `npm test`
  Expected: all tests in `tests/db/` PASS.

- [ ] **Step 5: Commit**
  `git commit -am "Add start, bid, close and reset auction RPCs"`

---

### Task 3: Pure auction core module

**Files:**
- Create: `js/auction-core.js`, `tests/auction-core.test.js`

**Interfaces:**
- Consumes: the JSON shapes from Tasks 1–2 (`auction`, `bidders[]`, `bids[]`, `server_now`).
- Produces (all named exports):
  - `stateFromSnapshot(snap, localNowMs): State`. `State = { auction, bidders: Map<id,{id,nickname,joined_at}>, bids: Bid[] /* ascending id */, offsetMs }`, where `offsetMs = Date.parse(snap.server_now) - localNowMs`.
  - `applyChange(state, change): { state, refetch: boolean }`. `change` is a Supabase payload `{ table, eventType, new }`. A `bids` INSERT appends, dedupes by id and keeps ascending order. A `bidders` INSERT adds to the map. Any `auction` event, or any DELETE, returns `refetch: true` and the state unchanged.
  - `topBid(bids): Bid | null`.
  - `minNextBid(auction, bids): number`: `opening_bid` if there are no bids, else `top.amount + min_raise`.
  - `stepAmount(amount, delta, { min, max }): number`: clamps `amount + delta` into `[min, max]`. When `max < min` it returns `min`.
  - `buildLeaderboard(state, nowMs, limit = 10): Row[]` where `Row = { rank, bidderId, nickname, amount, raise /* amount - prev_top, null for the opening bid */, agoS }`. Each bidder's best bid, sorted by amount descending. `agoS` is computed with `offsetMs` applied.
  - `buildTicker(state, limit = 8): { id, nickname, amount, raise }[]`, newest first.
  - `timeLeftMs(state, localNowMs): number | null`: `null` when `ends_at` is null, otherwise `max(0, ends_at - (localNowMs + offsetMs))`.
  - `screenMode(state): 'lobby' | 'live' | 'sold' | 'unsold'`.
  - `phoneMode(state, me /* {bidderId} | null */): 'join' | 'waiting' | 'live' | 'won' | 'lost' | 'unsold'`. It returns `'join'` when `me` is null or `me.bidderId` is not in `state.bidders`, which covers the post-reset case.
  - `winner(state): { nickname, amount } | null`.
  - `errorCopy(code): string`. Every code in Global Constraints has a line. Unknown codes → `'Something went wrong. Try again.'`. Fixed copy: `BID_TOO_LOW` → `'Someone just bid higher. Your amount was raised to the new minimum.'`, `ALREADY_TOP` → `"You're already winning."`, `AUCTION_ENDED` → `'Too late, the auction just closed.'`.
  - `qrUrl(publicUrl, location): string`: `publicUrl` without its trailing slash + `/bid` if set, else `location.origin + '/bid'`. It never includes a query or hash.
  - `presenterKey(search): string | null`: the `key` param from a `location.search` string.
  - `eur(n): string` → `'1,250 €'`.

- [ ] **Step 1: Write the failing tests** in `tests/auction-core.test.js`. Use a fixture snapshot with auction `{status:'open', opening_bid:500, min_raise:10, ends_at:'2026-12-12T20:00:45Z', winner_bid_id:null}`, bidders 1 `Alex` and 2 `Maria`, bids `{1,A,500,null}`, `{2,M,560,500}`, `{3,A,600,560}`, and `server_now:'2026-12-12T20:00:30Z'`.
  - `minNextBid`: 500 with no bids; 610 with the fixture.
  - `stepAmount`: `(610, -10, {min:610,max:2000})` → 610; `(610, 10, …)` → 620; `(1995, 10, {min:610,max:2000})` → 2000; `(100, 0, {min:610,max:600})` → 610.
  - `buildLeaderboard`: two rows. Row 1 is Alex 600 with raise 40; row 2 is Maria 560 with raise 60. Alex appears once.
  - `buildTicker`: ids `[3,2,1]`, with raise `null` on id 1.
  - `timeLeftMs uses server offset`: with `localNowMs = Date.parse('2026-12-12T19:59:30Z')` (local clock 60 s behind) → `15000`. After `ends_at` → `0`. When `ends_at` is null → `null`.
  - `applyChange`: a bids INSERT id 4 is appended; a repeated id 4 is not duplicated; an auction UPDATE → `refetch true`.
  - `screenMode`: lobby → `'lobby'`; open → `'live'`; closed with a winner → `'sold'`; closed with null winner → `'unsold'`.
  - `phoneMode`: `me` null → `'join'`; `me` with an unknown bidderId → `'join'`; closed and the winner bid is mine → `'won'`; closed, someone else won → `'lost'`.
  - `qrUrl drops query`: `qrUrl('', {origin:'https://x.ro', search:'?key=s'})` → `'https://x.ro/bid'`; `qrUrl('https://hypedrop.ro/', …)` → `'https://hypedrop.ro/bid'`.
  - `presenterKey('?key=abc')` → `'abc'`; `presenterKey('')` → `null`.
  - `errorCopy`: every listed code returns a non-default string.

- [ ] **Step 2: Run to verify they fail**
  Run: `npm test`
  Expected: FAIL (`Cannot find module js/auction-core.js`).

- [ ] **Step 3: Implement `js/auction-core.js`** with no DOM or Supabase imports.

- [ ] **Step 4: Run to verify they pass**
  Run: `npm test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add js/auction-core.js tests/auction-core.test.js && git commit -m "Add pure auction core module"`

---

### Task 4: Live client and realtime store

**Files:**
- Create: `js/live.js`, `tests/live.test.js`

**Interfaces:**
- Consumes: `stateFromSnapshot`, `applyChange` (Task 3); the RPC names from Tasks 1–2.
- Produces:
  - `createLive(sb)`, where `sb` is a supabase-js client. It returns `{ snapshot(), join(nickname, token), bid(token, amount), start(key), close(key), reset(key), channel() }`. Each RPC method calls `sb.rpc(name, args)` with arg names exactly `p_nickname`, `p_token`, `p_amount` and `p_key`. It resolves to `data`, or throws `new Error(error.message)` so `err.message` is the code. `channel()` returns `sb.channel('hypedrop-auction')` subscribed to `postgres_changes` `{event:'*', schema:'public', table}` for `auction`, `bidders` and `bids`.
  - `connectStore(live, { onState, onStatus }, now = Date.now): { get(): State | null, refresh(): Promise<void>, stop() }`. On every channel status `SUBSCRIBED`, including reconnects, it calls `refresh()`, which fetches the snapshot and sets the state. Each change goes through `applyChange`, and `refetch: true` calls `refresh()`. Changes that arrive before the first snapshot are dropped, because the snapshot covers them. `onStatus` receives `'online' | 'reconnecting' | 'offline'`.

- [ ] **Step 1: Write the failing tests** with a hand-written fake `sb`: `rpc` records calls and returns queued results, and `channel` captures the `.on` handlers and the `.subscribe` callback.
  - `rpc args`: `bid('t', 600)` calls `rpc('place_bid', {p_token:'t', p_amount:600})`.
  - `rpc error becomes code`: when the fake returns `{error:{message:'BID_TOO_LOW'}}`, the promise rejects with `message === 'BID_TOO_LOW'`.
  - `resnapshots on every SUBSCRIBED`: fire `SUBSCRIBED`, then `CHANNEL_ERROR`, then `SUBSCRIBED` → `get_state` is called twice, and `onStatus` sees `online`, `reconnecting`, `online`.
  - `insert applied without refetch`: after the snapshot, a bids INSERT updates `get().bids` and does not call `get_state` again.
  - `auction update refetches`: an auction UPDATE triggers one more `get_state`.

- [ ] **Step 2: Run to verify they fail**
  Run: `npm test`
  Expected: FAIL (module missing).

- [ ] **Step 3: Implement `js/live.js`.**

- [ ] **Step 4: Run to verify they pass**
  Run: `npm test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add js/live.js tests/live.test.js && git commit -m "Add Supabase live client and realtime store"`

---

### Task 5: Phone bidding page

**Files:**
- Modify: `bid.html` (full rewrite of markup and inline CSS; keep `style.css`), `config.js`
- Create: `js/phone.js`

**Interfaces:**
- Consumes: `createLive`, `connectStore` (Task 4); `phoneMode`, `minNextBid`, `stepAmount`, `topBid`, `buildLeaderboard`, `timeLeftMs`, `errorCopy`, `eur`, `winner` (Task 3).
- Produces: `config.js` gains `PUBLIC_URL: ''` and loses nothing yet. localStorage key `'hypedrop-me-v3'` holds `{ token, bidderId, nickname, budget }`.

- [ ] **Step 1: Human step: create the backend.** Create a Supabase project, paste the migration into the SQL editor and run it. Run `insert into presenter_key values ('<long random string>');`. Put the Project URL and anon key into `config.js`. Do not commit the presenter key.

- [ ] **Step 2: Build `bid.html` + `js/phone.js`.** There is one section per `phoneMode` value, and only the matching section is visible:
  - **join**: nickname input (`maxlength=16`, `autocomplete=off`) and a Join button. Join calls `live.join(nickname, storedToken)`, stores the result and shows `errorCopy` on failure.
  - **waiting**: "You're in, {nickname}", the budget, and "Waiting for the presenter to open the auction".
  - **live**: countdown (`timeLeftMs`, ticking every 250 ms), top bid + holder, budget, and the stepper `[−10] [amount] [+10] [BID]`. The amount is clamped with `stepAmount(…, {min: minNextBid, max: budget})`. On every state change, if `amount < minNextBid` it is set to `minNextBid`. When I hold the top bid, BID is replaced with "You're winning". If `minNextBid > budget`, it shows "Out of budget". Then a top-5 mini leaderboard.
  - **won / lost / unsold**: copy from the spec.
  - While a bid is in flight, BID is disabled. On `BID_TOO_LOW` the amount is set to the new `minNextBid` and the copy is shown.
  - The phone also refreshes the store after any bid error.

- [ ] **Step 3: Verify in two browsers.**
  Run: `npx serve .` and open `http://localhost:3000/bid` in a normal and a private window. Start the auction from the SQL editor (`select start_auction('<key>')`).
  Expected:
  - Both phones join with different budgets.
  - Each window's stepper starts at 500, then 510 after the other window bids.
  - Bidding from the window that holds the top bid is impossible.
  - Reloading a window keeps its nickname and budget.
  - After `select reset_auction('<key>')` both windows return to join.
  - No horizontal scroll at 360 px.

- [ ] **Step 4: Commit**
  `git add bid.html js/phone.js config.js && git commit -m "Rebuild phone bidding page on Supabase RPCs"` (with the anon key and URL only, never the presenter key).

---

### Task 6: Projector lobby, live board, presenter controls

**Files:**
- Modify: `screen.html` (keep the nav header; replace the leftover CSS)
- Create: `js/screen.js`

**Interfaces:**
- Consumes: Task 4 store; `screenMode`, `buildLeaderboard`, `buildTicker`, `topBid`, `timeLeftMs`, `qrUrl`, `presenterKey`, `eur`, `errorCopy` (Task 3); `HD.stageVideo` from `stage.js` (lobby background); `QRCode` from `qrcodejs@1.0.0`.
- Produces: element ids `#lobby`, `#live` and `#takeover` (Task 7 fills `#takeover`).

- [ ] **Step 1: Build the lobby.** Stage video background, a QR for `qrUrl(HD_CONFIG.PUBLIC_URL, location)` about 45vh tall on a white tile, the URL text without `https://` under it, a "N joined" count, and the latest 12 nicknames as chips that animate in. The net chip in the nav shows the `onStatus` state.
- [ ] **Step 2: Build the live layout.** Use a two-column grid `minmax(0,1.9fr) minmax(0,1fr)`. The left column is the leaderboard: rows from `buildLeaderboard(state, now)` showing rank, nickname, amount, `+X €` (or "Opening bid") and `Ns ago`. Row 1 is highlighted green, and a row that changes rank animates (FLIP or translateY). The right column has a small QR, the countdown (red under 10 s), the top bid at ≥ 12vh in Anton, and the ticker from `buildTicker`. Re-render on store updates and every 250 ms for the timers.
- [ ] **Step 3: Add presenter controls,** active only when `presenterKey(location.search)` is non-null. A "Presenter" chip shows in the nav. Space in the lobby calls `live.start(key)`. Shift+R asks `confirm('Reset the auction and remove everyone?')` and then calls `live.reset(key)`. When `timeLeftMs` reaches 0 in `live`, it calls `live.close(key)` once a second until `screenMode` is no longer `live`. RPC errors are shown as a toast with `errorCopy`. Without the key, the keys do nothing and no close calls are made.
- [ ] **Step 4: Verify.**
  Run: `npx serve .`. Open `http://localhost:3000/screen?key=<key>` at 1920×1080 and 1280×720, plus two phones as in Task 5.
  Expected:
  - Joins appear in the lobby within about 1 s.
  - Space opens the board.
  - Bids reorder rows, with correct `+X €` values.
  - A bid in the last 10 s visibly resets the countdown to 10.
  - Reloading the projector mid-auction restores the board and countdown.
  - `/screen` without the key shows the same views, and Space does nothing.
  - The QR decodes (phone camera) to `…/bid` with no `key`.
  - No scrollbars at either size.
- [ ] **Step 5: Commit**
  `git add screen.html js/screen.js && git commit -m "Build projector lobby, live leaderboard and presenter controls"`

---

### Task 7: Winner takeover

**Files:**
- Modify: `screen.html`, `js/screen.js`, `config.js`

**Interfaces:**
- Consumes: `screenMode`, `winner` (Task 3); `HD.stageVideo(host).ad(slot, brandId)` with slots `'main'` and `'outer'` (`stage.js`).
- Produces: a new brand in `HD_BRANDS`: `{ id: 'hypedrop', name: 'HYPEDROP', tag: 'Your moment', c1: '#2BFF1C', c2: '#0a7a00', ink: '#0d0d0d' }`.

- [ ] **Step 1: Build the takeover.** When `screenMode` becomes `sold` or `unsold`, open `#takeover` with a curtain `clip-path` wipe (1.25 s, `cubic-bezier(.76,0,.24,1)`, as the old `.final`). Mount `HD.stageVideo`.
  - **Sold:** after the wipe, call `ad('main','hypedrop')` and `ad('outer','hypedrop')`, then show "SOLD", the winner nickname (clamp up to about 14vh) and the amount.
  - **Unsold:** show "No bids. This moment stays unsold." and leave the screens dark.
  - Respect `prefers-reduced-motion`, which skips the wipe.
  - A reset (mode back to `lobby`) closes the takeover and clears the ads.
- [ ] **Step 2: Verify.**
  Run the Task 6 setup. Let the countdown expire once with bids and once (after Shift+R) with no bids.
  Expected:
  - The sold takeover shows the right nickname and amount, with green HYPEDROP on all four LED screens.
  - The winning phone shows "You won with X €" and the others show "{winner} won with X €".
  - The unsold run shows the unsold copy on the projector and "No bids" on phones.
  - Reloading the projector while closed shows the takeover again without replaying an error.
- [ ] **Step 3: Commit**
  `git commit -am "Add winner takeover on the projector"`

---

### Task 8: Deploy, docs, cleanup

**Files:**
- Create: `vercel.json`, `.vercelignore`
- Modify: `README.md`, `config.js`, `common.js`, `index.html` (links only)

- [ ] **Step 1: Clean up dead code.** Remove `HD.connect` from `common.js`, and `CHANNEL`, `AUCTION_SECONDS` and `BOTS` from `config.js`.
  Run: `grep -rn "HD.connect\|AUCTION_SECONDS\|BOTS\|CHANNEL" --include=*.html --include=*.js . | grep -v node_modules`
  Expected: no output.
  Keep `HD_ARTISTS` only if that grep (for `HD_ARTISTS`) shows a use. Point the `index.html` links at `/screen` and `/bid`.
- [ ] **Step 2: Add the Vercel config.** `vercel.json`: `{ "cleanUrls": true, "buildCommand": "", "outputDirectory": "." }`. `.vercelignore`: `node_modules`, `tests`, `supabase`, `docs`, `package*.json`.
- [ ] **Step 3: Write the README.** Cover the Supabase setup (Task 5 Step 1), `config.js` fields including `PUBLIC_URL` (set it to the bought domain so the QR is correct even when the projector runs from localhost), `npm test`, the Vercel deploy and domain setup, and the presenter controls (`/screen?key=…`, Space, Shift+R). Add the pitch-day checklist: reset before going on stage, check the net chip says Live, test one bid from a phone on mobile data.
- [ ] **Step 4: Verify the deploy.**
  Run: `npm test` (expected: all PASS). Then deploy with `npx vercel --prod` and attach the domain in the Vercel dashboard.
  Expected:
  - `https://<domain>/bid` and `https://<domain>/screen` load over HTTPS.
  - `/tests/` and `/supabase/` return 404.
  - A full rehearsal on the deployed URL with 3 phones on mobile data passes the Task 6 and Task 7 checks.
- [ ] **Step 5: Commit**
  `git add -A && git commit -m "Add Vercel config, setup docs and remove old broadcast code"`
