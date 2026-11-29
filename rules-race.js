// The new races: 100 m, freestyle, rowing, track cycling, speed climbing and canoe
// slalom. No DOM access.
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

  // Two buttons in turn: every change of side is a stride, and the faster they come the
  // faster the athlete. A stride adds less the closer the speed is to the limit.
  const VMAX = 16.4, STRIDE = 3, AIR_DRAG = 0.9;
  define({
    id: 'sprint100', name: '100M DASH', kind: 'time', start: true, distance: 100,
    rival: times(11.1, 1),
    create: (env) => racer(env, { last: null, strides: 0 }),
    step(s, dt) {
      s.speed = Math.max(0, s.speed - s.speed * AIR_DRAG * dt);
      advance(s, dt, 100);
    },
    act(s, a) {
      if (a.type !== 'press' || a.side === s.last) return; // the same button twice is no stride
      s.last = a.side;
      s.strides++;
      s.speed += STRIDE * Math.max(0, 1 - s.speed / VMAX);
    },
    bot(s) {
      const due = Math.floor(s.time * 8.5) > s.strides;
      return { input: {}, actions: due ? [{ type: 'press', side: s.last === 'left' ? 'right' : 'left' }] : [] };
    },
  });

  // ---------- 100 m freestyle ----------

  const POOL = 50;
  define({
    id: 'swimming', name: '100M FREESTYLE', kind: 'time', start: true, distance: 100,
    rival: times(25.8, 2.4),
    create: (env) => racer(env, {
      air: 1, last: null, circles: { left: 0, right: 0 }, turned: false, breathing: 0, arms: 0,
    }),
    // One arm stroke: alternating arms pulls twice as much as repeating one.
    stroke(s, side) {
      const alternate = s.last !== side;
      s.speed = Math.min(4.6, s.speed + (alternate ? 0.62 : 0.28));
      s.last = side;
      s.arms++;
    },
    step(s, dt, input) {
      // Breathing: tilt sideways. It fills the lungs but costs speed.
      s.breathing = input.tiltX !== null && Math.abs(input.tiltX) > 14 ? Math.sign(input.tiltX) : 0;
      s.air = clamp(s.air + (s.breathing ? 0.9 : -0.11 / s.ease) * dt);
      const drag = 0.55 + (s.breathing ? 0.45 : 0) + (s.air < 0.01 ? 1.6 : 0);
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
        s.s = POOL + 0.01;
        s.speed = 2.4 + 2.2 * q;
        say(s, q > 0.5 ? 'GREAT TURN!' : 'OK TURN', q > 0.5);
      } else if (a.type === 'swipe' || a.type === 'stroke') this.stroke(s, a.side);
    },
    bot(s) {
      const actions = [];
      if (s.s > POOL - 2.5 && !s.turned) actions.push({ type: 'flick' });
      else if (Math.floor(s.time * 4.4) > s.arms) actions.push({ type: 'stroke', side: s.arms % 2 ? 'left' : 'right' });
      return { input: { tiltX: s.air < 0.35 ? 30 : 0 }, actions };
    },
  });

  // ---------- Rowing ----------

  // Each oar pushes as much as its swipe is long: pulling harder on one side turns the
  // boat to the other, which is how it is held in its lane against the wind. Strokes cost
  // energy that comes back slowly, so it pays to save it for the finish.
  const PARTNER = 0.25;     // seconds a hand waits for the other one
  const CATCH = 0.45;       // seconds the blades need to be ready for a full stroke
  const TURN = 0.2;         // radians a stroke turns for a whole oar of difference
  const EVEN_OARS = 0.08;   // difference between the oars that does not turn the boat
  const KEEL = 0.5;         // how fast the boat straightens by itself, per second
  const WIND_TURN = 0.065;  // radians per second a full wind turns the boat
  const WIND_PUSH = 0.18;   // m/s a full wind carries it sideways
  const LANE = 1.35;        // metres the boat may leave the middle before a buoy
  const COST = 0.07;        // energy of one stroke at full strength
  const REST = 0.07;        // energy recovered per second
  const TIRED = 0.3;        // energy under which the strokes lose strength...
  const SPENT = 0.1;        // ...down to this share of it with nothing left

  // A gust: how hard (-1..1, positive pushes to the right) and for how long.
  function gust(s) {
    const side = s.windTo > 0 ? -1 : s.windTo < 0 ? 1 : s.rng() < 0.5 ? -1 : 1;
    s.windTo = (s.rng() < 0.8 ? side : -side) * (0.5 + s.rng() * 0.5);
    s.change = 4 + s.rng() * 4;
    s.since = 0; // seconds this gust has been blowing
  }

  define({
    id: 'rowing', name: 'ROWING', kind: 'time', start: true, distance: 200, LANE, TIRED,
    rival: times(40.4, 2.4),
    create: (env) => {
      const s = racer(env, {
        clock: 0, hands: {}, stroke: 9, streak: 0, energy: 1, x: 0, heading: 0,
        wind: 0, windTo: 0, change: 0, since: 0, bump: 0, oars: { left: 0, right: 0 },
      });
      gust(s);
      return s;
    },
    // One stroke. sync: 0..1, how together the hands came; left and right: 0..1, how
    // strong each oar pulled (0: it did not).
    pull(s, sync, left, right) {
      const both = left > 0 && right > 0;
      const power = both ? (left + right) / 2 : left + right;
      const ready = clamp(s.stroke / CATCH, 0.3, 1);
      const strength = s.energy >= TIRED ? 1 : SPENT + (1 - SPENT) * (s.energy / TIRED) ** 2;
      s.stroke = 0;
      s.oars = { left, right };
      s.energy = clamp(s.energy - COST * power * (both ? 1 : 0.5));
      const even = both && sync > 0.7;
      s.streak = even ? s.streak + 1 : 0;
      const gain = 1.2 * power * ready * strength * (both ? 0.55 + 0.45 * sync : 0.4);
      s.speed = Math.min(7.2, s.speed + gain + Math.min(0.25, s.streak * 0.03) * power);
      // The stronger oar on the left turns the boat to the right.
      const apart = left - right;
      const turn = Math.sign(apart) * Math.max(0, Math.abs(apart) - EVEN_OARS);
      s.heading = clamp(s.heading + turn * TURN, -0.5, 0.5);
      if (strength < 0.7) say(s, 'TIRED!', false);
      else if (both) say(s, even ? 'IN SYNC!' : 'OUT OF SYNC', even);
      if (even) s.buzz = 25;
    },
    step(s, dt) {
      s.clock += dt;
      s.stroke += dt;
      const { left, right } = s.hands;
      if (left && right) {
        const apart = Math.abs(left.at - right.at);
        const sync = clamp(1 - Math.max(0, apart - 0.07) / (0.2 * s.ease));
        this.pull(s, sync, left.power, right.power);
        s.hands = {};
      } else if ((left || right) && s.clock - (left || right).at > PARTNER) {
        this.pull(s, 0, left ? left.power : 0, right ? right.power : 0);
        s.hands = {};
      }
      s.energy = clamp(s.energy + REST * dt);
      s.speed = Math.max(0, s.speed - (0.25 + s.speed * s.speed * 0.045) * dt);
      // The wind turns the boat and carries it; the keel brings it back straight.
      s.since += dt;
      if ((s.change -= dt) <= 0) gust(s);
      s.wind += (s.windTo - s.wind) * Math.min(1, dt * 1.5);
      const blow = s.wind / s.ease;
      const moving = Math.min(1, s.speed / 2);
      s.heading += (blow * WIND_TURN - s.heading * KEEL) * dt * moving;
      s.x += (s.speed * Math.sin(s.heading) + blow * WIND_PUSH * moving) * dt;
      s.bump = Math.max(0, s.bump - dt);
      if (Math.abs(s.x) > LANE) { // into the buoys
        const side = Math.sign(s.x);
        s.x = side * LANE;
        if (!s.bump) {
          s.speed *= 0.6;
          s.streak = 0;
          s.bump = 1;
          s.buzz = 120;
          say(s, 'BUOY!', false);
        }
        s.heading = -side * 0.06;
      }
      advance(s, dt, 200);
    },
    act(s, a) {
      if (a.type === 'swipe' && a.dir === 'down') {
        s.hands[a.side] = { at: s.clock, power: clamp(((a.length || 80) - 10) / 70, 0.25, 1) };
      } else if (a.type === 'stroke' && a.key) s.hands[a.side] = { at: s.clock, power: 1 };
      else if (a.type === 'both') { s.hands = {}; this.pull(s, 1, 1, 1); }
      else if (a.type === 'oars') { s.hands = {}; this.pull(s, 1, a.left, a.right); }
    },
    // Rows steadily, saves for the sprint and steers with the oars.
    bot(s) {
      if (s.stroke <= (s.s > 100 ? 0.55 : 0.75)) return { input: {}, actions: [] };
      const want = -s.x * 0.12 - s.wind * 0.1;
      const steer = clamp((want - s.heading) * 4, -0.5, 0.5);
      const left = 1 + Math.min(0, steer), right = 1 - Math.max(0, steer);
      return { input: {}, actions: [{ type: 'oars', left, right }] };
    },
  });

  // ---------- Track cycling ----------

  const PEDAL = 0.14;  // cadence added by one turn of a foot
  const SLOWING = 1.4; // how fast the cadence falls, per second
  const SWEET = 0.62;  // middle of the green cadence
  define({
    id: 'cycling', name: 'TRACK CYCLING', kind: 'time', start: true, distance: 500,
    rival: times(41.8, 3),
    create: (env) => racer(env, { cadence: 0, legs: 1, last: null, turns: 0, beat: 0 }),
    // The green part of the cadence, as [from, to].
    green: (s) => [SWEET - 0.13 * s.ease, SWEET + 0.13 * s.ease],
    step(s, dt) {
      const [from, to] = this.green(s);
      s.cadence *= Math.exp(-SLOWING * dt);
      const over = Math.max(0, s.cadence - to);
      const green = s.cadence >= from && !over;
      // Spinning too fast burns the legs; taking it easy rests them.
      s.legs = clamp(s.legs + (over ? -(0.08 + over * 0.9) : green ? -0.012 : 0.04) * dt);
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

  const HOLDS = 30;
  define({
    id: 'climbing', name: 'SPEED CLIMBING', kind: 'time', start: true, distance: 15,
    rival: times(9.6, 1.4),
    create(env) {
      // Left and right holds; every sixth one needs both hands.
      const holds = Array.from({ length: HOLDS }, (_, i) =>
        (i % 6 === 5 ? 'both' : env.rng() < 0.5 ? 'left' : 'right'));
      return racer(env, { holds, next: 0, slip: 0, hands: {}, y: 0, wait: 0 });
    },
    grab(s, side) {
      if (s.slip > 0 || s.next >= HOLDS) return;
      const need = s.holds[s.next];
      if (need === 'both') {
        if (side !== 'both') {
          s.hands[side] = s.time;
          const other = s.hands[side === 'left' ? 'right' : 'left'];
          if (other === undefined || s.time - other > 0.18) return;
        }
        say(s, 'LEAP!');
      } else if (side !== need) {
        s.slip = 0.7 / s.ease;
        s.next = Math.max(0, s.next - 1);
        s.buzz = 120;
        say(s, 'SLIP!', false);
        return;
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
    act(s, a) {
      if (a.type === 'press') this.grab(s, a.side);
      if (a.type === 'both') this.grab(s, 'both');
    },
    bot(s) {
      s.wait = s.wait || 0.28;
      if (s.time < s.wait) return { input: {}, actions: [] };
      s.wait = s.time + 0.28;
      const need = s.holds[s.next];
      return { input: {}, actions: [need === 'both' ? { type: 'both' } : { type: 'press', side: need }] };
    },
  });

  // ---------- Canoe slalom ----------

  const COURSE = 150, GATES = 10, MISS = 2;
  define({
    id: 'canoe', name: 'CANOE SLALOM', kind: 'time', start: true, distance: COURSE,
    rival: times(29.5, 4),
    create(env) {
      const gates = Array.from({ length: GATES }, (_, i) => ({
        at: 16 + i * 13.5, x: (i % 2 ? 1 : -1) * (0.25 + env.rng() * 0.55), passed: null,
      }));
      return racer(env, { gates, x: 0, drift: 0, last: null, penalty: 0, paddle: 0 });
    },
    stroke(s, side) {
      const alternate = s.last !== side;
      s.speed = Math.min(6, s.speed + (alternate ? 0.9 : 0.4));
      s.drift += side === 'left' ? 0.12 : -0.12; // a stroke pushes the bow away
      s.last = side;
      s.paddle = 0.3;
    },
    step(s, dt, input) {
      s.paddle = Math.max(0, s.paddle - dt);
      const current = Math.sin(s.s / 9) * 0.12;
      s.drift *= Math.exp(-3 * dt);
      s.x = clamp(s.x + (((input.tiltX || 0) / 20) * 1.2 + s.drift + current) * dt, -1, 1);
      s.speed = Math.max(1.6, s.speed - (0.3 + s.speed * 0.22) * dt); // the river carries it
      for (const g of s.gates) {
        if (g.passed !== null || s.s + s.speed * dt < g.at) continue;
        g.passed = Math.abs(s.x - g.x) < 0.24 * s.ease;
        if (g.passed) say(s, 'CLEAN GATE');
        else { s.penalty += MISS; s.buzz = 150; say(s, `MISSED +${MISS}S`, false); }
      }
      advance(s, dt, COURSE);
    },
    act(s, a) {
      if (a.type === 'press' || a.type === 'stroke') this.stroke(s, a.side);
    },
    bot(s) {
      const gate = s.gates.find((g) => g.passed === null);
      s.beats = s.beats || 0;
      const actions = [];
      if (s.time > s.beats * 0.25) {
        actions.push({ type: 'stroke', side: s.beats % 2 ? 'left' : 'right' });
        s.beats++;
      }
      return { input: { tiltX: gate ? clamp((gate.x - s.x) * 60, -25, 25) : 0 }, actions };
    },
  });

  const api = { along };
  if (typeof module !== 'undefined') module.exports = api;
  else root.RaceRules = api;
})(this);
