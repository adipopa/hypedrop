# HypeDrop - HackStage 2026

HypeDrop is a B2B festival brand-moment auction prototype. Brands (or judges acting as brands) configure an offer and bid for a timed LED corner placement; the Festival Stage Operator controls the live stage and Hype Score.

## 2-minute setup

1. Apply `supabase/migrations/*.sql` in filename order.
2. Add the required Vercel environment variables.
3. Deploy this directory as the Vercel project root. `vercel.json` enables clean URLs.
4. On a static local server, open `/screen.html?sandbox=1` and `/bid.html?sandbox=1`; Vercel clean URLs use `/screen?sandbox=1` and `/bid?sandbox=1`.

Required server variables:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `PRESENTER_KEY`
- `PRESENTER_SESSION_SECRET`
- `HYPE_DEVICE_SECRET`
- `HYPE_FEED_TOKEN`

Architecture: static HTML/CSS with browser ES Modules, Vercel serverless API routes, Supabase Postgres/Realtime, and `SECURITY DEFINER` RPCs. The browser only receives the public Supabase anon key.

## Run modes

### Judge / solo sandbox

- `/screen?sandbox=1` - start a 25-second demo round with no key.
- `/bid?sandbox=1` - join and bid in another tab.
- Sandbox state syncs with BroadcastChannel and localStorage, with an in-memory fallback when storage is blocked. It makes no Supabase writes and supports the Ballad / Tribute guard.
- The presenter can switch venue profiles (Beach, Please! Main, NIBIRU Night, Demo Room) to preview crowd-based cost-per-fan and artist-share telemetry.
- Use "Simulate Rival Bid" to test outbidding.

### Live stage

- `/screen?key=SECRET` - presenter stage. `Space` starts, `E` awards now, `Shift+R` triggers the two-click reset confirmation.
- `/bid` - live B2B brand campaign and bidding page; festival attendees do not use HypeDrop.
- The bidder chooses a name, one of five LED panels, and a Flash Deal, Stand / Food Traffic, or QR Activation offer. The selected offer and promo code appear on the sold-stage corner creative and crowd-facing QR.
- The latest `20261217000000_campaign_offers_and_ballad_guard.sql` migration persists offer modes and enforces the Ballad / Tribute pause on live bids and auction transitions. It extends the auction timer by the pause duration on resume.
- Apply all `supabase/migrations/*.sql` files in filename order, then apply `supabase/patches/hackstage_award_and_safety.sql` for forced award and anti-snipe support.
- Existing core auction RPC contracts remain unchanged; the latest migration adds campaign metadata and guard RPCs.

## Hype Score

The stage operator can use microphone/Web Audio analysis, FOH audio, simulation, or an external sensor feed. Optional sensor scores are aggregated; festival attendees do not join HypeDrop or use its bidding interface. The presenter-controlled Ballad / Tribute guard blocks live bidding during a protected artist moment. The crowd-facing QR on the stage opens a campaign offer preview.

## Tests

Run `node --check` on each project `.js` file and `node --test` from the project root.

## SQL to apply

Apply `supabase/patches/hackstage_award_and_safety.sql` in the Supabase SQL Editor. It adds forced award support, anti-snipe caps, and normalized leetspeak nickname filtering.

## HackStage Art. 5.2 disclosure: Technologies, Open-Source Libraries, Assets & AI Tools Used

- Supabase Postgres and Realtime with `@supabase/supabase-js`.
- `qrcodejs` for the stage join and crowd-facing campaign offer QR codes.
- Google Fonts: Anton and Inter.
- Web Audio API for real-microphone frequency energy analysis.
- Canvas 2D particle engine for the landing page and stage LEDs.
- Stage assets include the local `stage.mp4` camera clip, `stage-poster.jpg`, camera stills, and demo brand images in `brands/`.
- AI-assisted coding in VS Code using Copilot SDK tooling for implementation and review.
- Hype Score simulation, signal bars, and stage-palette matching are deterministic prototype features; there is no third-party AI inference service or trained model in the runtime.

This prototype uses fake money and fictional/demo sponsor treatments. It does not implement real payments, identity/B2B verification, age verification, legal sponsor clearance, or full GDPR compliance.
