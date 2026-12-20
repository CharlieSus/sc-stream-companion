// The catalog of fields a streamer can put in a widget.
// Each field reads the telemetry frame and returns null (nothing to show) or
//   { t: text, r?: 0..1 for a bar, lv?: '' | 'warn' | 'danger' | 'crit', ...extras }.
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
const cm = (c, type) => {
  const pods = ((c.wf && c.wf.countermeasures) || []).filter((p) => p.type === 'COUNTERMEASURE_TYPE_' + type);
  return pods.length ? val(pods.reduce((n, p) => n + p.amount, 0)) : null;
};

// c = { v: vitals, env, st: actor state, veh: vehicle state, ins: instruments, fs: flight state,
//       wf: weapons frame, dbg: debug info, session, loc: delayed location names, contract }
const FIELDS = [
  // ── Player ──
  { id: 'health', label: 'Health', group: 'Player', gate: 'vitals', kind: 'bar', get: (c) => c.v && bar(ratio(c.v.health)) },
  { id: 'oxygen', label: 'Blood O₂', group: 'Player', gate: 'vitals', kind: 'bar', get: (c) => c.v && bar(ratio(c.v.oxygen)) },
  { id: 'temp', label: 'Temp', group: 'Player', gate: 'vitals', kind: 'bar', get: (c) => {
    const t = c.v && c.v.body_temperature && c.v.body_temperature.current;
    return t ? { r: clamp((t - 30) / 12), t: t.toFixed(1) + '°', lv: tempLevel(t) } : null;
  } },
  { id: 'heart_rate', label: 'Heart rate', group: 'Player', gate: 'vitals', kind: 'value', get: (c) => c.v && val(Math.round(c.v.heart_rate) + ' BPM') },
  { id: 'heart_trace', label: 'Heartbeat trace', group: 'Player', gate: 'vitals', kind: 'ecg', get: (c) => c.v && { t: String(Math.round(c.v.heart_rate)), n: c.v.heart_rate } },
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
  { id: 'shields', label: 'Shields', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => c.veh && c.veh.shields && bar(c.veh.shields.level) },
  { id: 'shield_faces', label: 'Shield faces', group: 'Ship', gate: 'ship', kind: 'faces', get: (c) => (c.veh && c.veh.shields && c.veh.shields.faces.length > 1 ? { t: '', faces: c.veh.shields.faces.map((f) => ({ r: clamp(f), lv: low(f) })) } : null) },
  { id: 'h2', label: 'Hydrogen', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => c.ins && bar(c.ins.hydrogen_fuel) },
  { id: 'qfuel', label: 'Quantum', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => (c.ins && has(c.ins, 'quantum_fuel') ? bar(c.ins.quantum_fuel) : null) },
  { id: 'boost', label: 'Boost', group: 'Ship', gate: 'ship', kind: 'bar', get: (c) => c.ins && c.ins.boost && bar(c.ins.boost.reserves, c.ins.boost.critical ? 'crit' : '') },
  { id: 'speed', label: 'Speed', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => c.ins && val(Math.round(c.ins.speed) + ' m/s') },
  { id: 'g', label: 'G-force', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => c.ins && c.ins.g_meter && num(c.ins.g_meter.current, 1, 'G') },
  { id: 'g_max', label: 'Peak G', group: 'Ship', gate: 'ship', kind: 'value', get: (c) => c.ins && c.ins.g_meter && num(c.ins.g_meter.max, 1, 'G') },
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

  // ── This stream ──
  { id: 'deaths', label: 'Deaths', group: 'This stream', gate: 'session', kind: 'value', always: true, get: (c) => val(c.session.deaths) },
  { id: 'downs', label: 'Downed', group: 'This stream', gate: 'session', kind: 'value', always: true, get: (c) => val(c.session.downs) },
  { id: 'contracts', label: 'Contracts', group: 'This stream', gate: 'session', kind: 'value', always: true, get: (c) => val(c.session.contracts) },
  { id: 'stream_time', label: 'Stream time', group: 'This stream', gate: 'session', kind: 'value', always: true, get: (c) => val(clock((Date.now() - c.session.startedAt) / 1000)) },
  { id: 'uec_net', label: 'aUEC earned', group: 'This stream', gate: 'uec', kind: 'value', always: true, note: 'change only, never your balance', get: (c) => val((c.session.uecNet >= 0 ? '+' : '−') + Math.abs(c.session.uecNet).toLocaleString('en-US')) },

  // ── Performance (needs "Game Telemetry Debug Info" set to Yes in the game) ──
  { id: 'fps', label: 'FPS', group: 'Performance', gate: null, kind: 'value', note: 'needs Game Telemetry Debug Info', get: (c) => c.dbg && val(Math.round(c.dbg.fps)) },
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
const PUBLIC = FIELDS.map(({ id, label, group, gate, kind, note }) => ({ id, label, group, gate, kind, note: note || '' }));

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
      layout: ['rows', 'side', 'tiles'].includes(p.layout) ? p.layout : 'rows',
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
