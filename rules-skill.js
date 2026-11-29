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
  const CRUISE = 9;          // m/s on the water
  const TURNING = 6.5;       // radians per second with the phone at full tilt
  const FORGIVE = 0.65;      // radians off the slope a landing can be
  const TAU = Math.PI * 2;
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // The next crest of the swell: where, how high, and how hard it throws the board.
  function crest(s) {
    const last = s.crests[s.crests.length - 1];
    s.crests.push({ x: last.x + 20 + s.rng() * 9, h: 1.4 + s.rng() * 1.8 });
  }
  // Height and slope of the water at x: from each crest down to a trough and up again.
  function water(crests, x) {
    let i = 0;
    while (i < crests.length - 2 && x >= crests[i + 1].x) i++;
    const a = crests[i], b = crests[i + 1] || a;
    const trough = a.x + (b.x - a.x) * 0.55;
    const down = x < trough;
    const from = down ? a.x : trough, span = Math.max(1, (down ? trough : b.x) - from);
    const h = down ? a.h : b.h, u = clamp((x - from) / span);
    const swing = Math.cos(Math.PI * u);
    return {
      y: (h * (down ? 1 + swing : 1 - swing)) / 2,
      slope: Math.atan(((down ? -1 : 1) * h * Math.PI * Math.sin(Math.PI * u)) / (2 * span)),
    };
  }

  define({
    id: 'surfing', name: 'SURFING', kind: 'score', attempts: 1, WAVE, water,
    rival: scores(900, 200),
    create(env) {
      const s = base(env, {
        x: 0, y: 0, vx: CRUISE, vy: 0, angle: 0, air: null, down: 0, points: 0, falls: 0,
        crests: [{ x: -14, h: 1.6 }, { x: 14, h: 1.8 }],
      });
      for (let i = 0; i < 4; i++) crest(s);
      s.y = water(s.crests, 0).y;
      return s;
    },
    // How far the board is from the slope of the water below it, in radians.
    off: (s) => wrapAngle(s.angle - water(s.crests, s.x).slope),
    step(s, dt, input) {
      tick(s, dt);
      while (s.crests[s.crests.length - 1].x < s.x + 60) crest(s);
      if (s.crests[1].x < s.x - 30) s.crests.shift();
      const before = s.x;
      if (s.air) {
        s.air.t += dt;
        s.vy -= GRAVITY * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const turn = -clamp((input.tiltX || 0) / 20, -1, 1) * TURNING * dt; // right: nose down
        s.angle += turn;
        s.air.turned += turn;
        if (s.air.t > 0.25 && s.vy < 0 && s.y <= water(s.crests, s.x).y) this.land(s);
      } else {
        const cruise = s.down > 0 ? 5 : CRUISE;
        s.vx += (cruise - s.vx) * Math.min(1, dt * 0.8);
        s.x += s.vx * dt;
        const here = water(s.crests, s.x);
        s.y = here.y;
        s.angle = here.slope;
        if (s.down > 0) s.down -= dt;
        else {
          // Over a crest: up into the air, nose still up the way it climbed.
          const top = s.crests.find((c) => c.x > before && c.x <= s.x);
          if (top) {
            s.vy = 3 + top.h * 1.4;
            s.angle = Math.atan(s.vy / s.vx);
            s.air = { t: 0, turned: 0 };
          }
        }
        s.points += s.down > 0 ? 0 : s.vx * dt;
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
      s.vx = 4;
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
      return { input: { tiltX: clamp(off * 60, -20, 20) }, actions: [] };
    },
  });

  // ---------- Balance beam ----------

  const ROUTINE = 30, MOVES = ['up', 'down', 'left', 'right'];
  define({
    id: 'beam', name: 'BALANCE BEAM', kind: 'score', attempts: 1, ROUTINE,
    rival: (rng, level) => round(clamp((12.8 + (rng() - 0.5) * 2.2) * level.rivals, 5, 15.5)),
    create: (env) => base(env, {
      lean: 0, vel: 0, push: 0, cue: null, next: 2.5, hit: 0, asked: 0, wobble: 0, falls: 0,
      down: 0, doing: null,
    }),
    step(s, dt, input) {
      tick(s, dt);
      if (s.doing && (s.doing.t += dt) > 0.8) s.doing = null;
      if (s.down > 0) {
        s.down -= dt;
        if (s.down <= 0) { s.lean = 0; s.vel = 0; }
      } else {
        // An upside-down pendulum: it keeps falling to the side it leans to.
        s.push += (s.rng() - 0.5) * 3.2 * dt;
        s.push *= Math.exp(-0.7 * dt);
        s.vel += (s.lean * 1.5 + s.push / s.ease + ((input.tiltX || 0) / 18) * 3.2) * dt;
        s.vel *= Math.exp(-1.6 * dt);
        s.lean += s.vel * dt;
        s.wobble += Math.max(0, Math.abs(s.lean) - 0.25) * dt;
        if (Math.abs(s.lean) >= 1) {
          s.down = 2;
          s.falls++;
          s.cue = null;
          s.buzz = 400;
          say(s, 'FALL!', false);
        }
      }
      if (s.cue && (s.cue.left -= dt) <= 0) { s.cue = null; say(s, 'MISSED', false); }
      if (!s.cue && s.time >= s.next && s.time < ROUTINE - 2 && s.down <= 0) {
        s.cue = { dir: MOVES[Math.floor(s.rng() * 4)], left: 1.8 * s.ease };
        s.asked++;
        s.next = s.time + 3.2;
      }
      if (s.time >= ROUTINE) {
        const moves = s.asked ? s.hit / s.asked : 0;
        end(s, round(clamp(6 + 9.5 * moves - s.wobble * 0.35 - s.falls, 0, 16)));
      }
    },
    act(s, a) {
      if (!s.cue || a.type !== 'swipe' && a.type !== 'move') return;
      if (a.dir === s.cue.dir) {
        s.hit++;
        s.doing = { dir: a.dir, t: 0 };
        s.vel += (s.rng() - 0.5) * 0.8; // every move shakes the balance
        say(s, 'NICE!');
      } else say(s, 'WRONG MOVE', false);
      s.cue = null;
    },
    bot: (s) => ({
      input: { tiltX: clamp(-(s.lean * 22 + s.vel * 12), -22, 22) },
      actions: s.cue && s.cue.left < 1.2 ? [{ type: 'move', dir: s.cue.dir }] : [],
    }),
  });

  // ---------- Trap shooting ----------

  const CLAYS = 15;
  // The field is 1 wide and 1 high; y grows downwards.
  define({
    id: 'trap', name: 'TRAP SHOOTING', kind: 'score', attempts: 1, CLAYS, aims: true,
    rival: (rng, level) => clamp(Math.round((11.2 + (rng() - 0.5) * 4) * level.rivals), 0, CLAYS),
    create: (env) => base(env, {
      aim: { x: 0.5, y: 0.45 }, clay: null, thrown: 0, hits: 0, wait: 1.2, shot: null, results: [],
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
        s.aim.x = clamp(0.5 + input.tiltX / 34);
        s.aim.y = clamp(0.45 + input.tiltY / 34);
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
      if (Math.hypot((c.x - s.aim.x) * 1.1, c.y - s.aim.y) < 0.085 * s.ease) {
        c.broken = 0.001;
        s.hits++;
        say(s, 'HIT!');
      } else say(s, 'MISS', false);
    },
    bot(s) {
      const c = s.clay;
      return {
        input: { tiltX: c ? (c.x - 0.5) * 34 : 0, tiltY: c ? (c.y - 0.45) * 34 : 0 },
        actions: c && c.t > 0.6 ? [{ type: 'shoot' }] : [],
      };
    },
  });

  // ---------- Table tennis ----------

  const POINTS = 7;
  // The ball goes from depth 0 (the player's end) to 1 (the rival's end); x -1..1.
  define({
    id: 'tableTennis', name: 'TABLE TENNIS', kind: 'duel', POINTS,
    create: (env) => base(env, {
      mine: 0, theirs: 0, ball: null, rivalX: 0, wait: 1, rally: 0, swing: 0,
    }),
    serve(s) {
      s.rally = 0;
      s.ball = { depth: 1, dir: -1, x: 0, from: 0, to: (s.rng() - 0.5) * 1.4, time: 1.15, spin: 0, hit: false };
    },
    point(s, mine, why) {
      if (mine) s.mine++; else { s.theirs++; s.buzz = 180; }
      say(s, why, mine);
      s.ball = null;
      s.wait = 1.1;
      if (s.mine >= POINTS || s.theirs >= POINTS) duelEnd(s);
    },
    step(s, dt) {
      tick(s, dt);
      s.swing = Math.max(0, s.swing - dt);
      const b = s.ball;
      if (!b) {
        if ((s.wait -= dt) <= 0 && !s.done) this.serve(s);
        return;
      }
      b.depth += (b.dir * dt) / b.time;
      const travel = b.dir < 0 ? 1 - b.depth : b.depth;
      b.x = b.from + (b.to - b.from) * travel + b.spin * Math.sin(Math.PI * clamp(travel)) * 0.35;
      const wanted = b.dir > 0 ? b.x : 0;
      s.rivalX += clamp(wanted - s.rivalX, -dt * 1.5 * s.strength, dt * 1.5 * s.strength);
      if (b.dir < 0 && b.depth < -0.22) this.point(s, false, 'TOO LATE');
      if (b.dir > 0 && b.depth >= 1) {
        // The rival misses balls that are wide, fast, spinning, or late in a long rally.
        const reach = Math.abs(b.to - s.rivalX) * 0.55 + Math.abs(b.spin) * 0.25 +
          Math.max(0, 1 - b.time) * 0.8 + s.rally * 0.03;
        if (s.rng() < clamp((reach - 0.18) / s.strength ** 3, 0.04, 0.85)) this.point(s, true, 'POINT!');
        else {
          Object.assign(b, { dir: -1, depth: 1, from: b.to, to: (s.rng() - 0.5) * 1.6, spin: 0,
            time: Math.max(0.55, (1.02 - s.rally * 0.045) / s.strength) });
        }
      }
    },
    // A swipe hits: sideways aims, speed drives, the tilted phone adds spin.
    act(s, a) {
      const b = s.ball;
      if (a.type !== 'swipe' && a.type !== 'hit') return;
      s.swing = 0.2;
      if (!b || b.dir > 0 || b.depth > 0.35) return;
      const timing = near(b.depth, 0.04, 0.3 * s.ease);
      if (timing <= 0.05) { this.point(s, false, b.depth > 0.04 ? 'TOO SOON' : 'TOO LATE'); return; }
      const aim = a.type === 'hit' ? a.aim : clamp(a.dx / Math.max(30, -a.dy || 30), -1, 1);
      const power = a.type === 'hit' ? a.power : clamp((a.speed - 0.3) / 1.2);
      if (power > 0.9 && timing < 0.45) { this.point(s, false, 'OUT'); return; }
      s.rally++;
      Object.assign(b, {
        dir: 1, depth: Math.max(0, b.depth), from: b.x,
        to: clamp(aim + (1 - timing) * (s.rng() - 0.5) * 0.4, -1, 1),
        spin: clamp((a.spin || 0), -1, 1), time: 1.05 - 0.5 * power * timing,
      });
      say(s, timing > 0.7 ? 'SWEET SPOT' : 'OK');
    },
    bot(s) {
      const b = s.ball;
      const ready = b && b.dir < 0 && b.depth < 0.07;
      return { input: {}, actions: ready ? [{ type: 'hit', aim: s.rivalX > 0 ? -0.95 : 0.95, power: 0.75, spin: 0.5 }] : [] };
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

  const TOUCHES = 5;
  define({
    id: 'fencing', name: 'FENCING', kind: 'duel', TOUCHES,
    create: (env) => base(env, {
      mine: 0, theirs: 0, foe: { move: 'guard', t: 0, wait: 1.4, line: 'high' },
      me: { move: 'guard', t: 0, line: 'high' }, pause: 0, riposte: 0,
    }),
    touch(s, mine) {
      if (mine) s.mine++; else { s.theirs++; s.buzz = 250; }
      say(s, mine ? 'TOUCH!' : 'HIT!', mine);
      s.pause = 1.1;
      s.riposte = 0;
      if (s.mine >= TOUCHES || s.theirs >= TOUCHES) duelEnd(s);
    },
    step(s, dt, input) {
      tick(s, dt);
      if (input.tiltY !== null && Math.abs(input.tiltY) > 12) s.me.line = input.tiltY < 0 ? 'high' : 'low';
      if (s.pause > 0) {
        s.pause -= dt;
        if (s.pause <= 0) {
          s.me.move = 'guard';
          s.foe = { move: 'guard', t: 0, wait: 0.8 + s.rng() * 1.4, line: s.foe.line };
        }
        return;
      }
      s.riposte = Math.max(0, s.riposte - dt);
      const f = s.foe, me = s.me;
      f.t += dt;
      if (me.move !== 'guard') {
        me.t += dt;
        if (me.move === 'lunge' && me.t >= 0.22 && !me.judged) {
          me.judged = true;
          // The foe parries a lunge it has time to read.
          const open = s.riposte > 0 || f.move === 'recover' || f.move === 'attack' && f.t < 0.3;
          if (s.rng() < clamp(open ? 0.95 : 0.38 / s.strength ** 3)) return this.touch(s, true);
          say(s, 'PARRIED', false);
          Object.assign(f, { move: 'attack', t: 0.25, line: s.rng() < 0.5 ? 'high' : 'low' }); // riposte
        }
        if (me.t >= 0.6) me.move = 'guard';
      }
      if (f.move === 'guard' && f.t >= f.wait) {
        Object.assign(f, { move: 'attack', t: 0, line: s.rng() < 0.5 ? 'high' : 'low' });
      } else if (f.move === 'attack' && f.t >= 0.68 * s.ease / s.strength) {
        if (me.line === f.line && me.move !== 'lunge') {
          Object.assign(f, { move: 'recover', t: 0 });
          s.riposte = 0.8 * s.ease;
          s.buzz = 40;
          say(s, 'PARRY! LUNGE NOW');
        } else this.touch(s, false);
      } else if (f.move === 'recover' && f.t >= 0.8) {
        Object.assign(f, { move: 'guard', t: 0, wait: 0.6 + s.rng() * 1.4 });
      }
    },
    act(s, a) {
      if (s.pause > 0) return;
      if (a.type === 'parry') s.me.line = a.line;
      else if (a.type === 'swipe' && a.dir === 'down') s.me.line = 'low';
      else if ((a.type === 'flick' || a.type === 'lunge') && s.me.move === 'guard') {
        Object.assign(s.me, { move: 'lunge', t: 0, judged: false });
      } else if (a.type === 'tap') s.me.line = s.me.line === 'high' ? 'low' : 'high';
    },
    bot(s) {
      const actions = [];
      if (s.foe.move === 'attack' && s.me.line !== s.foe.line) actions.push({ type: 'parry', line: s.foe.line });
      if (s.riposte > 0 && s.me.move === 'guard') actions.push({ type: 'lunge' });
      return { input: { tiltY: null }, actions };
    },
  });

  const api = {};
  if (typeof module !== 'undefined') module.exports = api;
  else root.SkillRules = api;
})(this);
