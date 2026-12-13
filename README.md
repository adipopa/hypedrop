# HypeDrop — We sell the seconds a crowd never forgets

www.hypedrop.online

> **Brand Partnerships Track · HACKSTAGE 2026, Bucharest**  
> **Repo & Commit:** [`adipopa/hypedrop`](https://github.com/adipopa/hypedrop) · `413cc56260c2fab8e509f909f91fcf205fbe66a0` (`actual-version-413cc`)

**HypeDrop** is a real-time B2B auction platform for festival stage LED screens. Instead of static, all-night logo placements that blend into the background, festivals sell timed **peak concert moments**—letting businesses bid live from their phones to light up the main stage screens right on the drop.

## Why It Works

- **Reach beyond the venue:** Peak moments are when the crowd pulls out their phones. When a winning brand's visual, promo code, or QR code hits the stage LEDs at the drop, it lands in crowd videos shared online for days.
- **Giveaways that build the crowd:** Businesses can bid on moments during sets by emerging artists and attach promo codes, QR codes, or giveaways—drawing fans to the stage and keeping them engaged until the drop.
- **Everyone wins:**
  - **Businesses:** Compete in real time for high-attention stage moments and organic social reach.
  - **Artists:** Earn **20%** of every sold moment while keeping full control over how many moments are sold and which songs remain sponsor-free.
  - **Festivals:** Turn existing stage LED infrastructure into a new revenue stream with fuller stages across the entire lineup.

---

## Automated Moment & Exposure Engine

HypeDrop continuously reads the live energy of a performance to spot high-attention windows and trigger sponsor takeovers when visual exposure is at its peak:

- **Peak Window Detection:** Live audio and stage-momentum signals identify rising tension ahead of major drops, opening a bidding round right as crowd anticipation builds.
- **Exposure Optimization:** The engine weighs crowd engagement, camera visibility, and artist preferences—unlocking slots only during approved moments when phones are up and screen sightlines are clearest.
- **Synchronized LED Drop:** As soon as the auction closes on the climax of the track, the winning business's creative, promo code, or QR code fires across the selected stage screens at maximum visibility.

---

## How the App Works (`413cc56`)

- **`/index.html`:** Landing page introducing HypeDrop with interactive stage particle visuals.
- **`/screen.html` (`/screen`):** Main festival stage LED display. Shows the join QR code in the lobby, live bidding leaderboard during the round, and the winning business takeover once the timer closes.
- **`/bid.html` (`/bid`):** Mobile bidding interface for businesses. Businesses scan the stage QR code, enter their brand name, and place live bids in `10 €` increments (with automatic anti-snipe timer extensions).

---

## 2-Minute Setup

1. **Database (Supabase):**
   - Run `supabase/migrations/20261212000000_live_auction.sql` in the Supabase SQL Editor (optionally apply `live/supabase/migrations/20261213000000_set_auction_duration_30s.sql` for 30-second rounds).
   - Set your operator key in SQL:
     ```sql
     insert into public.presenter_key (key) values ('your-secret-key');
     ```
2. **Configure `config.js`:**
   - Add your `SUPABASE_URL` and public `SUPABASE_KEY` (anon key) in `config.js`.
3. **Deploy or Run Locally:**
   - Deploy the repository root (or `live/`) to Vercel (`vercel.json` enables clean `/screen` and `/bid` routes), or serve locally over HTTP using `/screen.html` and `/bid.html`.

---

## Live Stage Controls

- Open `/screen?key=your-secret-key` on the stage display (the key is remembered in the browser once verified).
- **`Space`** (or **Open bidding**): Starts the live auction round for participating businesses.
- **`Shift + R`** (or **Reset round**): Clears bids and resets the stage back to the QR lobby.

---

## Stack & Disclosure (HackStage Art. 5.2)

- **Architecture:** Static HTML, CSS, and browser ES modules (`js/`, `stage.js`, `stagecam.js`), HTML5 Canvas 2D visuals, `qrcodejs`, Google Fonts (*Anton*, *Inter*), and Supabase Postgres + Realtime (`SECURITY DEFINER` RPCs).
- **Tooling & Media:** Local stage footage (`stage.mp4`, `stage-poster.jpg`, `cams/`), partner brand logos (`brands/`), and AI-assisted code/review via VS Code Copilot SDK.
- **Prototype Scope:** In this baseline build, moment triggers rely on deterministic and operator-controlled timing rather than an external AI inference service, and the app does not process real payments, B2B KYC, or legal sponsor clearance.
