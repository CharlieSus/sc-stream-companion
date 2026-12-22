// One page, one widget:
//   overlay.html?w=panel&id=<widget id>   a widget built on the setup page (also ?w=vitals and ?w=ship)
//   overlay.html?w=quantum | contract | session | location
// Add &edit=1 (built widgets) or &sample=1 (ready-made) to see a widget with every part showing.
// Add &from=right | top | bottom to make a widget slide in from that side instead of the left.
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
const PLACEHOLDER = { bar: { r: 0, t: '--', lv: '' }, value: { t: '--', lv: '' }, tile: { t: '--', lv: '' }, dial: { r: 0, t: '--', lv: '' }, ecg: { n: 0, t: '--' },
  faces: { faces: [0, 0, 0, 0].map(() => ({ r: 0, lv: '' })) }, ann: { ann: {} }, annlit: { ann: {} }, lamps: { s: [] },
  weapons: { list: [1, 2, 3, 4].map((i) => ({ n: 'Weapon ' + i, p: false, r: false, in: true })) } };
let mainAccent = '#35c8ff';
// The look extras chosen on the setup page (damage ghost, critical pulse, detailed shields, live trace). All off by default.
let look = {};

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

// Which side a widget slides in from. The full-screen page sets it from where the widget sits.
window.setEdge = (edge) => { document.documentElement.dataset.from = ['right', 'top', 'bottom'].includes(edge) ? edge : 'left'; };
window.setEdge(params.get('from'));

// --- heartbeat trace ---
// traceLv is only set when the "trace follows health" extra is on: the trace then takes that warning color.
let bpm = 0, phase = 0, trace = [], traceFilled = false, traceLv = '', lastTick = performance.now();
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
    const color = getComputedStyle(document.documentElement).getPropertyValue(traceLv ? '--' + traceLv : '--accent');
    c.strokeStyle = color;
    c.shadowColor = color;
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
const annState = (st) => (st.startsWith('major') ? 'major' : st.startsWith('minor') ? 'minor' : '') + (st.endsWith('flashing') ? ' flash' : '');
// Replaces an element's contents only when they differ, so a flashing lamp keeps its rhythm between updates.
const setHtml = (el, html) => { if (el._h !== html) { el.innerHTML = html; el._h = html; } };

// A dial gauge: a segmented arc with the number in the middle. Our own drawing.
const DIAL_ARC = 'M17.1 69 A38 38 0 1 1 82.9 69';
const dial = (id, f) => `<div class="dial" data-f="${id}" data-k="dial" hidden><svg viewBox="0 0 100 78" width="108" height="84">
  <mask id="seg-${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="80"><path d="${DIAL_ARC}" fill="none" stroke="#fff" stroke-width="10" stroke-dasharray="2.3 0.9" pathLength="100"/></mask>
  <g mask="url(#seg-${id})"><path class="dtrack" d="${DIAL_ARC}"/><path class="dval" d="${DIAL_ARC}" pathLength="100" stroke-dasharray="0 100"/></g>
  <text class="dnum" x="50" y="55" text-anchor="middle"></text><text class="dunit" x="50" y="67" text-anchor="middle"></text></svg><small>${esc(f.label)}</small></div>`;

// One item of a strip: label, then a short bar or a value. Values keep a set width, so the strip does not change length.
// The weapon rack and the lamp grids are too tall for a strip and are left out of it.
function stripSeg(id, f) {
  const at = `data-f="${id}" hidden`;
  if (f.kind === 'bar') return `<span class="seg" ${at} data-k="bar"><span class="lbl">${esc(f.label)}</span><span class="bar"><u></u><i></i></span><span class="val"></span></span>`;
  if (f.kind === 'value') return `<span class="seg" ${at} data-k="value"><span class="lbl">${esc(f.label)}</span><span class="val" style="width:${Math.min(tileWidth(id, f), 16)}ch"></span></span>`;
  if (f.kind === 'ecg') return `<span class="seg hrseg" ${at} data-k="ecg"><canvas id="ecg"></canvas><span class="val"></span></span>`;
  if (f.kind === 'faces') return `<span class="seg" ${at} data-k="faces"><span class="lbl">${esc(f.label)}</span><span class="faces"></span></span>`;
  if (f.kind === 'ann') return `<span class="seg lit" ${at} data-k="annlit"></span>`;
  return '';
}

function buildPanel(def) {
  const strip = def.layout === 'strip', dials = def.layout === 'dials';
  // Dials is the big-number layout with a gauge for everything that has a scale.
  const tiles = def.layout === 'tiles' || dials;
  // 'side' is rows with the warning lights in a column on the right, which makes the widget shorter.
  const side = def.layout === 'side';
  // Rows keep every item in the order chosen. Tiles put the wide items (trace, lights) underneath.
  let main = '', under = '', aside = '', left = '', gauges = '';   // left: the shield diagram, beside the rows so the widget stays short
  for (const id of def.items) {
    const f = catalog[id];
    if (!f) continue;
    if (strip) { main += stripSeg(id, f); continue; }
    const at = `data-f="${id}" data-k="${f.kind}" hidden`;
    let wide = null, html;
    if (f.kind === 'ecg') wide = `<div class="hr" ${at}><canvas id="ecg"></canvas><span class="val"></span></div>`;
    else if (f.kind === 'faces' && !tiles) wide = `<div class="shieldmap" ${at}></div>`;
    else if (f.kind === 'faces') wide = `<div class="row" ${at}><span class="lbl">${tiles ? esc(f.label) : ''}</span><span class="faces"></span><span></span></div>`;
    else if (f.kind === 'ann') wide = `<div class="ann" ${at}></div>`;
    else if (f.kind === 'lamps') wide = `<div class="lamps" ${at}>${(f.lamps || []).map((l) => `<span class="lamp">${esc(l)}</span>`).join('')}</div>`;
    else if (f.kind === 'weapons') wide = `<div class="rack" ${at}></div>`;
    else if (dials && (f.kind === 'bar' || f.dial)) { gauges += dial(id, f); continue; }
    else if (tiles) html = `<div data-f="${id}" data-k="tile" hidden><span style="width:${tileWidth(id, f)}ch"></span><small>${esc(f.label)}</small></div>`;
    else if (f.kind === 'bar') html = `<div class="row" ${at}><span class="lbl">${esc(f.label)}</span><span class="bar"><u></u><i></i></span><span class="val"></span></div>`;
    else html = `<div class="row vrow" ${at}><span class="lbl">${esc(f.label)}</span><span class="val"></span></div>`;
    if (f.kind === 'faces' && !tiles) left += wide;
    else if (f.kind === 'ann' && side) aside += wide.replace('class="ann"', 'class="ann side"');
    else if (wide && tiles) under += wide; else main += wide || html;
  }
  root.style.zoom = def.scale || 1;
  const cls = `card idle${def.big ? ' lg' : ''}`;
  if (strip) {
    // A title that follows the ship name keeps a set width too.
    root.innerHTML = `<div class="${cls} strip"><b class="sname${def.titleField ? ' follows' : ''}" id="ptitle"></b>${main}</div>`;
    return;
  }
  const split = !tiles && (left || (side && aside));
  const stats = dials ? (gauges ? `<div class="dials">${gauges}</div>` : '') + (main ? `<div class="stats">${main}</div>` : '') : `<div class="stats">${main}</div>`;
  const body = tiles ? stats : split
    ? `<div class="split">${left ? `<div class="mapcol">${left}</div>` : ''}<div class="col">${main}</div>${side && aside ? `<div class="lights">${aside}</div>` : ''}</div>` : main;
  root.innerHTML = `<div class="${cls}${tiles || split ? '' : ' fixedw'}"><div class="title"><b id="ptitle"></b></div>${body}${under}</div>`;
}

// Damage ghost: when a bar drops, a pale copy holds where it was for a moment, then drains to the new value.
function ghost(u, r) {
  const now = performance.now();
  if (u._r === undefined) u._r = r;
  if (r < u._r - 0.002) {
    // Start from where the bar was, unless the ghost from the last hit is still draining.
    if (now - (u._drop || 0) > 1300) { u.style.transition = 'none'; u.style.width = u._r * 100 + '%'; void u.offsetWidth; }
    u._drop = now;
    u.style.transition = 'width 0.7s ease-in 0.5s';
    u.style.width = r * 100 + '%';
  }
  u._r = r;
}

const RACK_ROWS = 4;
const GHOSTED = ['health', 'hull', 'shields'];
const UPDATE = {
  bar(el, d) {
    const i = el.querySelector('i'), v = el.querySelector('.val'), u = el.querySelector('u');
    i.style.width = d.r * 100 + '%';
    i.className = lv(d.lv);
    v.textContent = d.t;
    v.className = 'val ' + lv(d.lv);
    // Only where a drop means damage: not fuel burning off, and not shields lowered for navigation mode.
    if (u && look.ghost && GHOSTED.includes(el.dataset.f)) {
      if (d.nav) { u.style.transition = 'none'; u.style.width = d.r * 100 + '%'; u._r = d.r; } else ghost(u, d.r);
    }
  },
  value(el, d) { const v = el.querySelector('.val'); v.textContent = d.t; v.className = 'val ' + lv(d.lv); },
  tile(el, d) { const v = el.querySelector('span'); v.textContent = d.t; v.className = lv(d.lv); },
  dial(el, d) {
    // "125 m/s" goes in as 125 with M/S under it.
    const m = /^([+−-]?[\d.,]+)\s*(.*)$/.exec(d.t) || [0, d.t, ''];
    el.className = 'dial ' + lv(d.lv);
    el.querySelector('.dval').setAttribute('stroke-dasharray', `${(Math.max(0, Math.min(1, d.d ?? d.r ?? 0)) * 100).toFixed(1)} 100`);
    el.querySelector('.dnum').textContent = m[1];
    el.querySelector('.dunit').textContent = m[2].toUpperCase();
  },
  ecg(el, d) {
    // With the "trace follows health" extra: health color, and a flat line marked DOWN while downed.
    const live = !!look.liveTrace, flat = live && d.down, v = el.querySelector('.val');
    bpm = flat ? 0 : d.n;
    traceLv = live ? d.hl || '' : '';
    v.innerHTML = flat ? 'DOWN' : `${esc(d.t)}<small>BPM</small>`;
    v.className = 'val ' + (flat ? 'lv-crit' : lv(traceLv));
  },
  faces(el, d) {
    const map = el.classList.contains('shieldmap');
    if (map && look.shieldPlus && (d.faces.length === 4 || d.faces.length === 2)) return shieldPlus(el, d);
    el._plus = null;
    if (map && (d.faces.length === 4 || d.faces.length === 2)) { el.innerHTML = shieldMap(d.faces, d.nav); return; }
    if (map) el.innerHTML = '<span class="faces"></span>';
    el.querySelector('.faces').innerHTML = d.faces.map((f) => `<span class="bar"><i class="${lv(f.lv)}" style="width:${f.r * 100}%"></i></span>`).join('');
  },
  ann(el, d) { setHtml(el, ANN.map((k) => `<span class="${annState(d.ann[k] || '')}">${k.toUpperCase()}</span>`).join('')); },
  // In a strip only the lit warning lights are drawn: the three most serious, in a space kept free for them.
  annlit(el, d) {
    const lit = ANN.map((k) => [k, annState(d.ann[k] || '')]).filter(([, c]) => c);
    lit.sort((a, b) => b[1].startsWith('major') - a[1].startsWith('major'));
    setHtml(el, lit.slice(0, 3).map(([k, c]) => `<span class="lamp ${c}">${k.toUpperCase()}</span>`).join(''));
  },
  lamps(el, d) { [...el.children].forEach((lamp, i) => { lamp.className = 'lamp ' + (d.s[i] || ''); }); },
  weapons(el, d) {
    // A weapon outside the current preset has its name dimmed. RDY is outlined while a weapon has power but cannot fire.
    // Always RACK_ROWS rows, so the widget keeps one size on every ship: weapons of the same name share a row
    // ("×2"; a lamp is outlined while only some of them are lit), spare rows stay dim, and the last row counts any left over.
    const groups = [];
    for (const w of d.list) {
      const g = groups.find((x) => x.n === w.n);
      if (g) { g.count++; g.p += w.p ? 1 : 0; g.r += w.r ? 1 : 0; g.in = g.in || w.in; } else groups.push({ n: w.n, count: 1, p: w.p ? 1 : 0, r: w.r ? 1 : 0, in: w.in });
    }
    const shown = groups.length > RACK_ROWS ? groups.slice(0, RACK_ROWS - 1) : groups;
    const rows = shown.map((g) => `<div class="wrow${g.in ? '' : ' out'}"><span class="nm">${esc(g.n)}${g.count > 1 ? ' ×' + g.count : ''}</span><span class="lamp ${g.p === g.count ? 'on' : g.p ? 'en' : ''}">PWR</span><span class="lamp ${g.r === g.count ? 'on' : g.p ? 'en' : ''}">RDY</span></div>`);
    if (groups.length > RACK_ROWS) rows.push(`<div class="wrow out"><span class="nm">+${groups.slice(RACK_ROWS - 1).reduce((n, g) => n + g.count, 0)} more</span><span></span><span></span></div>`);
    while (rows.length < RACK_ROWS) rows.push('<div class="wrow empty"><span class="nm">&nbsp;</span><span class="lamp">PWR</span><span class="lamp">RDY</span></div>');
    setHtml(el, rows.join(''));
  },
};

// Shields drawn round a small ship outline, seen from above: front, back, left, right.
// Each arc fades as that side weakens and changes color at the warning levels. Our own drawing.
const SHIELD_ARCS = [
  ['M68 32 Q100 8 132 32', 100, 11, 'middle'], ['M68 88 Q100 112 132 88', 100, 117, 'middle'],
  ['M56 40 Q36 60 56 80', 38, 64, 'end'], ['M144 40 Q164 60 144 80', 162, 64, 'start'],
];
function shieldMap(faces, nav) {   // nav: shields lowered for navigation mode, so a side at 0 is not marked as lost
  const arcs = faces.map((f, i) => {
    const [path, tx, ty, anchor] = SHIELD_ARCS[i];
    const cls = f.lv ? 'lv-' + f.lv : '';
    return `<path class="track" d="${path}"/>` + (f.r > 0.005 ? `<path class="arc ${cls}" d="${path}" style="opacity:${(0.25 + 0.75 * f.r).toFixed(2)}"/>` : '') +
      `<text class="${f.r > 0.005 || nav ? cls : 'lv-crit'}" x="${tx}" y="${ty}" text-anchor="${anchor}">${Math.round(f.r * 100)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 200 120" width="200" height="120"><polygon class="hullshape" points="100,38 106,54 120,70 108,70 104,80 96,80 92,70 80,70 94,54"/>${arcs}</svg>`;
}

// The detailed shield diagram (a look extra): a little taller, so hull % fits in the middle. The outline takes the
// hull's warning color, a side flashes when it is hit, and ground vehicles get their own outline. Our own drawing.
const SHIELD_ARCS_PLUS = [
  ['M68 32 Q100 8 132 32', 100, 11, 'middle'], ['M68 106 Q100 130 132 106', 100, 139, 'middle'],
  ['M56 42 Q34 69 56 96', 36, 73, 'end'], ['M144 42 Q166 69 144 96', 164, 73, 'start'],
];
const OUTLINES = {
  ship: '<polygon class="hullshape" points="100,40 106,56 120,72 108,72 104,82 96,82 92,72 80,72 94,56"/>',
  ground: '<rect class="wheel" x="82" y="46" width="6" height="12" rx="1.5"/><rect class="wheel" x="112" y="46" width="6" height="12" rx="1.5"/><rect class="wheel" x="82" y="68" width="6" height="12" rx="1.5"/><rect class="wheel" x="112" y="68" width="6" height="12" rx="1.5"/>' +
    '<rect class="hullshape" x="88" y="42" width="24" height="42" rx="5"/><rect class="hullshape" x="92" y="47" width="16" height="10" rx="2"/>',
};
function shieldPlus(el, d) {
  const shape = OUTLINES[d.veh] ? d.veh : 'ship', key = d.faces.length + shape;
  if (el._plus !== key) {   // drawn once, then only updated, so a flash can play out
    el._plus = key;
    el._was = [];
    el._flashed = [];
    el.innerHTML = `<svg class="plus" viewBox="0 0 200 144" width="200" height="144">${OUTLINES[shape]}<text class="hullnum" x="100" y="100" text-anchor="middle"></text>` +
      SHIELD_ARCS_PLUS.slice(0, d.faces.length).map(([p, tx, ty, a]) => `<path class="track" d="${p}"/><path class="arc" d="${p}"/><path class="flash" d="${p}"/><text class="face" x="${tx}" y="${ty}" text-anchor="${a}"></text>`).join('') + '</svg>';
  }
  const hullLv = d.hull ? lv(d.hull.lv) : '', hull = el.querySelector('.hullnum'), now = performance.now();
  for (const s of el.querySelectorAll('.hullshape')) s.setAttribute('class', 'hullshape ' + hullLv);
  hull.textContent = d.hull ? Math.round(d.hull.r * 100) + '%' : '';
  hull.setAttribute('class', 'hullnum ' + hullLv);
  const arcs = el.querySelectorAll('.arc'), flashes = el.querySelectorAll('.flash'), nums = el.querySelectorAll('.face');
  // Moving shield power from one side to another lowers a side without a hit: the total stays the same, so no flash.
  const total = d.faces.reduce((n, f) => n + f.r, 0), lost = el._total !== undefined && total < el._total - 0.005;
  el._total = total;
  d.faces.forEach((f, i) => {
    const up = f.r > 0.005;
    arcs[i].setAttribute('class', 'arc ' + lv(f.lv));
    arcs[i].style.opacity = up ? (0.25 + 0.75 * f.r).toFixed(2) : 0;
    nums[i].textContent = Math.round(f.r * 100);
    nums[i].setAttribute('class', 'face ' + (up || d.nav ? lv(f.lv) : 'lv-crit'));
    // A side that just lost strength was hit: flash it (at most a couple of times a second under steady fire).
    if (!d.nav && lost && el._was[i] !== undefined && f.r < el._was[i] - 0.01 && now - (el._flashed[i] || 0) > 400) {
      el._flashed[i] = now;
      flashes[i].setAttribute('class', 'flash');
      flashes[i].getBoundingClientRect();
      flashes[i].setAttribute('class', 'flash go');
    }
    el._was[i] = f.r;
  });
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
  // Critical pulse (a look extra): the frame turns red and pulses while something in the widget is critical.
  // Of the ship values only hull and shields count: low fuel or a spent boost is not an emergency.
  // Nor are shields that are down because the ship is in navigation mode.
  const alarming = (id) => f[id] && f[id].lv === 'crit' && !f[id].nav && (!catalog[id] || catalog[id].group !== 'Ship' || id === 'hull' || id === 'shields');
  root.firstChild.classList.toggle('alarm', !!look.pulse && def.items.some(alarming));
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
    if (el.dataset.k === 'weapons' && !el.children.length) UPDATE.weapons(el, PLACEHOLDER.weapons);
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
  look = st;
  document.documentElement.classList.toggle('ghost', !!st.ghost);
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
