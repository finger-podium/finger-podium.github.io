// Skateboarding on a half-pipe: pump to gain height and swipe for tricks in the air,
// finishing each one before landing. No DOM access.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const E = node ? require('./events.js') : root.Events;
  const { define, clamp, near } = E;

  const AIRS = 8;            // jumps in the run
  const RIDE = 1.5;          // seconds from one lip to the other
  const GRAVITY = 5;         // gentle, to leave time for the tricks
  const LOW = 0.9;           // metres above the lip with no pumping
  const HIGH = 4.2;          // and at the most
  const PUMP_AT = 0.6;       // share of the ride, just past the bottom, to let go
  const PUMP_WIDTH = 0.28;   // how far from it a release still helps
  const HELD = 0.12;         // seconds a hold must last to count
  const REPEAT = 0.5;        // each time a trick is repeated it is worth less
  const FALL = 1.3;          // seconds to get up
  const TRICKS = {
    up: { name: 'GRAB', time: 0.45, points: 6 },
    left: { name: 'KICKFLIP', time: 0.6, points: 9 },
    right: { name: '360', time: 0.8, points: 13 },
    down: { name: 'BACKFLIP', time: 1.05, points: 19 },
  };

  const airTime = (high) => 2 * Math.sqrt((2 * high) / GRAVITY);
  // What a trick adds, from `high` metres, after doing it `uses` times before.
  const value = (dir, high, uses) =>
    Math.round((TRICKS[dir].points * (0.5 + (0.5 * high) / HIGH)) / (1 + REPEAT * uses));

  // Adds a sound for the screen to play.
  const hear = (s, name) => { s.noise = [...(s.noise || []), name]; };

  function ride(s, high) {
    hear(s, 'wheels');
    Object.assign(s, { phase: 'ride', t: 0, high, side: -s.side, holding: null, pump: null, trick: null, landed: [] });
  }

  function takeOff(s) {
    const high = clamp(s.high * 0.75 + (s.pump || 0) * 1.5, LOW, HIGH);
    Object.assign(s, { phase: 'air', t: 0, high, airTime: airTime(high), trick: null, landed: [], holding: null });
  }

  function land(s) {
    s.airs++;
    hear(s, 'board');
    const gained = s.landed.reduce((sum, l) => sum + l.points, 0);
    if (s.trick) {
      s.phase = 'fall';
      s.t = 0;
      s.buzz = 80;
      s.flash = { text: 'FALL!', good: false, left: 1.1 };
      return;
    }
    s.score += gained;
    if (gained) {
      s.buzz = 30;
      s.flash = { text: `CLEAN +${gained}`, good: true, left: 1 };
    }
    if (s.airs >= AIRS) { s.phase = 'out'; s.t = 0; } else ride(s, s.high);
  }

  define({
    id: 'skate', name: 'SKATEBOARDING', kind: 'score', whole: true, attempts: 1,
    AIRS, RIDE, LOW, HIGH, FALL, PUMP_AT, PUMP_WIDTH, TRICKS, airTime, value,
    rival: (rng, level) => Math.round((86 + (rng() - 0.5) * 40) * level.rivals),
    create: (env) => ({
      phase: 'ride', time: 0, t: 0, done: false, mark: null, note: null, buzz: 0, flash: null,
      ease: env.level.ease, rng: env.rng,
      side: 1,       // the lip being ridden to: 1 right, -1 left
      high: 1.2, airTime: 0, airs: 0, score: 0, uses: {},
      holding: null, // seconds into the ride when the hold began
      pump: null,    // 0..1, how good this ride's pump was
      trick: null,   // {dir, t, time} under way
      landed: [],    // tricks finished in this air
      noise: ['wheels'], // sounds for the screen to play and clear
    }),
    step(s, dt) {
      s.time += dt;
      s.t += dt;
      if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
      if (s.phase === 'ride') {
        if (s.t >= RIDE) takeOff(s);
      } else if (s.phase === 'air') {
        const trick = s.trick;
        if (trick && (trick.t += dt) >= trick.time) {
          const uses = s.uses[trick.dir] || 0;
          s.landed.push({ dir: trick.dir, points: value(trick.dir, s.high, uses) });
          s.uses[trick.dir] = uses + 1;
          s.trick = null;
        }
        if (s.t >= s.airTime) land(s);
      } else if (s.phase === 'fall') {
        if (s.t >= FALL) {
          if (s.airs >= AIRS) Object.assign(s, { done: true, mark: s.score });
          else ride(s, LOW);
        }
      } else if (s.t >= 0.8) Object.assign(s, { done: true, mark: s.score }); // rolling out
    },
    // press and release pump on the way down; a swipe (or an arrow) in the air is a trick.
    act(s, a) {
      if (s.phase === 'ride') {
        if (a.type === 'press') s.holding = s.t;
        else if (a.type === 'release' && s.holding !== null) {
          const held = s.t - s.holding;
          s.holding = null;
          if (s.pump !== null || held < HELD) return;
          s.pump = near(s.t / RIDE, PUMP_AT, PUMP_WIDTH * s.ease);
          if (s.pump > 0.6) s.flash = { text: 'GREAT PUMP!', good: true, left: 0.7 };
          else if (!s.pump) s.flash = { text: s.t / RIDE < PUMP_AT ? 'EARLY' : 'LATE', good: false, left: 0.6 };
        }
      } else if (s.phase === 'air' && a.type === 'swipe' && TRICKS[a.dir] && !s.trick) {
        s.trick = { dir: a.dir, t: 0, time: TRICKS[a.dir].time };
      }
    },
    bot(s) {
      const actions = [];
      if (s.phase === 'ride' && s.pump === null) {
        const u = s.t / RIDE;
        if (s.holding === null && u > 0.2 && u < 0.4) actions.push({ type: 'press' });
        if (s.holding !== null && u >= PUMP_AT + Math.sin(s.airs * 5.1) * 0.05) actions.push({ type: 'release' });
      }
      if (s.phase === 'air' && !s.trick && s.t > 0.1) {
        // The most valuable trick that still fits.
        const left = s.airTime - s.t - 0.15;
        const dir = Object.keys(TRICKS).filter((d) => TRICKS[d].time <= left)
          .sort((a, b) => value(b, s.high, s.uses[b] || 0) - value(a, s.high, s.uses[a] || 0))[0];
        if (dir) actions.push({ type: 'swipe', dir });
      }
      return { input: {}, actions };
    },
  });

  const api = {};
  if (typeof module !== 'undefined') module.exports = api;
  else root.SkateRules = api;
})(this);
