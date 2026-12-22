// Settings: the defaults, and the checks every saved or incoming setting goes through.
// Used by the app and by the browser demo, so both treat a setup the same way.
const { cleanPanels, cleanContexts, DEFAULT_PANELS } = require('./fields');

const FIXED_WIDGETS = ['quantum', 'contract', 'session', 'location'];
const FONTS = ['segoe', 'bahnschrift', 'mono', 'serif'];

const DEFAULTS = {
  port: 8177,
  game: { addr: '127.0.0.1:2942', passphrase: '' },
  // Off by default: anything that tells viewers where you are or where you are going.
  show: { vitals: true, ship: true, quantum: true, session: true, uec: true, contract: false, location: false },
  locationDelaySec: 120,
  accent: '#35c8ff',
  // The last five are extras, all off until chosen: damage ghost on bars, red pulse when critical, slide in from
  // the nearest screen edge, the detailed shield diagram, and a heartbeat trace that follows health.
  style: { opacity: 78, font: 'bahnschrift', corners: 'cut', ghost: false, pulse: false, edgeSlide: false, shieldPlus: false, liveTrace: false },
  panels: DEFAULT_PANELS,
  // One full-screen Browser source: which widgets are on it and where.
  layout: { name: 'Main', width: 1920, height: 1080, items: {} },
  // More sources, each with its own name and its own places for the widgets (for other OBS scenes). None until added.
  layouts: [],
  // When each ready-made widget is on screen. An empty list means always.
  fixedShowIn: { quantum: [], contract: [], session: [], location: [] },
};

const num = (v, lo, hi, dflt) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : dflt);
function cleanStyle(s = {}) {
  return {
    opacity: num(s.opacity, 0, 100, DEFAULTS.style.opacity),
    font: FONTS.includes(s.font) ? s.font : DEFAULTS.style.font,
    corners: ['cut', 'round', 'square'].includes(s.corners) ? s.corners : DEFAULTS.style.corners,
    ghost: s.ghost === true, pulse: s.pulse === true, edgeSlide: s.edgeSlide === true, shieldPlus: s.shieldPlus === true, liveTrace: s.liveTrace === true,
  };
}
function cleanLayout(l = {}, name = 'Main') {
  const width = num(l.width, 640, 7680, 1920), height = num(l.height, 360, 4320, 1080);
  const items = {};
  for (const [key, it] of Object.entries(l.items || {}).slice(0, 40)) {
    if (!/^panel:[a-z0-9_-]{1,24}$/.test(key) && !FIXED_WIDGETS.includes(key)) continue;
    items[key] = { on: !!(it && it.on), x: num(it && it.x, 0, width, 40), y: num(it && it.y, 0, height, 40) };
  }
  return { name: (typeof l.name === 'string' && l.name.trim().slice(0, 40)) || name, width, height, items };
}
function cleanLayouts(list) {
  const out = [];
  for (const l of Array.isArray(list) ? list.slice(0, 12) : []) {
    if (!l || typeof l.id !== 'string' || !/^[a-z0-9_-]{1,24}$/.test(l.id) || l.id === 'main' || out.some((o) => o.id === l.id)) continue;
    out.push({ id: l.id, ...cleanLayout(l, 'Source ' + (out.length + 2)) });
  }
  return out;
}
const cleanFixed = (f = {}) => Object.fromEntries(FIXED_WIDGETS.map((w) => [w, cleanContexts(f[w])]));

/** A whole, checked set of settings from whatever was saved (or nothing). */
function fromSaved(saved = {}) {
  return {
    ...DEFAULTS, ...saved,
    game: { ...DEFAULTS.game, ...saved.game },
    show: Object.fromEntries(Object.keys(DEFAULTS.show).map((k) => [k, typeof (saved.show || {})[k] === 'boolean' ? saved.show[k] : DEFAULTS.show[k]])),
    style: cleanStyle(saved.style),
    panels: cleanPanels(saved.panels || DEFAULT_PANELS),
    layout: cleanLayout(saved.layout),
    layouts: cleanLayouts(saved.layouts),
    fixedShowIn: cleanFixed(saved.fixedShowIn),
  };
}

/** Applies a change from the setup page to cfg. The game link is handled by the app itself. */
function applyPatch(cfg, patch) {
  if (patch.show) for (const k of Object.keys(DEFAULTS.show)) if (typeof patch.show[k] === 'boolean') cfg.show[k] = patch.show[k];
  if (Number.isFinite(patch.locationDelaySec)) cfg.locationDelaySec = Math.min(3600, Math.max(0, patch.locationDelaySec));
  if (typeof patch.accent === 'string' && /^#[0-9a-f]{6}$/i.test(patch.accent)) cfg.accent = patch.accent;
  if (patch.style) cfg.style = cleanStyle({ ...cfg.style, ...patch.style });
  if (Array.isArray(patch.panels)) cfg.panels = cleanPanels(patch.panels);
  if (patch.layout) cfg.layout = cleanLayout(patch.layout);
  if (Array.isArray(patch.layouts)) cfg.layouts = cleanLayouts(patch.layouts);
  if (patch.fixedShowIn) cfg.fixedShowIn = cleanFixed({ ...cfg.fixedShowIn, ...patch.fixedShowIn });
  // A deleted widget leaves every source too.
  for (const l of [cfg.layout, ...cfg.layouts]) for (const key of Object.keys(l.items)) if (key.startsWith('panel:') && !cfg.panels.some((p) => 'panel:' + p.id === key)) delete l.items[key];
}

module.exports = { DEFAULTS, fromSaved, applyPatch };
