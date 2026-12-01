// Choreography of the setup-screen previews that come with their own scenery: where the
// athlete is, how he moves and where the equipment goes at any moment. Same pose format
// as poses.js (x to the athlete's right, y up, z forward). `frame(id, t)` returns
// { pose, yaw, x, y, ... }: x and y move the athlete across the scene, in model units,
// with x to the right of the screen. Drawn by showcase-art.js. No DOM access.
(function (root) {
  'use strict';

  const Poses = typeof module !== 'undefined' ? require('./poses.js') : root.Poses;
  const { kinds, make } = Poses;

  const PI = Math.PI, TAU = PI * 2;
  const SIDE = PI / 2, FRONT = PI;
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => 0.5 - 0.5 * Math.cos(clamp(t) * PI);
  const span = (u, from, to) => smooth((u - from) / (to - from));
  const loop = (t, T) => ((t % T) + T) % T;

  // Values (numbers, arrays or objects of them) a share of the way between two.
  function mix(a, b, k) {
    if (typeof a === 'number') return lerp(a, b, k);
    if (Array.isArray(a)) return a.map((v, i) => mix(v, b[i], k));
    if (a && typeof a === 'object') return Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key], b[key], k)]));
    return k < 0.5 ? a : b;
  }
  const BODY = ['lift', 'sway', 'lean', 'legs', 'arms'];
  function blend(a, b, k) {
    const out = make({ roll: lerp(a.roll || 0, b.roll || 0, k) });
    for (const key of BODY) out[key] = mix(a[key], b[key], k);
    return out;
  }
  // Interpolates keys [[time, values], ...], easing in and out of each.
  function track(u, keys) {
    let i = 0;
    while (i + 2 < keys.length && u >= keys[i + 1][0]) i++;
    const [t0, a] = keys[i], [t1, b] = keys[i + 1];
    return mix(a, b, span(u, t0, t1));
  }

  // A pose built from where things are in the world: hands are given as seen on screen,
  // whatever the body does underneath them.
  function body({ lift = 0, lean = 0, sway = 0, roll = 0, legs, hands, elbows }) {
    const local = ([x, y, z]) => [x - sway * 0.4, y - lift, z - lean * 0.5];
    const p = make({ lift, lean, sway, roll });
    if (legs) p.legs = legs.map(([knee, foot]) => ({ knee, foot }));
    if (hands) {
      p.arms = hands.map((hand, i) => {
        const shoulder = [(i ? 10.5 : -10.5) + sway * 0.75, 45.5 + lift, lean * 0.75];
        const bow = elbows ? elbows[i] : [i ? 3 : -3, -4, -1];
        const elbow = elbows && elbows.absolute ? bow : shoulder.map((v, k) => (v + hand[k]) / 2 + bow[k]);
        return { elbow: local(elbow), hand: local(hand) };
      });
    }
    return p;
  }
  // Where a hand of a pose ends up, in the world of the athlete.
  const handAt = (p, i) => {
    const h = p.arms[i].hand;
    return [h[0] + p.sway * 0.4, h[1] + p.lift, h[2] + p.lean * 0.5];
  };

  const frames = {};

  // ---------- Fencing: on guard, the arm goes first, the lunge, and back ----------
  const GUARD = {
    lift: -6, lean: 1, front: [[5, 13, 12], [5, 2, 13]], back: [[-5, 11, -8], [-5, 2, -15]],
    sword: [8, 39, 18], tilt: 0.22, rear: [[-15, 45, -9], [-13, 60, -11]],
  };
  const EXTEND = { ...GUARD, sword: [8, 45, 28], tilt: 0.04 };
  const STEP = {
    lift: -9, lean: 9, front: [[5, 17, 24], [5, 7, 27]], back: [[-5, 9, -6], [-5, 2, -16]],
    sword: [8, 43, 35], tilt: 0, rear: [[-15, 40, -10], [-13, 40, -21]],
  };
  const LUNGE = {
    lift: -11, lean: 15, front: [[5, 13, 31], [5, 2, 33]], back: [[-5, 7, -3], [-5, 2, -18]],
    sword: [8, 39, 40], tilt: -0.02, rear: [[-15, 32, -9], [-13, 25, -21]],
  };
  const FENCE = [[0, GUARD], [0.7, GUARD], [0.95, EXTEND], [1.12, STEP], [1.3, LUNGE], [1.75, LUNGE], [2.1, STEP], [2.5, GUARD], [2.8, GUARD]];
  frames.fencing = (t) => {
    const u = loop(t, 2.8);
    const k = track(u, FENCE);
    const bounce = u < 0.7 ? Math.sin(u / 0.7 * TAU) * 1.2 : 0;
    const p = body({
      lift: k.lift + bounce, lean: k.lean, legs: [k.back, k.front],
      hands: [k.rear[1], k.sword], elbows: Object.assign([k.rear[0], [k.sword[0] + 3, k.sword[1] - 5, (k.sword[2] + 8) / 2]], { absolute: true }),
    });
    return { pose: p, yaw: SIDE, x: 0, y: 0, tilt: k.tilt, hit: u > 1.28 && u < 1.5 ? (u - 1.28) / 0.22 : null };
  };

  // ---------- Golf: address, backswing, through the ball and the finish held ----------
  const GOLF_T = 3.6, IMPACT = 1.95;
  // arm: how far round the hands are (0 hanging, negative on the backswing); club: the
  // same for the shaft, which the wrists carry further.
  const SWING = [
    [0, [0, 0]], [0.55, [0, 0]], [0.95, [-1.0, -1.6]], [1.5, [-2.5, -4.3]], [1.68, [-2.55, -4.45]],
    [1.8, [-1.5, -2.9]], [IMPACT, [0.05, 0.05]], [2.12, [1.45, 2.2]], [2.4, [2.55, 4.5]],
    [2.95, [2.55, 4.5]], [3.25, [1.0, 1.5]], [GOLF_T, [0, 0]],
  ];
  function golfAngles(u) {
    // The strike speeds up through the ball instead of stopping at it.
    if (u >= 1.68 && u < 2.12) {
      const keys = SWING.slice(4, 8);
      let i = 0;
      while (i + 2 < keys.length && u >= keys[i + 1][0]) i++;
      const [t0, a] = keys[i], [t1, b] = keys[i + 1];
      return mix(a, b, clamp((u - t0) / (t1 - t0)));
    }
    return track(u, SWING);
  }
  frames.golf = (t) => {
    const u = loop(t, GOLF_T);
    const waggle = u < 0.55 ? Math.sin(u / 0.55 * TAU) * 0.12 : 0;
    const [arm, club] = golfAngles(u).map((v) => v + waggle);
    const high = clamp(Math.abs(arm) / 2.5);
    const R = lerp(20, 19, high);
    const hands = [-Math.sin(arm) * R, 45 - Math.cos(arm) * R, lerp(14, 8, high)];
    const turn = arm / 2.55; // -1 coiled back, 1 facing the target
    const heel = Math.max(0, turn); // the back heel comes up on the way through
    const p = body({
      lift: -3 + high, lean: 5 - 3 * high, sway: -turn * 3,
      legs: [
        [[-7 + heel, 11, 3], [-9, 2, 0]],
        [[7 - heel * 6, 11 + heel, 3], [9 - heel * 3, 2 + heel * 4, 0]],
      ],
      hands: [[hands[0] - 1, hands[1], hands[2]], [hands[0] + 1, hands[1], hands[2]]],
    });
    return { pose: p, yaw: FRONT, x: 0, y: 0, hands, club, flying: u > IMPACT ? u - IMPACT : null, ready: u < IMPACT };
  };

  // ---------- Penalty: a ball rolls in, is struck away and the next one arrives ----------
  const KICK_T = 3, STRIKE = 1.45;
  const SPOT = 19; // where the ball is struck
  const STANCE = { lift: 0, lean: 2, leg: [[5, 13, 2], [5, 2, 1]], arms: [[-18, 36, 4], [18, 36, -3]] };
  const BACK = { lift: -1, lean: 7, leg: [[5, 17, -9], [5, 15, -20]], arms: [[-22, 46, 12], [20, 42, -12]] };
  const CONTACT = { lift: -1, lean: 3, leg: [[5, 13, 8], [5, 4, 11]], arms: [[-24, 43, 6], [20, 40, -8]] };
  const FOLLOW = { lift: 1, lean: -6, leg: [[5, 23, 13], [5, 27, 26]], arms: [[-20, 44, -6], [17, 38, 10]] };
  const KICKS = [[0, STANCE], [0.85, STANCE], [1.28, BACK], [STRIKE, CONTACT], [1.72, FOLLOW], [2.0, FOLLOW], [2.5, STANCE], [KICK_T, STANCE]];
  frames.penalty = (t) => {
    const u = loop(t, KICK_T);
    const k = track(u, KICKS);
    const p = body({ lift: k.lift, lean: k.lean, legs: [[[-5, 12, 3], [-5, 2, 2]], k.leg], hands: k.arms });
    const balls = [];
    // The one being played: it comes rolling from the right and waits to be struck.
    if (u < STRIKE) {
      const coming = clamp(u / 1.05);
      const x = SPOT + (1 - coming) ** 2 * 100;
      balls.push({ x, y: 5 + (u < 0.8 ? Math.abs(Math.sin(coming * PI * 3)) * (1 - coming) * 8 : 0), turn: -x / 5 });
    } else {
      const away = u - STRIKE;
      if (away < 0.7) balls.push({ x: SPOT + away * 230, y: 5 + away * 120 - away * away * 55, turn: away * 22, fast: true });
      // The next one is already on its way.
      const early = u - (KICK_T - 0.55);
      if (early > 0) balls.push({ x: SPOT + 100 + (0.55 - early) / 0.55 * 45, y: 5, turn: -(SPOT + 100 - early * 80) / 5 });
    }
    return { pose: p, yaw: SIDE + 0.4, x: 0, y: 0, balls }; // a little towards the viewer
  };

  // ---------- Table tennis: one ball after another, forehand and backhand ----------
  const RALLY = 0.95; // s per ball; it is hit half way through
  const STROKES = {
    forehand: {
      ready: { hand: [14, 36, 15], sway: 0, face: 0 }, back: { hand: [27, 33, 2], sway: 4, face: -0.7 },
      hit: { hand: [20, 41, 17], sway: 4, face: 0 }, through: { hand: [3, 52, 16], sway: -1, face: 0.8 },
    },
    backhand: {
      ready: { hand: [14, 36, 15], sway: 0, face: 0 }, back: { hand: [-5, 35, 12], sway: -4, face: 0.9 },
      hit: { hand: [-9, 42, 18], sway: -4, face: 0.1 }, through: { hand: [17, 52, 18], sway: 0, face: -0.7 },
    },
  };
  frames.tableTennis = (t) => {
    const n = Math.floor(t / RALLY), u = loop(t, RALLY) / RALLY;
    const name = n % 2 ? 'backhand' : 'forehand';
    const s = STROKES[name];
    const k = track(u, [[0, s.ready], [0.34, s.back], [0.5, s.hit], [0.74, s.through], [1, s.ready]]);
    const bob = Math.sin(u * TAU) * 1.2;
    const p = body({
      lift: -5 + bob, lean: 5, sway: k.sway,
      legs: [[[-11 + k.sway * 0.4, 11, 4], [-12, 2, -1]], [[11 + k.sway * 0.4, 11, 4], [12, 2, -1]]],
      hands: [[-17 + k.sway, 35, 12], k.hand],
    });
    return { pose: p, yaw: FRONT, x: 0, y: 0, stroke: name, u, n, face: k.face };
  };

  // ---------- Trap: the clay is thrown, followed and shot ----------
  const TRAP_T = 2.4, LAUNCH = 0.25, SHOT = 1.2;
  const SHOULDER = { y: 46, z: 1 };
  const clayAt = (u) => {
    const k = clamp((u - LAUNCH) / (SHOT - LAUNCH));
    return { x: lerp(46, 76, k), y: 20 + 74 * Math.sin(k * PI * 0.42) / Math.sin(PI * 0.42) };
  };
  const aimAt = (c) => Math.atan2(c.y - SHOULDER.y - 5, c.x - SHOULDER.z);
  frames.trap = (t) => {
    const u = loop(t, TRAP_T);
    const rest = 0.08;
    let aim;
    if (u < LAUNCH) aim = rest;
    else if (u < SHOT) aim = lerp(rest, aimAt(clayAt(u)), span(u, LAUNCH, LAUNCH + 0.4));
    else aim = lerp(aimAt(clayAt(SHOT)), rest, span(u, SHOT + 0.35, TRAP_T - 0.2));
    const since = u - SHOT;
    const kick = since >= 0 && since < 0.4 ? Math.sin(Math.min(1, since / 0.08) * PI / 2) * (1 - span(since, 0.08, 0.4)) : 0;
    // A point `along` the gun and `off` below its line, from the shoulder.
    const on = (along, off, x) => {
      const a = aim + kick * 0.08, s = along - kick * 3;
      return [x, SHOULDER.y + Math.sin(a) * s - Math.cos(a) * off, SHOULDER.z + Math.cos(a) * s + Math.sin(a) * off];
    };
    const p = body({
      lean: 3 - kick * 5,
      legs: [[[-6, 12, -3], [-7, 2, -9]], [[6, 12, 8], [7, 2, 10]]],
      hands: [on(24, 2.5, -2), on(9, 3.5, 5)],
      elbows: [[-4, -9, -2], [7, -2, -4]],
    });
    return {
      pose: p, yaw: SIDE, x: 0, y: 0, aim: aim + kick * 0.08, back: kick * 3, shoulder: SHOULDER,
      clay: u > LAUNCH && u < SHOT ? clayAt(u) : null, burst: since >= 0 && since < 0.7 ? { ...clayAt(SHOT), t: since } : null,
      flash: since >= 0 && since < 0.13 ? since / 0.13 : null, smoke: since >= 0.05 && since < 0.9 ? since : null,
      shot: Math.floor((t - SHOT) / TRAP_T),
    };
  };

  // ---------- Basketball: dribble, gather, jump shot, and the ball drops through ----------
  const HOOPS_T = 3.2, RELEASE = 1.65, ARRIVE = 2.35;
  const RIM = { x: 56, y: 86 };
  const SHOOT = [
    [0, { lift: -4, lean: 6, hand: [9, 31, 15], guide: [-12, 34, 8] }],
    [0.95, { lift: -4, lean: 6, hand: [9, 31, 15], guide: [-12, 34, 8] }],
    [1.25, { lift: -9, lean: 6, hand: [7, 36, 13], guide: [-6, 36, 13] }],
    [1.52, { lift: 8, lean: 1, hand: [6, 71, 9], guide: [-5, 68, 12] }],
    [RELEASE, { lift: 12, lean: 0, hand: [6, 74, 15], guide: [-6, 70, 11] }],
    [1.85, { lift: 8, lean: 0, hand: [6, 70, 21], guide: [-8, 62, 11] }],
    [2.15, { lift: -6, lean: 3, hand: [6, 63, 20], guide: [-11, 48, 10] }],
    [2.6, { lift: -2, lean: 2, hand: [8, 34, 12], guide: [-12, 34, 8] }],
    [HOOPS_T, { lift: -4, lean: 6, hand: [9, 31, 15], guide: [-12, 34, 8] }],
  ];
  frames.basketball = (t) => {
    const u = loop(t, HOOPS_T), X = -28;
    const k = track(u, SHOOT);
    // Off the floor from the rise until the landing.
    const air = u > 1.3 && u < 2.1 ? Math.sin((u - 1.3) / 0.8 * PI) * 14 : 0;
    let hand = k.hand;
    // Dribbling: the hand follows the top of the bounce.
    const bounce = u < 0.9 ? Math.abs(Math.cos(u / 0.45 * PI)) : 1;
    if (u < 0.9) hand = [9, 25 + bounce * 9, 15];
    const p = body({
      lift: k.lift, lean: k.lean,
      legs: [[[-5, 12 + air * 0.2, 1], [-6, 2 + air * 0.35, -5]], [[6, 13, 8 - air * 0.2], [6, 2, 9 - air * 0.3]]],
      hands: [k.guide, hand],
    });
    const palm = [X + hand[2], hand[1] + air];
    let ball;
    if (u < 0.9) ball = { x: X + 19, y: 5 + bounce * 24 };
    else if (u < 1.25) ball = mix({ x: X + 19, y: 29 }, { x: palm[0] + 3, y: palm[1] + 3 }, span(u, 0.9, 1.15));
    else if (u < RELEASE) ball = { x: palm[0] + 1, y: palm[1] + 6 };
    else if (u < ARRIVE) {
      const from = track(RELEASE, SHOOT), start = { x: X + from.hand[2] + 1, y: from.hand[1] + 14 + 6 };
      const q = (u - RELEASE) / (ARRIVE - RELEASE);
      ball = { x: lerp(start.x, RIM.x, q), y: lerp(start.y, RIM.y + 3, q) + Math.sin(q * PI) * 32 };
    } else {
      // Through the net, off the floor and back to him.
      const q = (u - ARRIVE) / (HOOPS_T - ARRIVE);
      const fall = clamp(q / 0.4);
      ball = q < 0.4 ? { x: RIM.x, y: lerp(RIM.y + 3, 5, fall * fall) }
        : { x: lerp(RIM.x, X + 19, (q - 0.4) / 0.6), y: lerp(5, 29, (q - 0.4) / 0.6) + Math.sin((q - 0.4) / 0.6 * PI) * 20 };
    }
    ball.turn = u >= RELEASE && u < ARRIVE ? -u * 12 : u * 5;
    const net = u >= ARRIVE && u < ARRIVE + 0.55 ? (u - ARRIVE) / 0.55 : null;
    return { pose: p, yaw: SIDE, x: X, y: air, ball, net, rim: RIM, behind: u >= ARRIVE && u < ARRIVE + 0.15 };
  };

  // ---------- Skateboarding: across the half-pipe, a grab on one side and a 360 on the other ----------
  const SKATE_T = 4.4, CROSS = 1.3, AIR = 0.9;
  const PIPE = { flat: 16, edge: 52, deep: 36 };
  const pipeHeight = (x) => {
    const k = clamp((Math.abs(x) - PIPE.flat) / (PIPE.edge - PIPE.flat)) * 0.96;
    return ((1 - Math.sqrt(1 - k * k)) / (1 - Math.sqrt(1 - 0.96 * 0.96))) * PIPE.deep;
  };
  const pipeSlope = (x) => Math.atan2(pipeHeight(x + 1) - pipeHeight(x - 1), 2);
  frames.skate = (t) => {
    const half = SKATE_T / 2, n = Math.floor(loop(t, SKATE_T) / half), u = loop(t, half);
    const side = n ? -1 : 1; // the lip being ridden to
    let x, y, tilt, crouch, out = 0.35, grab = 0, tuck = 0, spin = 0, long = 1;
    if (u < CROSS) {
      x = -side * PIPE.edge * Math.cos(u / CROSS * PI);
      y = pipeHeight(x);
      tilt = pipeSlope(x);
      crouch = 0.15 + 0.7 * Math.max(0, Math.sin((u / CROSS - 0.15) * PI * 1.4));
    } else {
      const q = (u - CROSS) / AIR, bell = Math.sin(q * PI);
      x = side * (PIPE.edge - bell * 13);
      y = PIPE.deep + 4 * q * (1 - q) * 28;
      tilt = pipeSlope(side * PIPE.edge) * Math.cos(q * PI) ** 2;
      out = 0.8;
      crouch = 0.25;
      if (side > 0) { grab = bell; tuck = bell; crouch = 0.25 + bell * 0.75; }
      else {
        spin = span(q, 0.15, 0.85) * TAU;
        long = Math.max(0.25, Math.abs(Math.cos(spin)));
      }
    }
    const lift = -2 - crouch * 11;
    const rear = [lerp(-14, -23, out), lerp(33, 45, out) + lift, 5];
    const open = [lerp(14, 23, out), lerp(33, 48, out) + lift, 5];
    const front = mix(open, [8, 6 + tuck * 8, 10], grab);
    const p = body({
      lift, lean: 0,
      legs: [-1, 1].map((s) => [[s * (11 + crouch * 5), 13 - crouch * 3 + tuck * 6, 5], [s * 11, 2 + tuck * 8, 0]]),
      hands: [rear, front],
    });
    return { pose: p, yaw: FRONT + spin, x, y, tilt, long, air: u >= CROSS };
  };

  // ---------- Balance beam: the elements of the event, one after another ----------
  const ELEMENTS = ['SPLIT LEAP', 'PIROUETTE', 'BACK FLIP', 'ARABESQUE', 'CARTWHEEL', 'STRADDLE JUMP', 'HANDSTAND'];
  const SLOT = 2.1, SETTLE = 0.6;
  const baseYaw = (name) => (kinds.gym(name, 0.5).side ? SIDE : FRONT);
  frames.beam = (t) => {
    const n = Math.floor(t / SLOT), u = loop(t, SLOT);
    const name = ELEMENTS[((n % ELEMENTS.length) + ELEMENTS.length) % ELEMENTS.length];
    const before = ELEMENTS[(((n - 1) % ELEMENTS.length) + ELEMENTS.length) % ELEMENTS.length];
    if (u < SETTLE) { // arms out, finding the balance again and turning for the next one
      const wobble = Math.sin(u / SETTLE * TAU) * 0.25;
      const calm = kinds.balance(wobble);
      const from = { ...kinds.gym(before, 1).move, roll: 0 }, to = { ...kinds.gym(name, 0).move, roll: 0 };
      const pose = u < SETTLE / 2 ? blend(from, calm, span(u, 0, SETTLE / 2)) : blend(calm, to, span(u, SETTLE / 2, SETTLE));
      return { pose, yaw: lerp(baseYaw(before), baseYaw(name), span(u, 0.1, SETTLE)), x: 0, y: 0, name: null };
    }
    const k = (u - SETTLE) / (SLOT - SETTLE);
    const g = kinds.gym(name, k);
    return { pose: g.move, yaw: (g.side ? SIDE : FRONT) + g.turn, x: 0, y: g.hop, name };
  };

  // ---------- Sailing: hiking out as the boat rides the swell ----------
  frames.sailing = (t) => {
    const trim = Math.sin(t * 1.3), heel = Math.sin(t * 0.9) * 0.07 + Math.sin(t * 2.3) * 0.02;
    const p = body({
      lift: -8, lean: -5 - trim * 3,
      legs: [[[-6, 21, 6], [-6, 13, 15]], [[6, 22, 7], [6, 13, 17]]],
      hands: [[-6, 33 + trim * 3, 13 - trim * 3], [8, 22, -14]],
    });
    return { pose: p, yaw: SIDE, x: -17, y: 0, heel, bob: Math.sin(t * 2.1) * 2, belly: 0.75 + trim * 0.25 };
  };

  // ---------- Surfing: pumping, two turns and an air ----------
  const SURF_T = 5;
  // [crouch, trunk sway, board tilt, height, travel, grab]
  const RIDE = [
    [0, [0.35, 0, 0, 0, 0, 0]], [0.45, [0.85, -2, 0.1, 0, -4, 0]], [0.9, [0.2, 1, -0.08, 3, 2, 0]],
    [1.35, [0.9, 3, 0.22, 0, 10, 0]], [1.95, [0.45, -4, -0.36, 9, 4, 0]], [2.45, [0.95, 1, 0.12, 0, -6, 0]],
    [2.85, [0.5, 0, -0.34, 6, 0, 0]], [3.35, [1, 0, -0.12, 30, 5, 1]], [3.75, [0.7, 0, 0.18, 22, 7, 0.6]],
    [4.1, [1.05, -2, 0.05, 0, 6, 0]], [SURF_T, [0.35, 0, 0, 0, 0, 0]],
  ];
  frames.surfing = (t) => {
    const u = loop(t, SURF_T);
    const [crouch, sway, tilt, high, travel, grab] = track(u, RIDE);
    const wave = Math.sin(t * 4.2);
    const lift = -2 - crouch * 8;
    const front = mix([26, 44 + wave * 3 - sway, 6], [9, 14, 9], grab);
    const rear = [-25, mix(43 - wave * 4 + sway * 2, 60, grab), -2];
    const p = body({
      lift, sway,
      legs: [[[-13 - crouch * 2, 11 - crouch, 4], [-12, 2, -1]], [[13 + crouch * 2, 11 - crouch, 5], [12, 2, 1]]],
      hands: [rear, front],
    });
    return { pose: p, yaw: FRONT, x: travel, y: high + Math.max(0, wave) * 1.2, tilt, high, speed: t };
  };

  // ---------- Canoe: a double blade, one side and then the other ----------
  const HUB = [0, 37, 11];
  frames.canoe = (t) => {
    const a = t * TAU * 0.62;
    // From the middle of the shaft to the blade on the athlete's right.
    const reach = [21, -29 * Math.sin(a), 22 * Math.cos(a)];
    const grip = (s) => HUB.map((v, i) => v + reach[i] * s * (i === 0 ? 0.42 : 0.38));
    const p = body({
      lift: -10, lean: 6 + Math.cos(a * 2) * 2,
      legs: [[[-5, 17, 15], [-4, 8, 27]], [[5, 17, 15], [4, 8, 27]]],
      hands: [grip(-1), grip(1)],
    });
    const blade = (s) => HUB.map((v, i) => v + reach[i] * s);
    return { pose: p, yaw: SIDE, x: 0, y: 0, hub: HUB, blades: [blade(-1), blade(1)], phase: loop(a / TAU, 1), bob: Math.sin(a * 2) };
  };

  // ---------- Rowing: catch, drive with the legs, finish and slide back ----------
  const ROW_T = 2.1, DRIVE = 0.9;
  const RIG = { z: 2, y: 17 }; // the oarlock
  frames.rowing = (t) => {
    const u = loop(t, ROW_T);
    const driving = u < DRIVE;
    // 0 at the catch, 1 at the finish.
    const k = driving ? smooth(u / DRIVE) : 1 - smooth((u - DRIVE) / (ROW_T - DRIVE));
    const slide = lerp(5, -13, k);
    // How deep the blade is: in during the drive, lifted clear on the way back.
    const wet = driving ? span(u, 0, 0.12) * (1 - span(u, DRIVE - 0.14, DRIVE)) : 0;
    const hand = [lerp(28, -9, k), 22 + 11 * wet];
    const lean = lerp(11, -12, k);
    const knee = [lerp(28, 15, k), lerp(14, 9, k)];
    const p = body({
      lift: -11, lean,
      legs: [-1, 1].map((s) => [[s * 6, knee[0], knee[1] - slide], [s * 5, 11, 23 - slide]]),
      hands: [-1, 1].map((s) => [s * 6, hand[1], hand[0] - slide]),
      elbows: [[-5, -3, -4 * k], [5, -3, -4 * k]],
    });
    // The oar is straight: pushing the handle one way sends the blade the other.
    const blade = { z: RIG.z + (RIG.z - hand[0]) * 1.5, y: RIG.y - (hand[1] - RIG.y) * 1.5 };
    return { pose: p, yaw: SIDE, x: slide, y: 0, rig: RIG, handle: { z: hand[0], y: hand[1] }, blade, wet, surge: Math.sin(u / ROW_T * TAU) * 2 };
  };

  // ---------- Diving: off the platform, spinning faster and faster, into the pool ----------
  const DIVE_T = 4, JUMP = 0.95, ENTRY = 2.3;
  const PLATFORM = 62, SURFACE = 14;
  const stand = () => kinds.takeoff(0);
  frames.diving = (t) => {
    const u = loop(t, DIVE_T);
    let pose, x = -24, y = PLATFORM, roll = 0, shown = 1;
    if (u < JUMP) {
      pose = u < 0.7 ? kinds.takeoff(span(u, 0.2, 0.7)) : blend(kinds.takeoff(1), kinds.dive(0, 0), span(u, 0.7, JUMP));
      y -= 0;
      shown = span(u, 0, 0.25);
    } else if (u < ENTRY + 0.5) {
      const k = clamp((u - JUMP) / (ENTRY - JUMP)), under = clamp((u - ENTRY) / 0.5);
      // The middle of the body: up from the platform, over and down into the water.
      x = lerp(-24, 22, k) + under * 5;
      const centre = k < 0.28
        ? PLATFORM + 34 + Math.sin(k / 0.28 * PI / 2) * 20
        : PLATFORM + 54 - ((k - 0.28) / 0.72) ** 1.7 * (PLATFORM + 54 - SURFACE - 24);
      y = centre - 34 - under * 48;
      roll = PI * 5 * k ** 1.6;
      const tuck = Math.sin(PI * clamp((k - 0.08) / 0.78)) ** 0.7;
      pose = kinds.dive(Number.isFinite(tuck) ? tuck : 0, 0);
      shown = 1 - span(u, ENTRY + 0.2, ENTRY + 0.5);
    } else {
      pose = blend(kinds.dive(0, 0), stand(), span(u, ENTRY + 0.5, DIVE_T - 0.3));
      shown = 0;
    }
    pose = { ...pose, roll };
    return {
      pose, yaw: SIDE, x, y, shown, platform: PLATFORM, surface: SURFACE,
      splash: u > ENTRY - 0.05 && u < ENTRY + 1.2 ? { t: u - ENTRY + 0.05, x: 24 } : null,
    };
  };

  // ---------- Freestyle: seen from the side of the lane ----------
  frames.swimming = (t) => {
    const turn = t * 0.85;
    const breathing = Math.max(0, Math.sin(turn * TAU)) ** 4;
    const swim = kinds.swim(turn, breathing);
    // Seen from the side the stroke has to clear the water: the arms swing wider.
    const wide = (v) => [v[0], v[1], v[2] * 1.5];
    const p = { ...swim, arms: swim.arms.map((a) => ({ elbow: wide(a.elbow), hand: wide(a.hand) })), roll: SIDE };
    return { pose: p, yaw: SIDE, x: 0, y: 4.5 + Math.sin(turn * TAU * 2) * 1.2, turn };
  };

  // ---------- Track cycling ----------
  const CRANK = { z: 4, y: 14, r: 6 };
  frames.cycling = (t) => {
    const a = -t * TAU * 1.25; // forwards: over the top and down in front
    const legs = [-1, 1].map((s) => {
      const b = a + (s > 0 ? 0 : PI);
      const foot = [s * 5, CRANK.y + 3 + Math.sin(b) * CRANK.r, CRANK.z + Math.cos(b) * CRANK.r];
      const knee = [s * 5, (26 + foot[1]) / 2 + 3, (2 + foot[2]) / 2 + 8];
      return [knee, foot];
    });
    const p = body({
      lift: 3.5 + Math.sin(a * 2) * 0.5, lean: 12, legs,
      hands: [[-8, 34, 28], [8, 34, 28]], elbows: [[-3, -4, -3], [3, -4, -3]],
    });
    return { pose: p, yaw: SIDE, x: 0, y: 0, crank: CRANK, angle: a, wheel: -t * 13, scroll: t };
  };

  // ---------- Pole vault: the run with the pole, the plant and over the bar ----------
  const VAULT_T = 5, PLANT = 1.75, OVER = 2.9;
  const POLE = 78;
  const CARRY = { lean: 4, hands: [[-6, 33, 15], [11, 31, -5]] };
  function carrying(u) {
    const p = kinds.run(u * 3.6);
    const ready = span(u, 1.3, PLANT);
    const high = { lean: 3, hands: [[-3, 60, 14], [5, 67, 5]] };
    const k = mix(CARRY, high, ready);
    const arms = body({ lift: p.lift, lean: p.lean, hands: k.hands }).arms;
    return { ...p, arms };
  }
  const HANG = () => body({ legs: [[[-5, 15, 3], [-5, 5, -4]], [[5, 24, 10], [5, 13, 5]]], hands: [[-3, 64, 8], [3, 71, 5]] });
  const TUCKED = () => body({ legs: [[[-5, 26, 9], [-5, 18, 3]], [[5, 27, 10], [5, 19, 4]]], hands: [[-3, 62, 8], [3, 69, 6]] });
  const CLEAR = () => body({ legs: [[[-5, 12, 4], [-5, 3, 3]], [[5, 12, 4], [5, 3, 3]]], hands: [[-15, 52, 12], [15, 52, 12]] });
  const FLAT = () => body({ legs: [[[-6, 16, 9], [-6, 8, 6]], [[6, 18, 10], [6, 11, 8]]], hands: [[-22, 50, 2], [22, 50, 2]] });
  frames.poleVault = (t) => {
    const u = loop(t, VAULT_T);
    let pose, x, y = 0, roll = 0;
    const START = -150, FOOT = -30;
    if (u < PLANT) {
      pose = carrying(u);
      x = lerp(START, FOOT, (u / PLANT) ** 1.25);
    } else if (u < OVER) {
      const k = (u - PLANT) / (OVER - PLANT);
      pose = k < 0.45 ? blend(carrying(PLANT), HANG(), span(k, 0, 0.35)) : blend(HANG(), TUCKED(), span(k, 0.45, 1));
      x = lerp(FOOT, 6, smooth(k));
      y = Math.sin(k * PI / 2) ** 1.6 * 66;
      roll = -smooth(k * 1.1) * 2.7;
    } else if (u < 3.95) {
      const k = (u - OVER) / (3.95 - OVER);
      pose = k < 0.4 ? blend(TUCKED(), CLEAR(), span(k, 0, 0.4)) : blend(CLEAR(), FLAT(), span(k, 0.4, 1));
      x = lerp(6, 52, k);
      y = lerp(66, -13, k * k) + Math.sin(k * PI) * 14;
      roll = lerp(-2.7, -1.5, smooth(k * 1.3));
    } else {
      pose = u < 4.5 ? FLAT() : blend(FLAT(), carrying(0), span(u, 4.5, VAULT_T));
      x = 52;
      y = -13;
      roll = -1.5;
    }
    pose = { ...pose, roll };
    // The camera runs with him and stops to watch the vault.
    const running = lerp(START, FOOT, Math.min(1, u / PLANT) ** 1.25);
    const away = span(u, OVER - 0.2, 3.7) * (1 - span(u, 4.97, VAULT_T));
    const camera = lerp(lerp(running + 22, 6, span(u, 0.8, PLANT + 0.1)), 24, u < 4.99 ? away : 0);
    return {
      pose, yaw: SIDE, x, y, camera, u,
      stage: u < PLANT ? 'run' : u < OVER ? 'bend' : 'away',
      ready: span(u, 1.3, PLANT), bend: u >= PLANT && u < OVER ? Math.sin(PI * (u - PLANT) / (OVER - PLANT)) : 0,
      fall: span(u, OVER, OVER + 0.7), length: POLE, dim: Math.max(span(u, 4.55, VAULT_T - 0.03), 1 - span(u, 0, 0.25)),
    };
  };

  // ---------- High jump: the run, the take-off and the back arched over the bar ----------
  const HIGH_T = 4.6, LEAVE = 1.75, LAND = 2.85;
  const DRIVE_UP = () => body({
    lift: 3, lean: -3,
    legs: [[[-5, 12, 1], [-5, 2, 4]], [[5, 28, 12], [5, 18, 6]]],
    hands: [[-9, 64, 8], [9, 68, 6]],
  });
  const OVER_BAR = () => kinds.flop(1, 0);
  const KICK_OUT = () => body({
    legs: [[[-5, 22, 14], [-5, 29, 25]], [[5, 23, 14], [5, 30, 26]]],
    hands: [[-21, 49, -5], [21, 49, -5]],
  });
  frames.highJump = (t) => {
    const u = loop(t, HIGH_T);
    let pose, x, y = 0, roll = 0, yaw = SIDE;
    const START = -125, FOOT = -26;
    const approach = () => lerp(START, FOOT, Math.min(1, u / 1.55) ** 1.15);
    if (u < LEAVE) {
      pose = u < 1.45 ? kinds.run(u * 3.5) : blend(kinds.run(1.45 * 3.5), DRIVE_UP(), span(u, 1.45, LEAVE));
      x = approach();
      roll = -span(u, 1.4, 1.58) * 0.22 * (1 - span(u, 1.6, LEAVE)); // leaning back into the plant
    } else if (u < LAND) {
      const k = (u - LEAVE) / (LAND - LEAVE);
      pose = k < 0.5 ? blend(DRIVE_UP(), OVER_BAR(), span(k, 0.08, 0.45)) : blend(OVER_BAR(), KICK_OUT(), span(k, 0.55, 0.85));
      x = lerp(FOOT, 36, k);
      // The middle of the body: from 34 at take-off to above the bar and down to the mat.
      const centre = k < 0.5 ? 34 + Math.sin(k * PI) * 38 : 72 - ((k - 0.5) * 2) ** 2 * 48;
      y = centre - 34;
      yaw = SIDE + PI * span(k, 0, 0.35); // turns his back to the bar
      roll = SIDE * span(k, 0.05, 0.48) + 0.45 * span(k, 0.65, 1);
    } else {
      const settle = span(u, LAND, LAND + 0.5);
      const lie = blend(KICK_OUT(), FLAT(), settle);
      pose = u < 4.1 ? lie : blend(FLAT(), kinds.run(0), span(u, 4.1, HIGH_T));
      x = 36 + settle * 4;
      y = -10 + Math.sin(Math.min(1, (u - LAND) / 0.35) * PI) * 5;
      roll = lerp(SIDE + 0.45, SIDE, settle);
      yaw = SIDE + PI;
    }
    pose = { ...pose, roll };
    const camera = lerp(lerp(approach() + 20, 4, span(u, 0.6, 1.6)), 22, span(u, LEAVE + 0.45, LAND + 0.2));
    return {
      pose, yaw, x, y, camera, shake: u > LEAVE + 0.45 && u < LAND + 0.3 ? 1 : 0,
      dim: Math.max(span(u, 4.15, HIGH_T - 0.03), 1 - span(u, 0, 0.25)),
    };
  };

  const demos = Object.fromEntries(Object.keys(frames).map((id) => [id, (t) => frames[id](t).pose]));
  const api = {
    demos, handAt, ELEMENTS, TRAP_T, SHOT, RALLY, PIPE, pipeHeight,
    has: (id) => !!frames[id],
    ids: Object.keys(frames),
    frame: (id, t) => frames[id](t),
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Showcase = api;
})(this);
