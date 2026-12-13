# HypeDrop — HackStage 2026

> **Stable editing version:** `413cc56` (`actual-version-413cc`).
>
> **Compatibility note:** This README describes the expanded feature set. The `413cc56` checkout is an earlier baseline and does not include every feature listed below; verify the code revision before relying on expanded deployment features.

HypeDrop is a B2B festival brand-moment auction prototype. Brands—or judges acting as brands—configure an offer and bid for a timed placement on the stage LEDs. The Festival Stage Operator controls the live stage and Hype Score. Festival attendees do not use HypeDrop.

## 2-minute setup

1. Apply every SQL file in `supabase/migrations/` in filename order.
2. Add the required server-side environment variables to Vercel.
3. Deploy this directory as the Vercel project root. `vercel.json` enables clean URLs.
4. For local testing, serve the project over HTTP and open `/screen.html?sandbox=1` and `/bid.html?sandbox=1`. On Vercel, use `/screen?sandbox=1` and `/bid?sandbox=1`.

Required server-side variables:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `PRESENTER_KEY`
- `PRESENTER_SESSION_SECRET`
- `HYPE_DEVICE_SECRET`
- `HYPE_FEED_TOKEN`

The architecture uses static HTML, CSS and browser ES modules, Vercel serverless API routes, Supabase Postgres and Realtime, and `SECURITY DEFINER` RPCs. The browser receives only the public Supabase anon key; server secrets must remain in Vercel environment variables.

## Run modes

### Judge / solo sandbox

- `/screen?sandbox=1` starts a 25-second demo round without a presenter key.
- `/bid?sandbox=1` joins the same sandbox from another tab.
- Sandbox state syncs through BroadcastChannel and localStorage, with an in-memory fallback if storage is unavailable. It makes no Supabase writes and supports the Ballad / Tribute Guard.
- The presenter can switch between Beach, Please! Main, NIBIRU Night and Demo Room to preview crowd-based cost-per-fan and artist-share telemetry.
- Use **Simulate Rival Bid** to test outbidding.

### Live stage

- `/screen?key=SECRET` opens the presenter stage. `Space` starts bidding, `E` awards immediately, and `Shift+R` begins the two-step reset confirmation.
- `/bid` is the live B2B campaign and bidding page. Festival attendees do not use it.
- A bidder selects a name, one of five LED panels, and an offer type: Flash Deal, Stand / Food Traffic, or QR Activation. The selected offer and promo code appear in the sold-stage corner creative and crowd-facing QR preview.
- Apply all migrations in filename order, then apply `supabase/patches/hackstage_award_and_safety.sql` for forced-award and anti-snipe support.
- The `20261217000000_campaign_offers_and_ballad_guard.sql` migration persists offer modes and enforces the Ballad / Tribute pause during live bidding and auction transitions. It extends the auction timer by the pause duration when bidding resumes.
- Existing core auction RPC contracts remain unchanged; the latest migration adds campaign metadata and guard RPCs.

## Hype Score and artist-moment protection

The stage operator can use microphone/Web Audio analysis, FOH audio, simulation, or an external sensor feed. Optional sensor scores can be aggregated. The presenter-controlled Ballad / Tribute Guard blocks live bids during a protected artist moment. The crowd-facing stage QR opens a campaign-offer preview; attendees do not join the bidding interface.

## Tests

Run `node --check` on each project `.js` file, then run `node --test` from the project root.

## Additional SQL patch

After the migrations, run `supabase/patches/hackstage_award_and_safety.sql` in the Supabase SQL Editor. It adds forced-award support, anti-snipe caps, and normalized leetspeak nickname filtering.

## HackStage Art. 5.2 disclosure: technologies, open-source libraries, assets and AI tools

- Supabase Postgres and Realtime, using `@supabase/supabase-js`.
- `qrcodejs` for stage join and crowd-facing campaign-offer QR codes.
- Google Fonts: Anton and Inter.
- Web Audio API for real-microphone frequency-energy analysis.
- Canvas 2D particle engine for the landing page and stage LEDs.
- Stage assets: the local `stage.mp4` camera clip, `stage-poster.jpg`, camera stills, and demo brand images in `brands/`.
- AI-assisted implementation and review using Copilot SDK tooling in VS Code.
- Hype Score simulation, signal bars and stage-palette matching are deterministic prototype features. The runtime does not call a third-party AI inference service or use a trained model.

This prototype uses demo money and fictional or demonstration sponsor treatments. It does not implement real payments, identity or B2B verification, age verification, legal sponsor clearance, or full GDPR compliance.
