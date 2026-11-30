// Javelin, high jump, pole vault and diving. No DOM access.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const E = node ? require('./events.js') : root.Events;
  const { define, clamp, near, round } = E;

  const attempt = (env, extra) => ({
    phase: 'ready', time: 0, total: 0, done: false, mark: null, note: null, buzz: 0, flash: null,
    ease: env.level.ease, rng: env.rng, ...extra,
  });
  const go = (s, phase) => { s.phase = phase; s.time = 0; };
  const say = (s, text, good = true) => { s.flash = { text, good, left: 1 }; };
  function tick(s, dt) {
    s.time += dt;
    s.total += dt;
    if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
  }
  const end = (s, mark, note = null) => Object.assign(s, { done: true, mark, note });
  const marks = (base, spread, fouls = 0.12) => (rng, level) =>
    (rng() < fouls ? null : round((base + (rng() - 0.5) * spread) * level.rivals));

  // Run-up shared by the jumps and the javelin.
  function runUp(s, dt, input) {
    const target = input.charge * 10.5;
    s.speed += (target - s.speed) * Math.min(1, (target > s.speed ? 3.2 : 2) * dt);
    s.s += s.speed * dt;
    s.cycle += s.speed * dt * 0.34;
  }
  // Without a sensor a meter sweeps between two values.
  const sweep = (time, lo, hi, period) => lo + (hi - lo) * (0.5 - 0.5 * Math.cos((time / period) * Math.PI * 2));

  // ---------- Javelin ----------

  const LINE = 32, ARM_ZONE = 10, BEST_THROW = 36;
  const LOW = 10;        // degrees the angle starts from while the finger is held
  const THROW_RISE = 30; // degrees per second
  const TAP_GUARD = 0.2; // seconds after the meter shows in which a touch does not set it
  define({
    id: 'javelin', name: 'JAVELIN', kind: 'distance', attempts: 3, run: true,
    LINE, ARM_ZONE, BEST_THROW,
    rival: marks(63, 11),
    create: (env) => attempt(env, { phase: 'run', s: 0, speed: 0, cycle: 0, angle: LOW, flight: null }),
    // Past the yellow line, a swipe down shows the angle; a tap then throws. The world
    // holds still meanwhile, like in the long jump.
    arm(s) {
      if (s.phase !== 'run' || s.s < LINE - ARM_ZONE) return;
      go(s, 'angle');
    },
    release(s) {
      if (s.phase !== 'angle') return;
      const q = near(s.angle, BEST_THROW, 34 * s.ease);
      const mark = round(8.6 * s.speed * Math.max(0.3, q) + 3 * near(s.s, LINE - 1.5, 9));
      s.flight = { from: s.s, mark: Math.max(5, mark), angle: s.angle };
      say(s, q > 0.75 ? 'GREAT THROW!' : s.angle < BEST_THROW ? 'TOO FLAT' : 'TOO STEEP', q > 0.75);
      go(s, 'flight');
    },
    step(s, dt, input) {
      tick(s, dt);
      if (s.phase === 'run') {
        runUp(s, dt, input);
        if (s.s > LINE) end(s, null, 'FOUL');
        else if (s.total > 40) end(s, null, 'NO THROW');
      } else if (s.phase === 'angle') {
        s.angle = Math.min(65, s.angle + (THROW_RISE / s.ease) * dt);
        if (s.angle >= 65) this.release(s);
      } else if (s.phase === 'flight') {
        if (s.time >= 2) end(s, s.flight.mark);
      }
    },
    act(s, a) {
      if (s.phase === 'run') { if (a.type === 'swipe' && a.dir === 'down') this.arm(s); }
      // Only a tap throws: a running swipe still on its way does not.
      else if (a.type === 'tap' && s.time > TAP_GUARD) this.release(s);
    },
    bot(s) {
      const actions = [];
      if (s.phase === 'run' && s.s > LINE - 3) actions.push({ type: 'swipe', dir: 'down' });
      if (s.phase === 'angle' && s.angle >= BEST_THROW - 1) actions.push({ type: 'tap' });
      return { input: { charge: 0.85 }, actions };
    },
  });

  // ---------- High jump ----------

  const JUMP_AT = 18;     // m of the take-off spot
  const JUMP_ZONE = 10;   // m before it where a held finger counts
  const BEST_JUMP = 45;   // degrees
  const JUMP_RISE = 45;   // degrees per second
  const TOUCH = 0.04;     // m the body has to pass above the bar not to take it along
  const CRASH_AT = JUMP_AT + 0.35; // m where whoever never took off runs into the bar
  const CRASH_TIME = 1.5;          // seconds the bar takes to come down in front of him
  define({
    id: 'highJump', name: 'HIGH JUMP', kind: 'height', run: true, JUMP_AT, JUMP_ZONE, BEST_JUMP, TOUCH,
    bars: [1.9, 2.0, 2.1, 2.18, 2.24, 2.28, 2.32, 2.36, 2.4, 2.45],
    rival: (rng, level) => {
      const bars = [2.1, 2.18, 2.24, 2.28, 2.32, 2.36];
      return bars[clamp(Math.floor((rng() * 5 + 0.5) * level.rivals), 0, 5)];
    },
    create: (env) => attempt(env, {
      phase: 'run', s: 0, speed: 0, cycle: 0, bar: env.bar, angle: LOW, jump: null,
    }),
    // A swipe up takes off and shows the angle; a tap sets it, like in the long jump.
    arm(s) {
      if (s.phase !== 'run' || s.s < JUMP_AT - JUMP_ZONE) return;
      go(s, 'angle');
    },
    release(s) {
      if (s.phase !== 'angle') return;
      const angle = near(s.angle, BEST_JUMP, 16 * s.ease);
      const timing = near(s.s, JUMP_AT - 0.6, 1.8 * s.ease);
      s.jump = { peak: 1.2 + Math.min(1, s.speed / 8.2) * 0.45 + 0.6 * angle + 0.35 * timing, angle, timing };
      go(s, 'air');
      const good = angle > 0.6 && timing > 0.6;
      say(s, good ? 'GREAT TAKE-OFF!' : timing <= 0.6 ? (s.s < JUMP_AT - 0.6 ? 'TOO EARLY' : 'TOO LATE')
        : s.angle < BEST_JUMP ? 'TOO FLAT' : 'TOO STEEP', good);
    },
    step(s, dt, input) {
      tick(s, dt);
      if (s.phase === 'run') {
        runUp(s, dt, input);
        if (s.s >= CRASH_AT) { // into the bar: it comes down
          Object.assign(s, { s: CRASH_AT, judged: true, down: true, buzz: 300 });
          say(s, 'RAN INTO THE BAR: FOUL', false);
          go(s, 'crash');
        } else if (s.total > 40) end(s, null, 'NO JUMP');
      } else if (s.phase === 'crash') {
        if (s.time >= CRASH_TIME) end(s, null, 'FOUL');
      } else if (s.phase === 'angle') {
        s.angle = Math.min(80, s.angle + (JUMP_RISE / s.ease) * dt);
        if (s.angle >= 80) this.release(s);
      } else if (s.phase === 'air') {
        const p = s.time / 1.5;
        if (p >= 0.5 && !s.judged) {
          s.judged = true;
          s.clear = s.jump.peak;
          // Touching the bar takes it down: a foul.
          s.down = s.clear < s.bar + TOUCH;
          if (s.down) { s.buzz = 300; say(s, s.clear >= s.bar - 0.06 ? 'TOUCHED IT: FOUL' : 'BAR DOWN: FOUL', false); }
        }
        if (p >= 1.15) end(s, s.down ? null : s.bar, s.down ? 'FOUL' : null);
      }
    },
    act(s, a) {
      if (s.phase === 'run') { if (a.type === 'flick' || a.type === 'arm') this.arm(s); }
      else if (a.type === 'press' && s.time > TAP_GUARD) this.release(s);
    },
    bot(s) {
      const actions = [];
      if (s.phase === 'run' && s.s > JUMP_AT - 0.8) actions.push({ type: 'flick' });
      if (s.phase === 'angle' && s.angle >= BEST_JUMP - 1) actions.push({ type: 'press' });
      return { input: { charge: 0.85 }, actions };
    },
  });

  // ---------- Pole vault ----------

  const BOX = 30;
  const DRAW_TIME = 3.5;  // seconds to trace the vault
  const SAMPLES = 24;     // points of the guide and of the traced path

  // The arc to trace, in a square 0..1 with y downwards: from the box up and over.
  function guideOf(rng) {
    const flip = rng() < 0.5;
    const p = [[0.12 + rng() * 0.15, 0.94], [0.05 + rng() * 0.35, 0.3 + rng() * 0.3],
      [0.4 + rng() * 0.35, rng() * 0.25], [0.8 + rng() * 0.12, 0.2 + rng() * 0.35]];
    return Array.from({ length: SAMPLES }, (_, i) => {
      const t = i / (SAMPLES - 1), u = 1 - t;
      const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      const x = p.reduce((sum, q, n) => sum + q[0] * k[n], 0);
      return [flip ? 1 - x : x, p.reduce((sum, q, n) => sum + q[1] * k[n], 0)];
    });
  }

  // The same path as points evenly spread along it.
  function spread(points, count) {
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    }
    const total = lengths[lengths.length - 1];
    let i = 1;
    return Array.from({ length: count }, (_, n) => {
      const at = (total * n) / (count - 1);
      while (i < points.length - 1 && lengths[i] < at) i++;
      const t = (at - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
      return [0, 1].map((k) => points[i - 1][k] + (points[i][k] - points[i - 1][k]) * clamp(t));
    });
  }

  // How well a path follows the guide, 0..1: both have to be close to each other.
  function accuracy(guide, points, ease) {
    const path = spread(points, SAMPLES * 2), line = spread(guide, SAMPLES * 2);
    const away = (from, to) => from.reduce((sum, [x, y]) =>
      sum + Math.min(...to.map(([u, v]) => Math.hypot(x - u, y - v))), 0) / from.length;
    const off = Math.max(away(path, line), away(line, path));
    const wrongWay = Math.hypot(path[0][0] - guide[0][0], path[0][1] - guide[0][1]) > 0.3;
    return clamp(1 - (off - 0.02 * ease) / (0.1 * ease)) * (wrongWay ? 0.4 : 1);
  }

  define({
    id: 'poleVault', name: 'POLE VAULT', kind: 'height', run: true, BOX, DRAW_TIME,
    bars: [4.5, 4.8, 5.05, 5.25, 5.45, 5.6, 5.75, 5.9, 6.0, 6.1],
    rival: (rng, level) => {
      const bars = [5.05, 5.25, 5.45, 5.6, 5.75, 5.9];
      return bars[clamp(Math.floor((rng() * 5 + 0.5) * level.rivals), 0, 5)];
    },
    create: (env) => attempt(env, {
      phase: 'run', s: 0, speed: 0, cycle: 0, bar: env.bar, guide: guideOf(env.rng), jump: null,
    }),
    vault(s, quality) {
      const peak = 2.9 + Math.min(1, s.speed / 8.2) * 1.7 + 1.55 * quality;
      s.jump = { peak, quality };
      go(s, 'air');
      say(s, quality > 0.8 ? 'PERFECT VAULT!' : quality > 0.5 ? 'GOOD' : 'WOBBLY', quality > 0.5);
    },
    step(s, dt, input) {
      tick(s, dt);
      if (s.phase === 'run') {
        runUp(s, dt, input);
        // The pole goes into the box by itself; the world holds still for the trace.
        if (s.s >= BOX - 1) {
          if (s.speed < 3) end(s, null, 'TOO SLOW');
          else go(s, 'draw');
        } else if (s.total > 40) end(s, null, 'NO JUMP');
      } else if (s.phase === 'draw') {
        if (s.time >= DRAW_TIME * s.ease) this.vault(s, 0);
      } else if (s.phase === 'air') {
        const p = s.time / 1.7;
        if (p >= 0.52 && !s.judged) {
          s.judged = true;
          s.clear = s.jump.peak;
          if (s.clear < s.bar) { s.buzz = 200; say(s, 'BAR DOWN', false); }
        }
        if (p >= 1.15) end(s, s.clear >= s.bar ? s.bar : null, s.clear >= s.bar ? null : 'NO');
      }
    },
    // trace: the path drawn with the finger, in the same square as the guide.
    act(s, a) {
      if (s.phase !== 'draw' || a.type !== 'trace' || a.points.length < 4) return;
      this.vault(s, accuracy(s.guide, a.points, s.ease));
    },
    bot(s) {
      const actions = [];
      if (s.phase === 'draw' && s.time > 0.8) {
        actions.push({ type: 'trace', points: s.guide.map(([x, y]) => [x + 0.015, y]) });
      }
      return { input: { charge: 0.85 }, actions };
    },
  });

  // ---------- Diving ----------

  const FLIGHT = 8.4;     // seconds from the tower to the water without opening
  const SPIN = 3;         // radians per second off the board
  const SPIN_UP = 1.6;    // ...and how much faster every second: over five times by the water
  const TOWER = 42;       // metres of the tower: room for ten somersaults and more
  const OPEN_FALL = 0.8;  // seconds from opening to the water
  define({
    id: 'diving', name: 'DIVING', kind: 'score', attempts: 3, start: true,
    FLIGHT, OPEN_FALL, TOWER,
    spinSpeed: (s) => s.base + SPIN_UP * s.time, // while in the air
    // The rivals of the harder levels go for more somersaults.
    rival: (rng, level) => round(({ easy: 72, normal: 100, hard: 128 }[level.name] + (rng() - 0.5) * 24)
      * (level.rivals / { easy: 0.98, normal: 1.05, hard: 1.1 }[level.name])),
    // angle: 0 is feet down, PI is head down. The diver spins faster as the fall goes on,
    // and never quite at the same speed, so the moment cannot be learnt by heart.
    create: (env) => attempt(env, {
      angle: 0, base: SPIN * (0.92 + env.rng() * 0.16), turns: 0, opened: null, splash: 0, score: null,
    }),
    // Half width of the green entry wedge, in radians.
    zone: (s) => 0.55 * s.ease,
    step(s, dt) {
      tick(s, dt);
      if (s.phase === 'ready') go(s, 'air'); // off the board on the "go"
      if (s.phase === 'air') {
        s.angle += this.spinSpeed(s) * dt;
        s.turns = Math.floor(s.angle / (Math.PI * 2));
        if (s.time >= FLIGHT) this.enter(s);
      } else if (s.phase === 'open') {
        if (s.time >= OPEN_FALL) this.enter(s);
      } else if (s.time >= 1.6) {
        if (s.score.ok) end(s, round(s.score.judges * 3 * s.score.difficulty));
        else end(s, null, s.opened === null ? 'NEVER OPENED' : 'BAD ENTRY');
      }
    },
    // The one press of the dive: the body stretches out and the spinning stops.
    open(s) {
      if (s.phase !== 'air') return;
      s.opened = s.time;
      s.buzz = 30;
      go(s, 'open');
    },
    // Head first inside the wedge, or the dive does not count.
    enter(s) {
      const off = Math.abs(Math.atan2(Math.sin(s.angle - Math.PI), Math.cos(s.angle - Math.PI)));
      const zone = this.zone(s);
      const ok = s.opened !== null && off <= zone;
      const somersaults = s.turns;
      const entry = ok ? 1 - off / zone : 0;
      s.score = {
        ok, somersaults, entry,
        difficulty: round(1.6 + 0.55 * somersaults),
        judges: ok ? round(clamp(6 + 4 * entry, 0, 10)) : 0,
      };
      s.splash = 1 - entry;
      s.buzz = ok ? 60 : 300;
      say(s, !ok ? 'NULL DIVE!' : entry > 0.7 ? 'RIP ENTRY!' : 'GOOD ENTRY', ok);
      go(s, 'water');
    },
    act(s, a) {
      if (a.type === 'press') this.open(s);
    },
    // Opens on the sixth pass through the green: five somersaults.
    bot: (s) => ({
      input: {}, actions: s.phase === 'air' && s.angle >= Math.PI * 11 - 0.05 ? [{ type: 'press' }] : [],
    }),
  });

  const api = { sweep };
  if (typeof module !== 'undefined') module.exports = api;
  else root.FieldRules = api;
})(this);
