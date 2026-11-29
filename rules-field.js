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

  const LINE = 32, ARM_ZONE = 18, BEST_THROW = 36, ARM_HOLD = 0.18;
  const LOW = 10;        // degrees the angle starts from while the finger is held
  const THROW_RISE = 30; // degrees per second
  define({
    id: 'javelin', name: 'JAVELIN', kind: 'distance', attempts: 3, run: true,
    LINE, ARM_ZONE, BEST_THROW,
    rival: marks(63, 11),
    create: (env) => attempt(env, { phase: 'run', s: 0, speed: 0, cycle: 0, angle: LOW, flight: null }),
    arm(s) {
      if (s.phase !== 'run' || s.s < LINE - ARM_ZONE) return;
      go(s, 'armed');
    },
    release(s) {
      if (s.phase !== 'armed') return;
      const q = 1 - ((s.angle - BEST_THROW) / 34) ** 2;
      const mark = round(8.6 * s.speed * Math.max(0.3, q) + 3 * near(s.s, LINE - 1.5, 7));
      s.flight = { from: s.s, mark: Math.max(5, mark), angle: s.angle };
      go(s, 'flight');
    },
    step(s, dt, input) {
      tick(s, dt);
      if (s.phase === 'run' || s.phase === 'armed') {
        if (s.phase === 'run') {
          runUp(s, dt, input);
          if (input.held > ARM_HOLD) this.arm(s);
        } else {
          s.speed = Math.max(2, s.speed - 0.9 * dt); // crossover steps
          s.s += s.speed * dt;
          s.cycle += s.speed * dt * 0.34;
          s.angle = Math.min(60, s.angle + (THROW_RISE / s.ease) * dt);
        }
        if (s.s > LINE) end(s, null, 'FOUL');
        else if (s.total > 40) end(s, null, 'NO THROW');
      } else if (s.phase === 'flight') {
        if (s.time >= 2) end(s, s.flight.mark);
      }
    },
    act(s, a) {
      if (a.type === 'arm') this.arm(s);
      if (a.type === 'release') this.release(s);
    },
    bot(s) {
      const actions = [];
      if (s.phase === 'run' && s.s > LINE - 12) actions.push({ type: 'arm' });
      if (s.phase === 'armed' && (s.angle >= BEST_THROW - 1 || s.s > LINE - 1)) actions.push({ type: 'release' });
      return { input: { charge: 0.85 }, actions };
    },
  });

  // ---------- High jump ----------

  const JUMP_AT = 18;     // m of the take-off spot
  const JUMP_ZONE = 10;   // m before it where a held finger counts
  const BEST_JUMP = 45;   // degrees
  const JUMP_RISE = 45;   // degrees per second
  define({
    id: 'highJump', name: 'HIGH JUMP', kind: 'height', run: true, JUMP_AT, JUMP_ZONE, BEST_JUMP,
    bars: [1.9, 2.0, 2.1, 2.18, 2.24, 2.28, 2.32, 2.36, 2.4, 2.45],
    rival: (rng, level) => {
      const bars = [2.1, 2.18, 2.24, 2.28, 2.32, 2.36];
      return bars[clamp(Math.floor((rng() * 5 + 0.5) * level.rivals), 0, 5)];
    },
    create: (env) => attempt(env, {
      phase: 'run', s: 0, speed: 0, cycle: 0, bar: env.bar, angle: LOW, jump: null,
    }),
    arm(s) {
      if (s.phase !== 'run' || s.s < JUMP_AT - JUMP_ZONE) return;
      go(s, 'armed');
    },
    release(s) {
      if (s.phase !== 'armed') return;
      const angle = near(s.angle, BEST_JUMP, 30 * s.ease);
      const timing = near(s.s, JUMP_AT - 0.6, 3.4 * s.ease);
      s.jump = { peak: 1.35 + Math.min(1, s.speed / 8.2) * 0.5 + 0.45 * angle + 0.35 * timing, angle, timing };
      go(s, 'air');
      const good = angle > 0.6 && timing > 0.6;
      say(s, good ? 'GREAT TAKE-OFF!' : timing <= 0.6 ? (s.s < JUMP_AT - 0.6 ? 'TOO EARLY' : 'TOO LATE')
        : s.angle < BEST_JUMP ? 'TOO FLAT' : 'TOO STEEP', good);
    },
    step(s, dt, input) {
      tick(s, dt);
      if (s.phase === 'run' || s.phase === 'armed') {
        if (s.phase === 'run') {
          runUp(s, dt, input);
          if (input.held > ARM_HOLD) this.arm(s);
        } else {
          s.speed = Math.max(2, s.speed - 0.5 * dt);
          s.s += s.speed * dt;
          s.cycle += s.speed * dt * 0.34;
          s.angle = Math.min(80, s.angle + (JUMP_RISE / s.ease) * dt);
        }
        if (s.s > JUMP_AT + 0.6) end(s, null, 'RAN PAST');
        else if (s.total > 40) end(s, null, 'NO JUMP');
      } else if (s.phase === 'air') {
        const p = s.time / 1.5;
        if (p >= 0.5 && !s.judged) {
          s.judged = true;
          s.clear = s.jump.peak;
          if (s.clear < s.bar) { s.buzz = 200; say(s, 'BAR DOWN', false); }
        }
        if (p >= 1.15) end(s, s.clear >= s.bar ? s.bar : null, s.clear >= s.bar ? null : 'NO');
      }
    },
    act(s, a) {
      if (a.type === 'arm') this.arm(s);
      if (a.type === 'release') this.release(s);
    },
    bot(s) {
      const actions = [];
      if (s.phase === 'run' && s.s > JUMP_AT - 7) actions.push({ type: 'arm' });
      if (s.phase === 'armed' && (s.s > JUMP_AT - 0.7 || (s.angle >= BEST_JUMP && s.s > JUMP_AT - 2))) {
        actions.push({ type: 'release' });
      }
      return { input: { charge: 0.85 }, actions };
    },
  });

  // ---------- Pole vault ----------

  const BOX = 30;
  define({
    id: 'poleVault', name: 'POLE VAULT', kind: 'height', run: true, BOX,
    bars: [4.5, 4.8, 5.05, 5.25, 5.45, 5.6, 5.75, 5.9, 6.0, 6.1],
    rival: (rng, level) => {
      const bars = [5.05, 5.25, 5.45, 5.6, 5.75, 5.9];
      return bars[clamp(Math.floor((rng() * 5 + 0.5) * level.rivals), 0, 5)];
    },
    create: (env) => attempt(env, {
      phase: 'run', s: 0, speed: 0, cycle: 0, bar: env.bar, bend: 0, y: 0, jump: null, push: 0,
    }),
    plant(s) {
      if (s.phase !== 'run' || s.s < BOX - 5) return;
      s.plant = near(s.s, BOX - 1, 3.5 * s.ease);
      go(s, 'bend');
    },
    letGo(s) {
      if (s.phase !== 'bend') return;
      const bend = near(s.bend, 0.82, 0.5 * s.ease);
      const peak = 2.9 + Math.min(1, s.speed0 / 8.2) * 1.7 + 0.5 * s.plant + 0.85 * bend;
      s.jump = { peak, bend };
      go(s, 'air');
      say(s, bend > 0.7 ? 'GREAT RELEASE!' : 'OK', bend > 0.4);
    },
    step(s, dt, input) {
      tick(s, dt);
      if (s.phase === 'run') {
        runUp(s, dt, input);
        s.speed0 = s.speed;
        if (input.held > ARM_HOLD) this.plant(s);
        if (s.phase !== 'run') return;
        if (s.s > BOX + 0.8) end(s, null, 'RAN PAST');
        else if (s.total > 40) end(s, null, 'NO JUMP');
      } else if (s.phase === 'bend') {
        s.bend += dt * 1.25;
        s.s += (BOX - s.s) * Math.min(1, dt * 3);
        if (s.bend >= 1.25) this.letGo(s); // the pole throws the athlete back
      } else if (s.phase === 'air') {
        const p = s.time / 1.7;
        s.y = s.jump.peak * Math.sin(Math.PI * clamp(p));
        const tipping = input.tiltY !== null ? Math.abs(input.tiltY) > 14 : s.tapped;
        if (tipping && !s.push && p > 0.15) {
          s.push = Math.max(0.05, near(p, 0.46, 0.26 * s.ease));
          say(s, s.push > 0.6 ? 'CLEAN!' : 'PUSH', s.push > 0.6);
        }
        if (p >= 0.52 && !s.judged) {
          s.judged = true;
          s.clear = s.jump.peak + 0.22 * s.push;
          if (s.clear < s.bar) { s.buzz = 200; say(s, 'BAR DOWN', false); }
        }
        if (p >= 1.15) end(s, s.clear >= s.bar ? s.bar : null, s.clear >= s.bar ? null : 'NO');
      }
    },
    act(s, a) {
      if (s.phase === 'run' && a.type === 'plant') this.plant(s);
      else if (s.phase === 'bend' && (a.type === 'release' || a.type === 'let')) this.letGo(s);
      else if (s.phase === 'air' && (a.type === 'press' || a.type === 'push') && s.time > 0.1) s.tapped = true;
    },
    bot(s) {
      const actions = [];
      if (s.phase === 'run' && s.s > BOX - 1.2) actions.push({ type: 'plant' });
      if (s.phase === 'bend' && s.bend > 0.8) actions.push({ type: 'let' });
      if (s.phase === 'air' && s.time > 0.75) actions.push({ type: 'push' });
      return { input: { charge: 0.85 }, actions };
    },
  });

  // ---------- Diving ----------

  const FALL = 2.1;       // seconds from the board to the water
  const SPIN_GAIN = 1.1;  // body radians per radian drawn by the finger
  const MAX_SPIN = 15;    // radians per second
  const BRAKE = 6;        // how fast the spin dies once the finger stops
  const COAST = 0.1;      // seconds without movement before it counts as stopped
  define({
    id: 'diving', name: 'DIVING', kind: 'score', attempts: 3,
    FALL,
    rival: (rng, level) => round((53 + (rng() - 0.5) * 22) * level.rivals),
    // angle: 0 is feet down, PI is head down.
    create: (env) => attempt(env, { angle: 0, rate: 0, finger: 0, still: 1, splash: 0, score: null }),
    // Half width of the green entry wedge, in radians.
    zone: (s) => 0.45 * s.ease,
    step(s, dt, input) {
      tick(s, dt);
      if (s.phase === 'ready') {
        if (s.total > 20) end(s, null, 'NO DIVE');
      } else if (s.phase === 'air') {
        // Circles on the screen spin the body, with a little inertia.
        // Touches arrive unevenly, so the finger speed is averaged over a few frames.
        s.still = input.spin ? 0 : s.still + dt;
        s.finger += ((input.spin || 0) / dt - s.finger) * Math.min(1, dt * 8);
        if (s.still < COAST) {
          const target = clamp(s.finger * SPIN_GAIN, -MAX_SPIN, MAX_SPIN);
          s.rate += (target - s.rate) * Math.min(1, dt * 7);
        } else s.rate *= Math.exp(-BRAKE * dt);
        s.angle += s.rate * dt;
        if (s.time >= FALL) this.enter(s);
      } else if (s.time >= 1.6) {
        if (s.score.ok) end(s, round(s.score.judges * 3 * s.score.difficulty));
        else end(s, null, 'BAD ENTRY');
      }
    },
    // Head first inside the wedge, or the dive does not count.
    enter(s) {
      const off = Math.abs(Math.atan2(Math.sin(s.angle - Math.PI), Math.cos(s.angle - Math.PI)));
      const zone = this.zone(s);
      const ok = off <= zone;
      const somersaults = Math.max(0, Math.round((Math.abs(s.angle) - Math.PI) / (Math.PI * 2)));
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
      if (s.phase === 'ready' && (a.type === 'flick' || a.type === 'jump')) go(s, 'air');
    },
    bot(s, dt) {
      const actions = s.phase === 'ready' && s.total > 0.3 ? [{ type: 'jump' }] : [];
      // Draws until the inertia alone will carry it to two and a half turns.
      const spin = s.phase === 'air' && s.angle + s.rate * (COAST + 1 / BRAKE) < Math.PI * 5 ? 9 * dt : 0;
      return { input: { spin }, actions };
    },
  });

  const api = { sweep };
  if (typeof module !== 'undefined') module.exports = api;
  else root.FieldRules = api;
})(this);
