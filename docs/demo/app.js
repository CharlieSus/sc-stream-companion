// Made by tools/build-demo.js from src/. Do not edit: change the files in src/ and build again.
(function () {
const made = {}, files = {};
function require(name) { const k = name.replace('./', ''); if (!made[k]) { const module = { exports: {} }; made[k] = module; files[k](module, module.exports, require); } return made[k].exports; }
files['fields'] = function (module, exports, require) {
// The catalog of fields a streamer can put in a widget.
// Each field reads the telemetry frame and returns null (nothing to show) or
//   { t: text, r?: 0..1 for a bar, lv?: '' | 'warn' | 'danger' | 'crit', ...extras }.
// A field marked `dial` also returns d: 0..1, its place on a dial gauge (bars use r for that).
// `gate` names the "what viewers see" switch that must be on for the field to be sent at all.
// Deliberately not in the catalog: aUEC balance, CrimeStat, player handle, shard.

const has = (obj, name) => obj && obj['_' + name] === name; // proto3 optional scalar presence
const ratio = (g) => (g ? (g.max > 0 ? g.current / g.max : g.current) : null);
const short = (e, prefix) => String(e || '').replace(prefix, '').replace(/_/g, ' ');
const clamp = (r) => Math.max(0, Math.min(1, r));
// Alert levels follow RSI's field catalog: health and blood oxygen warn at 50 / 25 / 10 %.
const low = (r, w = 0.5, d = 0.25, c = 0.1) => (r <= c ? 'crit' : r <= d ? 'danger' : r <= w ? 'warn' : '');
const bar = (r, lv) => (r == null || Number.isNaN(r) ? null : { r: clamp(r), t: Math.round(clamp(r) * 100) + '%', lv: lv === undefined ? low(r) : lv });
const val = (t, lv = '') => (t == null || t === '' ? null : { t: String(t), lv });
const num = (x, digits, unit) => (x == null ? null : val(x.toFixed(digits) + (unit ? ' ' + unit : '')));
const yesNo = (b, badWhen) => (b == null ? null : val(b ? 'YES' : 'NO', b === badWhen ? 'warn' : ''));
const navMode = (c) => !!c.veh && !!c.veh.master_mode && c.veh.master_mode.mode === 'VEHICLE_MASTER_MODE_NAVIGATION';
const UNSPEC = (s) => (s === 'UNSPECIFIED' || s === '' ? null : s);

function distance(m) {
  const a = Math.abs(m);
  if (a < 1e3) return Math.round(m) + ' m';
  if (a < 1e6) return (m / 1e3).toFixed(1) + ' km';
  if (a < 1e9) return (m / 1e6).toFixed(2) + ' Mm';
  return (m / 1e9).toFixed(2) + ' Gm';
}
function clock(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
function tempLevel(t) {
  return t <= 34 || t >= 40 ? 'crit' : t <= 35 || t >= 39 ? 'danger' : t <= 35.5 || t >= 38 ? 'warn' : '';
}
const INTOX = [null, ['MILD', 'warn'], ['INTOXICATED', 'danger'], ['OVERDOSED', 'crit']];
// Lamp grids: the labels are fixed here, and each frame only says which lamps are lit.
const POWER = [['powerplants', 'PLANT'], ['engines', 'ENGINE'], ['weapons', 'WEAPON'], ['coolers', 'COOLER'], ['life_support', 'LIFE'],
  ['gravity_generators', 'GRAVITY'], ['sensors', 'SENSOR'], ['shield_generators', 'SH GEN'], ['shield_emitters', 'SH EMIT']];
const ASSISTS = [['ifcs_coupled', 'COUPLED'], ['ifcs_cruise_mode', 'CRUISE'], ['ifcs_speed_limiter', 'LIMITER'], ['ifcs_g_safe', 'G-SAFE'], ['ifcs_esp', 'ESP'],
  ['ifcs_proximity_assist', 'PROX'], ['ifcs_gravity_compensation', 'GRAV CMP'], ['ifcs_stability', 'STABILITY'], ['ifcs_wind_compensation', 'WIND CMP']];
const cm = (c, type) => {
  const pods = ((c.wf && c.wf.countermeasures) || []).filter((p) => p.type === 'COUNTERMEASURE_TYPE_' + type);
  return pods.length ? val(pods.reduce((n, p) => n + p.amount, 0)) : null;
};

// c = { v: vitals, env, st: actor state, veh: vehicle state, ins: instruments, fs: flight state, fset: flight settings,
//       wf: weapons frame, dbg: debug info, session, loc: delayed location names, contract,
//       down: downed or dead, speedScale: top of the speed dial for this vehicle }
const FIELDS = [
  // ── Player ──
  { id: 'health', label: 'Health', group: 'Player', gate: 'vitals', kind: 'bar', get: (c) => c.v && bar(ratio(c.v.health)) },
  { id: 'oxygen', label: 'Blood O₂', group: 'Player', gate: 'vitals', kind: 'bar', get: (c) => c.v && bar(ratio(c.v.oxygen)) },
  { id: 'temp', label: 'Temp', group: 'Player', gate: 'vitals', kind: 'bar', get: (c) => {
    const t = c.v && c.v.body_temperature && c.v.body_temperature.current;
    return t ? { r: clamp((t - 30) / 12), t: t.toFixed(1) + '°', lv: tempLevel(t) } : null;
  } },
  { id: 'heart_rate', label: 'Heart rate', group: 'Player', gate: 'vitals', kind: 'value', dial: true, get: (c) => c.v && { ...val(Math.round(c.v.heart_rate) + ' BPM'), d: clamp((c.v.heart_rate - 40) / 140) } },
  { id: 'heart_trace', label: 'Heartbeat trace', group: 'Player', gate: 'vitals', kind: 'ecg', get: (c) => c.v && { t: String(Math.round(c.v.heart_rate)), n: c.v.heart_rate, hl: low(ratio(c.v.health) ?? 1), down: !!c.down } },
  { id: 'hunger', label: 'Hunger', group: 'Player', gate: 'vitals', kind: 'bar', get: (c) => c.v && bar(ratio(c.v.hunger), low(ratio(c.v.hunger) ?? 1, 0.25, 0.1, 0.05)) },
  { id: 'thirst', label: 'Thirst', group: 'Player', gate: 'vitals', kind: 'bar', get: (c) => c.v && bar(ratio(c.v.thirst), low(ratio(c.v.thirst) ?? 1, 0.25, 0.1, 0.05)) },
  { id: 'intox', label: 'Drugs', group: 'Player', gate: 'vitals', kind: 'value', note: 'shown only when intoxicated', get: (c) => { const x = c.v && INTOX[c.v.intoxication_level]; return x ? val(x[0], x[1]) : null; } },
  { id: 'gravity', label: 'Gravity', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.v && num(c.v.gravity, 2, 'G') },
  { id: 'pressure', label: 'Pressure', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.v && num(c.v.pressure * 1013.25, 0, 'hPa') },
  { id: 'ext_temp', label: 'Outside', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.env && num(c.env.external_temperature, 1, '°C') },
  { id: 'radiation', label: 'Radiation', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.env && val(c.env.ambient_radiation_rate.toFixed(2), c.env.ambient_radiation_rate > 0 ? 'warn' : '') },
  { id: 'breathable', label: 'Air safe', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.env && yesNo(c.env.breathable_atmosphere, false) },
  { id: 'locomotion', label: 'Moving', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.st && val(UNSPEC(short(c.st.locomotion, 'ACTOR_LOCOMOTION_STATE_'))) },
  { id: 'seat', label: 'Seat', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.st && val(c.st.seat_name) },
  { id: 'crew_role', label: 'Role', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.st && val(UNSPEC(short(c.st.crew_role, 'ACTOR_CREW_ROLE_'))) },
  { id: 'operator_mode', label: 'Mode', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => (c.st && has(c.st, 'operator_mode') ? val(UNSPEC(short(c.st.operator_mode, 'ACTOR_OPERATOR_MODE_'))) : null) },

  // ── Ship (only while you control a vehicle) ──
  { id: 'ship_name', label: 'Ship', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => c.veh && val(c.veh.name || c.veh.class_name) },
  { id: 'hull', label: 'Hull', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => (c.veh && has(c.veh, 'health') ? bar(c.veh.health) : null) },
  { id: 'shields', label: 'Shields', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => {
    if (!c.veh || !c.veh.shields) return null;
    // In navigation mode the shields are down on purpose: no warning color, and `nav` tells the widget it is not damage.
    return navMode(c) ? { ...bar(c.veh.shields.level, ''), nav: true } : bar(c.veh.shields.level);
  } },
  { id: 'shield_faces', label: 'Shield faces', group: 'Ship', gate: 'ship', kind: 'faces', get: (c) => (c.veh && c.veh.shields && c.veh.shields.faces.length > 1 ? { t: '', faces: c.veh.shields.faces.map((f) => ({ r: clamp(f), lv: navMode(c) ? '' : low(f) })), ...(navMode(c) ? { nav: true } : {}), hull: has(c.veh, 'health') ? { r: clamp(c.veh.health), lv: low(c.veh.health) } : null, veh: c.veh.type === 'VEHICLE_TYPE_GROUND' ? 'ground' : 'ship' } : null) },
  { id: 'h2', label: 'Hydrogen', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => (c.ins && !(c.veh.type === 'VEHICLE_TYPE_GROUND' && !c.ins.hydrogen_fuel) ? bar(c.ins.hydrogen_fuel) : null) },   // a ground vehicle has no hydrogen tank: not an empty one
  { id: 'qfuel', label: 'Quantum', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => (c.ins && has(c.ins, 'quantum_fuel') ? bar(c.ins.quantum_fuel) : null) },
  { id: 'boost', label: 'Boost', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => c.ins && c.ins.boost && bar(c.ins.boost.reserves, c.ins.boost.critical ? 'crit' : '') },
  { id: 'speed', label: 'Speed', group: 'Ship', gate: 'ship', kind: 'value', dial: true, get: (c) => c.ins && { ...val(Math.round(c.ins.speed) + ' m/s'), d: clamp(c.ins.speed / (c.speedScale || 250)) } },
  { id: 'g', label: 'G-force', group: 'Ship', gate: 'ship', kind: 'value', dial: true, get: (c) => c.ins && c.ins.g_meter && { ...num(c.ins.g_meter.current, 1, 'G'), d: clamp(c.ins.g_meter.current / 8) } },
  { id: 'g_max', label: 'Peak G', group: 'Ship', gate: 'ship', kind: 'value', dial: true, get: (c) => c.ins && c.ins.g_meter && { ...num(c.ins.g_meter.max, 1, 'G'), d: clamp(c.ins.g_meter.max / 8) } },
  { id: 'altitude', label: 'Altitude', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => (c.ins && has(c.ins, 'altitude') ? val(distance(c.ins.altitude)) : null) },
  { id: 'radar_alt', label: 'Radar alt', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => (c.ins && has(c.ins, 'altitude') ? val(distance(c.ins.radar_altitude)) : null) },
  { id: 'vspeed', label: 'Climb', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => (c.ins && has(c.ins, 'altitude') ? val(Math.round(c.ins.vertical_speed_indicator) + ' m/s') : null) },
  { id: 'heading', label: 'Heading', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => c.ins && val(String(Math.round(c.ins.heading) % 360).padStart(3, '0') + '°') },
  { id: 'master_mode', label: 'Master mode', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => c.veh && c.veh.master_mode && val(UNSPEC(short(c.veh.master_mode.mode, 'VEHICLE_MASTER_MODE_'))) },
  { id: 'gear', label: 'Gear', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => (c.fs && has(c.fs, 'gear') ? val(UNSPEC(short(c.fs.gear, 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_'))) : null) },
  { id: 'landed', label: 'Landed', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => c.fs && yesNo(c.fs.is_landed) },
  { id: 'warn_lights', label: 'Warning lights', group: 'Ship', gate: 'ship', kind: 'ann', get: (c) => {
    if (!c.veh || !c.veh.annunciators) return null;
    const ann = {};
    for (const [k, v] of Object.entries(c.veh.annunciators)) if (!k.startsWith('_')) ann[k] = short(v, 'ANNUNCIATOR_STATE_').toLowerCase();
    return { t: '', ann };
  } },
  { id: 'decoys', label: 'Decoys', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => cm(c, 'DECOY') },
  { id: 'noise', label: 'Noise', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => cm(c, 'NOISE') },
  { id: 'weapon_preset', label: 'Weapons', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => c.wf && val(c.wf.preset_name) },
  { id: 'weapon_rack', label: 'Weapon rack', group: 'Ship', gate: 'ship', kind: 'weapons', note: 'each weapon: powered, ready', get: (c) => {
    const w = c.wf && c.wf.weapons;
    return w && w.length ? { t: '', list: w.slice(0, 8).map((x) => ({ n: x.name, p: !!x.is_powered, r: !!x.ready_to_fire, in: !!x.contained_in_preset })) } : null;
  } },
  { id: 'power', label: 'Power lamps', group: 'Ship', gate: 'ship', kind: 'lamps', lamps: POWER.map((x) => x[1]), note: 'which systems have power',
    get: (c) => (c.veh && c.veh.power ? { t: '', s: POWER.map(([k]) => (c.veh.power[k] ? 'on' : '')) } : null) },
  // Each assist is lit while active, outlined while switched on but not in effect, dim when off.
  { id: 'assists', label: 'Flight assist lamps', group: 'Ship', gate: 'ship', kind: 'lamps', lamps: ASSISTS.map((x) => x[1]), note: 'coupled, cruise, G-safe…',
    get: (c) => (c.fset ? { t: '', s: ASSISTS.map(([k]) => { const a = c.fset[k]; return a && a.active ? 'on' : a && a.enabled ? 'en' : ''; }) } : null) },

  // ── This stream ──
  { id: 'deaths', label: 'Deaths', group: 'This stream', gate: 'session', kind: 'value', always: true, get: (c) => val(c.session.deaths) },
  { id: 'downs', label: 'Downed', group: 'This stream', gate: 'session', kind: 'value', always: true, get: (c) => val(c.session.downs) },
  { id: 'contracts', label: 'Contracts', group: 'This stream', gate: 'session', kind: 'value', always: true, get: (c) => val(c.session.contracts) },
  { id: 'stream_time', label: 'Stream time', group: 'This stream', gate: 'session', kind: 'value', always: true, get: (c) => val(clock((Date.now() - c.session.startedAt) / 1000)) },
  { id: 'uec_net', label: 'aUEC earned', group: 'This stream', gate: 'uec', kind: 'value', always: true, note: 'change only, never your balance', get: (c) => val((c.session.uecNet >= 0 ? '+' : '−') + Math.abs(c.session.uecNet).toLocaleString('en-US')) },

  // ── Performance (needs "Game Telemetry Debug Info" set to Yes in the game) ──
  { id: 'fps', label: 'FPS', group: 'Performance', gate: null, kind: 'value', dial: true, note: 'needs Game Telemetry Debug Info', get: (c) => c.dbg && { ...val(Math.round(c.dbg.fps)), d: clamp(c.dbg.fps / 120) } },
  { id: 'ping', label: 'Ping', group: 'Performance', gate: null, kind: 'value', note: 'needs Game Telemetry Debug Info', get: (c) => c.dbg && c.dbg.network && val(Math.round(c.dbg.network.ping_ms) + ' ms') },
  { id: 'packet_loss', label: 'Packet loss', group: 'Performance', gate: null, kind: 'value', note: 'needs Game Telemetry Debug Info', get: (c) => c.dbg && c.dbg.network && val(c.dbg.network.packet_loss_percent.toFixed(1) + '%', c.dbg.network.packet_loss_percent >= 2 ? 'warn' : '') },
  { id: 'server_fps', label: 'Server FPS', group: 'Performance', gate: null, kind: 'value', note: 'needs Game Telemetry Debug Info', get: (c) => c.dbg && c.dbg.server && val(Math.round(c.dbg.server.fps), c.dbg.server.fps < 10 ? 'warn' : '') },

  // ── Tells viewers where you are: each needs its switch turned on ──
  { id: 'location', label: 'Location', group: 'Where you are', gate: 'location', kind: 'value', note: 'delayed', get: (c) => c.loc && val(c.loc[c.loc.length - 1]) },
  { id: 'location_full', label: 'Location (full)', group: 'Where you are', gate: 'location', kind: 'value', note: 'delayed', get: (c) => c.loc && val(c.loc.join(' › ')) },
  { id: 'qt_dest', label: 'Destination', group: 'Where you are', gate: 'location', kind: 'value', get: (c) => { const q = c.veh && c.veh.quantum_travel; return q && q.destination ? val(q.destination.display_name) : null; } },
  { id: 'contract_title', label: 'Contract', group: 'Where you are', gate: 'contract', kind: 'value', get: (c) => c.contract && val(c.contract.title) },
  { id: 'contract_objective', label: 'Objective', group: 'Where you are', gate: 'contract', kind: 'value', get: (c) => c.contract && c.contract.current_objective && val(c.contract.current_objective.text) },
  { id: 'contract_progress', label: 'Progress', group: 'Where you are', gate: 'contract', kind: 'bar', get: (c) => (c.contract && c.contract.objectives_total ? { r: clamp(c.contract.objectives_completed / c.contract.objectives_total), t: `${Math.min(c.contract.objectives_completed, c.contract.objectives_total)}/${c.contract.objectives_total}`, lv: '' } : null) },
];

const BY_ID = new Map(FIELDS.map((f) => [f.id, f]));
const PUBLIC = FIELDS.map(({ id, label, group, gate, kind, note, dial, lamps }) => ({ id, label, group, gate, kind, note: note || '', ...(dial ? { dial: true } : {}), ...(lamps ? { lamps } : {}) }));

// What the player can be doing. A widget can be set to show only during some of these.
const CONTEXTS = [
  ['foot', 'On foot'], ['eva', 'EVA'], ['pilot', 'Flying or driving'], ['gunner', 'Turret'], ['crew', 'Other seat'],
  ['quantum', 'Quantum travel'], ['combat', 'Weapons mode'], ['mining', 'Mining'], ['salvage', 'Salvage'], ['scanning', 'Scanning'], ['down', 'Downed'],
].map(([id, label]) => ({ id, label }));
const cleanContexts = (list) => (Array.isArray(list) ? CONTEXTS.map((c) => c.id).filter((id) => list.includes(id)) : []);

/** Checks widget definitions that came from the setup page; drops anything unknown. */
function cleanPanels(input) {
  const out = [];
  const seen = new Set();
  for (const p of Array.isArray(input) ? input.slice(0, 24) : []) {
    if (!p || typeof p.id !== 'string' || !/^[a-z0-9_-]{1,24}$/.test(p.id) || seen.has(p.id)) continue;
    seen.add(p.id);
    const scale = Number(p.scale);
    out.push({
      id: p.id,
      title: String(p.title ?? '').slice(0, 40),
      ...(BY_ID.has(p.titleField) ? { titleField: p.titleField } : {}),
      layout: ['rows', 'side', 'tiles', 'strip', 'dials'].includes(p.layout) ? p.layout : 'rows',
      ...(p.big === true ? { big: true } : {}),   // large text
      scale: Number.isFinite(scale) ? Math.min(2.5, Math.max(0.5, scale)) : 1,
      accent: typeof p.accent === 'string' && /^#[0-9a-f]{6}$/i.test(p.accent) ? p.accent : '',
      showWhen: p.showWhen === 'warn' ? 'warn' : 'always',
      showIn: cleanContexts(p.showIn),
      items: (Array.isArray(p.items) ? p.items : []).filter((id, i, a) => BY_ID.has(id) && a.indexOf(id) === i).slice(0, 30),
    });
  }
  return out;
}

const DEFAULT_PANELS = [
  { id: 'vitals', title: 'Vitals', layout: 'rows', scale: 1, items: ['health', 'oxygen', 'temp', 'intox', 'heart_trace'] },
  { id: 'ship', title: 'Ship', titleField: 'ship_name', layout: 'side', scale: 1, items: ['hull', 'shields', 'shield_faces', 'h2', 'qfuel', 'speed', 'g', 'warn_lights'] },
  { id: 'warnings', title: 'Warnings', layout: 'rows', scale: 1, items: ['warn_lights'] },
];

module.exports = { FIELDS, BY_ID, PUBLIC, CONTEXTS, cleanContexts, cleanPanels, DEFAULT_PANELS, has };

};
files['state'] = function (module, exports, require) {
// Turns raw telemetry frames into the small, privacy-filtered state the overlays draw.
// A field is put into the overlay state only if some widget uses it AND its switch is on.
// Never included: UEC balance (only the change this session), CrimeStat, player handle, shard.
const { BY_ID, has } = require('./fields');

const short = (e, prefix) => String(e || '').replace(prefix, '').toLowerCase();

class Tracker {
  constructor() {
    this.resetSession();
    this.contract = null; // last seen ContractDetails
    this.locQueue = []; // [time, names[]] waiting for the location delay
    this.locShown = null;
    this.lastSeq = -1;
    this.down = false; // downed or dead, until the next respawn
    this.speedVeh = null; // the vehicle the speed dial is scaled for
    this.speedTop = 0; // fastest it has gone (outside quantum travel)
  }

  snapshot() { return { session: this.session, firstUec: this.firstUec }; }
  restore(o) {
    if (o && o.session && Number.isFinite(o.session.startedAt)) {
      this.session = { ...this.session, ...o.session };
      this.firstUec = o.firstUec ?? null;
    }
  }

  resetSession() {
    this.session = { startedAt: Date.now(), deaths: 0, downs: 0, contracts: 0, uecNet: 0 };
    this.firstUec = null;
  }

  _fields(ctx, cfg, live) {
    const out = {};
    const used = new Set(cfg.panels.flatMap((p) => (p.titleField ? [...p.items, p.titleField] : p.items)));
    for (const id of used) {
      const f = BY_ID.get(id);
      if (!f || (f.gate && !cfg.show[f.gate]) || (!live && !f.always)) continue;
      let v = null;
      try { v = f.get(ctx); } catch { /* a field the game left out of this frame */ }
      if (v) out[id] = v;
    }
    return out;
  }

  /** What the player is doing right now. Widgets use it to appear and disappear on their own. */
  _contexts(c) {
    const list = [];
    const st = c.st || {};
    const loco = short(st.locomotion, 'ACTOR_LOCOMOTION_STATE_');
    const role = short(st.crew_role, 'ACTOR_CREW_ROLE_');
    const mode = short(st.operator_mode, 'ACTOR_OPERATOR_MODE_');
    if (this.down) list.push('down');
    if (loco === 'on_foot') list.push('foot');
    if (loco === 'eva') list.push('eva');
    if (loco === 'seated') list.push(role === 'pilot' ? 'pilot' : role === 'gunner' || c.turret ? 'gunner' : 'crew');
    if (c.qtActive) list.push('quantum');
    if (mode === 'mining') list.push('mining');
    if (mode === 'salvage') list.push('salvage');
    if (mode === 'scanning') list.push('scanning');
    if (mode === 'combat' || mode === 'missile' || mode === 'turret') list.push('combat');
    return list;
  }

  /** Returns { state, events } for one frame. `gameStatus` is the connection status. */
  reduce(frame, gameStatus, cfg) {
    const show = cfg.show;
    const events = [];
    const out = { status: gameStatus === 'connected' ? 'menu' : gameStatus, session: null, fields: {}, qt: null, contract: null, location: null };
    const ctx = { session: this.session };
    const finish = (live) => {
      if (show.session) out.session = { ...this.session, uecNet: show.uec ? this.session.uecNet : null };
      out.fields = this._fields(ctx, cfg, live);
      out.ctx = live ? this._contexts(ctx) : [];
      return { state: out, events };
    };
    if (!frame || gameStatus !== 'connected') return finish(false);

    const fresh = frame.header && frame.header.sequence !== this.lastSeq;
    if (frame.header) this.lastSeq = frame.header.sequence;
    if (fresh) {
      for (const ev of (frame.events && frame.events.events) || []) {
        const kind = short(ev.type, 'GAME_EVENT_TYPE_ACTOR_');
        if (kind === 'dead') this.session.deaths++;
        if (kind === 'downed') this.session.downs++;
        if (kind === 'downed' || kind === 'dead') this.down = true;
        if (kind === 'respawn' || kind === 'spawn') this.down = false;
        if (['downed', 'dead', 'respawn'].includes(kind)) events.push({ kind });
      }
    }

    const actor = frame.actor;
    if (!(frame.game && frame.game.state === 'GAME_STATE_IN_GAME' && actor)) return finish(false);
    out.status = 'live';

    const st = actor.state || {};
    if (this.firstUec === null && st.uec_balance) this.firstUec = st.uec_balance;
    if (this.firstUec !== null) this.session.uecNet = st.uec_balance - this.firstUec;

    // Contract: details arrive once per revision, so keep the last ones.
    const tracked = st.tracked_contract;
    if (tracked && tracked.details) this.contract = tracked.details;
    if (!tracked && this.contract) {
      const c = this.contract;
      if (c.objectives_total > 0 && c.objectives_completed >= c.objectives_total) {
        this.session.contracts++;
        events.push({ kind: 'contract_complete', text: show.contract ? c.title : '' });
      }
      this.contract = null;
    }

    // Location is released only after the streamer's delay.
    if (show.location) {
      const names = ((st.location && st.location.hierarchy) || []).map((l) => l.display_name || l.id);
      const now = Date.now();
      const last = this.locQueue[this.locQueue.length - 1];
      if (names.length && (!last || last[1].join('/') !== names.join('/'))) this.locQueue.push([now, names]);
      const delayMs = Math.max(0, cfg.locationDelaySec || 0) * 1000;
      while (this.locQueue.length && now - this.locQueue[0][0] >= delayMs) this.locShown = this.locQueue.shift()[1];
      out.location = this.locShown;
    } else {
      this.locQueue = [];
      this.locShown = null;
    }

    const veh = (frame.vehicle && frame.vehicle.state) || null;
    Object.assign(ctx, {
      v: actor.vitals, env: actor.environment, st, veh,
      ins: veh && veh.flight && veh.flight.instruments, fs: veh && veh.flight && veh.flight.state, fset: veh && veh.flight && veh.flight.settings,
      down: this.down,
      wf: frame.weapons || null, dbg: (frame.game && frame.game.debug) || null,
      loc: this.locShown, contract: tracked ? this.contract : null, turret: !!frame.turret,
    });

    const qt = veh && veh.quantum_travel;
    ctx.qtActive = !!qt && ['aligning', 'traveling'].includes(short(qt.state, 'QUANTUM_TRAVEL_STATE_'));

    // The speed dial has no fixed top: the game does not send a vehicle's top speed. So the dial
    // is scaled to the next round step above the fastest this vehicle has gone.
    if (veh && ctx.ins) {
      if (veh.class_name !== this.speedVeh) { this.speedVeh = veh.class_name; this.speedTop = 0; }
      // Quantum travel and the slow-down after it are far beyond normal flight, so they do not count.
      const speed = ctx.ins.speed || 0, quantum = !!qt && ['aligning', 'traveling', 'cooldown'].includes(short(qt.state, 'QUANTUM_TRAVEL_STATE_'));
      if (!quantum && speed <= 3000) this.speedTop = Math.max(this.speedTop, speed);
      ctx.speedScale = [50, 100, 250, 500, 1000, 1500, 3000].find((s) => s >= this.speedTop);
    }
    if (show.quantum && qt) {
      const state = short(qt.state, 'QUANTUM_TRAVEL_STATE_');
      if (state === 'aligning' || state === 'traveling') {
        out.qt = {
          state, spool: qt.spool_ratio, cal: qt.calibration_ratio,
          // The destination says where the streamer is going, so it follows the location switch.
          dest: show.location && qt.destination ? qt.destination.display_name : null,
          eta: has(qt, 'eta_seconds') ? qt.eta_seconds : null,
          dist: has(qt, 'remaining_distance_m') ? qt.remaining_distance_m : null,
        };
      }
    }

    if (show.contract && tracked && this.contract) {
      const c = this.contract;
      out.contract = {
        title: c.title, giver: c.giver_name,
        objective: c.current_objective ? c.current_objective.text : null,
        done: c.objectives_completed, total: c.objectives_total,
        endsAt: has(c, 'ends_at_unix_ms') ? c.ends_at_unix_ms : null,
      };
    }

    return finish(true);
  }
}

module.exports = { Tracker };

};
files['config'] = function (module, exports, require) {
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

};
files['sim-game'] = function (module, exports, require) {
// A made-up game you steer with buttons, for the browser demo (docs/demo). Each action changes a small state,
// and frame() turns that state into a telemetry frame shaped like the ones the real game sends.
// Nothing here talks to a game, and it needs nothing but plain JavaScript, so it also runs in a web page.

// The buttons, in the order the demo page shows them.
const ACTIONS = [
  { group: 'Where you are', id: 'foot', label: 'On foot' },
  { group: 'Where you are', id: 'pilot', label: 'Fly a ship' },
  { group: 'Where you are', id: 'turret', label: 'Sit in a turret' },
  { group: 'Where you are', id: 'rover', label: 'Drive a rover' },
  { group: 'In a vehicle', id: 'hit', label: 'Take a hit' },
  { group: 'In a vehicle', id: 'missile', label: 'Missile lock' },
  { group: 'In a vehicle', id: 'quantum', label: 'Quantum travel' },
  { group: 'In a vehicle', id: 'nav', label: 'Nav mode' },
  { group: 'In a vehicle', id: 'combat', label: 'Weapons mode' },
  { group: 'In a vehicle', id: 'mining', label: 'Mining mode' },
  { group: 'In a vehicle', id: 'salvage', label: 'Salvage mode' },
  { group: 'In a vehicle', id: 'scanning', label: 'Scanning mode' },
  { group: 'In a vehicle', id: 'lowfuel', label: 'Run low on fuel' },
  { group: 'In a vehicle', id: 'repair', label: 'Repair and refuel' },
  { group: 'Your character', id: 'hurt', label: 'Get hurt' },
  { group: 'Your character', id: 'drink', label: 'Have a drink' },
  { group: 'Your character', id: 'heal', label: 'Heal up' },
  { group: 'Your character', id: 'down', label: 'Go down' },
  { group: 'Your character', id: 'die', label: 'Die' },
  { group: 'Your character', id: 'respawn', label: 'Respawn' },
  { group: 'Contract', id: 'accept', label: 'Accept a contract' },
  { group: 'Contract', id: 'objective', label: 'Finish an objective' },
];

// Optional values in the telemetry schema. The app tells "not sent" from "zero" by a marker next to each one.
const OPTIONAL = ['altitude', 'annunciators', 'current_objective', 'debug', 'destination', 'details', 'ends_at_unix_ms', 'eta_seconds', 'flight',
  'g_meter', 'gear', 'health', 'master_mode', 'network', 'operator_mode', 'power', 'quantum_fuel', 'quantum_travel', 'remaining_distance_m', 'server',
  'shields', 'tracked_contract'];
function mark(o) {
  if (Array.isArray(o)) { o.forEach(mark); return o; }
  if (!o || typeof o !== 'object') return o;
  for (const k of Object.keys(o)) {
    if (o[k] === null || o[k] === undefined) continue;
    if (OPTIONAL.includes(k) && !(k === 'health' && typeof o[k] === 'object')) o['_' + k] = k;
    mark(o[k]);
  }
  return o;
}

const MODES = ['combat', 'mining', 'salvage', 'scanning']; // one at a time; clicking the lit one goes back to flight
const QT = { align: 4, travel: 12, cool: 4 }; // seconds
const loc = (id) => ({ id, display_name: id });
const clamp = (x) => Math.max(0, Math.min(1, x));

function createSim() {
  const s = {
    place: 'pilot', // foot | pilot | turret | rover
    health: 100, intox: 0, downed: false, dead: false,
    hull: 1, faces: [1, 1, 1, 1], hits: 0, hitAt: -1e9, mislUntil: 0,
    nav: false, mode: 'flight', // flight | combat | mining | salvage | scanning
    qtAt: null, arrived: false,
    h2: 0.82, qfuel: 0.74,
    contract: null, // { done, total, endsAt, goneAt }
    uec: 251337,
  };
  let seq = 0, events = [], last = Date.now();
  const born = Date.now();
  const seated = () => s.place !== 'foot';
  const ship = () => s.place === 'pilot' || s.place === 'turret';
  const out = () => s.downed || s.dead;
  const qtPhase = (now) => {
    if (s.qtAt === null) return 'idle';
    const t = (now - s.qtAt) / 1000;
    return t < QT.align ? 'aligning' : t < QT.align + QT.travel ? 'traveling' : t < QT.align + QT.travel + QT.cool ? 'cooldown' : 'idle';
  };
  const event = (type) => events.push({ type: 'GAME_EVENT_TYPE_ACTOR_' + type });
  const sit = (place) => { if (out() || s.place === place) return; if (s.place !== 'foot') event('LEAVE_SEAT'); s.place = place; s.qtAt = null; s.mode = 'flight'; s.nav = false; if (place !== 'foot') event('ENTER_SEAT'); };

  /** Whether a button does anything right now. */
  function can(id) {
    const now = Date.now();
    switch (id) {
      case 'foot': case 'pilot': case 'turret': case 'rover': return !out();
      case 'hit': case 'missile': case 'lowfuel': case 'repair': return seated();
      case 'quantum': return s.place === 'pilot' && qtPhase(now) === 'idle' && s.qfuel > 0.15;
      case 'nav': return s.place === 'pilot' && ['idle', 'cooldown'].includes(qtPhase(now));
      case 'combat': return ship();
      case 'mining': case 'salvage': case 'scanning': return s.place === 'pilot';
      case 'hurt': case 'drink': case 'down': return !out();
      case 'heal': return !out() && (s.health < 100 || s.intox > 0);
      case 'die': return !s.dead;
      case 'respawn': return out();
      case 'accept': return !s.contract;
      case 'objective': return !!s.contract && s.contract.done < s.contract.total;
      default: return false;
    }
  }
  /** Which buttons are "on" right now, for the ones that are a state and not a one-off. */
  function lit(id) {
    if (['foot', 'pilot', 'turret', 'rover'].includes(id)) return s.place === id;
    if (id === 'nav') return seated() && (s.nav || ['aligning', 'traveling'].includes(qtPhase(Date.now())));
    if (MODES.includes(id)) return seated() && s.mode === id;
    if (id === 'quantum') return ['aligning', 'traveling'].includes(qtPhase(Date.now()));
    if (id === 'down') return s.downed;
    if (id === 'die') return s.dead;
    return false;
  }

  function act(id) {
    if (!can(id)) return;
    const now = Date.now();
    if (id === 'foot' || id === 'pilot' || id === 'turret' || id === 'rover') sit(id);
    if (id === 'hit') {
      // Each hit lands on the next shield face round; once a face is nearly gone the hull takes it.
      const i = s.hits++ % 4;
      if (s.faces[i] > 0.1 && !s.nav) s.faces[i] = Math.max(0.04, s.faces[i] - 0.38); else s.hull = Math.max(0.03, s.hull - 0.14);
      s.hull = Math.max(0.03, s.hull - 0.03);
      s.hitAt = now;
    }
    if (id === 'missile') s.mislUntil = now + 5000;
    if (id === 'quantum') { s.qtAt = now; s.arrived = false; s.mode = 'flight'; }
    if (id === 'nav') s.nav = !s.nav;
    if (MODES.includes(id)) s.mode = s.mode === id ? 'flight' : id;
    if (id === 'lowfuel') { s.h2 = 0.09; s.qfuel = Math.min(s.qfuel, 0.08); }
    if (id === 'repair') { s.hull = 1; s.faces = [1, 1, 1, 1]; s.h2 = 1; s.qfuel = 1; }
    if (id === 'hurt') { s.health -= 30; if (s.health <= 0) act('down'); }
    if (id === 'drink') s.intox = Math.min(3, s.intox + 1);
    if (id === 'heal') { s.health = 100; s.intox = 0; }
    if (id === 'down') { sit('foot'); s.downed = true; s.health = 5; event('DOWNED'); }
    if (id === 'die') { if (!out()) sit('foot'); s.downed = false; s.dead = true; s.health = 0; event('DEAD'); }
    if (id === 'respawn') { s.downed = false; s.dead = false; s.health = 100; s.intox = 0; s.place = 'foot'; event('RESPAWN'); }
    if (id === 'accept') s.contract = { done: 0, total: 2, endsAt: now + 3600e3, goneAt: null };
    if (id === 'objective') {
      s.contract.done++;
      // The finished contract is sent once more, complete, before it leaves: that is how the app counts it.
      if (s.contract.done >= s.contract.total) { s.contract.goneAt = now + 1500; s.uec += 18500; }
    }
  }

  function frame() {
    const now = Date.now(), dt = Math.min(1, (now - last) / 1000), t = (now - born) / 1000;
    last = now;
    const phase = qtPhase(now);
    const inQt = phase === 'traveling', navNow = s.nav || phase === 'aligning' || inQt;
    if (s.qtAt !== null && phase === 'idle') { s.qtAt = null; s.arrived = !s.arrived; }
    if (inQt) s.qfuel = Math.max(0.02, s.qfuel - dt * 0.012);
    if (seated() && !inQt) s.h2 = Math.max(0.02, s.h2 - dt * 0.0006);
    // Shields come back a few seconds after the last hit; in nav mode they are lowered on purpose.
    const sinceHit = (now - s.hitAt) / 1000;
    s.faces = s.faces.map((f) => (navNow ? Math.max(0, f - dt * 0.9) : sinceHit > 4 ? Math.min(1, f + dt * 0.12) : f));
    if (s.contract && s.contract.goneAt && now >= s.contract.goneAt) s.contract = null;
    const fight = sinceHit < 3;
    const where = s.arrived ? [loc('Stanton'), loc('Crusader'), loc('Orison')] : [loc('Stanton'), loc('ArcCorp'), loc('Area18')];
    const hurt = s.health < 50;

    const f = {
      header: { sequence: ++seq, game_time_unix_ms: now },
      game: {
        state: 'GAME_STATE_IN_GAME', menu_open: false, game_mode: 'SC_Default',
        debug: { fps: 74 + 6 * Math.sin(t / 3), frame_time_ms: 13.5, network: { ping_ms: 46 + 4 * Math.sin(t), packet_loss_percent: 0 }, server: { fps: 28 + 2 * Math.sin(t / 5) } },
      },
      events: { events },
      actor: {
        vitals: {
          health: { current: s.health, max: 100 },
          oxygen: { current: s.dead ? 0 : s.downed ? 0.4 : 0.98, max: 1 },
          hunger: { current: 80, max: 100 },
          thirst: { current: 70, max: 100 },
          body_temperature: { current: s.downed || hurt ? 38.4 : 36.8, max: 45 },
          heart_rate: s.dead ? 0 : s.downed ? 38 : hurt ? 138 + 6 * Math.sin(t) : seated() ? 82 + 2 * Math.sin(t / 2) : 72 + 6 * Math.sin(t),
          gravity: 1, pressure: 1, intoxication_level: s.intox,
        },
        state: {
          locomotion: seated() ? 'ACTOR_LOCOMOTION_STATE_SEATED' : 'ACTOR_LOCOMOTION_STATE_ON_FOOT',
          crew_role: s.place === 'turret' ? 'ACTOR_CREW_ROLE_GUNNER' : seated() ? 'ACTOR_CREW_ROLE_PILOT' : 'ACTOR_CREW_ROLE_UNSPECIFIED',
          seat_name: s.place === 'turret' ? 'Turret' : seated() ? 'Pilot' : '',
          operator_mode: 'ACTOR_OPERATOR_MODE_' + (!seated() ? 'INACTIVE' : s.place === 'turret' ? 'TURRET' : s.mode === 'flight' ? 'FLIGHT' : s.mode.toUpperCase()),
          uec_balance: s.uec,
          location: { hierarchy: where, armistice_zone: !seated() && !s.arrived },
          tracked_contract: s.contract ? {
            revision: s.contract.done + 1,
            details: {
              contract_id: 'demo_delivery', title: 'Priority Medical Delivery', giver_name: 'Covalex',
              current_objective: { text: s.contract.done === 0 ? 'Travel to Orison' : 'Deliver 1/1 crate to Orison' },
              objectives_completed: s.contract.done, objectives_total: s.contract.total, ends_at_unix_ms: s.contract.endsAt,
            },
          } : null,
          crime_stat: 0, player_name: 'DemoPilot',
        },
        environment: { external_temperature: 21, ambient_radiation_rate: 0, breathable_atmosphere: true },
      },
      vehicle: null, weapons: null, turret: null,
    };
    events = [];

    if (seated()) {
      const rover = s.place === 'rover';
      const shield = s.faces.reduce((a, b) => a + b, 0) / 4;
      const on = (active, enabled = true) => ({ enabled, active });
      const A = (bad, flash) => 'ANNUNCIATOR_STATE_' + (bad ? (flash ? 'MAJOR_FLASHING' : 'MINOR_ON') : 'NOMINAL');
      const armed = !navNow;
      f.vehicle = { state: {
        name: rover ? 'Ursa' : 'Cutlass Red', class_name: rover ? 'RSI_Ursa' : 'DRAK_Cutlass_Red', manufacturer: rover ? 'Roberts Space Industries' : 'Drake Interplanetary',
        type: rover ? 'VEHICLE_TYPE_GROUND' : 'VEHICLE_TYPE_SPACESHIP', lights_enabled: false,
        health: s.hull,
        shields: { level: shield, faces: s.faces.slice() },
        power: { powerplants: true, engines: true, weapons: armed, coolers: true, life_support: true, gravity_generators: true, sensors: true, shield_generators: true, shield_emitters: armed },
        annunciators: {
          pwr: A(false), wpn: A(false), thr: A(!rover && s.h2 < 0.1), shld: A(!navNow && shield < 0.4, true), cool: A(false),
          qdrv: A(!rover && s.qfuel < 0.1), radr: A(false), prox: A(false), hit: A(fight, true), misl: A(now < s.mislUntil, true),
        },
        master_mode: rover ? null : { mode: navNow ? 'VEHICLE_MASTER_MODE_NAVIGATION' : 'VEHICLE_MASTER_MODE_SCM', spooled: navNow },
        flight: {
          state: { is_landed: false, gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_' + (rover ? 'DEPLOYED' : 'RETRACTED') },
          settings: {
            ifcs_coupled: on(!fight), ifcs_cruise_mode: on(navNow && !inQt), ifcs_speed_limiter: on(false), ifcs_g_safe: on(true), ifcs_esp: on(fight),
            ifcs_proximity_assist: on(false, false), ifcs_gravity_compensation: on(true), ifcs_stability: on(true), ifcs_wind_compensation: on(false, false),
          },
          instruments: {
            speed: inQt ? 0 : rover ? 18 + 6 * Math.sin(t / 2) : (navNow ? 420 : 180) + 60 * Math.sin(t / 2),
            hydrogen_fuel: rover ? 0 : s.h2, ...(rover ? {} : { quantum_fuel: s.qfuel }),
            g_meter: { current: fight ? 2.5 + 2 * Math.abs(Math.sin(t * 2)) : 1 + 0.1 * Math.sin(t), max: fight ? 5.1 : 1.2 },
            boost: rover ? null : { reserves: fight ? 0.35 : 0.9, critical: false },
            altitude: rover ? 310 : 5200 + 300 * Math.sin(t / 8), radar_altitude: rover ? 0 : 4100 + 300 * Math.sin(t / 8), vertical_speed_indicator: rover ? 0 : 12 * Math.cos(t / 8), atmospheric_density: 0,
            heading: (t * 9) % 360,
          },
        },
        quantum_travel: rover ? null : {
          state: 'QUANTUM_TRAVEL_STATE_' + phase.toUpperCase(),
          spool_ratio: phase === 'idle' ? 0 : phase === 'aligning' ? clamp((now - s.qtAt) / 3000) : 1,
          calibration_ratio: phase === 'idle' ? 0 : phase === 'aligning' ? clamp((now - s.qtAt) / 4000) : 1,
          ...(phase === 'aligning' || inQt ? { destination: loc(s.arrived ? 'Area18' : 'Orison') } : {}),
          ...(inQt ? { eta_seconds: QT.align + QT.travel - (now - s.qtAt) / 1000, remaining_distance_m: (QT.align + QT.travel - (now - s.qtAt) / 1000) * 2.9e9 } : {}),
        },
      } };
      const gun = (name, ready, inPreset = true) => ({ name, is_powered: armed, ready_to_fire: armed && ready, contained_in_preset: inPreset });
      f.weapons = rover ? {
        preset_index: 0, preset_name: 'Turret', weapons: [gun('Ballistic gatling', true)], countermeasures: [],
      } : {
        preset_index: 0, preset_name: 'Guns only',
        weapons: [gun('Laser repeater', true), gun('Laser repeater', true), gun('Ballistic cannon', !(fight && Math.floor(t) % 3 === 0)), gun('Missile rack', true, false)],
        countermeasures: [{ type: 'COUNTERMEASURE_TYPE_DECOY', amount: 24 }, { type: 'COUNTERMEASURE_TYPE_NOISE', amount: 12 }],
      };
      if (s.place === 'turret') f.turret = { light_amplification: false };
    }
    return mark(f);
  }

  return { act, can, lit, frame };
}

module.exports = { createSim, ACTIONS };

};
window.SCAPP = { fields: require('./fields'), state: require('./state'), config: require('./config'), sim: require('./sim-game') };
})();
