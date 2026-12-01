// Basketball against a hoop that never stops: five shots. Hold to jump, point the line
// where the hoop is going to be while hanging in the air and let go. No DOM access.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const E = node ? require('./events.js') : root.Events;
  const { define, clamp } = E;

  const SHOTS = 5;
  const SWAY = 28;           // degrees the hoop travels to each side of straight ahead
  const PERIODS = [6, 5.5, 5, 4.5, 4]; // seconds there and back, quicker with every shot
  const RISE = 0.3;          // seconds going up
  const HANG = 1.8;          // seconds in the air to take aim; then the ball goes by itself
  const FALL = 0.3;          // seconds coming down
  const PATIENCE = 8;        // seconds he waits to be asked before jumping by himself
  const FOLLOW = 0.2;        // seconds still up after letting go
  const SPREAD = 8.5;        // degrees off the hoop that still score
  const PUSH = 12;           // px a finger must travel to point somewhere
  const NUDGE = 3;           // degrees per arrow key
  const REACH = 50;          // widest angle that can be aimed
  const FLIGHT = 0.8;        // seconds from the hand to the hoop and down
  const SCORES_AT = 0.65;    // share of the flight when the ball reaches the hoop
  const SWISH = 3, IN = 2;   // points for a clean basket and for one off the iron

  const turn = (shot) => (Math.PI * 2) / PERIODS[Math.min(PERIODS.length - 1, shot)];
  // Where the hoop will be `later` seconds from now, in degrees.
  const ahead = (s, later) => SWAY * Math.sin(s.swing + turn(s.shot - (s.balls.length ? 1 : 0)) * later);

  // How high the shooter is, 0..1: up, hanging while he aims, and down from `jump.down`.
  function height(jump) {
    if (!jump) return 0;
    if (jump.t < RISE) return 1 - (1 - jump.t / RISE) ** 2;
    return jump.t < jump.down ? 1 : Math.max(0, 1 - ((jump.t - jump.down) / FALL) ** 2);
  }

  // What a ball that arrives `off` degrees wide of the hoop does.
  function judge(off, ease) {
    const error = Math.abs(off) / (SPREAD * ease);
    if (error < 0.5) return 'swish';
    if (error < 1) return 'in';
    return error < 1.7 ? 'rim' : 'air';
  }

  // The ball leaves along the line; whether it scores is seen when it gets there.
  function shoot(s) {
    s.balls.push({ t: 0, aim: s.aim, result: null, made: false, side: 1, counted: false });
    s.shot++;
    s.released = true;
    s.jump.down = Math.min(s.jump.down, Math.max(RISE, s.jump.t + FOLLOW));
    s.buzz = 20;
  }

  function arrive(s, b, heard) {
    const off = b.aim - s.basket;
    b.result = judge(off, s.ease);
    b.made = b.result === 'swish' || b.result === 'in';
    b.side = off < 0 ? -1 : 1;
    b.counted = true;
    s.results.push(b.made);
    if (b.made) {
      const points = b.result === 'swish' ? SWISH : IN;
      s.points += points;
      s.flash = { text: b.result === 'swish' ? `SWISH +${points}` : `IN +${points}`, good: true, left: 0.9 };
      heard.push('net');
    } else {
      // Which side it missed, to correct the next one.
      s.flash = { text: b.side < 0 ? 'TOO FAR LEFT' : 'TOO FAR RIGHT', good: false, left: 0.9 };
      if (b.result === 'rim') heard.push('rim');
    }
  }

  define({
    id: 'basketball', name: 'BASKETBALL', kind: 'score', whole: true, attempts: 1,
    SHOTS, SWAY, FLIGHT, SCORES_AT, RISE, HANG, FALL, SPREAD, MAX: SHOTS * SWISH, height, judge, ahead,
    rival: (rng, level) => Math.round(clamp((6.5 + (rng() - 0.5) * 6) * level.rivals, 0, SHOTS * SWISH)),
    create(env) {
      const s = {
        phase: 'ready', time: 0, t: 0, done: false, mark: null, note: null, buzz: 0, flash: null,
        ease: env.level.ease, rng: env.rng,
        shot: 0, points: 0, aim: 0, jump: null, released: false, balls: [], results: [],
        swing: env.rng() * Math.PI * 2, basket: 0,
        noise: null, // sounds for the screen to play and clear
      };
      s.basket = SWAY * Math.sin(s.swing);
      return s;
    },
    // input.drag {dx, dy}: how far the finger (or held mouse) has moved since pressing.
    step(s, dt, input) {
      s.time += dt;
      s.t += dt;
      if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
      // The hoop never stops; its pace is that of the shot under way.
      s.swing = (s.swing + turn(s.shot - (s.balls.length ? 1 : 0)) * dt) % (Math.PI * 2);
      s.basket = SWAY * Math.sin(s.swing);
      const heard = [];
      for (const b of s.balls) {
        b.t += dt;
        if (!b.floored && b.t >= FLIGHT) { // down on the floor
          b.floored = true;
          heard.push('bounce');
        }
        if (!b.counted && b.t >= FLIGHT * SCORES_AT) arrive(s, b, heard);
      }
      if (heard.length) s.noise = heard;
      if (s.phase === 'ready' && s.shot < SHOTS && !s.balls.length && s.t >= PATIENCE) this.act(s, { type: 'press' });
      if (s.jump) {
        const d = input.drag;
        if (!s.released && d && Math.hypot(d.dx, d.dy) >= PUSH && d.dy < 0) {
          s.aim = clamp((Math.atan2(d.dx, -d.dy) * 180) / Math.PI, -REACH, REACH);
        }
        s.jump.t += dt;
        // Time is up in the air: the ball goes where the line points.
        if (!s.released && s.jump.t >= RISE + HANG) shoot(s);
        if (s.jump.t >= s.jump.down + FALL) { // landed
          s.jump = null;
          s.phase = 'ready';
          s.t = 0;
        }
      }
      const gone = s.balls.length;
      s.balls = s.balls.filter((b) => b.t < FLIGHT + 0.35);
      if (gone && !s.balls.length) s.t = 0; // the wait for the next jump starts now
      if (s.shot >= SHOTS && !s.jump && !s.balls.length) Object.assign(s, { done: true, mark: s.points });
    },
    act(s, a) {
      if (a.type === 'turn') {
        s.aim = clamp(s.aim + a.dir * NUDGE, -REACH, REACH);
      } else if (a.type === 'press') {
        // One ball at a time: the next jump waits for the last ball to be gone.
        if (s.phase !== 'ready' || s.shot >= SHOTS || s.balls.length) return;
        s.phase = 'jump';
        s.released = false;
        s.aim = 0;
        s.jump = { t: 0, down: RISE + HANG };
      } else if (a.type === 'release') {
        if (s.jump && !s.released) shoot(s);
      }
    },
    bot(s) {
      const actions = [], input = {};
      if (s.phase === 'ready' && s.t > 0.25 && !s.balls.length) actions.push({ type: 'press' });
      if (s.jump && !s.released) {
        const wide = Math.sin(s.shot * 3.7) * 4; // never quite the same
        const a = ((ahead(s, FLIGHT * SCORES_AT + 1 / 60) + wide) * Math.PI) / 180;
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
