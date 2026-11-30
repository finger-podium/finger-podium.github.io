// Surfing, balance beam, trap shooting, table tennis, penalty kicks and fencing.
// No DOM access.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const E = node ? require('./events.js') : root.Events;
  const { define, clamp, near, round } = E;

  const base = (env, extra) => ({
    phase: 'play', time: 0, done: false, mark: null, note: null, buzz: 0, flash: null,
    ease: env.level.ease, strength: env.level.rivals, rng: env.rng, ...extra,
  });
  const say = (s, text, good = true) => { s.flash = { text, good, left: 0.9 }; };
  function tick(s, dt) {
    s.time += dt;
    if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
  }
  const end = (s, mark, note = null) => Object.assign(s, { done: true, mark, note });
  const scores = (base_, spread) => (rng, level) => round((base_ + (rng() - 0.5) * spread) * level.rivals);
  const duelEnd = (s) => Object.assign(s, { done: true, mark: s.mine, theirs: s.theirs });

  // ---------- Surfing ----------

  // Seen from the side: the board rides the swell on its own and takes off from every
  // crest. In the air, tilting turns it; it has to come down along the slope of the water.
  const WAVE = 35;
  const GRAVITY = 10;
  const CRUISE = 13;         // m/s on the water, before PACE
  const PACE = 1.65;         // the whole sea runs this much faster, for the rush of speed
  const TURNING = 3.9;       // radians per second with the phone at full tilt
  const DEAD = 3, LEAN = 38; // degrees of tilt that do nothing, and that turn at full speed
  const SMOOTH = 9;          // how fast the board follows the phone, per second
  const FORGIVE = 0.75;      // radians off the slope a landing can be
  const TAU = Math.PI * 2;
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // The next crest of the swell: where, how high, and how hard it throws the board.
  // Either tall waves that break and send the board flying, or barely a ripple.
  const SWELL = [[0.25, 0.35, 10, 4], [4.4, 2.4, 29, 8]]; // [height, +, length, +]
  function crest(s) {
    const [last, before] = [s.crests[s.crests.length - 1], s.crests[s.crests.length - 2]];
    // Never three of a kind in a row.
    const size = before && before.size === last.size ? 1 - last.size : s.rng() < 0.55 ? 1 : 0;
    const [h, more, length, longer] = SWELL[size];
    s.crests.push({ x: last.x + length + s.rng() * longer, h: h + s.rng() * more, size });
  }
  const BREAK = 6; // metres of the steep front of a breaking wave, under its lip
  // Height and slope of the water at x: from each crest down to a trough and up again.
  // A tall crest breaks: it drops away steeply ahead and the water stays flat after it.
  function water(crests, x) {
    let i = 0;
    while (i < crests.length - 2 && x >= crests[i + 1].x) i++;
    const a = crests[i], b = crests[i + 1] || a;
    const trough = a.x + (b.x - a.x) * 0.55;
    const down = x < trough;
    const from = down ? a.x : trough, span = Math.max(1, (down ? trough : b.x) - from);
    const h = down ? a.h : b.h, u = clamp((x - from) / span);
    if (down && a.size) {
      const front = Math.min(BREAK, span), v = clamp((x - a.x) / front);
      return { y: a.h * (1 - v) ** 2, slope: Math.atan((-2 * a.h * (1 - v)) / front) };
    }
    const swing = Math.cos(Math.PI * u);
    return {
      y: (h * (down ? 1 + swing : 1 - swing)) / 2,
      slope: Math.atan(((down ? -1 : 1) * h * Math.PI * Math.sin(Math.PI * u)) / (2 * span)),
    };
  }

  define({
    id: 'surfing', name: 'SURFING', kind: 'score', attempts: 1, WAVE, PACE, BREAK, water,
    rival: scores(860, 260),
    create(env) {
      const s = base(env, {
        x: 0, y: 0, vx: CRUISE, vy: 0, angle: 0, tilt: 0, air: null, down: 0, points: 0, falls: 0,
        crests: [{ x: -34, h: 5, size: 1 }, { x: 14, h: 4.6, size: 1 }],
      });
      for (let i = 0; i < 4; i++) crest(s);
      s.y = water(s.crests, 0).y;
      return s;
    },
    // How far the board is from the slope of the water below it, in radians.
    off: (s) => wrapAngle(s.angle - water(s.crests, s.x).slope),
    step(s, dt, input) {
      tick(s, dt);
      s.tilt += ((input.tiltX || 0) - s.tilt) * Math.min(1, dt * SMOOTH);
      while (s.crests[s.crests.length - 1].x < s.x + 60) crest(s);
      if (s.crests[1].x < s.x - 30) s.crests.shift();
      const before = s.x, run = dt * PACE; // seconds of sea in this frame
      if (s.air) {
        s.air.t += run;
        s.vy -= GRAVITY * run;
        s.x += s.vx * run;
        s.y += s.vy * run;
        const tilt = s.tilt;
        const lean = clamp((Math.abs(tilt) - DEAD) / (LEAN - DEAD)) ** 1.3 * Math.sign(tilt);
        const turn = -lean * TURNING * dt; // right: nose down
        s.angle += turn;
        s.air.turned += turn;
        if (s.air.t > 0.25 && s.vy < 0 && s.y <= water(s.crests, s.x).y) this.land(s);
      } else {
        const cruise = s.down > 0 ? 7 : CRUISE;
        s.vx += (cruise - s.vx) * Math.min(1, run * 0.8);
        s.x += s.vx * run;
        const here = water(s.crests, s.x);
        s.y = here.y;
        s.angle = here.slope;
        if (s.down > 0) s.down -= dt;
        else {
          // Over a crest: up into the air, nose still up the way it climbed.
          const top = s.crests.find((c) => c.x > before && c.x <= s.x);
          if (top) {
            s.vy = 2.2 + Math.min(top.h, 5.4) * 1.9;
            s.angle = Math.atan(s.vy / s.vx);
            s.air = { t: 0, turned: 0 };
          }
        }
        s.points += s.down > 0 ? 0 : s.vx * run;
      }
      if (s.time >= WAVE) end(s, round(s.points));
    },
    land(s) {
      const { air } = s;
      const here = water(s.crests, s.x);
      const off = Math.abs(this.off(s));
      s.air = null;
      s.y = here.y;
      s.vy = 0;
      s.angle = here.slope;
      if (off > FORGIVE * s.ease) { this.wipeout(s); return; }
      const spins = Math.floor((Math.abs(air.turned) + 1.2) / TAU);
      const clean = near(off, 0, FORGIVE * s.ease);
      const points = Math.round(20 + 10 * air.t + 80 * spins + 30 * clean);
      s.points += points;
      s.vx = Math.min(CRUISE + 4, s.vx + 1 + 2 * clean);
      s.buzz = 40;
      say(s, `${spins ? `${spins * 360} ` : clean > 0.6 ? 'CLEAN ' : ''}AIR +${points}`);
    },
    wipeout(s) {
      s.down = 1.8;
      s.falls++;
      s.vx = 6;
      s.buzz = 400;
      say(s, 'WIPEOUT!', false);
    },
    act() {}, // the sensor does it all
    // Turns the board to the slope it is going to land on.
    bot(s) {
      if (!s.air) return { input: { tiltX: 0 }, actions: [] };
      // Where it comes down.
      let x = s.x, y = s.y, vy = s.vy;
      for (let i = 0; i < 200 && (vy > 0 || y > water(s.crests, x).y); i++) {
        x += s.vx / 60;
        vy -= GRAVITY / 60;
        y += vy / 60;
      }
      const off = wrapAngle(s.angle - water(s.crests, x).slope);
      const want = clamp(Math.abs(off) * 2.2, 0, 1) ** (1 / 1.3);
      return { input: { tiltX: Math.abs(off) < 0.04 ? 0 : Math.sign(off) * (DEAD + want * (LEAN - DEAD)) }, actions: [] };
    },
  });

  // ---------- Balance beam ----------

  // An arrow shows the next element: swipe that way. The sooner, the better it scores.
  const CUES = 14, MOVES = ['up', 'down', 'left', 'right'];
  const LIMIT = 1.5, SHARP = 0.4; // seconds to answer at most, and for full marks
  // What the gymnast performs for each arrow, taking turns; and how long it takes.
  const ELEMENTS = {
    up: ['SPLIT LEAP', 'STRADDLE JUMP'], down: ['BACK FLIP', 'HANDSTAND'],
    left: ['CARTWHEEL', 'PIROUETTE'], right: ['CARTWHEEL', 'ARABESQUE'],
  };
  const SHOW = 0.95;
  define({
    id: 'beam', name: 'BALANCE BEAM', kind: 'score', attempts: 1, CUES, ELEMENTS, SHOW,
    rival: (rng, level) => round(clamp((11.6 + (rng() - 0.5) * 2.2) * level.rivals, 5, 15.5)),
    create: (env) => base(env, {
      cue: null, wait: 1.2, asked: 0, hit: 0, falls: 0, sum: 0, doing: null, wobble: 0, last: null,
      spot: 0, turns: { up: 0, down: 0, left: 0, right: 0 }, // where on the beam: -1..1
    }),
    // Seconds the arrow stays; a little less with every element.
    limit: (s) => (LIMIT - s.asked * 0.025) * s.ease,
    step(s, dt) {
      tick(s, dt);
      if (s.doing && (s.doing.t += dt) > SHOW) s.doing = null;
      s.wobble = Math.max(0, s.wobble - dt);
      const c = s.cue;
      if (c) {
        if ((c.t += dt) > c.limit) this.fail(s, 'TOO SLOW');
      } else if ((s.wait -= dt) <= 0) {
        if (s.asked >= CUES) {
          end(s, round(clamp(6 + (10 * s.sum) / CUES - 0.3 * s.falls, 0, 16)));
        } else {
          const others = MOVES.filter((m) => m !== s.last);
          const dir = others[Math.floor(s.rng() * others.length)];
          s.last = dir;
          s.cue = { dir, t: 0, limit: this.limit(s) };
          s.asked++;
        }
      }
    },
    fail(s, why) {
      s.cue = null;
      s.falls++;
      s.wobble = 0.8;
      s.wait = 0.9;
      s.buzz = 250;
      say(s, why, false);
    },
    act(s, a) {
      const c = s.cue;
      if (!c || (a.type !== 'swipe' && a.type !== 'move')) return;
      if (a.dir !== c.dir) return this.fail(s, 'WRONG WAY');
      const quality = clamp(1 - (c.t - SHARP) / (c.limit - SHARP), 0.15, 1);
      s.sum += quality;
      s.hit++;
      const name = ELEMENTS[a.dir][s.turns[a.dir]++ % 2];
      s.doing = { dir: a.dir, t: 0, name, from: s.spot };
      // Cartwheels travel along the beam, and the flip goes back towards the middle.
      if (name === 'CARTWHEEL') s.spot = clamp(s.spot + (a.dir === 'left' ? -0.7 : 0.7), -1, 1);
      else if (name === 'BACK FLIP') s.spot = clamp(s.spot - Math.sign(s.spot || 1) * 0.6, -1, 1);
      s.cue = null;
      s.wait = SHOW + 0.05;
      say(s, quality > 0.85 ? 'PERFECT!' : quality > 0.5 ? 'GOOD' : 'LATE', quality > 0.5);
    },
    bot: (s) => ({ input: {}, actions: s.cue && s.cue.t > 0.45 ? [{ type: 'move', dir: s.cue.dir }] : [] }),
  });

  // ---------- Trap shooting ----------

  const CLAYS = 15;
  // The field is 1 wide and 1 high; y grows downwards.
  const REACH_DEG = 64;  // degrees of tilt from one side of the field to the other
  const STEADY = 11;     // how fast the sight follows the phone, per second
  define({
    id: 'trap', name: 'TRAP SHOOTING', kind: 'score', attempts: 1, CLAYS, aims: true,
    rival: (rng, level) => clamp(Math.round((11.2 + (rng() - 0.5) * 4) * level.rivals), 0, CLAYS),
    create: (env) => base(env, {
      aim: { x: 0.5, y: 0.45 }, clay: null, thrown: 0, hits: 0, wait: 1.2, shot: null, results: [], noise: null,
    }),
    launch(s) {
      const dir = s.rng() < 0.5 ? 1 : -1;
      s.clay = {
        x: 0.5 - dir * (0.1 + s.rng() * 0.25), y: 0.9,
        vx: dir * (0.18 + s.rng() * 0.26), vy: -(0.62 + s.rng() * 0.24), t: 0, broken: 0, shot: false,
      };
      s.thrown++;
    },
    // input.aim {x, y}: where a finger or the mouse points, when there is no sensor.
    step(s, dt, input) {
      tick(s, dt);
      if (input.tiltX !== null) {
        // The sight follows the phone smoothly: raising one aims up.
        const k = Math.min(1, dt * STEADY);
        s.aim.x += (clamp(0.5 + input.tiltX / REACH_DEG) - s.aim.x) * k;
        s.aim.y += (clamp(0.45 + input.tiltY / REACH_DEG) - s.aim.y) * k;
      } else if (input.aim) s.aim = { x: clamp(input.aim.x), y: clamp(input.aim.y) };
      if (s.shot && (s.shot.t += dt) > 0.25) s.shot = null;
      const c = s.clay;
      if (!c) {
        if ((s.wait -= dt) <= 0) {
          if (s.thrown >= CLAYS) end(s, s.hits);
          else this.launch(s);
        }
        return;
      }
      c.t += dt;
      if (c.broken) c.broken += dt;
      else { c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 0.34 * dt; }
      if (c.broken > 0.5 || c.t > 2.8 || c.y > 1 || c.x < -0.05 || c.x > 1.05) {
        if (!c.broken) say(s, 'LOST', false);
        s.results.push(!!c.broken);
        s.clay = null;
        s.wait = 0.9;
      }
    },
    act(s, a) {
      const c = s.clay;
      if (a.type !== 'tap' && a.type !== 'shoot' || !c || c.shot) return;
      c.shot = true; // one cartridge per clay
      s.shot = { t: 0 };
      s.buzz = 60;
      s.noise = 'shot'; // played and cleared by the screen
      if (Math.hypot((c.x - s.aim.x) * 1.1, c.y - s.aim.y) < 0.07 * s.ease) {
        c.broken = 0.001;
        s.hits++;
        say(s, 'HIT!');
      } else say(s, 'MISS', false);
    },
    bot(s) {
      const c = s.clay;
      return {
        // Leads a little, since the sight trails behind.
        input: { tiltX: c ? (c.x + c.vx / STEADY - 0.5) * REACH_DEG : 0, tiltY: c ? (c.y + c.vy / STEADY - 0.45) * REACH_DEG : 0 },
        actions: c && c.t > 0.6 ? [{ type: 'shoot' }] : [],
      };
    },
  });

  // ---------- Table tennis ----------

  const POINTS = 7;
  const SERVE_WAIT = 6; // seconds before a held serve goes by itself
  const SWING = 0.3;    // seconds the paddle takes to go through a stroke
  // The ball goes from depth 0 (the player's end) to 1 (the rival's end); x -1..1.
  // How fast the swipe is decides how fast the ball leaves: a fast one can be an ace.
  define({
    id: 'tableTennis', name: 'TABLE TENNIS', kind: 'duel', POINTS, SWING,
    create: (env) => base(env, {
      mine: 0, theirs: 0, ball: null, rivalX: 0, wait: 1, rally: 0, swing: 0, stroke: { hand: 1, cut: false }, serves: 0, speed: null,
    }),
    serve(s) {
      s.rally = 0;
      s.speed = null;
      const mine = s.serves++ % 2 === 0;
      s.ball = mine
        ? { depth: 0.04, dir: 0, x: 0, from: 0, to: 0, time: 1, held: 0 }
        : { depth: 1, dir: -1, x: 0, from: 0, to: (s.rng() - 0.5) * 1.4, time: 1.2 };
    },
    point(s, mine, why) {
      if (mine) s.mine++; else { s.theirs++; s.buzz = 180; }
      say(s, why, mine);
      s.ball = null;
      s.wait = 1.2;
      if (s.mine >= POINTS || s.theirs >= POINTS) duelEnd(s);
    },
    // The player's racket meets the ball. power 0..1 comes from the speed of the swipe.
    strike(s, { aim, power, cut, timing }) {
      const b = s.ball;
      const smash = !cut && b.high && power > 0.65;
      const serve = b.dir === 0;
      s.rally++;
      Object.assign(b, {
        dir: 1, depth: Math.max(0, b.depth), from: b.x, high: false, cut, smash, serve, power,
        to: clamp(aim + (1 - timing) * (s.rng() - 0.5) * 0.4, -1, 1),
        time: smash ? 0.36 : (1.45 - 1.05 * power) * (cut ? 1.2 : 1),
      });
      s.speed = Math.round(20 + power * 90 + (smash ? 20 : 0));
      say(s, smash ? 'SMASH!' : cut ? 'CUT' : power > 0.75 ? 'FAST!' : power < 0.3 ? 'SOFT' : 'DRIVE');
    },
    step(s, dt) {
      tick(s, dt);
      s.swing = Math.max(0, s.swing - dt);
      const b = s.ball;
      if (!b) {
        if ((s.wait -= dt) <= 0 && !s.done) this.serve(s);
        return;
      }
      if (b.dir === 0) { // waiting for the serve
        if ((b.held += dt) > SERVE_WAIT) this.strike(s, { aim: 0, power: 0.2, cut: false, timing: 1 });
        return;
      }
      b.depth += (b.dir * dt) / b.time;
      const travel = b.dir < 0 ? 1 - b.depth : b.depth;
      b.x = b.from + (b.to - b.from) * clamp(travel);
      const wanted = b.dir > 0 ? b.x : 0;
      s.rivalX += clamp(wanted - s.rivalX, -dt * 1.3 * s.strength, dt * 1.3 * s.strength);
      if (b.dir < 0 && b.depth < -0.22) this.point(s, false, 'TOO LATE');
      if (b.dir > 0 && b.depth >= 1) {
        // The rival misses balls that are fast, wide, cut or late in a long rally.
        const reach = b.power ** 2 * 0.65 + Math.abs(b.to - s.rivalX) * (0.1 + 0.35 * b.power) +
          (b.smash ? 0.4 : 0) + (b.cut ? 0.18 : 0) + s.rally * 0.025;
        if (s.rng() < clamp(((reach - 0.4) * 0.75) / s.strength ** 3, 0.02, 0.8)) {
          this.point(s, true, b.serve ? 'ACE!' : 'WINNER!');
        } else {
          // Stretched, it sends back a high ball that asks for a smash.
          const high = reach > 0.55 || (b.power < 0.35 && s.rng() < 0.2);
          // A comfortable ball may come back as a fast one.
          const attack = !high && s.rng() < (reach < 0.35 ? 0.5 : 0.15) * s.strength;
          Object.assign(b, {
            dir: -1, depth: 1, from: b.to, to: (s.rng() - 0.5) * 1.6, high,
            time: high ? 1.35 : attack ? 0.52 / s.strength : Math.max(0.5, (1.05 - s.rally * 0.07) / s.strength),
          });
        }
      }
    },
    // Swipe up: drive. Swipe down: cut. Its angle places the ball.
    act(s, a) {
      const b = s.ball;
      const swipe = a.type === 'swipe' && (a.dir === 'up' || a.dir === 'down' || Math.abs(a.dy) > 12);
      if (!swipe && a.type !== 'hit') return;
      // Forehand or backhand by the side the ball is on, for the paddle to turn.
      s.swing = SWING;
      s.stroke = { hand: b && b.x < -0.15 ? -1 : 1, cut: a.type === 'hit' ? !!a.cut : a.dy > 0 };
      if (!b || b.dir > 0) return;
      const power = a.type === 'hit' ? a.power : clamp((a.speed - 0.25) / 1.15);
      const cut = a.type === 'hit' ? !!a.cut : a.dy > 0;
      const aim = a.type === 'hit' ? a.aim : clamp(a.dx / Math.max(30, Math.abs(a.dy)), -1, 1);
      if (b.dir === 0) return this.strike(s, { aim, power, cut, timing: 1 });
      if (b.depth > 0.42) return; // the ball is still far away
      const timing = near(b.depth, 0.07, 0.25 * s.ease);
      if (timing <= 0.05) { this.point(s, false, b.depth > 0.07 ? 'TOO SOON' : 'TOO LATE'); return; }
      if (power > 0.8 && timing < 0.55) { this.point(s, false, 'OUT'); return; }
      this.strike(s, { aim, power, cut, timing });
    },
    bot(s) {
      const b = s.ball;
      const ready = b && ((b.dir === 0 && b.held > 0.5) || (b.dir < 0 && b.depth < 0.1));
      return { input: {}, actions: ready ? [{ type: 'hit', aim: s.rivalX > 0 ? -0.95 : 0.95, power: 0.75 }] : [] };
    },
  });

  // ---------- Penalty kicks ----------

  const KICKS = 5;
  // The goal is -1..1 wide and 0..1 high (0 on the grass). The eight spots a ball can be
  // sent to, or a keeper can dive to, clockwise from the top left corner.
  const SPOTS = [[-0.8, 0.82], [0, 0.82], [0.8, 0.82], [0.8, 0.49], [0.8, 0.16], [0, 0.16], [-0.8, 0.16], [-0.8, 0.49]];
  const RUN_UP = 1.7;   // seconds the rival takes to kick
  const SETTLE = 0.35;  // seconds a new turn ignores touches
  const nextTo = (a, b) => [1, SPOTS.length - 1].includes(Math.abs(a - b));
  define({
    id: 'penalty', name: 'PENALTY KICKS', kind: 'duel', KICKS, SPOTS,
    create: (env) => base(env, {
      mine: 0, theirs: 0, turn: 'shoot', round: 0, shot: null, spot: null, cursor: 1, aim: 0,
      dive: null, incoming: null, clock: 0, log: { mine: [], theirs: [] },
    }),
    // The green part of the power bar, as [from, to].
    green(s) {
      const half = 0.18 * s.ease;
      return [0.63 - half, 0.63 + half];
    },
    // Where the marker of the power bar is: it goes up and down once a spot is chosen.
    power(s) {
      const t = (s.aim * 0.85 * s.strength / s.ease) % 2;
      return t < 1 ? t : 2 - t;
    },
    kick(s, spot, power) {
      const [from, to] = this.green(s);
      const [x, y] = SPOTS[spot];
      const result = power < from ? 'saved' : power > to ? 'out'
        : s.rng() < clamp(s.strength - 0.85) ? 'saved' : 'goal';
      // A beaten keeper dives somewhere else.
      const others = SPOTS.map((_, i) => i).filter((i) => i !== spot);
      const keeper = result === 'saved' ? spot : others[Math.floor(s.rng() * others.length)];
      s.shot = { spot, x, y, power, result, keeper, t: 0, time: power < from ? 0.9 : 0.45 };
    },
    // The rival telegraphs a side with the body, and sometimes lies.
    prepare(s) {
      const spot = Math.floor(s.rng() * SPOTS.length);
      const side = Math.sign(SPOTS[spot][0]);
      const lie = [-1, 0, 1].filter((v) => v !== side)[Math.floor(s.rng() * 2)];
      s.incoming = { spot, hint: s.rng() < 0.75 ? side : lie, t: 0 };
    },
    // The rival's kick leaves: a miss, a save or a goal.
    release(s) {
      const { spot } = s.incoming;
      const [x, y] = SPOTS[spot];
      const dive = s.dive ? s.dive.spot : null;
      const result = s.rng() < clamp(1.2 - s.strength, 0.08, 0.3) ? 'out'
        : dive === spot || (dive !== null && nextTo(dive, spot) && s.rng() < 0.5 * s.ease) ? 'saved' : 'goal';
      s.shot = { spot, x, y, result, keeper: dive, t: 0, time: 0.55 * s.ease / s.strength };
    },
    step(s, dt) {
      tick(s, dt);
      s.clock += dt;
      if (s.shot) {
        s.shot.t += dt;
        if (s.shot.t >= s.shot.time && !s.shot.judged) this.judge(s);
        if (s.shot.t >= s.shot.time + 1.2) this.change(s);
      } else if (s.turn === 'keep') {
        s.incoming.t += dt;
        if (s.incoming.t >= RUN_UP) this.release(s);
      } else if (s.spot !== null) {
        s.aim += dt;
        if (s.aim > 6) this.kick(s, s.spot, this.power(s));
      } else if (s.clock > 9) this.kick(s, 5, 0); // taking too long: a weak shot
    },
    judge(s) {
      const shot = s.shot;
      shot.judged = true;
      const goal = shot.result === 'goal';
      if (s.turn === 'shoot') {
        say(s, goal ? 'GOAL!' : shot.result === 'out' ? 'OUT!' : 'SAVED!', goal);
        if (goal) s.mine++;
        s.log.mine.push(goal);
      } else {
        say(s, goal ? 'GOAL AGAINST' : shot.result === 'out' ? 'HE MISSED!' : 'GREAT SAVE!', !goal);
        if (goal) s.theirs++;
        s.log.theirs.push(goal);
      }
      s.buzz = 120;
    },
    change(s) {
      s.shot = null;
      s.dive = null;
      s.spot = null;
      s.aim = 0;
      s.clock = 0;
      if (s.turn === 'shoot') {
        s.turn = 'keep';
        this.prepare(s);
      } else {
        s.turn = 'shoot';
        s.round++;
        s.incoming = null;
      }
      // Over when nobody can catch up, or after sudden death.
      const left = (n) => Math.max(0, KICKS - n);
      const m = s.log.mine.length, t = s.log.theirs.length;
      const settled = (m <= KICKS && t <= KICKS)
        ? s.mine > s.theirs + left(t) || s.theirs > s.mine + left(m)
        : m === t && s.mine !== s.theirs;
      if (settled || s.round >= 15) duelEnd(s);
    },
    // press: a touch, with `spot` when it landed on one. move and confirm: keyboard.
    act(s, a) {
      if (a.type === 'move') s.cursor = (s.cursor + a.dir + SPOTS.length) % SPOTS.length;
      if ((a.type !== 'press' && a.type !== 'confirm') || s.shot || s.clock < SETTLE) return;
      const spot = a.type === 'confirm' ? s.cursor : a.spot ?? null;
      if (s.turn === 'keep') {
        if (spot !== null && !s.dive) s.dive = { spot };
      } else if (s.spot !== null) this.kick(s, s.spot, this.power(s));
      else if (spot !== null) { s.spot = spot; s.cursor = spot; }
    },
    bot(s) {
      const press = (spot) => ({ input: {}, actions: [{ type: 'press', spot }] });
      const wait = { input: {}, actions: [] };
      if (s.shot || s.clock < 0.5) return wait;
      if (s.turn === 'keep') return s.dive ? wait : press(s.incoming.spot);
      if (s.spot === null) return press(s.round % 2 ? 2 : 6);
      const [from, to] = this.green(s), p = this.power(s);
      return p > from + 0.05 && p < to - 0.05 ? press(null) : wait;
    },
  });

  // ---------- Fencing ----------

  // First person. The rival's sword keeps moving towards its next attack and stops dead
  // when it is time to block: a stroke across it does it. A blocked rival is open: pick
  // a spot of his body and watch the thrust in slow motion. He parries it if his sword
  // covers that spot, and may get out of the way: more so the longer you take, and if
  // you go for the same place twice.
  const TOUCHES = 5;
  const TELL = 1.5;     // seconds an attack takes to arrive
  const OPEN = 1.3;     // seconds the rival stays open
  const BODY = ['mask', 'shoulder', 'chest', 'belly', 'leg'];
  const THRUST = 1.6;   // seconds a thrust takes, in slow motion
  const DODGED = 0.7;   // seconds he takes to get back on guard
  const REACH_PAST = 0.05; // how far beyond the ends of a line still counts

  // A line to cross, in a square 0..1 with y downwards.
  function target(rng) {
    const angle = ((Math.floor(rng() * 6) * 30 - 60) * Math.PI) / 180;
    const x = 0.32 + rng() * 0.36, y = 0.3 + rng() * 0.4;
    const dx = Math.cos(angle) * 0.27, dy = Math.sin(angle) * 0.27;
    return { a: [x - dx, y - dy], b: [x + dx, y + dy] };
  }
  // True when the stroke p-q crosses the line.
  function crosses(line, p, q) {
    const length = Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]);
    const u = [0, 1].map((k) => (line.b[k] - line.a[k]) / length);
    const a = [0, 1].map((k) => line.a[k] - u[k] * REACH_PAST), b = [0, 1].map((k) => line.b[k] + u[k] * REACH_PAST);
    const side = (o, d, r) => (d[0] - o[0]) * (r[1] - o[1]) - (d[1] - o[1]) * (r[0] - o[0]);
    return side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0;
  }

  define({
    id: 'fencing', name: 'FENCING', kind: 'duel', TOUCHES, BODY, THRUST, crosses,
    create: (env) => base(env, {
      mine: 0, theirs: 0, move: 'guard', t: 0, wait: 2.6, line: null, tried: false, slash: null,
      cover: null, target: null, last: null, result: null,
      upcoming: target(env.rng), // the next attack, which his sword is already heading for
    }),
    // Seconds of each phase.
    tell: (s) => Math.max(0.75, (TELL * s.ease) / s.strength),
    opening: (s) => OPEN * s.ease,
    next(s, move, wait = 0) {
      Object.assign(s, { move, t: 0, wait, tried: false });
      if (move === 'attack') s.line = s.upcoming;
      if (move === 'open') {
        const others = BODY.filter((spot) => spot !== s.cover);
        s.cover = others[Math.floor(s.rng() * others.length)];
        s.target = s.result = null;
      }
      if (move === 'guard') s.upcoming = target(s.rng);
    },
    touch(s, mine) {
      if (mine) s.mine++; else { s.theirs++; s.buzz = 250; }
      say(s, mine ? 'TOUCH!' : 'HIT!', mine);
      this.next(s, mine ? 'scored' : 'struck');
      if (s.mine >= TOUCHES || s.theirs >= TOUCHES) duelEnd(s);
    },
    step(s, dt) {
      tick(s, dt);
      s.t += dt;
      if (s.slash && (s.slash.t += dt) > 0.3) s.slash = null;
      if (s.move === 'guard' && s.t >= s.wait) this.next(s, 'attack');
      else if (s.move === 'attack' && s.t >= this.tell(s)) this.touch(s, false);
      else if (s.move === 'open' && s.t >= this.opening(s)) {
        say(s, 'TOO SLOW', false);
        this.next(s, 'guard', 0.8);
      } else if (s.move === 'thrust' && s.t >= THRUST) {
        if (s.result === 'touch') this.touch(s, true);
        else {
          say(s, s.result === 'parry' ? 'PARRIED!' : 'DODGED!', false);
          this.next(s, 'dodged');
        }
      } else if (s.move === 'dodged' && s.t >= DODGED) {
        this.next(s, 'guard', 0.5 + s.rng() * 0.9);
      } else if ((s.move === 'scored' || s.move === 'struck') && s.t >= 1.1) {
        this.next(s, 'guard', 0.6 + s.rng() * 1.2);
      }
    },
    // How likely he is to get out of the way of a thrust at `spot` chosen now.
    dodge(s, spot) {
      const late = clamp(s.t / this.opening(s));
      return clamp((0.04 + 0.55 * late) * s.strength ** 3 + (spot === s.last ? 0.3 : 0), 0, 0.9);
    },
    // slash: a stroke of the finger from a to b, to block. strike: the spot to hit.
    act(s, a) {
      if (a.type === 'strike') {
        if (s.move !== 'open' || !BODY.includes(a.spot)) return;
        const result = a.spot === s.cover ? 'parry' : s.rng() < this.dodge(s, a.spot) ? 'dodge' : 'touch';
        s.buzz = 40;
        this.next(s, 'thrust');
        Object.assign(s, { target: a.spot, last: a.spot, result });
        return;
      }
      if (a.type !== 'slash') return;
      if (Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]) < 0.12) return;
      s.slash = { a: a.a, b: a.b, t: 0 };
      if (s.move !== 'attack' || s.tried) return;
      s.tried = true;
      if (!crosses(s.line, a.a, a.b)) return say(s, 'MISSED', false);
      s.buzz = 40;
      say(s, 'BLOCK! NOW HIT HIM');
      this.next(s, 'open');
    },
    bot(s) {
      const actions = [];
      if (s.move === 'open' && s.t > 0.45) {
        actions.push({ type: 'strike', spot: BODY.find((spot) => spot !== s.cover && spot !== s.last) });
      }
      if (s.move === 'attack' && !s.tried && s.t > 0.45) {
        const { a, b } = s.line;
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const n = [-(b[1] - a[1]) / 2, (b[0] - a[0]) / 2];
        actions.push({ type: 'slash', a: [mid[0] - n[0], mid[1] - n[1]], b: [mid[0] + n[0], mid[1] + n[1]] });
      }
      return { input: {}, actions };
    },
  });

  const api = {};
  if (typeof module !== 'undefined') module.exports = api;
  else root.SkillRules = api;
})(this);
