// A fake game telemetry service: demo mode, for trying the widgets and building a layout without Star Citizen running.
// Plays a ~70 s loop: on foot -> board ship -> quantum travel -> combat damage -> on foot -> downed -> dead -> respawn.
const { grpc, GameTelemetryService } = require('./proto');

const LOOP = 70;
const lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
const loc = (id, display_name) => ({ id, display_name });

function frameAt(seq, t, startMs, prevT) {
  const seated = t >= 8 && t < 44;
  const dead = t >= 60 && t < 64;
  const downed = t >= 52 && t < 60;
  const health = t < 46 ? 100 : t < 52 ? lerp(100, 8, (t - 46) / 6) : downed ? 5 : dead ? 0 : 100;
  const hr = downed ? 38 : dead ? 0 : t >= 46 && t < 52 ? 150 : seated ? 82 : 72 + 6 * Math.sin(t);
  const inQt = t >= 16 && t < 30;
  const fight = t >= 32 && t < 42;
  const done = t < 30 ? 0 : t < 44 ? 1 : 2;
  const place = t < 30 ? [loc('Stanton', 'Stanton'), loc('ArcCorp', 'ArcCorp'), loc('Area18', 'Area18')]
    : [loc('Stanton', 'Stanton'), loc('Crusader', 'Crusader'), loc('Orison', 'Orison')];

  const events = [];
  // An event fires on the one frame where the loop time crosses its second.
  const from = prevT > t ? -1 : prevT;
  const at = (sec, type) => { if (from < sec && t >= sec) events.push({ type }); };
  at(0.05, 'GAME_EVENT_TYPE_ACTOR_SPAWN');
  at(8, 'GAME_EVENT_TYPE_ACTOR_ENTER_SEAT');
  at(44, 'GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT');
  at(52, 'GAME_EVENT_TYPE_ACTOR_DOWNED');
  at(60, 'GAME_EVENT_TYPE_ACTOR_DEAD');
  at(64, 'GAME_EVENT_TYPE_ACTOR_RESPAWN');

  const frame = {
    header: { sequence: seq, game_time_unix_ms: Date.now() },
    game: {
      state: 'GAME_STATE_IN_GAME', menu_open: false, game_mode: 'SC_Default',
      debug: { fps: 74 + 6 * Math.sin(t / 3), frame_time_ms: 13.5, network: { ping_ms: 46 + 4 * Math.sin(t), packet_loss_percent: 0 }, server: { fps: 28 + 2 * Math.sin(t / 5) } },
    },
    events: { events },
    actor: {
      vitals: {
        health: { current: health, max: 100 },
        oxygen: { current: downed ? 0.4 : dead ? 0 : 0.98, max: 1 },
        hunger: { current: 80, max: 100 },
        thirst: { current: 70, max: 100 },
        body_temperature: { current: t >= 46 && t < 60 ? 38.4 : 36.8, max: 45 },
        heart_rate: hr,
        gravity: 1,
        pressure: 1,
        intoxication_level: t >= 48 && t < 60 ? 2 : 0,
      },
      state: {
        locomotion: seated ? 'ACTOR_LOCOMOTION_STATE_SEATED' : 'ACTOR_LOCOMOTION_STATE_ON_FOOT',
        crew_role: seated ? 'ACTOR_CREW_ROLE_PILOT' : 'ACTOR_CREW_ROLE_UNSPECIFIED',
        seat_name: seated ? 'Pilot' : '',
        uec_balance: 251337 + (t >= 44 ? 18500 : 0) + Math.floor((Date.now() - startMs) / (LOOP * 1000)) * 18500,
        location: { hierarchy: place, armistice_zone: t < 8 },
        tracked_contract: t < 45 ? {
          revision: done + 1,
          details: {
            contract_id: 'mock_delivery', title: 'Priority Medical Delivery', giver_name: 'Covalex',
            current_objective: { text: done === 0 ? 'Travel to Orison' : 'Deliver 1/1 crate to Orison' },
            objectives_completed: done, objectives_total: 2, ends_at_unix_ms: startMs + 3600e3,
          },
        } : null,
        crime_stat: 0,
        player_name: 'MockPilot',
      },
      environment: { external_temperature: 21, ambient_radiation_rate: 0, breathable_atmosphere: true },
    },
  };

  if (seated) {
    // In the fight the ship takes one hit every 1.25 s, each on the next shield face round.
    const step = fight ? Math.floor((t - 32) / 1.25) : 0;
    const faces = [0, 1, 2, 3].map((i) => (fight ? Math.max(0.04, 1 - 0.38 * Math.floor((step + 3 - i) / 4)) : 1));
    const shield = faces.reduce((a, b) => a + b, 0) / 4;
    const on = (active, enabled = true) => ({ enabled, active });
    const A = (bad, flash) => 'ANNUNCIATOR_STATE_' + (bad ? (flash ? 'MAJOR_FLASHING' : 'MINOR_ON') : 'NOMINAL');
    frame.vehicle = {
      state: {
        name: 'Cutlass Red', class_name: 'DRAK_Cutlass_Red', manufacturer: 'Drake Interplanetary', type: 'VEHICLE_TYPE_SPACESHIP',
        health: fight ? 1 - 0.065 * Math.max(0, step - 1) : t >= 42 ? 0.55 : 1,
        shields: { level: shield, faces },
        power: { powerplants: true, engines: true, weapons: !inQt, coolers: true, life_support: true, gravity_generators: true, sensors: true, shield_generators: true, shield_emitters: !inQt },
        annunciators: {
          pwr: A(false), wpn: A(false), thr: A(false), shld: A(fight && shield < 0.4, true), cool: A(false),
          qdrv: A(false), radr: A(false), prox: A(false), hit: A(fight, true), misl: A(t >= 36 && t < 39, true),
        },
        flight: {
          state: { is_landed: t < 11 },
          settings: {
            ifcs_coupled: on(!fight), ifcs_cruise_mode: on(t >= 30 && t < 32), ifcs_speed_limiter: on(false), ifcs_g_safe: on(true), ifcs_esp: on(fight),
            ifcs_proximity_assist: on(false, false), ifcs_gravity_compensation: on(true), ifcs_stability: on(true), ifcs_wind_compensation: on(false, false),
          },
          instruments: {
            speed: inQt ? 0 : t < 11 ? 0 : 180 + 60 * Math.sin(t / 2),
            hydrogen_fuel: lerp(0.9, 0.7, t / 44), quantum_fuel: lerp(0.8, 0.55, (t - 16) / 14),
            g_meter: { current: fight ? 2.5 + 2 * Math.abs(Math.sin(t * 2)) : 1, max: fight ? 5.1 : 1.2 },
            heading: (t * 9) % 360,
          },
        },
        quantum_travel: {
          state: t < 12 ? 'QUANTUM_TRAVEL_STATE_IDLE' : t < 16 ? 'QUANTUM_TRAVEL_STATE_ALIGNING'
            : inQt ? 'QUANTUM_TRAVEL_STATE_TRAVELING' : t < 34 ? 'QUANTUM_TRAVEL_STATE_COOLDOWN' : 'QUANTUM_TRAVEL_STATE_IDLE',
          spool_ratio: t < 12 ? 0 : lerp(0, 1, (t - 12) / 3),
          calibration_ratio: t < 12 ? 0 : lerp(0, 1, (t - 12) / 4),
          ...(t >= 12 && t < 30 ? { destination: loc('Orison', 'Orison') } : {}),
          ...(inQt ? { eta_seconds: 30 - t, remaining_distance_m: (30 - t) * 2.9e9 } : {}),
        },
      },
    };
    const gun = (name, ready, inPreset = true) => ({ name, is_powered: !inQt, ready_to_fire: !inQt && ready, contained_in_preset: inPreset });
    frame.weapons = {
      preset_index: 0, preset_name: 'Guns only',
      weapons: [gun('Laser repeater, left', true), gun('Laser repeater, right', true), gun('Ballistic cannon', !(fight && Math.floor(t) % 3 === 0)), gun('Missile rack', true, false)],
      countermeasures: [{ type: 'COUNTERMEASURE_TYPE_DECOY', amount: 24 }, { type: 'COUNTERMEASURE_TYPE_NOISE', amount: 12 }],
    };
  }
  return frame;
}

function startMockGame(port, passphrase) {
  const server = new grpc.Server();
  const authed = (call) => call.metadata.get('authorization')[0] === `Bearer ${passphrase}`;
  const startMs = Date.now();
  server.addService(GameTelemetryService.service, {
    TelemetryStream(call) {
      if (!authed(call)) return call.emit('error', { code: grpc.status.UNAUTHENTICATED, details: 'bad passphrase' });
      let seq = 0;
      let prevT = -1;
      const timer = setInterval(() => {
        const t = ((Date.now() - startMs) / 1000) % LOOP;
        call.write(frameAt(++seq, t, startMs, prevT));
        prevT = t;
      }, 50);
      call.on('cancelled', () => clearInterval(timer));
      call.on('close', () => clearInterval(timer));
    },
    ListTriggerableActions(call, cb) { cb(null, { actions: [] }); },
    TriggerGameAction(call, cb) { cb(null, { status: 'TRIGGER_GAME_ACTION_STATUS_UNKNOWN_ACTION', message: 'mock' }); },
  });
  return new Promise((resolve, reject) => {
    server.bindAsync(`127.0.0.1:${port}`, grpc.ServerCredentials.createInsecure(), (err) => (err ? reject(err) : resolve(server)));
  });
}

module.exports = { startMockGame };
