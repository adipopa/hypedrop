// Shared helpers: realtime connection (Supabase broadcast), brands, formatting.
window.HD = {
  connect(handlers) {
    const cfg = window.HD_CONFIG || {};
    const say = s => { try { handlers.status && handlers.status(s); } catch (e) {} };
    const api = { online: false, status: 'offline', send() {} };
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_KEY || !window.supabase) {
      // No Supabase: tabs in the same browser still talk to each other (handy for rehearsing on one laptop).
      if ('BroadcastChannel' in window) {
        try {
          const bc = new BroadcastChannel(cfg.CHANNEL || 'hypedrop-live');
          bc.onmessage = e => { const m = e.data || {}; if (m.event && handlers[m.event] && m.event !== 'status') { try { handlers[m.event](m.payload || {}); } catch (er) { console.error(er); } } };
          api.send = (event, payload) => bc.postMessage({ event, payload });
        } catch (e) {}
      }
      setTimeout(() => say('offline'), 0); return api;
    }
    try {
      const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, { realtime: { params: { eventsPerSecond: 20 } } });
      const ch = sb.channel(cfg.CHANNEL || 'hypedrop-live', { config: { broadcast: { self: false } } });
      Object.keys(handlers).forEach(ev => {
        if (ev === 'status') return;
        ch.on('broadcast', { event: ev }, m => { try { handlers[ev](m.payload || {}); } catch (e) { console.error(e); } });
      });
      ch.subscribe(s => {
        api.online = s === 'SUBSCRIBED';
        api.status = api.online ? 'online' : 'reconnecting';
        say(api.status);
      });
      api.send = (event, payload) => { if (api.online) ch.send({ type: 'broadcast', event, payload }).catch(() => {}); };
    } catch (e) { console.error(e); say('offline'); }
    return api;
  },
  brand(id) { return (window.HD_BRANDS || []).find(b => b.id === id) || window.HD_BRANDS[0]; },
  eur(n) { return Math.round(n).toLocaleString('en-US') + ' €'; },
  esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  uid() { return Math.random().toString(36).slice(2, 10); }
};
