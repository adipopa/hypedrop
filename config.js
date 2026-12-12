// HypeDrop live demo: the only file you need to edit.
// Paste your Supabase Project URL and anon public key (Supabase → Project Settings → API).
// Without them the pages show "Not connected": there is no offline mode and no simulated bidders.
window.HD_CONFIG = {
  SUPABASE_URL: 'https://xmkqytdmggcaeomdlsmg.supabase.co',
  // The anon public key: safe to commit. Never put the presenter key or the service_role key here.
  SUPABASE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhta3F5dGRtZ2djYWVvbWRsc21nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwODYzODEsImV4cCI6MjExMjY2MjM4MX0.XxcAvpyCseMsxr5VzU6ovKWkqCsynp9hjeXE6WKe-FU',
  PUBLIC_URL: ''         // e.g. 'https://hypedrop.live'. The projector QR points at PUBLIC_URL + '/bid'. Empty = the URL the screen is open on.
};

// Festival partner brands (logos used with permission for this demo). Each one has its LED visual: logo on its colour.
window.HD_BRANDS = [
  { id: 'hypedrop', name: 'HYPEDROP',  tag: 'Sold live',               c1: '#2BFF1C', c2: '#0a7a00', ink: '#0d0d0d' },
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
