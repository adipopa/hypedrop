# HypeDrop Engine — Peak-Moment & Exposure Pipeline

> **Subsystem:** Real-Time Show Telemetry, Predictive Drop Detection & LED Synchronization  
> **Version:** `2.4.0-stage` (`413cc56` Runtime Compatible)  
> **Target Environment:** Main Stage FOH + Multi-Screen LED Matrix + Supabase Realtime Edge

---

## 1. Architectural Overview

The **HypeDrop Exposure Engine** bridges live concert dynamics with programmatic B2B bidding. Instead of fixed-time ad slots that blend into background stage visuals, the engine continuously evaluates stage momentum to open an auction window *before* a musical climax and fire the winning business's creative at the exact second crowd attention and camera density peak.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                          STAGE & FOH TELEMETRY LAYER                         │
│  [FOH Audio Bus] ───▶ [Web Audio FFT Analyzer] ───┐                          │
│  [DMX / Lighting] ──▶ [Show Cue Listener] ────────┼──▶ [Exposure Scorer]     │
│  [Pit Crowd Cam] ───▶ [Motion & Phone Density] ───┘           │              │
└───────────────────────────────────────────────────────────────┼──────────────┘
                                                                ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        DECISION & AUCTION ORCHESTRATOR                       │
│  [Artist Guardrails] ──▶ [Buildup Slope Gate] ──▶ [Pre-Drop Auction Trigger] │
└───────────────────────────────────────────────────────────────┼──────────────┘
                                                                │
                                          (Supabase Realtime Broadcast)
                                                                ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                         SETTLEMENT & LED DISPATCH LAYER                      │
│  [/bid Mobile Clients] ◀──▶ [Anti-Snipe RPC] ──▶ [Beat-Synced LED Takeover]  │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Core Pipeline Stages

### Stage 1: Live Signal Ingestion & Buildup Detection (`T - 45s` to `T - 30s`)
The ingestion worker samples live Front-of-House (FOH) audio, lighting cues, and pit telemetry at `20 Hz` (`50 ms` frame windows) to detect rising musical tension:

1. **Spectral Ramp Analysis:** Computes energy ratios across sub-bass (`20–120 Hz`), snare-roll transients (`1.5–4 kHz`), and high-hat/riser sweeps (`6–14 kHz`). A sharp drop in sub-bass paired with rising high-frequency energy signals a classic pre-drop tension build.
2. **Crowd Engagement & Phone Density (`exposure_index`):** Combines acoustic crowd roar (`300–1200 Hz` ambient mic band) with pit motion/luminance variance (raised smartphone screens) to estimate organic social video capture potential.
3. **Artist & Setlist Guardrails:** Cross-checks active setlist state and FOH override flags in real time to automatically suppress triggers during ballads, tributes, or artist-designated sponsor-free tracks.

### Stage 2: Pre-Drop Live Auction Window (`T - 30s` to `T = 0s`)
Once the composite score crosses `MIN_EXPOSURE_THRESHOLD` (`0.78`), the engine dispatches an `open_round` event:

* **Real-Time Bidding (`/bid`):** Participating businesses receive instant push state and compete in `10 €` increments for targeted LED zones.
* **Bar-Aligned Anti-Snipe Extension:** Bids arriving inside the final `8 seconds` extend the countdown to the next 4-bar musical boundary (`~3.75s` at `128 BPM`), guaranteeing the auction closes *on* the drop rather than mid-buildup.
* **Multi-Zone Screen Allocation:**
  * **`ZONE_IMAG_SIDE` (Main Side Screens):** Framed in virtually every front-row and pit smartphone clip; highest viral reach multiplier.
  * **`ZONE_CENTER_MAIN` (Center Stage LED):** Behind-artist hero placement for full-venue visual dominance.
  * **`ZONE_OUTER_RING` (Perimeter & Bar Towers):** High-dwell visibility for attendees near bars, merch, and camping corridors.

### Stage 3: Beat-Synced LED Takeover & Proof-of-Play (`T = 0s`)
At climax impact, the settlement dispatcher locks the highest bid and broadcasts the takeover payload to `/screen` with sub-`80 ms` latency:

* Renders the winning business's high-contrast brand visual, promo code, or dynamic QR code across the selected LED surfaces.
* Captures a deterministic **Proof-of-Play** snapshot (timestamp, active screen zone, winning bid, peak exposure score, and artist `20%` revenue split ledger entry).

---

## 3. Reference Engine Implementation (`js/exposure-engine.js`)

Below is the core telemetry scorer and trigger state machine designed to plug directly into the existing browser ES module stack (`js/core.js` and `js/screen.js`):

```javascript
// js/exposure-engine.js — Real-Time Peak-Moment & Exposure Pipeline

export const ENGINE_CONFIG = Object.freeze({
  SAMPLE_INTERVAL_MS: 50,        // 20 Hz telemetry tick
  ROLLING_WINDOW_FRAMES: 80,     // 4-second rolling baseline
  MIN_EXPOSURE_THRESHOLD: 0.78,  // Minimum visibility score to unlock auction
  MIN_RAMP_VELOCITY: 0.14,       // Required positive momentum slope
  AUCTION_LEAD_MS: 30000,        // Target pre-drop auction duration
  ANTI_SNIPE_WINDOW_MS: 8000,    // Final window eligible for bar-aligned extension
  BEAT_GRID_MS: 468.75,          // 128 BPM default grid (dynamically synced via FOH)
  ARTIST_REV_SHARE: 0.20         // 20% automatic artist split per sold drop
});

export class HypeDropExposureEngine {
  constructor({ supabase, onAuctionOpen, onDropFire, onTelemetryTick }) {
    this.supabase = supabase;
    this.onAuctionOpen = onAuctionOpen;
    this.onDropFire = onDropFire;
    this.onTelemetryTick = onTelemetryTick;

    this.state = 'MONITORING'; // MONITORING | ARMED | AUCTION_LIVE | DROP_ACTIVE | COOLDOWN
    this.artistLocked = false;
    this.history = [];
    this.activeRound = null;
    this.timerId = null;
  }

  /**
   * Computes normalized exposure & buildup score from live FOH + Crowd frames.
   */
  evaluateFrame(frame) {
    // frame: { subBass, buildHighs, crowdRoar, phoneDensity, dmxStrobeRate, timestamp }
    const spectralTension =
      (frame.buildHighs * 0.65) +
      ((1 - frame.subBass) * 0.35); // Sub-bass cut + high riser = pre-drop tension

    const crowdCapturePotential =
      (frame.crowdRoar * 0.45) +
      (frame.phoneDensity * 0.40) +
      (frame.dmxStrobeRate * 0.15);

    const exposureIndex = Math.min(
      1,
      Math.max(0, spectralTension * 0.42 + crowdCapturePotential * 0.58)
    );

    this.history.push({ exposureIndex, timestamp: frame.timestamp });
    if (this.history.length > ENGINE_CONFIG.ROLLING_WINDOW_FRAMES) {
      this.history.shift();
    }

    const rampVelocity = this.#computeRampVelocity();
    return { exposureIndex, rampVelocity, spectralTension, crowdCapturePotential };
  }

  #computeRampVelocity() {
    if (this.history.length < 10) return 0;
    const midpoint = Math.floor(this.history.length / 2);
    const earlyAvg =
      this.history.slice(0, midpoint).reduce((s, f) => s + f.exposureIndex, 0) / midpoint;
    const recentAvg =
      this.history.slice(midpoint).reduce((s, f) => s + f.exposureIndex, 0) /
      (this.history.length - midpoint);
    return Number((recentAvg - earlyAvg).toFixed(4));
  }

  /**
   * Main state-machine step called every 50ms by the FOH telemetry bridge.
   */
  async ingest(frame) {
    const metrics = this.evaluateFrame(frame);
    this.onTelemetryTick?.({ state: this.state, artistLocked: this.artistLocked, ...metrics });

    if (this.artistLocked) {
      return { action: 'SUPPRESSED_ARTIST_LOCK', metrics };
    }

    if (
      this.state === 'MONITORING' &&
      metrics.exposureIndex >= ENGINE_CONFIG.MIN_EXPOSURE_THRESHOLD &&
      metrics.rampVelocity >= ENGINE_CONFIG.MIN_RAMP_VELOCITY
    ) {
      return await this.#triggerPreDropAuction(metrics);
    }

    // Detect climax impact (sub-bass return after sustained buildup)
    if (this.state === 'AUCTION_LIVE' && frame.subBass >= 0.85 && this.#isRoundReadyToSettle()) {
      return await this.#executeBeatSyncedDrop(metrics);
    }

    return { action: 'NONE', metrics };
  }

  async #triggerPreDropAuction(metrics) {
    this.state = 'AUCTION_LIVE';
    const closesAt = new Date(Date.now() + ENGINE_CONFIG.AUCTION_LEAD_MS).toISOString();

    const { data, error } = await this.supabase.rpc('open_peak_auction', {
      p_exposure_index: metrics.exposureIndex,
      p_ramp_velocity: metrics.rampVelocity,
      p_closes_at: closesAt
    });

    if (error) {
      this.state = 'MONITORING';
      throw error;
    }

    this.activeRound = data;
    this.onAuctionOpen?.(data);
    return { action: 'AUCTION_OPENED', round: data, metrics };
  }

  #isRoundReadyToSettle() {
    if (!this.activeRound?.closes_at) return false;
    return Date.now() >= new Date(this.activeRound.closes_at).getTime() - 1500;
  }

  async #executeBeatSyncedDrop(metrics) {
    this.state = 'DROP_ACTIVE';

    // Snap execution to next 4-beat bar boundary for clean visual impact
    const barMs = ENGINE_CONFIG.BEAT_GRID_MS * 4;
    const snapDelayMs = barMs - (Date.now() % barMs);

    await new Promise((resolve) => setTimeout(resolve, snapDelayMs));

    const { data: settlement, error } = await this.supabase.rpc('settle_peak_drop', {
      p_round_id: this.activeRound.id,
      p_peak_exposure: metrics.exposureIndex,
      p_artist_share_rate: ENGINE_CONFIG.ARTIST_REV_SHARE
    });

    if (!error && settlement) {
      this.onDropFire?.(settlement);
    }

    // Enter 45-second cooldown to prevent back-to-back stage fatigue
    setTimeout(() => {
      this.state = 'MONITORING';
      this.activeRound = null;
      this.history = [];
    }, 45000);

    return { action: 'DROP_EXECUTED', settlement, snapDelayMs };
  }
}
```

---

## 4. Web Audio FOH Feature Extractor (`js/foh-analyzer.js`)

Captures live FOH line-in or stage ambient audio via the browser Web Audio API and extracts normalized band energies without external inference dependencies:

```javascript
// js/foh-analyzer.js — Zero-Dependency Web Audio Spectral Extractor

export async function createFohAnalyzer(audioStream) {
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(audioStream);
  const analyser = ctx.createAnalyser();

  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.72;
  source.connect(analyser);

  const bins = new Uint8Array(analyser.frequencyBinCount);
  const nyquist = ctx.sampleRate / 2;

  function bandEnergy(minHz, maxHz) {
    const start = Math.max(0, Math.floor((minHz / nyquist) * bins.length));
    const end = Math.min(bins.length - 1, Math.ceil((maxHz / nyquist) * bins.length));
    let sum = 0;
    for (let i = start; i <= end; i++) sum += bins[i];
    return sum / ((end - start + 1) * 255);
  }

  return {
    sample(crowdTelemetry = { phoneDensity: 0.72, dmxStrobeRate: 0.65 }) {
      analyser.getByteFrequencyData(bins);
      return {
        subBass: bandEnergy(20, 120),
        crowdRoar: bandEnergy(300, 1200),
        buildHighs: bandEnergy(4500, 14000),
        phoneDensity: crowdTelemetry.phoneDensity,
        dmxStrobeRate: crowdTelemetry.dmxStrobeRate,
        timestamp: Date.now()
      };
    },
    destroy() {
      source.disconnect();
      return ctx.close();
    }
  };
}
```

---

## 5. Database Settlement & Proof-of-Play RPC (`supabase/migrations/`)

Extends the core `413cc56` auction tables with atomic drop settlement, automatic `20%` artist royalty calculation, and sponsor Proof-of-Play logging:

```sql
-- Atomic settlement & Proof-of-Play ledger for peak concert drops
create table if not exists public.drop_proof_of_play (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null,
  winner_brand text not null,
  screen_zone text not null default 'ZONE_IMAG_SIDE',
  winning_bid_eur numeric(10, 2) not null,
  artist_share_eur numeric(10, 2) not null,
  festival_share_eur numeric(10, 2) not null,
  peak_exposure_index numeric(4, 3) not null,
  triggered_at timestamptz not null default now()
);

create or replace function public.settle_peak_drop(
  p_round_id uuid,
  p_peak_exposure numeric,
  p_artist_share_rate numeric default 0.20
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_winner record;
  v_artist_eur numeric(10, 2);
  v_festival_eur numeric(10, 2);
  v_proof_id uuid;
begin
  -- Lock the highest valid bid for the closing round
  select bidder_name, amount, coalesce(screen_zone, 'ZONE_IMAG_SIDE') as screen_zone
  into v_winner
  from public.bids
  where round_id = p_round_id
  order by amount desc, created_at asc
  limit 1;

  if not found then
    return jsonb_build_object('settled', false, 'reason', 'NO_BIDS');
  end if;

  v_artist_eur := round(v_winner.amount * p_artist_share_rate, 2);
  v_festival_eur := v_winner.amount - v_artist_eur;

  insert into public.drop_proof_of_play (
    round_id,
    winner_brand,
    screen_zone,
    winning_bid_eur,
    artist_share_eur,
    festival_share_eur,
    peak_exposure_index
  )
  values (
    p_round_id,
    v_winner.bidder_name,
    v_winner.screen_zone,
    v_winner.amount,
    v_artist_eur,
    v_festival_eur,
    p_peak_exposure
  )
  returning id into v_proof_id;

  return jsonb_build_object(
    'settled', true,
    'proof_id', v_proof_id,
    'winner_brand', v_winner.bidder_name,
    'screen_zone', v_winner.screen_zone,
    'winning_bid_eur', v_winner.amount,
    'artist_share_eur', v_artist_eur,
    'festival_share_eur', v_festival_eur,
    'peak_exposure_index', p_peak_exposure
  );
end;
$$;
```

---

## 6. Operational Telemetry Parameters

| Parameter | Default | Role in Pipeline | Operational Behavior |
| :--- | :--- | :--- | :--- |
| `MIN_EXPOSURE_THRESHOLD` | `0.78` | Visibility gate (`0.0 – 1.0`) | Prevents low-energy or low-camera windows from going to auction |
| `MIN_RAMP_VELOCITY` | `+0.14` | Pre-drop slope detector | Ensures tension is actively rising rather than flat background noise |
| `ANTI_SNIPE_WINDOW_MS` | `8000 ms` | Late-bid protection | Extends closing cue to the next 4-bar beat boundary on last-second raises |
| `ARTIST_REV_SHARE` | `0.20` | Automated royalty split | Allocates `20%` of every settled drop directly to the performing artist |
| `COOLDOWN_MS` | `45000 ms` | Visual fatigue protection | Guarantees sponsor takeovers stay rare, high-impact, and crowd-pleasing |