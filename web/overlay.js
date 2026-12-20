// One page, one widget:
//   overlay.html?w=panel&id=<widget id>   a widget built on the setup page (also ?w=vitals and ?w=ship)
//   overlay.html?w=quantum | contract | session | location
// Add &edit=1 (built widgets) or &sample=1 (ready-made) to see a widget with every part showing.
const params = new URLSearchParams(location.search);
const widget = params.get('w') || 'vitals';
const panelId = widget === 'panel' ? params.get('id') : widget === 'vitals' || widget === 'ship' ? widget : null;
const root = document.getElementById('root');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (r) => (r == null ? '--' : Math.round(r * 100) + '%');
const lv = (l) => (l ? 'lv-' + l : '');
// edit=1 is used by the setup page: every row is shown, with a placeholder where the game has no value.
const EDIT = !!params.get('edit');
// stage=1 is used by the layout editor: the widget is drawn exactly as on stream (rows with nothing to show are
// left out), but it stays visible whatever its show-while rules say. With no game running it falls back to placeholders.
const STAGE = !!params.get('stage');
const PLACEHOLDER = { bar: { r: 0, t: '--', lv: '' }, value: { t: '--', lv: '' }, tile: { t: '--', lv: '' }, ecg: { n: 0, t: '--' }, faces: { faces: [0, 0, 0, 0].map(() => ({ r: 0, lv: '' })) }, ann: { ann: {} } };
let mainAccent = '#35c8ff';

function setAccent(hex) {
  const css = document.documentElement.style;
  const n = parseInt(hex.slice(1), 16);
  css.setProperty('--accent', hex);
  css.setProperty('--accent-rgb', `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`);
}
function bar(label, r, text, level) {
  const w = r == null ? 0 : Math.max(0, Math.min(1, r)) * 100;
  return `<div class="row"><span class="lbl">${label}</span><span class="bar"><i class="${level}" style="width:${w}%"></i></span><span class="val ${level}">${text}</span></div>`;
}
function clock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
function distance(m) {
  if (m < 1e3) return Math.round(m) + ' m';
  if (m < 1e6) return (m / 1e3).toFixed(1) + ' km';
  if (m < 1e9) return (m / 1e6).toFixed(2) + ' Mm';
  return (m / 1e9).toFixed(2) + ' Gm';
}

// --- heartbeat trace ---
let bpm = 0, phase = 0, trace = [], traceFilled = false, lastTick = performance.now();
function beat(p) { // one synthetic heartbeat, p in 0..1
  if (p < 0.08) return Math.sin((p / 0.08) * Math.PI) * 0.15;
  if (p > 0.16 && p < 0.2) return -0.2;
  if (p >= 0.2 && p < 0.26) return 1;
  if (p >= 0.26 && p < 0.3) return -0.35;
  if (p > 0.42 && p < 0.58) return Math.sin(((p - 0.42) / 0.16) * Math.PI) * 0.25;
  return 0;
}
function drawTrace() {
  const now = performance.now(), dt = (now - lastTick) / 1000;
  lastTick = now;
  phase = (phase + dt * (bpm / 60)) % 1;
  // Start with a full trace, so the widget does not draw in from empty after a refresh.
  // (Done the first time a heart rate arrives, which can be a moment after the page loads.)
  if (!traceFilled && bpm > 0) { traceFilled = true; trace = []; }
  if (!trace.length && bpm > 0) for (let i = 160; i > 0; i--) trace.push(beat((((phase - (i / 60) * (bpm / 60)) % 1) + 1) % 1));
  trace.push(bpm > 0 ? beat(phase) : 0);
  if (trace.length > 160) trace.shift();
  const cv = document.getElementById('ecg');
  if (cv && cv.clientWidth) {
    const c = cv.getContext('2d'), w = (cv.width = cv.clientWidth), h = (cv.height = cv.clientHeight);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent');
    c.strokeStyle = accent;
    c.shadowColor = accent;
    c.shadowBlur = 6;
    c.lineWidth = 1.6;
    c.beginPath();
    trace.forEach((v, i) => { const x = (i / 159) * w, y = h * 0.62 - v * h * 0.55; i ? c.lineTo(x, y) : c.moveTo(x, y); });
    c.stroke();
  }
  requestAnimationFrame(drawTrace);
}

// --- showing and hiding by what the player is doing ---
let panels = [], catalog = {}, fixedShowIn = {}, lastState = { status: 'offline' }, built = null;
const inContext = (rule, s) => !rule || !rule.length || rule.some((c) => (s.ctx || []).includes(c));

// --- widgets built on the setup page ---
const ANN = ['pwr', 'wpn', 'thr', 'shld', 'cool', 'qdrv', 'radr', 'prox', 'hit', 'misl'];

function buildPanel(def) {
  const tiles = def.layout === 'tiles';
  // 'side' is rows with the warning lights in a column on the right, which makes the widget shorter.
  const side = def.layout === 'side';
  // Rows keep every item in the order chosen. Tiles put the wide items (trace, lights) underneath.
  let main = '', under = '', aside = '', left = '';   // left: the shield diagram, beside the rows so the widget stays short
  for (const id of def.items) {
    const f = catalog[id];
    if (!f) continue;
    const at = `data-f="${id}" data-k="${f.kind}" hidden`;
    let wide = null, html;
    if (f.kind === 'ecg') wide = `<div class="hr" ${at}><canvas id="ecg"></canvas><span class="val"></span></div>`;
    else if (f.kind === 'faces' && !tiles) wide = `<div class="shieldmap" ${at}></div>`;
    else if (f.kind === 'faces') wide = `<div class="row" ${at}><span class="lbl">${tiles ? esc(f.label) : ''}</span><span class="faces"></span><span></span></div>`;
    else if (f.kind === 'ann') wide = `<div class="ann" ${at}></div>`;
    else if (tiles) html = `<div data-f="${id}" data-k="tile" hidden><span style="width:${tileWidth(id, f)}ch"></span><small>${esc(f.label)}</small></div>`;
    else if (f.kind === 'bar') html = `<div class="row" ${at}><span class="lbl">${esc(f.label)}</span><span class="bar"><i></i></span><span class="val"></span></div>`;
    else html = `<div class="row vrow" ${at}><span class="lbl">${esc(f.label)}</span><span class="val"></span></div>`;
    if (f.kind === 'faces' && !tiles) left += wide;
    else if (f.kind === 'ann' && side) aside += wide.replace('class="ann"', 'class="ann side"');
    else if (wide && tiles) under += wide; else main += wide || html;
  }
  root.style.zoom = def.scale || 1;
  const split = !tiles && (left || (side && aside));
  const body = tiles ? `<div class="stats">${main}</div>` : split
    ? `<div class="split">${left ? `<div class="mapcol">${left}</div>` : ''}<div class="col">${main}</div>${side && aside ? `<div class="lights">${aside}</div>` : ''}</div>` : main;
  root.innerHTML = `<div class="card idle${tiles || split ? '' : ' fixedw'}"><div class="title"><b id="ptitle"></b></div>${body}${under}</div>`;
}

const UPDATE = {
  bar(el, d) {
    const i = el.querySelector('i'), v = el.querySelector('.val');
    i.style.width = d.r * 100 + '%';
    i.className = lv(d.lv);
    v.textContent = d.t;
    v.className = 'val ' + lv(d.lv);
  },
  value(el, d) { const v = el.querySelector('.val'); v.textContent = d.t; v.className = 'val ' + lv(d.lv); },
  tile(el, d) { const v = el.querySelector('span'); v.textContent = d.t; v.className = lv(d.lv); },
  ecg(el, d) { bpm = d.n; el.querySelector('.val').innerHTML = `${esc(d.t)}<small>BPM</small>`; },
  faces(el, d) {
    const map = el.classList.contains('shieldmap');
    if (map && (d.faces.length === 4 || d.faces.length === 2)) { el.innerHTML = shieldMap(d.faces); return; }
    if (map) el.innerHTML = '<span class="faces"></span>';
    el.querySelector('.faces').innerHTML = d.faces.map((f) => `<span class="bar"><i class="${lv(f.lv)}" style="width:${f.r * 100}%"></i></span>`).join('');
  },
  ann(el, d) {
    el.innerHTML = ANN.map((k) => {
      const st = d.ann[k] || '';
      const cls = (st.startsWith('major') ? 'major' : st.startsWith('minor') ? 'minor' : '') + (st.endsWith('flashing') ? ' flash' : '');
      return `<span class="${cls}">${k.toUpperCase()}</span>`;
    }).join('');
  },
};

// Shields drawn round a small ship outline, seen from above: front, back, left, right.
// Each arc fades as that side weakens and changes colour at the warning levels. Our own drawing.
const SHIELD_ARCS = [
  ['M68 32 Q100 8 132 32', 100, 11, 'middle'], ['M68 88 Q100 112 132 88', 100, 117, 'middle'],
  ['M56 40 Q36 60 56 80', 38, 64, 'end'], ['M144 40 Q164 60 144 80', 162, 64, 'start'],
];
function shieldMap(faces) {
  const arcs = faces.map((f, i) => {
    const [path, tx, ty, anchor] = SHIELD_ARCS[i];
    const cls = f.lv ? 'lv-' + f.lv : '';
    return `<path class="track" d="${path}"/>` + (f.r > 0.005 ? `<path class="arc ${cls}" d="${path}" style="opacity:${(0.25 + 0.75 * f.r).toFixed(2)}"/>` : '') +
      `<text class="${f.r > 0.005 ? cls : 'lv-crit'}" x="${tx}" y="${ty}" text-anchor="${anchor}">${Math.round(f.r * 100)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 200 120" width="200" height="120"><polygon class="hullshape" points="100,38 106,54 120,70 108,70 104,80 96,80 92,70 80,70 94,54"/>${arcs}</svg>`;
}

// A big-number tile is always the same width, however long its value is right now, so a widget
// never changes size on stream (a long ship name is cut with "..." instead). Widths are in characters.
const TILE_CH = { ship_name: 34, location_full: 30, contract_title: 28, contract_objective: 30, location: 18, qt_dest: 18, weapon_preset: 14,
  uec_net: 10, intox: 11, speed: 8, altitude: 8, radar_alt: 8, vspeed: 8, ext_temp: 8, stream_time: 7, ping: 6, g: 6, g_max: 6,
  heading: 4, fps: 4, server_fps: 4, heart_rate: 4, deaths: 3, downs: 3, contracts: 3 };
const tileWidth = (id, f) => TILE_CH[id] || (f.kind === 'bar' ? 5 : 7);

function renderPanel(s) {
  const def = panels.find((p) => p.id === panelId);
  if (!def) { root.innerHTML = ''; built = null; return; }
  const sig = JSON.stringify(def);
  if (sig !== built) { buildPanel(def); built = sig; }
  const f = s.fields || {};
  let any = false;
  bpm = 0;
  for (const el of root.querySelectorAll('[data-f]')) {
    const d = f[el.dataset.f] || (EDIT || (STAGE && s.status !== 'live') ? PLACEHOLDER[el.dataset.k] : null);
    el.hidden = !d;
    if (!d) continue;
    any = true;
    UPDATE[el.dataset.k](el, d);
  }
  if (!EDIT && !STAGE) {
    // On screen only during the activities chosen for it (none chosen = always)...
    any = any && inContext(def.showIn, s);
    // ...and, if asked, only once something in it reaches a warning level.
    if (def.showWhen === 'warn') any = any && def.items.some((id) => f[id] && f[id].lv);
  }
  root.firstChild.classList.toggle('idle', !any);
  setAccent(def.accent || mainAccent);
  const t = def.titleField && f[def.titleField] ? f[def.titleField].t : def.title;
  document.getElementById('ptitle').textContent = t;
}

// The setup page and the full-screen page ask each widget how big it is with every row showing.
window.fullSize = () => {
  const c = root.querySelector('.card');
  if (!c) return null;
  const hid = [...c.querySelectorAll('[hidden]')], filled = [];
  for (const el of hid) {
    el.hidden = false;
    for (const v of el.querySelectorAll('.val, :scope > span')) if (!v.textContent && !v.children.length) { v.textContent = '0'; filled.push(v); }
    if (el.dataset.k === 'ann' && !el.children.length) UPDATE.ann(el, { ann: {} });
  }
  // CSS zoom is reported differently by browser versions, so measure a known 100px box alongside.
  const probe = document.createElement('div');
  probe.style.cssText = 'width:100px;height:0';
  root.appendChild(probe);
  const k = (Number(root.style.zoom) || 1) / (probe.getBoundingClientRect().width / 100);
  const r = root.getBoundingClientRect();
  probe.remove();
  for (const v of filled) v.textContent = '';
  for (const el of hid) el.hidden = true;
  return { w: Math.ceil(r.width * k) + 2, h: Math.ceil(r.height * k) + 2 };
};

// The layout editor asks where the visible panel sits inside its frame, so widgets can snap edge to edge.
window.cardBox = () => {
  const c = root.querySelector('.card');
  if (!c || c.classList.contains('idle')) return null;
  const probe = document.createElement('div');
  probe.style.cssText = 'width:100px;height:0';
  root.appendChild(probe);
  const k = (Number(root.style.zoom) || 1) / (probe.getBoundingClientRect().width / 100);
  probe.remove();
  const r = c.getBoundingClientRect();
  return { l: r.left * k, t: r.top * k, r: r.right * k, b: r.bottom * k };
};

// --- ready-made widgets: each returns its inner HTML, or null when it has nothing to show ---
const FIXED = {
  quantum(s) {
    const q = s.qt;
    if (!q) return null;
    const going = q.state === 'traveling';
    const head = going ? (q.dest ? `Traveling to ${esc(q.dest)}` : 'Quantum travel') : (q.dest ? `Aligning to ${esc(q.dest)}` : 'Spooling quantum drive');
    return `<div class="title"><b>Quantum</b><span>${going && q.dist != null ? distance(q.dist) : ''}</span></div><div class="big">${head}</div>` +
      (going ? (q.eta == null ? '' : `<div class="row vrow"><span class="lbl">ETA</span><span class="val">${clock(q.eta)}</span></div>`)
        : bar('Spool', q.spool, pct(q.spool), '') + bar('Calibrate', q.cal, pct(q.cal), ''));
  },
  contract(s) {
    const c = s.contract;
    if (!c) return null;
    const left = c.endsAt ? (c.endsAt - Date.now()) / 1000 : null;
    return `<div class="title"><b>Contract</b><span>${left == null ? '' : clock(left) + ' left'}</span></div><div class="big">${esc(c.title)}</div>` +
      (c.objective ? `<div class="note">${esc(c.objective)}</div>` : '') +
      (c.total ? bar('Progress', c.done / c.total, `${Math.min(c.done, c.total)}/${c.total}`, '') : '');
  },
  session(s) {
    const x = s.session;
    if (!x) return null;
    const uec = x.uecNet == null ? '' : `<div><span style="width:10ch">${x.uecNet >= 0 ? '+' : '−'}${Math.abs(x.uecNet).toLocaleString('en-US')}</span><small>aUEC this stream</small></div>`;
    return `<div class="title"><b>This stream</b><span>${clock((Date.now() - x.startedAt) / 1000)}</span></div>
      <div class="stats"><div><span style="width:3ch">${x.contracts}</span><small>Contracts</small></div><div><span style="width:3ch">${x.downs}</span><small>Downed</small></div><div><span style="width:3ch">${x.deaths}</span><small>Deaths</small></div>${uec}</div>`;
  },
  location(s) {
    const l = s.location;
    if (!l || !l.length) return null;
    return `<div class="title"><b>Location</b><span>${esc(l.slice(0, -1).slice(-2).join(' › '))}</span></div><div class="big">${esc(l[l.length - 1])}</div>`;
  },
};
// The card is kept between updates, so it can slide in and out instead of blinking.
let fixedCard = null;
function renderFixed(s) {
  if (!FIXED[widget]) return;
  if (!fixedCard || !fixedCard.isConnected) { root.innerHTML = `<div class="card idle${widget === 'session' ? '' : ' fixedw'}"></div>`; fixedCard = root.firstChild; }
  const html = FIXED[widget](s);
  const live = !!html && (!!SAMPLE || inContext(fixedShowIn[widget], s));
  if (html) fixedCard.innerHTML = html;
  fixedCard.classList.toggle('idle', !live);
}

// overlay.html?w=quantum&sample=1 draws made-up example values instead of live ones.
// The setup page uses it to show what each ready-made widget looks like.
const SAMPLE = params.get('sample') ? {
  status: 'live', fields: {}, ctx: [],
  qt: { state: 'traveling', spool: 1, cal: 1, dest: 'Crusader', eta: 94, dist: 2.14e10 },
  contract: { title: 'Priority Medical Delivery', giver: 'Covalex', objective: 'Deliver 1/2 crates to Orison', done: 1, total: 2, endsAt: Date.now() + 25 * 60e3 },
  location: ['Stanton', 'ArcCorp', 'Area18'],
  session: { startedAt: Date.now() - 83 * 60e3, deaths: 2, downs: 3, contracts: 5, uecNet: 84500 },
} : null;
const draw = () => (panelId ? renderPanel(lastState) : renderFixed(SAMPLE || lastState));

function applyConfig(msg) {
  const css = document.documentElement.style, st = msg.style || {};
  mainAccent = msg.accent;
  setAccent(msg.accent);
  css.setProperty('--pa', (st.opacity ?? 78) / 100);
  document.documentElement.dataset.corners = st.corners || 'cut';
  css.setProperty('--font', { segoe: '"Segoe UI", system-ui, sans-serif', bahnschrift: 'Bahnschrift, "Segoe UI", sans-serif', mono: 'Consolas, "Cascadia Mono", monospace', serif: 'Georgia, "Times New Roman", serif' }[st.font] || 'Bahnschrift, "Segoe UI", sans-serif');
  panels = msg.panels || [];
  fixedShowIn = msg.fixedShowIn || {};
  catalog = Object.fromEntries((msg.catalog || []).map((f) => [f.id, f]));
  draw();
}
function connect() {
  const ws = new WebSocket(`ws://${location.host}/`);
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.type === 'config') applyConfig(msg);
    if (msg.type === 'state') { lastState = msg.state; draw(); }
  };
  // The companion may start after OBS: keep trying, and hide stale values meanwhile.
  ws.onclose = () => { lastState = { status: 'offline' }; draw(); setTimeout(connect, 2000); };
}
setAccent(mainAccent);
// Draw once from a plain request, then keep up to date over the live connection.
fetch('/api/overlay').then((r) => r.json()).then((o) => { lastState = o.state; applyConfig(o.config); }).catch(() => {}).finally(connect);
if (panelId) requestAnimationFrame(drawTrace);
