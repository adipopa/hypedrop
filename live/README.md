# HypeDrop live demo (QR bidding)

Three pages:
- `index.html`: the pitch landing page (particle cloud that morphs as you scroll), with links to the demo.
- `screen.html`: the big screen (laptop on the projector). LED wall, hype curve, live auction, QR code, leaderboard, sponsor report.
- `bid.html`: the phone page behind the QR code. Judges pick a brand, get a fake budget and bid live.

## Put it online (5 minutes)
1. Copy this folder into your GitHub repo as `live/` (so it sits next to your current demo).
2. Push. GitHub Pages serves it at `https://dav10andr.github.io/hypedrop/live/screen.html`.
3. Open that URL on the presenting laptop. The QR code on the screen points to `.../live/bid.html` automatically.

## Turn on live bidding from phones
1. Create a free project at supabase.com.
2. Settings → API: copy the **Project URL** and the **anon public key**.
3. Paste both into `config.js` (`SUPABASE_URL`, `SUPABASE_KEY`) and push again.
No tables needed: it uses Supabase Realtime broadcast only.

Without keys the demo still runs: the big screen shows "Offline · auto-bids only" and three brands bid automatically.

## Running the show
- **Space** or the green button: start the next drop. The auction stays open for 30 seconds (set by `duration_s` in Supabase; apply the latest migration to update an existing project), the drop is predicted 6 s ahead, then the winner's visual hits the LED wall.
- **B**: auto-bids on/off (turn them off if the room is bidding enough on its own).
- 3 artists × 2 drops = 6 drops, then the final hype leaderboard.
- Rules built in: artist floor price, second price + 10 €, max 2 drops per brand per artist, 20% to the artist.
- **Export CSV** gives the sponsor report.

Everything is fictional (artists, brands, money).
