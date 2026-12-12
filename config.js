// HypeDrop live demo: the only file you need to edit.
// Paste your Supabase Project URL and anon public key (Supabase → Settings → API).
// Leave them empty and the demo runs offline, with simulated brand auto-bids only.
window.HD_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_KEY: '',      // the anon public key: safe to commit. Never put the presenter key here.
  PUBLIC_URL: '',        // e.g. 'https://hypedrop.live'. The projector QR points at PUBLIC_URL + '/bid'. Empty = the URL the screen is open on.
  CHANNEL: 'hypedrop-live',
  AUCTION_SECONDS: 20,   // how long each auction stays open before the drop
  BOTS: true             // simulated brand auto-bids (can be toggled on the big screen with B)
};

// Fictional brands. Each one comes with a pre-made visual for the LED wall.
window.HD_BRANDS = [
  { id: 'hypedrop', name: 'HYPEDROP',  tag: 'Sold live',               c1: '#2BFF1C', c2: '#0a7a00', ink: '#0d0d0d' },
  { id: 'volta', name: 'VOLTA',        tag: 'Energy that drops',       c1: '#ffd400', c2: '#ff7a00', ink: '#0d0d0d' },
  { id: 'frost', name: 'FROSTBITE',    tag: 'Ice tea. Ice cold.',      c1: '#39d0ff', c2: '#1a4bff', ink: '#ffffff' },
  { id: 'pixel', name: 'PIXELBANK',    tag: 'Money at the speed of bass', c1: '#ff3bb0', c2: '#ff6a3b', ink: '#ffffff' },
  { id: 'snkr',  name: 'SNKR LAB',     tag: 'Step into the drop',      c1: '#ffffff', c2: '#a9a9a9', ink: '#0d0d0d' },
  { id: 'nova',  name: 'NOVA MOBILE',  tag: 'Unlimited hype data',     c1: '#2BFF1C', c2: '#0a7a00', ink: '#0d0d0d' },
  { id: 'sun',   name: 'SUNDOWN SODA', tag: 'Taste the peak',          c1: '#ff4d3b', c2: '#ff9f1c', ink: '#ffffff' }
];

// Fictional artists for the demo show: two drops each.
window.HD_ARTISTS = [
  { name: 'KAIRO',    genre: 'Trap',    floor: 150 },
  { name: 'LUNA VEX', genre: 'Techno',  floor: 100 },
  { name: 'MC NOVAK', genre: 'Hip-hop', floor: 120 }
];
