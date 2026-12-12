# Live auction demo: build order for tonight

Written 18:18 EET. Judging at 20:00. Code freeze at **19:45**.

Two people work in parallel: **You** handle accounts, phones and rehearsal, and **Claude** writes the code. Everything comes from the spec (`docs/superpowers/specs/2026-12-12-live-auction-design.md`) and the full plan (`2026-12-12-live-auction.md`). This file only decides the order and what gets cut.

## Principles

1. **Get the riskiest part working first.** Realtime bidding across two phones through Supabase is the demo. Polish comes after.
2. **Start slow external steps now.** Domain DNS, Supabase provisioning and the first Vercel deploy can take minutes to hours.
3. **Have a working demo at every checkpoint.** If time runs out, present the last checkpoint that passed.
4. **Tests are cut down for tonight.** The SQL is smoke-tested in the Supabase SQL editor. There are no PGlite or `node --test` tests until after the pitch.
5. **Simpler realtime.** Clients refetch `get_state()` on every realtime event, so there is no incremental `applyChange`. That is plenty fast for about 30 phones.

## Timeline

| Time | You | Claude | Done when |
|---|---|---|---|
| **18:20–18:30** | Buy the domain. Create a Supabase project (free tier, EU region). Log in to Vercel and import the GitHub repo. | Create branch `live-auction`. Write the SQL migration: tables, RLS, `join_auction`, `place_bid`, `start_auction`, `close_auction`, `reset_auction`, `get_state`, realtime publication. | Supabase project is ready. The migration file exists. |
| **18:30–18:40** | Paste the migration into the SQL editor and run it. Insert the presenter key. Send Claude the URL and anon key (the anon key is public, the presenter key is not). | Write the SQL smoke-test script (join two bidders, start, bid 500/510, rejected 505/510, close, reset). | The smoke test runs clean in the SQL editor. |
| **18:40–19:00** | Point the domain's DNS at Vercel and add it in the Vercel dashboard. | Phone page `bid.html`: join → waiting → live stepper (−10/+10, prefilled with the lowest valid bid, bumped when outbid, "You're winning") → won/lost. | **Checkpoint A (19:00):** two browser windows join and bid against each other, with each bid showing in the other within about 1 s. |
| **19:00–19:20** | Push the branch so Vercel builds a preview, then test checkpoint A from your real phone over mobile data on the preview URL. | Projector `screen.html`: lobby (big QR + join count), live (leaderboard with rank/nickname/amount/+X €, countdown, huge top bid), presenter keys (Space to start, Shift+R to reset, auto-close at 0). | **Checkpoint B (19:20):** one full round, lobby → bids → closed, driven from the projector with the key. |
| **19:20–19:30** | Deploy to production on Vercel. Check that the QR opens `/bid` on the domain (or the `*.vercel.app` URL if DNS isn't ready). | Winner takeover: stage video, HYPEDROP on the LED screens, huge nickname + amount. Unsold state. | **Checkpoint C (19:30):** a full round on the deployed URL with your phone. |
| **19:30–19:45** | Rehearse twice with 2–3 phones (teammates). Screen-record one good round as a **backup video**. Shift+R before leaving. | Fix only what breaks in rehearsal. Add polish from the cut list in order while time allows. | **Freeze at 19:45.** No more deploys. |
| **19:45–20:00** | Open `/screen?key=…` on the presenting laptop, full screen. Check the net chip says Live. Keep a hotspot ready. | — | Ready on stage. |

## Cut list (drop from the top first if a checkpoint is late)

1. Unit tests (already cut for tonight).
2. Live bid ticker.
3. "Ns ago" column.
4. Rank-change animation on the leaderboard.
5. Nickname chips in the lobby (keep the count).
6. Curtain wipe on the takeover (just show it).
7. Custom domain (use the `*.vercel.app` URL in the QR).
8. Anti-snipe extension (the timer becomes a hard stop).

**Never cut:** server-side bid validation, the presenter key, the QR, the big winner reveal, and reset between rehearsals.

## If a checkpoint fails

- **Checkpoint A missed by 19:10:** cut items 2–6 now and build the projector as leaderboard + top bid + timer only.
- **Checkpoint B missed by 19:30:** skip the takeover animation. The closed state shows only the winner's name and amount in big type.
- **Checkpoint C missed by 19:40:** present from `localhost` with phones on the same hotspot, or play the backup video.
- **Venue Wi-Fi fails on stage:** laptop on the phone hotspot. If the phones can't reach the site, play the backup video and narrate.

## After the pitch

Go back to the full plan (`2026-12-12-live-auction.md`). Add the PGlite SQL tests (Tasks 1–2), the pure core module tests (Task 3), incremental realtime updates (Task 4) and the remaining cut items.
