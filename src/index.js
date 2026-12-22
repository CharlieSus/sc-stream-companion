// SC Stream Companion: reads your own Star Citizen telemetry on this PC and serves
// OBS browser-source widgets on 127.0.0.1. Telemetry data is never sent to another machine.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const { TelemetryClient } = require('./telemetry');
const { Tracker } = require('./state');
const { PUBLIC: FIELD_CATALOG, cleanPanels, cleanContexts, CONTEXTS, DEFAULT_PANELS } = require('./fields');

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const MOCK = process.argv.includes('--mock');
const OPEN = process.argv.includes('--open');
const MOCK_PORT = 29420;
const ROOT = path.join(__dirname, '..');
// Mock mode keeps its own settings file, so trying things out never touches the real setup.
const CONFIG_PATH = process.env.SC_COMPANION_CONFIG || path.join(ROOT, MOCK ? 'config.mock.json' : 'config.json');
const SESSION_PATH = path.join(ROOT, 'session.json');
const WEB = path.join(ROOT, 'web');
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
  layout: { width: 1920, height: 1080, items: {} },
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
function cleanLayout(l = {}) {
  const width = num(l.width, 640, 7680, 1920), height = num(l.height, 360, 4320, 1080);
  const items = {};
  for (const [key, it] of Object.entries(l.items || {}).slice(0, 40)) {
    if (!/^panel:[a-z0-9_-]{1,24}$/.test(key) && !FIXED_WIDGETS.includes(key)) continue;
    items[key] = { on: !!(it && it.on), x: num(it && it.x, 0, width, 40), y: num(it && it.y, 0, height, 40) };
  }
  return { width, height, items };
}
const cleanFixed = (f = {}) => Object.fromEntries(FIXED_WIDGETS.map((w) => [w, cleanContexts(f[w])]));

function loadConfig() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch { /* first run */ }
  return {
    ...DEFAULTS, ...saved,
    game: { ...DEFAULTS.game, ...saved.game },
    show: Object.fromEntries(Object.keys(DEFAULTS.show).map((k) => [k, typeof (saved.show || {})[k] === 'boolean' ? saved.show[k] : DEFAULTS.show[k]])),
    style: cleanStyle(saved.style),
    panels: cleanPanels(saved.panels || DEFAULT_PANELS),
    layout: cleanLayout(saved.layout),
    fixedShowIn: cleanFixed(saved.fixedShowIn),
  };
}
const cfg = loadConfig();
const PORT = Number(arg('--port')) || cfg.port;
const saveConfig = () => fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
// The passphrase never leaves this process: the setup page only learns whether one is set.
const publicConfig = () => ({ ...cfg, game: { addr: cfg.game.addr, hasPassphrase: !!cfg.game.passphrase }, contexts: CONTEXTS, mock: MOCK });
const configMsg = () => ({ type: 'config', accent: cfg.accent, style: cfg.style, panels: cfg.panels, layout: cfg.layout, fixedShowIn: cfg.fixedShowIn, catalog: FIELD_CATALOG });

const telemetry = new TelemetryClient();
const tracker = new Tracker();
let lastFrame = null;
let lastSent = 0;

// "This stream" stats survive a restart of the app: they are kept in session.json and picked up
// again if the app comes back within 30 minutes. After that a new stream starts from zero.
let savedSession = '';
function saveSession(force) {
  if (MOCK) return;
  const snap = JSON.stringify(tracker.snapshot());
  if (!force && snap === savedSession) return;
  savedSession = snap;
  try { fs.writeFileSync(SESSION_PATH, JSON.stringify({ savedAt: Date.now(), ...tracker.snapshot() })); } catch { /* not fatal */ }
}
if (!MOCK) {
  try {
    const s = JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
    if (Date.now() - s.savedAt < 30 * 60e3) { tracker.restore(s); console.log('[stats] continuing this stream\'s stats'); }
  } catch { /* no earlier session */ }
}

// Only pages served by this app may read telemetry. Without this check, any website open in a
// browser on this PC could connect to the local port and read it.
const allowedHosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const hostOk = (req) => allowedHosts.includes(req.headers.host);
const originOk = (req) => allowedHosts.some((h) => req.headers.origin === `http://${h}`);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const server = http.createServer((req, res) => {
  if (!hostOk(req)) return res.writeHead(403).end('forbidden');
  const url = new URL(req.url, 'http://x');
  const json = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));

  if (url.pathname === '/api/config' && req.method === 'GET') return json(200, publicConfig());
  if (url.pathname === '/api/fields' && req.method === 'GET') return json(200, FIELD_CATALOG);
  if (url.pathname === '/api/state' && req.method === 'GET') return json(200, current().state);
  // Everything a widget needs for its first draw, so it does not wait for the live connection.
  if (url.pathname === '/api/overlay' && req.method === 'GET') return json(200, { config: configMsg(), state: current().state });
  if (req.method === 'POST') {
    if (!originOk(req)) return json(403, { error: 'forbidden' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      try {
        if (url.pathname === '/api/config') return json(200, applyConfig(JSON.parse(body || '{}')));
        if (url.pathname === '/api/session/reset') { tracker.resetSession(); saveSession(true); push(true); return json(200, { ok: true }); }
        if (url.pathname === '/api/restart') { json(200, { ok: true }); return void setTimeout(restart, 200); }
        if (url.pathname === '/api/quit') { json(200, { ok: true }); saveSession(true); console.log('Stopped from the setup page.'); return void setTimeout(() => process.exit(0), 200); }
        json(404, { error: 'not found' });
      } catch (e) { json(400, { error: String(e.message) }); }
    });
    return;
  }

  const name = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
  const file = path.join(WEB, name);
  if (!TYPES[path.extname(file)] || !fs.existsSync(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] + '; charset=utf-8', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

function applyConfig(patch) {
  const before = JSON.stringify(cfg.game);
  if (patch.show) for (const k of Object.keys(DEFAULTS.show)) if (typeof patch.show[k] === 'boolean') cfg.show[k] = patch.show[k];
  if (Number.isFinite(patch.locationDelaySec)) cfg.locationDelaySec = Math.min(3600, Math.max(0, patch.locationDelaySec));
  if (typeof patch.accent === 'string' && /^#[0-9a-f]{6}$/i.test(patch.accent)) cfg.accent = patch.accent;
  if (patch.style) cfg.style = cleanStyle({ ...cfg.style, ...patch.style });
  if (Array.isArray(patch.panels)) cfg.panels = cleanPanels(patch.panels);
  if (patch.layout) cfg.layout = cleanLayout(patch.layout);
  if (patch.fixedShowIn) cfg.fixedShowIn = cleanFixed({ ...cfg.fixedShowIn, ...patch.fixedShowIn });
  // A deleted widget leaves the stream layout too.
  for (const key of Object.keys(cfg.layout.items)) if (key.startsWith('panel:') && !cfg.panels.some((p) => 'panel:' + p.id === key)) delete cfg.layout.items[key];
  if (patch.game) {
    if (typeof patch.game.addr === 'string' && /^[\w.-]+:\d+$/.test(patch.game.addr)) cfg.game.addr = patch.game.addr;
    if (typeof patch.game.passphrase === 'string' && patch.game.passphrase) cfg.game.passphrase = patch.game.passphrase.trim();
  }
  saveConfig();
  if (!MOCK && JSON.stringify(cfg.game) !== before) telemetry.start(cfg.game.addr, cfg.game.passphrase);
  broadcast(configMsg());
  push(true);
  return publicConfig();
}

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  if (!hostOk(req) || !originOk(req)) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.send(JSON.stringify(configMsg()));
    ws.send(JSON.stringify({ type: 'state', state: current().state }));
  });
});
function broadcast(msg) {
  const text = JSON.stringify(msg);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(text);
}

let pendingEvents = 0;
function current() {
  const r = tracker.reduce(lastFrame, telemetry.status, cfg);
  pendingEvents += r.events.length;
  return r;
}
// The game sends 20 frames a second; overlays get 10, and straight away when you are downed, die or respawn.
function push(force) {
  const { state } = current();
  const now = Date.now();
  const hadEvents = pendingEvents > 0;
  pendingEvents = 0;
  if (force || hadEvents || now - lastSent >= 90) {
    lastSent = now;
    broadcast({ type: 'state', state });
  }
}

telemetry.on('frame', (f) => { lastFrame = f; push(false); });
telemetry.on('status', (s) => { if (s !== 'connected') lastFrame = null; console.log(`[game] ${s}`); push(true); });
const timers = [setInterval(() => push(false), 1000), // keeps the location delay, stream clock and offline state moving without frames
  setInterval(() => saveSession(false), 10000)];

// Restart from the setup page: this copy lets go of everything (port, game link, timers), then starts a fresh
// copy in the same window and only waits for it. Closing the window, or "Stop the app", still ends both.
let mockServer = null, restarting = false;
function restart() {
  if (restarting) return;
  restarting = true;
  console.log('Restarting from the setup page.');
  saveSession(true);
  timers.forEach(clearInterval);
  telemetry.stop();
  if (mockServer) mockServer.forceShutdown();
  for (const ws of wss.clients) ws.terminate();
  server.close(() => {
    const args = process.argv.slice(1).filter((a) => a !== '--open');   // the page is already open
    const child = require('child_process').spawn(process.execPath, args, { stdio: 'inherit' });
    child.on('exit', (code) => process.exit(code || 0));
    child.on('error', (err) => { console.error('Could not restart: ' + err.message); process.exit(1); });
  });
  server.closeAllConnections();
}

(async () => {
  if (MOCK) {
    let mockGame;
    try { mockGame = require('./mock-game'); } catch { console.error('Demo mode is not part of this download.'); process.exit(1); }
    mockServer = await mockGame.startMockGame(MOCK_PORT, 'mock');
    console.log(`[mock] fake game on 127.0.0.1:${MOCK_PORT}`);
    telemetry.start(`127.0.0.1:${MOCK_PORT}`, 'mock');
  } else {
    telemetry.start(cfg.game.addr, process.env.SC_TELEMETRY_PASSPHRASE || cfg.game.passphrase);
  }
  const url = `http://127.0.0.1:${PORT}/`;
  const openBrowser = () => require('child_process').exec(`start "" "${url}"`);
  server.on('error', (err) => {
    if (err.code !== 'EADDRINUSE') throw err;
    // Already running (or the port is taken): show the page that is there and leave.
    console.log(`Port ${PORT} is already in use. If the companion is already running, its page is opening now.`);
    if (OPEN) openBrowser();
    setTimeout(() => process.exit(0), 500);
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`SC Stream Companion is running. Setup page: ${url}`);
    console.log('To stop it, click "Stop the app" on the setup page or close this window.');
    if (OPEN) openBrowser();
  });
})();
