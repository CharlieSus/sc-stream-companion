// Builds the browser demo in docs/demo (served by GitHub Pages): node tools/build-demo.js
// It runs the app in demo mode with the layout below, records one loop of what the widgets are sent,
// and copies the widget pages next to the recording. The demo page then replays it; nothing in it is live.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'demo');
const PORT = 8199;
const LOOP_MS = 70000; // the demo game loop in src/mock-game.js
const SHIP = ['pilot', 'gunner', 'crew', 'quantum', 'combat', 'mining', 'salvage', 'scanning'];

const panel = (id, title, layout, items, more = {}) => ({ id, title, layout, scale: 1, accent: '', showWhen: 'always', showIn: [], items, ...more });
const config = {
  port: PORT,
  show: { vitals: true, ship: true, quantum: true, session: true, uec: true, contract: true, location: false },
  accent: '#35c8ff',
  style: { opacity: 78, font: 'bahnschrift', corners: 'cut', ghost: true, pulse: true, edgeSlide: true, shieldPlus: true, liveTrace: true },
  panels: [
    panel('vitals', 'Vitals', 'rows', ['health', 'oxygen', 'temp', 'intox', 'heart_trace']),
    panel('ship', 'Ship', 'side', ['hull', 'shields', 'shield_faces', 'h2', 'qfuel', 'speed', 'g', 'warn_lights'], { titleField: 'ship_name', showIn: SHIP }),
    panel('dials', 'Flight', 'dials', ['speed', 'g', 'hull'], { showIn: SHIP }),
    panel('weapons', 'Weapons', 'rows', ['weapon_rack', 'power', 'assists'], { titleField: 'weapon_preset', showIn: SHIP }),
    panel('strip', 'Ship', 'strip', ['hull', 'shields', 'h2', 'qfuel', 'speed', 'g'], { titleField: 'ship_name', showIn: SHIP }),
  ],
  layout: { width: 1920, height: 1080, items: {
    'panel:vitals': { on: true, x: 20, y: 20 },
    'panel:ship': { on: true, x: 1256, y: 20 },
    'panel:dials': { on: true, x: 760, y: 16 },
    'panel:weapons': { on: true, x: 1540, y: 250 },
    'panel:strip': { on: true, x: 400, y: 1004 },
    quantum: { on: true, x: 20, y: 250 },
    contract: { on: true, x: 20, y: 560 },
    session: { on: true, x: 20, y: 860 },
  } },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const cfgPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sc-demo-')), 'config.json');
  fs.writeFileSync(cfgPath, JSON.stringify(config));
  const app = spawn(process.execPath, [path.join(ROOT, 'src', 'index.js'), '--mock', '--port', String(PORT)],
    { cwd: ROOT, env: { ...process.env, SC_COMPANION_CONFIG: cfgPath }, stdio: 'ignore' });
  try {
    await sleep(LOOP_MS + 3000); // let one whole loop pass first, so the stream stats are not all zero
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`, { origin: `http://127.0.0.1:${PORT}` });
    let cfgMsg = null, start = 0;
    const frames = [];
    ws.on('message', (data) => {
      const msg = JSON.parse(data);
      if (msg.type === 'config') cfgMsg = msg;
      if (msg.type !== 'state') return;
      if (!start) start = Date.now();
      frames.push({ at: Date.now() - start, state: msg.state });
    });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    console.log('Recording one loop (70 s)...');
    while (!start || Date.now() - start < LOOP_MS) await sleep(100);
    ws.close();
    const kept = frames.filter((f) => f.at < LOOP_MS);
    if (!cfgMsg || kept.length < 300) throw new Error('The recording is too short.');

    fs.mkdirSync(OUT, { recursive: true });
    const data = { length: LOOP_MS, recordedAt: start, config: cfgMsg, frames: kept };
    fs.writeFileSync(path.join(OUT, 'demo-data.js'), '// Made by tools/build-demo.js: one loop of made-up game data.\nwindow.DEMO = ' + JSON.stringify(data) + ';\n');
    // The widget pages are the app's own, with the replay script put in front of them.
    for (const f of ['overlay.css', 'overlay.js']) fs.copyFileSync(path.join(ROOT, 'web', f), path.join(OUT, f));
    for (const f of ['overlay.html', 'canvas.html']) {
      const html = fs.readFileSync(path.join(ROOT, 'web', f), 'utf8');
      const at = html.lastIndexOf('<script');
      fs.writeFileSync(path.join(OUT, f), html.slice(0, at) + '<script src="replay.js"></script>\n' + html.slice(at));
    }
    console.log(`Wrote ${kept.length} frames to docs/demo.`);
  } finally {
    app.kill();
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
