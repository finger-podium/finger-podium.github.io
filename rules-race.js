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
  const POOL = 50;
  const PULL = 0.62;            // m/s a whole stroke adds
  const FULL = 0.85;            // part of the ring from which a stroke is whole
  const REST_AFTER = 0.75;      // seconds without stroking before the head comes up
  define({
    id: 'swimming', name: '100M FREESTYLE', kind: 'time', start: true, distance: 100, FULL, POOL,
    rival: times(28.8, 2),
    create: (env) => racer(env, { air: 1, last: null, hold: null, turned: false, breathing: 0, resting: false, idle: 0, arms: 0 }),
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
      s.idle = 0;
      s.arms++;
      if (strength === 1) say(s, 'FULL STROKE');
      else say(s, 'TOO SOON', false);
    },
    step(s, dt, input) {
      // Breathing: stop stroking a moment and the head comes up, or tilt sideways without
      // stopping. Either fills the lungs; the water slows the swimmer down meanwhile.
      s.idle += dt;
      if (s.hold) s.hold.t += dt;
      s.resting = s.idle > REST_AFTER && s.air < 0.99;
      const tilted = input.tiltX !== null && Math.abs(input.tiltX) > 14 ? Math.sign(input.tiltX) : 0;
      s.breathing = tilted || (s.resting ? 1 : 0);
      s.air = clamp(s.air + (s.breathing ? 0.9 : -0.09 / s.ease) * dt);
      const drag = 0.5 + (tilted ? 0.45 : 0) + (s.air < 0.01 ? 1.6 : 0);
      s.speed = Math.max(0, s.speed - drag * dt * (0.5 + s.speed / 3));
      if (!s.turned && s.s >= POOL) { // touched the wall without a flip turn
        s.turned = true;
        s.speed *= 0.35;
        say(s, 'SLOW TURN', false);
      }
      advance(s, dt, 100);
    },
    act(s, a) {
      if (a.type === 'flick' && !s.turned && s.s > POOL - 6) {
        const q = near(s.s, POOL - 1.5, 4);
        s.turned = true;
        s.hold = null;
        s.s = POOL + 0.01;
        s.speed = 2.4 + 2.2 * q;
        say(s, q > 0.5 ? 'GREAT TURN!' : 'OK TURN', q > 0.5);
      } else if (a.type === 'press') this.stroke(s, a.side);
    },
    bot(s) {
      const actions = [];
      if (s.s > POOL - 2.5 && !s.turned) actions.push({ type: 'flick' });
      else if (s.air < 0.2) s.catching = true;
      if (s.air > 0.9) s.catching = false;
      if (!actions.length && !s.catching && this.fill(s) >= 0.99) {
        actions.push({ type: 'press', side: s.last === 'left' ? 'right' : 'left' });
      }
      return { input: { tiltX: 0 }, actions };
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
    rival: times(15.3, 2),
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

  // The paddle goes in one side at a time, a button for each: left, then right. A
  // stroke rushed before the blade is back pulls less. Tilting steers through the gates.
  const COURSE = 150, GATES = 10, MISS = 2;
  const REACH = 1.2, VTOP = 7.5; // what a stroke adds, less the closer to this speed
  const RECOVER = 0.28;          // seconds the blade takes to come back
  define({
    id: 'canoe', name: 'CANOE SLALOM', kind: 'time', start: true, distance: COURSE, GATES, MISS,
    rival: times(38.5, 3),
    create(env) {
      const gates = Array.from({ length: GATES }, (_, i) => ({
        at: 16 + i * 13.5, x: (i % 2 ? 1 : -1) * (0.35 + env.rng() * 0.5), passed: null,
      }));
      return racer(env, { gates, x: 0, last: null, penalty: 0, paddle: 0, since: RECOVER });
    },
    // Half width of a gate, in the same units as x (-1..1 across the river).
    gap: (s) => 0.23 * s.ease,
    stroke(s, side) {
      const alternate = s.last !== side;
      const ready = clamp(s.since / RECOVER) ** 2;
      s.speed += REACH * Math.max(0, 1 - s.speed / VTOP) * (alternate ? 1 : 0.35) * ready;
      s.since = 0;
      s.buzz = 25;
      s.last = side;
      s.paddle = 0.35;
    },
    step(s, dt, input) {
      s.paddle = Math.max(0, s.paddle - dt);
      s.since += dt;
      const current = Math.sin(s.s / 9) * 0.22;
      s.x = clamp(s.x + (clamp((input.tiltX || 0) / 20, -1.3, 1.3) * 0.9 + current) * dt, -1, 1);
      s.speed = Math.max(1.6, s.speed - (0.3 + s.speed * 0.22) * dt); // the river carries it
      for (const g of s.gates) {
        if (g.passed !== null || s.s + s.speed * dt < g.at) continue;
        g.passed = Math.abs(s.x - g.x) < this.gap(s);
        if (g.passed) say(s, 'CLEAN GATE');
        else { s.penalty += MISS; s.buzz = 150; say(s, `MISSED +${MISS}S`, false); }
      }
      advance(s, dt, COURSE);
    },
    act(s, a) {
      if (a.type === 'press' || (a.type === 'stroke' && a.key)) this.stroke(s, a.side);
    },
    bot(s) {
      const gate = s.gates.find((g) => g.passed === null);
      s.beats = s.beats || 0;
      const actions = [];
      if (s.time > s.beats * 0.3) {
        actions.push({ type: 'stroke', key: true, side: s.beats % 2 ? 'left' : 'right' });
        s.beats++;
      }
      return { input: { tiltX: gate ? clamp((gate.x - s.x) * 60, -25, 25) : 0 }, actions };
    },
  });

  // ---------- Sailing ----------

  // Tilting steers, and the gusts drift the boat to the side they blow. Red buoys are
  // passed on their right and yellow ones on their left; each good one adds a power
  // arrow, a miss empties them.
  const FINISH = 300, BUOYS = 13, ARROWS = 5;
  const HALF = 6;          // metres from the middle to the edge of the course
  const SLIDE = 5;         // m/s sideways with the helm hard over
  const GUST = 1.2;        // m/s a full gust drifts the boat
  const CLEAR = 0.35;      // metres to leave between the boat and a buoy

  function squall(s) {
    const side = s.windTo > 0 ? -1 : s.windTo < 0 ? 1 : s.rng() < 0.5 ? -1 : 1;
    s.windTo = (s.rng() < 0.75 ? side : -side) * (0.5 + s.rng() * 0.5);
    s.change = 3.5 + s.rng() * 2.5;
    s.since = 0;
  }

  define({
    id: 'sailing', name: 'SAILING', kind: 'time', start: true, free: true, distance: FINISH, HALF, ARROWS,
    rival: times(35, 3),
    create(env) {
      let red = env.rng() < 0.5;
      const buoys = Array.from({ length: BUOYS }, (_, i) => {
        if (env.rng() < 0.8) red = !red;
        // Set so that the right side to pass is across the middle.
        const x = (red ? 1 : -1) * (-0.8 + env.rng() * 2.6);
        return { at: 28 + i * 20, x, red, passed: null };
      });
      const s = racer(env, { buoys, x: 0, helm: 0, power: 0, wind: 0, windTo: 0, change: 0, since: 0 });
      squall(s);
      return s;
    },
    step(s, dt, input) {
      s.since += dt;
      if ((s.change -= dt) <= 0) squall(s);
      s.wind += (s.windTo - s.wind) * Math.min(1, dt * 1.4);
      s.helm += (clamp((input.tiltX || 0) / 25, -1, 1) - s.helm) * Math.min(1, dt * 6);
      s.x = clamp(s.x + (s.helm * SLIDE + (s.wind * GUST) / s.ease) * dt, -HALF, HALF);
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
    // Heads for the good side of the next buoy, against the drift.
    bot(s) {
      const b = s.buoys.find((x) => x.passed === null);
      const goal = b ? b.x + (b.red ? 1.2 : -1.2) : 0;
      const helm = clamp((goal - s.x) * 0.45 - (s.wind * GUST) / s.ease / SLIDE, -1, 1);
      return { input: { tiltX: helm * 25 }, actions: [] };
    },
  });

  const api = { along };
  if (typeof module !== 'undefined') module.exports = api;
  else root.RaceRules = api;
})(this);
