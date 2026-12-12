// Shared helpers for the stage visuals: brands and formatting.
window.HD = {
  brand(id) { return (window.HD_BRANDS || []).find(b => b.id === id) || window.HD_BRANDS[0]; },
  eur(n) { return Math.round(n).toLocaleString('en-US') + ' €'; },
  esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  uid() { return Math.random().toString(36).slice(2, 10); }
};
