// The new races: 100 m, freestyle, rowing, track cycling, speed climbing, canoe
// slalom and sailing. No DOM access.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const E = node ? require('./events.js') : root.Events;
  const { define, clamp, near, round } = E;

  // What every race keeps: distance, speed, clock and the rivals' times.
  const racer = (env, extra) => ({
    s: 0, speed: 0, time: 0, cycle: 0, done: false, mark: null, note: null, buzz: 0, flash: null,
    rivals: env.rivals, ease: env.level.ease, rng: env.rng, ...extra,
  });

  // Distance covered at `time` by a rival who finishes in `total`: slower at the start.
  const along = (distance, total, time) =>
    Math.min(distance, distance * ((time + 0.12 * total * (Math.exp((-6 * time) / total) - 1)) /
      (total + 0.12 * total * (Math.exp(-6) - 1))));

  const say = (s, text, good = true) => { s.flash = { text, good, left: 0.9 }; };

  // Moves a racer and closes the race at the line.
  function advance(s, dt, distance) {
    s.time += dt;
    const before = s.s;
    s.s += s.speed * dt;
    s.cycle += s.speed * dt * 0.34;
    if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
    if (s.s >= distance) {
      const part = (distance - before) / (s.s - before || 1);
      s.s = distance;
      s.done = true;
      s.mark = round(s.time - dt * (1 - part) - (s.bonus || 0) + (s.penalty || 0));
    } else if (s.time > 180) Object.assign(s, { done: true, mark: null, note: 'TIME OUT' });
  }

  const times = (base, spread) => (rng, level) => round((base + (rng() - 0.5) * spread) / level.rivals);
  const BASE = { easy: 0.98, normal: 1.05, hard: 1.1 }; // a level's rivals before the athlete's edge

  // ---------- 100 m ----------

  // The game asks for a side at random: the sooner the right one is pressed, the longer
  // the stride. The wrong one trips the athlete.
  const VMAX = 14.5, STRIDE = 5.2, AIR_DRAG = 0.33;
  const SHARP = 0.22, SLOW = 0.75; // seconds to answer for a whole stride, and for the least
  const sideAt = (rng) => (rng() < 0.5 ? 'left' : 'right');
  define({
    id: 'sprint100', name: '100M DASH', kind: 'time', start: true, distance: 100,
    rival: times(13.6, 1.2),
    create: (env) => racer(env, { ask: sideAt(env.rng), wait: 0, trip: 0, strides: 0 }),
    step(s, dt) {
      s.wait += dt;
      s.trip = Math.max(0, s.trip - dt);
      s.speed = Math.max(0, s.speed - s.speed * AIR_DRAG * dt);
      advance(s, dt, 100);
    },
    act(s, a) {
      if (a.type !== 'press' || s.trip > 0) return;
      if (a.side !== s.ask) {
        s.speed *= 0.82;
        s.trip = 0.3;
        s.buzz = 100;
        say(s, 'WRONG SIDE', false);
        return;
      }
      const quick = clamp(1 - (s.wait - SHARP * s.ease) / (SLOW - SHARP), 0.25, 1);
      s.speed += STRIDE * quick * Math.max(0, 1 - s.speed / VMAX);
      s.strides++;
      s.buzz = 35; // the next side is up
      s.ask = sideAt(s.rng);
      s.wait = 0;
    },
    bot(s) {
      return { input: {}, actions: s.wait > 0.2 && !s.trip ? [{ type: 'press', side: s.ask }] : [] };
    },
  });

  // ---------- 100 m freestyle ----------

  // The arms take turns, a tap for each stroke: the ring around the next button fills
  // while the other arm pulls, and a tap on a full ring gives the whole stroke.
  const PULL = 0.62;            // m/s a whole stroke adds
  const FULL = 0.85;            // part of the ring from which a stroke is whole
  define({
    id: 'swimming', name: '100M FREESTYLE', kind: 'time', start: true, distance: 100, FULL,
    rival: times(29, 2.2),
    create: (env) => racer(env, { last: null, hold: null, arms: 0 }),
    // Seconds a whole stroke takes: quicker the faster the swimmer goes.
    length: (s) => 0.58 - 0.04 * s.speed,
    // The part of the stroke done, 1 or more when the other arm is ready.
    fill: (s) => (s.hold ? s.hold.t / s.hold.length : 1),
    stroke(s, side) {
      if (s.last === side) { say(s, 'USE THE OTHER ARM', false); return; }
      const whole = FULL - (s.ease - 1) * 0.3;
      const fill = this.fill(s);
      const strength = fill >= whole ? 1 : (fill / whole) ** 2 * 0.6; // rushed strokes slip
      s.speed = Math.min(4.6, s.speed + PULL * strength);
      s.hold = { side, t: 0, length: this.length(s) };
      s.last = side;
      s.arms++;
      if (strength === 1) say(s, 'FULL STROKE');
      else say(s, 'TOO SOON', false);
    },
    step(s, dt) {
      if (s.hold) s.hold.t += dt;
      s.speed = Math.max(0, s.speed - 0.5 * dt * (0.5 + s.speed / 3)); // the water holds him back
      advance(s, dt, 100);
    },
    act(s, a) {
      if (a.type === 'press') this.stroke(s, a.side);
    },
    bot(s) {
      const actions = [];
      if (this.fill(s) >= 0.99) actions.push({ type: 'press', side: s.last === 'left' ? 'right' : 'left' });
      return { input: {}, actions };
    },
  });

  // ---------- Rowing ----------

  // The cox calls an oar at random: left, right or both. The sooner the right swipe
  // comes, the harder the boat is pushed; the wrong one drags it.
  const PARTNER = 0.25;     // seconds a hand waits for the other one
  const ROW = 2.5;          // m/s a perfect answer adds, less the closer to the top
  const ROW_TOP = 8.5;
  const QUICK = 0.35, LATE = 1.4; // seconds to answer for a whole stroke, and for the least
  const READY = 0.2;        // seconds the blades take to come back
  const OARS = ['left', 'right', 'both'];
  function call(s) {
    const others = OARS.filter((o) => o !== s.ask);
    s.ask = others[Math.floor(s.rng() * others.length)];
    s.wait = 0;
  }

  define({
    id: 'rowing', name: 'ROWING', kind: 'time', start: true, distance: 200,
    rival: times(40.5, 2.4),
    create: (env) => {
      const s = racer(env, { ask: null, wait: 0, pause: 0, pending: null, oars: { left: 0, right: 0 } });
      call(s);
      return s;
    },
    // One answer: 'left', 'right' or 'both'.
    row(s, oar) {
      if (s.pause > 0) return;
      s.oars = { left: oar === 'right' ? 0 : 0.4, right: oar === 'left' ? 0 : 0.4 };
      if (oar !== s.ask) {
        s.speed *= 0.85;
        s.pause = 0.35;
        s.buzz = 100;
        say(s, 'WRONG OAR', false);
        return;
      }
      const quick = clamp(1 - (s.wait - QUICK * s.ease) / (LATE - QUICK), 0.35, 1);
      s.speed += ROW * quick * Math.max(0, 1 - s.speed / ROW_TOP);
      if (quick > 0.9) say(s, 'PERFECT');
      else if (quick < 0.45) say(s, 'TOO SLOW', false);
      s.pause = READY;
      s.buzz = 30;
      call(s);
    },
    step(s, dt) {
      for (const side of ['left', 'right']) s.oars[side] = Math.max(0, s.oars[side] - dt);
      if (s.pause > 0) s.pause -= dt;
      else s.wait += dt;
      // A hand alone, once the other had time to join it.
      if (s.pending && (s.pending.t += dt) > PARTNER) {
        const { side } = s.pending;
        s.pending = null;
        this.row(s, side);
      }
      s.speed = Math.max(0, s.speed - (0.2 + s.speed * 0.08) * dt);
      advance(s, dt, 200);
    },
    // A button for each oar and one for both; two fingers on the side ones count as
    // both too. The keys answer at once.
    act(s, a) {
      if (a.type === 'both' || (a.type === 'press' && a.oar === 'both')) {
        s.buzz = 20;
        s.pending = null;
        this.row(s, 'both');
      } else if (a.type === 'stroke' && a.key) this.row(s, a.side);
      else if (a.type === 'press' && a.oar) {
        s.buzz = 20; // every press is felt
        if (s.pending && s.pending.side !== a.oar) {
          s.pending = null;
          this.row(s, 'both');
        } else if (s.ask === 'both') s.pending = { side: a.oar, t: 0 };
        else this.row(s, a.oar);
      }
    },
    bot(s) {
      if (s.pause > 0 || s.wait < 0.3) return { input: {}, actions: [] };
      return { input: {}, actions: [s.ask === 'both' ? { type: 'both' } : { type: 'stroke', side: s.ask, key: true }] };
    },
  });

  // ---------- Track cycling ----------

  const PEDAL = 0.12;   // cadence added by one turn of a foot
  const SLOWING = 0.9; // how fast the cadence falls, per second
  const SWEET = 0.62;  // middle of the green cadence
  define({
    id: 'cycling', name: 'TRACK CYCLING', kind: 'time', start: true, distance: 500,
    rival: times(40.5, 3),
    create: (env) => racer(env, { cadence: 0, legs: 1, last: null, turns: 0, beat: 0 }),
    // The green part of the cadence, as [from, to].
    green: (s) => [SWEET - 0.16 * s.ease, SWEET + 0.16 * s.ease],
    step(s, dt) {
      const [from, to] = this.green(s);
      s.cadence *= Math.exp(-SLOWING * dt);
      const over = Math.max(0, s.cadence - to);
      const green = s.cadence >= from && !over;
      // Only spinning too fast burns the legs; holding the green or easing off rests them.
      s.legs = clamp(s.legs + (over ? -(0.05 + over * 0.7) : green ? 0.02 : 0.06) * dt);
      const push = Math.min(1, s.cadence / from);
      const top = s.cadence < 0.05 ? 0
        : (5 + 8.5 * push) * (0.8 + 0.2 * s.legs) + (green ? 1 : 0) + over * 3 * s.legs;
      s.speed += (top - s.speed) * Math.min(1, dt * (top > s.speed ? 0.9 : 0.45));
      advance(s, dt, this.distance);
    },
    act(s, a) {
      if (a.type !== 'press' || a.side === s.last) return;
      s.last = a.side;
      s.turns++;
      s.cadence = Math.min(1, s.cadence + PEDAL);
    },
    bot(s, dt) {
      s.beat += dt;
      if (s.beat < 0.07 || s.cadence > SWEET - PEDAL / 2) return { input: {}, actions: [] };
      s.beat = 0;
      return { input: {}, actions: [{ type: 'press', side: s.last === 'left' ? 'right' : 'left' }] };
    },
  });

  // ---------- Speed climbing ----------

  // The next hold lights up somewhere on the wall and has to be touched: a left one, a
  // right one, or two red ones at once.
  const HOLDS = 30;
  const TOGETHER = 0.4; // seconds the second finger has to join the first
  define({
    id: 'climbing', name: 'SPEED CLIMBING', kind: 'time', start: true, distance: 15,
    // Much quicker rivals on each level: a good climber needs about 0.52, 0.4 and 0.35 s a hold.
    rival: (rng, level) => round(({ easy: 16.4, normal: 13, hard: 11 }[level.name] + (rng() - 0.5) * 1.4)
      / (level.rivals / BASE[level.name])),
    create(env) {
      // Every sixth hold needs both hands. x: how far from the middle of the wall, 0..1.
      const holds = Array.from({ length: HOLDS }, (_, i) =>
        (i % 6 === 5 ? 'both' : env.rng() < 0.5 ? 'left' : 'right'));
      const spread = holds.map(() => env.rng());
      return racer(env, { holds, spread, next: 0, slip: 0, hands: {}, y: 0, wait: 0 });
    },
    // side: 'left', 'right', 'both' or 'miss' (a touch that hit no lit hold).
    grab(s, side) {
      if (s.slip > 0 || s.next >= HOLDS) return;
      const need = s.holds[s.next];
      if (side === 'miss' || (need !== 'both' && side !== need)) {
        s.slip = 0.55 / s.ease;
        if (side !== 'miss') s.next = Math.max(0, s.next - 1);
        s.hands = {};
        s.buzz = 120;
        say(s, 'SLIP!', false);
        return;
      }
      if (need === 'both') {
        if (side !== 'both') {
          s.hands[side] = s.time;
          const other = s.hands[side === 'left' ? 'right' : 'left'];
          if (other === undefined || s.time - other > TOGETHER) return;
        }
        say(s, 'LEAP!');
      }
      s.hands = {};
      s.next++;
    },
    step(s, dt) {
      s.slip = Math.max(0, s.slip - dt);
      const goal = (s.next / HOLDS) * 15;
      const before = s.y;
      s.y += (goal - s.y) * Math.min(1, dt * 14);
      s.speed = (s.y - before) / dt;
      s.time += dt;
      s.cycle += dt;
      if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
      s.s = s.y;
      if (s.next >= HOLDS) Object.assign(s, { done: true, mark: round(s.time), s: 15, y: 15 });
      else if (s.time > 90) Object.assign(s, { done: true, mark: null, note: 'TIME OUT' });
    },
    // A touch carries `hit`, what it landed on; a key carries its side.
    act(s, a) {
      if (a.type === 'press') this.grab(s, a.hit || a.side);
      if (a.type === 'both') this.grab(s, 'both');
    },
    bot(s) {
      s.wait = s.wait || 0.3;
      if (s.time < s.wait) return { input: {}, actions: [] };
      s.wait = s.time + 0.3;
      const need = s.holds[s.next];
      return { input: {}, actions: [need === 'both' ? { type: 'both' } : { type: 'press', side: need }] };
    },
  });

  // ---------- Canoe slalom ----------

  // Two buttons: each touch is a stroke that moves the boat to that side, and holding
  // one keeps it going that way. The river carries it; a stroke rushed before the blade
  // is back pushes less. The rivals share the water: running into one from behind costs
  // speed, and one that runs into us from behind shoves us ahead, as in a car race.
  const COURSE = 150, GATES = 10, MISS = 2;
  const REACH = 1.2, VTOP = 7.5; // what a stroke adds, less the closer to this speed
  const RECOVER = 0.28;          // seconds the blade takes to come back
  const HELM = 0.8;              // river widths (half) per second while a button is held
  const KICK = 0.6, SETTLE = 5;  // sideways push of a stroke, and how fast it fades
  const LANES = [-0.72, -0.4, 0.4, 0.72, -0.28]; // where each rival likes to paddle
  const BEAM = 0.24, LENGTH = 3; // two boats touch this close: across and along (m)
  const SHOVE = 2.4;             // m/s a hit from behind adds
  const GRACE = 1.5;             // s at the start with no contact

  // The line through the gates, `at` metres down the river.
  function racingLine(gates, at) {
    let from = { at: 0, x: 0 };
    for (const g of gates) {
      if (at <= g.at) return from.x + (g.x - from.x) * (1 - Math.cos((Math.PI * (at - from.at)) / (g.at - from.at))) / 2;
      from = g;
    }
    return from.x;
  }

  // Moves the rivals along their finishing times and settles who ran into whom.
  function traffic(s, dt) {
    for (const r of s.boats) {
      const before = r.s;
      r.s = along(COURSE, r.total, s.time);
      r.speed = (r.s - before) / dt;
      r.bump *= Math.exp(-3 * dt);
      r.x = clamp(racingLine(s.gates, r.s) * 0.7 + r.lane * 0.75 + r.bump
        + Math.sin(r.s / 6 + r.lane * 9) * 0.12, -0.95, 0.95);
      const ds = r.s - s.s, dx = r.x - s.x;
      const near = Math.abs(ds) < LENGTH && Math.abs(dx) < BEAM && r.s < COURSE;
      if (!near) { r.touching = false; continue; }
      if (r.touching || s.time < GRACE) continue;
      const away = dx < 0 ? -1 : 1;
      if (ds < 0 && r.speed > s.speed) { // from behind: a free push
        s.speed = Math.min(VTOP, Math.max(s.speed, r.speed) + SHOVE);
        say(s, 'PUSHED AHEAD!');
        s.buzz = 80;
      } else if (ds >= 0 && s.speed > r.speed) { // into the one in front
        s.speed *= 0.5;
        s.x = clamp(s.x - away * 0.18, -1, 1);
        say(s, 'CRASH!', false);
        s.buzz = 180;
      } else continue;
      r.touching = true;
      r.bump += away * 0.3;
    }
  }
  define({
    id: 'canoe', name: 'CANOE SLALOM', kind: 'time', start: true, distance: COURSE, GATES, MISS,
    rival: times(42, 3),
    create(env) {
      const gates = Array.from({ length: GATES }, (_, i) => ({
        at: 16 + i * 13.5, x: (i % 2 ? 1 : -1) * (0.35 + env.rng() * 0.5), passed: null,
      }));
      const boats = (env.rivals || []).filter(Boolean).map((total, i) => ({
        total, lane: LANES[i % LANES.length], x: LANES[i % LANES.length], s: 0, speed: 0, bump: 0, touching: false,
      }));
      return racer(env, { gates, boats, x: 0, last: null, penalty: 0, paddle: 0, since: RECOVER, kick: 0, steer: 0 });
    },
    // Half width of a gate, in the same units as x (-1..1 across the river).
    gap: (s) => 0.23 * s.ease,
    stroke(s, side) {
      const ready = clamp(s.since / RECOVER) ** 2;
      s.speed += REACH * Math.max(0, 1 - s.speed / VTOP) * ready;
      s.kick = side === 'left' ? -KICK : KICK;
      s.since = 0;
      s.buzz = 25;
      s.last = side;
      s.paddle = 0.35;
    },
    step(s, dt, input) {
      s.paddle = Math.max(0, s.paddle - dt);
      s.since += dt;
      const current = Math.sin(s.s / 9) * 0.22;
      s.steer = clamp(input.steer || 0, -1, 1); // the button being held
      s.x = clamp(s.x + (s.steer * HELM + s.kick + current) * dt, -1, 1);
      s.kick *= Math.exp(-SETTLE * dt);
      s.speed = Math.max(1.6, s.speed - (0.3 + s.speed * 0.22) * dt); // the river carries it
      for (const g of s.gates) {
        if (g.passed !== null || s.s + s.speed * dt < g.at) continue;
        g.passed = Math.abs(s.x - g.x) < this.gap(s);
        if (g.passed) say(s, 'CLEAN GATE');
        else { s.penalty += MISS; s.buzz = 150; say(s, `MISSED +${MISS}S`, false); }
      }
      advance(s, dt, COURSE);
      if (!s.done) traffic(s, dt);
    },
    act(s, a) {
      if (a.type === 'press' || (a.type === 'stroke' && a.key)) this.stroke(s, a.side);
    },
    bot(s) {
      const gate = s.gates.find((g) => g.passed === null);
      s.beats = s.beats || 0;
      const actions = [];
      const off = gate ? gate.x - s.x : 0;
      if (s.time > s.beats * 0.3) { // strokes towards the gate, or one each side when lined up
        const side = Math.abs(off) > 0.08 ? (off < 0 ? 'left' : 'right') : s.beats % 2 ? 'left' : 'right';
        actions.push({ type: 'stroke', key: true, side });
        s.beats++;
      }
      return { input: { steer: clamp(off * 4, -1, 1) }, actions };
    },
  });

  // ---------- Sailing ----------

  // Tilting steers. The buoys zigzag across the course: red ones are passed on their
  // right and yellow ones on their left; each good one adds a power arrow, a miss
  // empties them.
  const FINISH = 300, BUOYS = 13, ARROWS = 5;
  const HALF = 6;          // metres from the middle to the edge of the course
  const SLIDE = 6;         // m/s sideways with the helm hard over
  const CLEAR = 0.35;      // metres to leave between the boat and a buoy

  define({
    id: 'sailing', name: 'SAILING', kind: 'time', start: true, free: true, distance: FINISH, HALF, ARROWS,
    rival: times(37.8, 3),
    create(env) {
      let side = env.rng() < 0.5 ? -1 : 1;
      const buoys = Array.from({ length: BUOYS }, (_, i) => {
        side = -side;
        const x = side * (1.2 + env.rng() * 2.3);
        // Most have to be rounded on the outside: the widest turn.
        const red = env.rng() < 0.8 ? side > 0 : side < 0;
        return { at: 28 + i * 20, x, red, passed: null };
      });
      return racer(env, { buoys, x: 0, helm: 0, power: 0 });
    },
    step(s, dt, input) {
      s.helm += (clamp((input.tiltX || 0) / 25, -1, 1) - s.helm) * Math.min(1, dt * 6);
      s.x = clamp(s.x + s.helm * SLIDE * dt, -HALF, HALF);
      const top = 7 + 1.2 * s.power;
      s.speed += (top - s.speed) * Math.min(1, dt * 0.9);
      for (const b of s.buoys) {
        if (b.passed !== null || s.s + s.speed * dt < b.at) continue;
        b.passed = (b.red ? s.x - b.x : b.x - s.x) > CLEAR;
        if (b.passed) {
          s.power = Math.min(ARROWS, s.power + 1);
          s.buzz = 30;
          say(s, 'POWER UP');
        } else {
          s.power = 0;
          s.buzz = 150;
          say(s, 'WRONG SIDE', false);
        }
      }
      advance(s, dt, FINISH);
    },
    act() {}, // the sensor does it all
    // Heads for the good side of the next buoy.
    bot(s) {
      const b = s.buoys.find((x) => x.passed === null);
      const goal = b ? b.x + (b.red ? 1 : -1) : 0;
      const helm = clamp((goal - s.x) * 0.9, -1, 1);
      return { input: { tiltX: helm * 25 }, actions: [] };
    },
  });

  const api = { along };
  if (typeof module !== 'undefined') module.exports = api;
  else root.RaceRules = api;
})(this);
