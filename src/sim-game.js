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
