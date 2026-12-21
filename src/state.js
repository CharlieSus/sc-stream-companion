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
