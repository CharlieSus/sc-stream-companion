// The demo's stand-in for the app. It runs in the demo page itself: the settings, the made-up game and the
// same code the app uses to turn game data into widget values. Nothing is sent anywhere; the setup is kept
// in this browser only.
(function () {
  const { fields, state, config, sim } = window.SCAPP;
  const KEY = 'sc-stream-companion-demo-setup';
  const SHIP = ['pilot', 'gunner', 'crew', 'quantum', 'combat', 'mining', 'salvage', 'scanning'];
  const panel = (id, title, layout, items, more = {}) => ({ id, title, layout, scale: 1, accent: '', showWhen: 'always', showIn: [], items, ...more });
  // What a first-time visitor starts with: a full stream layout, with the optional looks switched on.
  const STARTER = {
    show: { vitals: true, ship: true, quantum: true, session: true, uec: true, contract: true, location: false },
    style: { opacity: 78, font: 'bahnschrift', corners: 'cut', ghost: true, pulse: true, edgeSlide: true, shieldPlus: true, liveTrace: true },
    panels: [
      panel('vitals', 'Vitals', 'rows', ['health', 'oxygen', 'temp', 'intox', 'heart_trace']),
      panel('ship', 'Ship', 'side', ['hull', 'shields', 'shield_faces', 'h2', 'qfuel', 'speed', 'g', 'warn_lights'], { titleField: 'ship_name', showIn: SHIP }),
      panel('dials', 'Flight', 'dials', ['speed', 'g', 'hull'], { showIn: SHIP }),
      panel('weapons', 'Weapons', 'rows', ['weapon_rack', 'power', 'assists'], { titleField: 'weapon_preset', showIn: SHIP }),
      panel('work', 'Now', 'tiles', ['operator_mode', 'speed', 'hull'], { showIn: ['mining', 'salvage', 'scanning'] }),
      panel('strip', 'Ship', 'strip', ['hull', 'shields', 'h2', 'qfuel', 'speed', 'g'], { titleField: 'ship_name', showIn: SHIP }),
    ],
    layout: { width: 1920, height: 1080, items: {
      'panel:vitals': { on: true, x: 20, y: 20 }, 'panel:ship': { on: true, x: 1256, y: 20 }, 'panel:dials': { on: true, x: 760, y: 16 },
      'panel:weapons': { on: true, x: 1540, y: 250 }, 'panel:work': { on: true, x: 760, y: 200 }, 'panel:strip': { on: true, x: 400, y: 1004 },
      quantum: { on: true, x: 20, y: 250 }, contract: { on: true, x: 20, y: 560 }, session: { on: true, x: 20, y: 860 },
    } },
  };

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* nothing saved, or storage is off */ }
  // Widgets added to the first layout since a visitor's setup was saved are given to them too, so the buttons
  // that go with those widgets do something. STARTER_VERSION goes up whenever ADDED gets a new entry.
  const STARTER_VERSION = 2, ADDED = { 2: ['work'] };
  if (saved && Array.isArray(saved.panels)) {
    for (let v = (saved.starter || 1) + 1; v <= STARTER_VERSION; v++) {
      for (const id of ADDED[v] || []) {
        if (saved.panels.some((p) => p.id === id)) continue;
        saved.panels.push(STARTER.panels.find((p) => p.id === id));
        if (saved.layout && saved.layout.items) saved.layout.items['panel:' + id] = STARTER.layout.items['panel:' + id];
      }
    }
  }
  const cfg = config.fromSaved(saved && Array.isArray(saved.panels) ? saved : STARTER);
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...cfg, game: undefined, port: undefined, starter: STARTER_VERSION })); } catch { /* storage is off: the setup lasts until the page closes */ } };

  const tracker = new state.Tracker();
  const game = sim.createSim();
  let last = tracker.reduce(game.frame(), 'connected', cfg).state;

  const publicConfig = () => ({ ...cfg, game: { addr: '', hasPassphrase: false }, contexts: fields.CONTEXTS, mock: true });
  const configMsg = () => ({ type: 'config', accent: cfg.accent, style: cfg.style, panels: cfg.panels, layout: cfg.layout, layouts: cfg.layouts, fixedShowIn: cfg.fixedShowIn, catalog: fields.PUBLIC });

  // Every widget page asks to be told about changes. A page that has been closed is dropped.
  let subs = [];
  function send(msg) {
    const text = JSON.stringify(msg);
    subs = subs.filter((s) => { try { if (s.win.closed) return false; s.fn(text); return true; } catch { return false; } });
  }
  function tick() {
    last = tracker.reduce(game.frame(), 'connected', cfg).state;
    send({ type: 'state', state: last });
  }
  setInterval(tick, 100);

  const listeners = [];
  const copy = (o) => JSON.parse(JSON.stringify(o));
  window.SCDEMO = {
    actions: sim.ACTIONS,
    can: game.can, lit: game.lit,
    act(id) { if (!game.can(id)) return; game.act(id); tick(); listeners.forEach((fn) => fn(id)); },
    onAction(fn) { listeners.push(fn); },
    layout: () => cfg.layout,
    state: () => last,
    subscribe(win, fn) {
      subs.push({ win, fn });
      fn(JSON.stringify(configMsg()));
      fn(JSON.stringify({ type: 'state', state: last }));
    },
    // The same requests the setup page and the widgets make to the app.
    request(path, body) {
      if (path === 'api/fields') return copy(fields.PUBLIC);
      if (path === 'api/state') return copy(last);
      if (path === 'api/overlay') return copy({ config: configMsg(), state: last });
      if (path === 'api/config' && body) { config.applyPatch(cfg, body); keep(); send(configMsg()); tick(); }
      if (path === 'api/config') return copy(publicConfig());
      if (path === 'api/session/reset') { tracker.resetSession(); tick(); }
      return { ok: true };
    },
    startOver() { try { localStorage.removeItem(KEY); } catch { /* storage is off */ } location.reload(); },
  };
})();
