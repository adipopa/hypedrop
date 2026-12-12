# HypeDrop live auction demo — design

Date: 2026-12-12. Status: agreed in Q&A with the team, ready for planning.

## Purpose

A live demo for the HackStage pitch. The projector shows a QR code. Judges and audience scan it, type a nickname and bid fake money on one sponsored stage moment in real time. The projector updates live and, when the auction closes, shows the winner big over the stage footage. The site is deployed on a bought domain.

Out of scope: second-price pricing, revenue split display, brands, bots, multiple rounds, payments, uploads, the hype algorithm.

## Pages

**Projector — `screen.html`** (laptop on the projector, 16:9)

- *Lobby* (before start): stage video background, huge QR code pointing at the phone page, the short URL under it, a live "N joined" counter and the latest nicknames popping in.
- *Live* (auction open): left, wide: leaderboard. One row per bidder (their best bid), ranked, showing rank, nickname, amount, "+X €" over the top bid it overtook ("Opening bid" for the first), and "Ns ago". Top 10 rows. Right, narrow: small QR, countdown, current top bid (huge), live bid ticker (every bid, newest first, last 8).
- *Sold* (auction closed with bids): full-screen curtain takeover. Stage video with our pre-made HYPEDROP animation on all LED screens, the winner's nickname and winning amount huge. No split.
- *Unsold* (closed, no bids): same takeover, "No bids. This moment stays unsold." and the screens stay dark.
- Presenter controls only when opened as `screen.html?key=SECRET`: Space starts the auction from the lobby; Shift+R resets everything (confirm dialog). Without the key the page is read-only. The projector with the key also calls close when the countdown reaches zero.

**Phone — `bid.html`** (mobile first)

- *Join*: nickname input (1–16 chars) and Join. Rejected names show a reason.
- *Waiting*: "You're in, {nickname}", budget, "Waiting for the presenter to open the auction".
- *Live*: countdown, current top bid and who holds it, budget left, bid stepper `[−10] [amount] [+10] [BID]`, mini leaderboard (top 5). The amount starts at the lowest valid bid and can't go below it or above the budget. If someone outbids you and your amount is now too low, it bumps up to the new minimum. While you hold the top bid, the BID button is replaced by "You're winning".
- *Closed*: "You won with X €" or "{winner} won with X €" / "No bids".
- After a reset, the phone returns to Join.

## Mechanics

- One auction, one round. Lifecycle: `lobby → open → closed`; reset returns to `lobby` and deletes all bidders and bids.
- Open ascending auction: highest bid wins and pays its bid.
- Opening bid ≥ 500 €. Each next bid ≥ current top + 10 €. Amounts are multiples of 10 €.
- Budget: random 1,000–5,000 € in 100 € steps, assigned by the server at join. A bid cannot exceed the bidder's budget.
- The current top bidder cannot bid again.
- Duration 45 s from start. Anti-snipe: a bid accepted with < 10 s left sets the end to now + 10 s.
- Nicknames: trimmed, 1–16 chars, blocked if they contain a profanity (EN + RO list), made unique case-insensitively by suffixing " 2", " 3", … Joining is allowed until the auction closes.
- No bots. Only real bids appear.

## Architecture

- Static site (HTML, CSS, vanilla JS ES modules), no build step, hosted on Vercel with the custom domain and `cleanUrls` (QR points at `https://<domain>/bid`).
- Supabase Postgres is the single source of truth. All writes go through `SECURITY DEFINER` RPC functions that validate the rules above under a row lock. Tables are readable by `anon`; private bidder data (token, budget) is not.
- Clients load a snapshot (`get_state`, includes server time for countdown sync) and then apply Supabase Realtime `postgres_changes`. Any change to the auction row, and every (re)subscribe, triggers a fresh snapshot.
- Presenter key stored in a table `anon` cannot read; start/close/reset require it.
- UI language: English.
