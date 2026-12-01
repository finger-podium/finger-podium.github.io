// Basketball three-point contest: five racks of three balls against the clock. Hold to
// jump, point at the basket while hanging in the air and let go. No DOM access.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const E = node ? require('./events.js') : root.Events;
  const { define, clamp } = E;

  const RACKS = [28, 14, 0, -14, -28]; // degrees from straight up to the basket, per rack
  const BALLS = 3;           // per rack; the last one counts double
  const SHOTS = RACKS.length * BALLS;
  const LIMIT = 45;          // seconds on the clock
  const GRACE = 2;           // seconds the clock waits for the first jump
  const JITTER = 3;          // degrees the basket moves from one ball to the next
  const RISE = 0.3;          // seconds going up
  const HANG = 1.5;          // seconds in the air to take aim; then the ball goes by itself
  const FALL = 0.3;          // seconds coming down
  const FOLLOW = 0.2;        // seconds still up after letting go
  const SPREAD = 8;          // degrees off the basket that still score
  const PUSH = 12;           // px a finger must travel to point somewhere
  const NUDGE = 2;           // degrees per arrow key
  const REACH = 50;          // widest angle that can be aimed
  const FLIGHT = 0.95;       // seconds from the hand to the basket and down
  const SCORES_AT = 0.7;     // share of the flight when the ball reaches the hoop
  const WALK = 0.9;          // seconds between racks

  const worth = (shot) => (shot % BALLS === BALLS - 1 ? 2 : 1);
  const rackOf = (shot) => Math.min(RACKS.length - 1, Math.floor(shot / BALLS));
  const basket = (s) => RACKS[rackOf(s.shot)] + (s.rng() * 2 - 1) * JITTER;
  // How high the shooter is, 0..1: up, hanging while he aims, and down from `jump.down`.
  function height(jump) {
    if (!jump) return 0;
    if (jump.t < RISE) return 1 - (1 - jump.t / RISE) ** 2;
    return jump.t < jump.down ? 1 : Math.max(0, 1 - ((jump.t - jump.down) / FALL) ** 2);
  }

  // What a ball pointed `off` degrees wide of the basket does.
  function judge(off, ease) {
    const error = Math.abs(off) / (SPREAD * ease);
    if (error < 0.5) return 'swish';
    if (error < 1) return 'in';
    return error < 1.7 ? 'rim' : 'air';
  }

  function shoot(s) {
    const off = s.aim - s.basket;
    const result = judge(off, s.ease);
    const made = result === 'swish' || result === 'in';
    s.balls.push({
      t: 0, result, made, worth: worth(s.shot), from: s.basket, aim: s.aim,
      off: clamp(off / 20, -1, 1), counted: false,
    });
    // Which side it missed, to correct the next one.
    if (!made) s.flash = { text: off < 0 ? 'TOO FAR LEFT' : 'TOO FAR RIGHT', good: false, left: 0.8 };
    s.results.push(made);
    s.shot++;
    s.released = true;
    s.jump.down = Math.min(s.jump.down, Math.max(RISE, s.jump.t + FOLLOW));
    s.buzz = 20;
  }

  define({
    id: 'basketball', name: 'BASKETBALL', kind: 'score', whole: true, attempts: 1,
    RACKS, BALLS, SHOTS, LIMIT, FLIGHT, SCORES_AT, RISE, HANG, FALL, SPREAD, MAX: SHOTS + RACKS.length,
    worth, rackOf, height, judge,
    rival: (rng, level) => Math.round(clamp((12.5 + (rng() - 0.5) * 6) * level.rivals, 0, SHOTS + RACKS.length)),
    create(env) {
      const s = {
        phase: 'ready', time: 0, t: 0, done: false, mark: null, note: null, buzz: 0, flash: null,
        ease: env.level.ease, rng: env.rng,
        shot: 0, points: 0, clock: LIMIT, running: false, aim: 0, jump: null, released: false,
        balls: [], results: [], basket: 0, noise: null, // sounds for the screen to play and clear
      };
      s.basket = basket(s);
      return s;
    },
    // input.drag {dx, dy}: how far the finger (or held mouse) has moved since pressing.
    step(s, dt, input) {
      s.time += dt;
      s.t += dt;
      if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
      const heard = [];
      for (const b of s.balls) {
        b.t += dt;
        if (!b.floored && b.t >= FLIGHT) { // down on the floor
          b.floored = true;
          heard.push('bounce');
        }
        if (!b.counted && b.t >= FLIGHT * SCORES_AT) {
          b.counted = true;
          if (b.made) heard.push('net');
          else if (b.result === 'rim') heard.push('rim');
          if (b.made) {
            s.points += b.worth;
            s.flash = { text: b.result === 'swish' ? `SWISH +${b.worth}` : `IN +${b.worth}`, good: true, left: 0.8 };
          }
        }
      }
      if (heard.length) s.noise = heard;
      if (s.time >= GRACE) s.running = true;
      if (s.running && s.shot < SHOTS) s.clock = Math.max(0, s.clock - dt);
      if (s.jump) {
        const d = input.drag;
        if (!s.released && d && Math.hypot(d.dx, d.dy) >= PUSH && d.dy < 0) {
          s.aim = clamp((Math.atan2(d.dx, -d.dy) * 180) / Math.PI, -REACH, REACH);
        }
        s.jump.t += dt;
        // Time is up in the air: the ball goes where the arrow points.
        if (!s.released && s.clock > 0 && s.jump.t >= RISE + HANG) shoot(s);
        if (s.jump.t >= s.jump.down + FALL) { // landed
          s.jump = null;
          const walk = s.shot < SHOTS && s.shot % BALLS === 0 && s.released;
          s.phase = walk ? 'move' : 'ready';
          s.t = 0;
          if (s.shot < SHOTS) {
            s.aim = 0;
            s.basket = basket(s);
          }
        }
      } else if (s.phase === 'move' && s.t >= WALK) {
        s.phase = 'ready';
        s.t = 0;
      }
      s.balls = s.balls.filter((b) => b.t < FLIGHT + 0.25);
      if ((s.shot >= SHOTS || s.clock <= 0) && !s.jump && !s.balls.length) {
        Object.assign(s, { done: true, mark: s.points });
      }
    },
    act(s, a) {
      if (a.type === 'turn') {
        s.aim = clamp(s.aim + a.dir * NUDGE, -REACH, REACH);
      } else if (a.type === 'press') {
        if (s.phase !== 'ready' || s.shot >= SHOTS || s.clock <= 0) return;
        s.phase = 'jump';
        s.running = true;
        s.released = false;
        s.jump = { t: 0, down: RISE + HANG };
      } else if (a.type === 'release') {
        if (s.jump && !s.released && s.clock > 0) shoot(s);
      }
    },
    bot(s) {
      const actions = [], input = {};
      if (s.phase === 'ready' && s.t > 0.25) actions.push({ type: 'press' });
      if (s.jump && !s.released) {
        const wide = Math.sin(s.shot * 3.7) * 3; // never quite the same
        const a = ((s.basket + wide) * Math.PI) / 180;
        input.drag = { dx: Math.sin(a) * 30, dy: -Math.cos(a) * 30 };
        if (s.jump.t >= RISE + 0.35) actions.push({ type: 'release' });
      }
      return { input, actions };
    },
  });

  const api = {};
  if (typeof module !== 'undefined') module.exports = api;
  else root.HoopsRules = api;
})(this);
