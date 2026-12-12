// HypeDrop live demo: the only file you need to edit.
// Paste your Supabase Project URL and anon public key (Supabase → Settings → API).
// Leave them empty and the demo runs offline, with simulated brand auto-bids only.
window.HD_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_KEY: '',
  CHANNEL: 'hypedrop-live',
  AUCTION_SECONDS: 20,   // how long each auction stays open before the drop
  BOTS: true             // simulated brand auto-bids (can be toggled on the big screen with B)
};

// Festival partner brands (logos used with permission for this demo). Each one has its LED visual: logo on its colour.
window.HD_BRANDS = [
  { id: 'cocacola',   name: 'Coca-Cola',  bg: '#e41e2b', c1: '#e41e2b', c2: '#b5121b', ink: '#ffffff', logo: 'brands/cocacola.png' },
  { id: 'orange',     name: 'Orange',     bg: '#000000', c1: '#ff7900', c2: '#000000', ink: '#ffffff', logo: 'brands/orange.png' },
  { id: 'emag',       name: 'eMAG',       bg: '#1f5fe0', c1: '#1f5fe0', c2: '#1747b0', ink: '#ffffff', logo: 'brands/emag.png' },
  { id: 'oppo',       name: 'OPPO',       bg: '#1e8c55', c1: '#1e8c55', c2: '#146a40', ink: '#ffffff', logo: 'brands/oppo.png' },
  { id: 'takis',      name: 'Takis',      bg: '#3d1b63', c1: '#7a3bc0', c2: '#3d1b63', ink: '#ffffff', logo: 'brands/takis.png' },
  { id: 'mastercard', name: 'Mastercard', bg: '#141414', c1: '#ff5f00', c2: '#141414', ink: '#ffffff', logo: 'brands/mastercard.png' }
];

// Fictional artists for the demo show: two drops each.
window.HD_ARTISTS = [
  { name: 'KAIRO',    genre: 'Trap',    floor: 150 },
  { name: 'LUNA VEX', genre: 'Techno',  floor: 100 },
  { name: 'MC NOVAK', genre: 'Hip-hop', floor: 120 }
];
