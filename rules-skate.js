// Skateboarding on a half-pipe against the clock: the skater rides it alone; in the air a
// swipe picks a trick, time slows down and three more gestures have to be repeated before
// the wheels are back on the ramp. No DOM access.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const E = node ? require('./events.js') : root.Events;
  const { define, clamp } = E;

  const LIMIT = 45;          // seconds of the run
  const RIDE = 1.1;          // seconds from one lip to the other
  const GRAVITY = 5;         // gentle, to leave the skater hanging
  const LOW = 2.4;           // metres above the lip to start with, and after a fall
  const GAIN = 0.45;         // more for each trick landed
  const HIGH = 4.2;          // and at the most
  const LATEST = 0.7;        // share of the air after which it is too late to start a trick
  const DOWN = 0.93;         // share of the air at which the sequence has to be complete
  const STEPS = 3;           // gestures in a sequence
  const SNAP = 1.4;          // how much faster the air ends once the trick is in
  const DROP = 2.8;          // and once it is lost
  const REPEAT = 0.35;       // each time a trick is repeated it is worth less
  const FALL = 1.5;          // seconds to get up from the knees
  const DIRS = ['up', 'down', 'left', 'right'];
  // `pace`: share of the slow-motion time the harder tricks leave.
  const TRICKS = {
    up: { name: 'GRAB', pace: 1, points: 7 },
    left: { name: 'KICKFLIP', pace: 0.88, points: 10 },
    right: { name: '360', pace: 0.78, points: 13 },
    down: { name: 'BACKFLIP', pace: 0.68, points: 17 },
  };

  const airTime = (high) => 2 * Math.sqrt((2 * high) / GRAVITY);
  // Seconds of slow motion to repeat the sequence of a trick.
  const window_ = (dir, ease) => (3 * ease + 0.6) * TRICKS[dir].pace;
  // What a trick adds, from `high` metres, after landing it `uses` times before.
  const value = (dir, high, uses) =>
    Math.round((TRICKS[dir].points * (0.5 + (0.5 * high) / HIGH)) / (1 + REPEAT * uses));

  // Adds a sound for the screen to play.
  const hear = (s, name) => { s.noise = [...(s.noise || []), name]; };

  function ride(s, high) {
    hear(s, 'wheels');
    Object.assign(s, { phase: 'ride', t: 0, high, side: -s.side, combo: null });
  }

  function land(s) {
    const { combo } = s;
    s.airs++;
    hear(s, 'board');
    if (combo && combo.result !== 'done') { // down on his knees, and nothing for it
      s.phase = 'fall';
      s.t = 0;
      s.falls++;
      s.buzz = 80;
      s.flash = { text: 'FALL!', good: false, left: 1.1 };
      return;
    }
    let high = s.high;
    if (combo) {
      const uses = s.uses[combo.dir] || 0;
      const points = value(combo.dir, s.high, uses);
      s.uses[combo.dir] = uses + 1;
      s.score += points;
      s.buzz = 30;
      s.flash = { text: `CLEAN +${points}`, good: true, left: 1 };
      high = Math.min(HIGH, s.high + GAIN);
    }
    if (s.clock <= 0) { s.phase = 'out'; s.t = 0; } else ride(s, high);
  }

  define({
    id: 'skate', name: 'SKATEBOARDING', kind: 'score', whole: true, attempts: 1,
    LIMIT, RIDE, LOW, HIGH, GAIN, FALL, LATEST, DOWN, STEPS, TRICKS, airTime, value, window: window_,
    rival: (rng, level) => Math.round((84 + (rng() - 0.5) * 44) * level.rivals),
    create: (env) => ({
      phase: 'ride', time: 0, t: 0, done: false, mark: null, note: null, buzz: 0, flash: null,
      ease: env.level.ease, rng: env.rng,
      side: 1,       // the lip being ridden to: 1 right, -1 left
      high: LOW, k: 0, clock: LIMIT, airs: 0, falls: 0, score: 0, uses: {},
      // The trick of this air: {dir, arrows, done, result: null|'done'|'lost', from, t, time, turn}.
      combo: null,
      noise: ['wheels'], // sounds for the screen to play and clear
    }),
    step(s, dt) {
      s.time += dt;
      s.t += dt;
      s.clock = Math.max(0, s.clock - dt);
      if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
      if (s.phase === 'ride') {
        if (s.clock <= 0) { s.phase = 'out'; s.t = 0; return; }
        if (s.t >= RIDE) Object.assign(s, { phase: 'air', t: 0, k: 0, combo: null });
      } else if (s.phase === 'air') {
        const c = s.combo, usual = dt / airTime(s.high);
        if (!c) s.k += usual;
        else if (c.result === null) { // slow motion, down towards the ramp
          c.t += dt;
          s.k = c.from + (DOWN - c.from) * clamp(c.t / c.time);
          if (c.t >= c.time) c.result = 'lost';
        } else {
          s.k += usual * (c.result === 'done' ? SNAP : DROP);
        }
        if (c) { // how far round the trick has got, for the drawing
          const to = c.result === 'done' ? clamp((s.k - c.last) / Math.max(0.05, 0.96 - c.last)) * (1 - c.turn) + c.turn : (c.done / STEPS) * 0.75;
          c.turn = c.result === 'done' ? Math.max(c.turn, Math.min(1, to)) : c.turn + (to - c.turn) * Math.min(1, dt * 12);
        }
        if (s.k >= 1) land(s);
      } else if (s.phase === 'fall') {
        if (s.t >= FALL) {
          if (s.clock <= 0) Object.assign(s, { done: true, mark: s.score });
          else ride(s, LOW);
        }
      } else if (s.t >= 0.8) Object.assign(s, { done: true, mark: s.score }); // rolling out
    },
    // A swipe (or an arrow) in the air picks the trick; the next ones repeat its sequence.
    act(s, a) {
      if (s.phase !== 'air' || a.type !== 'swipe' || !TRICKS[a.dir]) return;
      const c = s.combo;
      if (!c) {
        if (s.k > LATEST) return;
        s.combo = {
          dir: a.dir, arrows: Array.from({ length: STEPS }, () => DIRS[Math.floor(s.rng() * DIRS.length)]),
          done: 0, result: null, from: s.k, last: 0, t: 0, time: window_(a.dir, s.ease), turn: 0,
        };
      } else if (c.result === null) {
        if (a.dir !== c.arrows[c.done]) {
          c.result = 'lost';
          s.buzz = 60;
        } else if (++c.done === STEPS) {
          c.result = 'done';
          c.last = s.k;
          s.buzz = 20;
        } else s.buzz = 10;
      }
    },
    bot(s) {
      const actions = [];
      const c = s.combo;
      if (s.phase === 'air' && !c && s.k > 0.15 && s.k <= LATEST) {
        // The most valuable trick of the moment.
        const dir = DIRS.slice().sort((a, b) => value(b, s.high, s.uses[b] || 0) - value(a, s.high, s.uses[a] || 0))[0];
        actions.push({ type: 'swipe', dir });
      } else if (s.phase === 'air' && c && c.result === null && c.t >= 0.4 * (c.done + 1)) {
        actions.push({ type: 'swipe', dir: c.arrows[c.done] });
      }
      return { input: {}, actions };
    },
  });

  const api = {};
  if (typeof module !== 'undefined') module.exports = api;
  else root.SkateRules = api;
})(this);
