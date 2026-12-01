// Poses of the athlete in the newer events, used in the competition and on the setup
// screen. Same format as moves.js: x to the athlete's right, y up, z forward, in
// model units. `roll` turns the whole figure (radians, positive: head forward) and
// sticks are the long equipment. No DOM access.
(function (root) {
  'use strict';

  const clamp = (v) => Math.max(0, Math.min(1, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wave = (t) => Math.sin(t * Math.PI * 2);
  const smooth = (t) => 0.5 - 0.5 * Math.cos(clamp(t) * Math.PI);
  const sides = (fn) => [-1, 1].map(fn);

  const limb = (a, b) => ({ knee: a, foot: b });
  const arm = (a, b) => ({ elbow: a, hand: b });
  const make = (o = {}) => ({
    lift: 0, sway: 0, lean: 0, spin: 0, roll: 0, gloves: false, props: [],
    legs: sides((s) => limb([s * 5, 12, 0], [s * 5, 2, 0])),
    arms: sides((s) => arm([s * 13.5, 37, 0], [s * 14, 30, 0])),
    ...o,
  });
  const stick = (from, to, color = '#f4f4f4', width = 1.4) => ({ type: 'stick', from, to, color, width });

  // Running; cycle advances one stride per unit.
  function run(cycle, effort = 1) {
    const a = Math.sin(cycle * Math.PI) * effort;
    const p = make({ lift: Math.abs(Math.cos(cycle * Math.PI)) * 2 * effort, lean: 3 * effort });
    [-1, 1].forEach((s, i) => {
      const f = a * s;
      p.legs[i] = limb([s * 5, 13 + Math.max(0, f) * 5, f * 7], [s * 5, 2 + Math.max(0, f) * 9, f * 7 - Math.max(0, -f) * 4 - 2 * effort]);
      p.arms[i] = arm([s * 13.5, 39, -f * 7], [s * 12.5, 38 - f * 2 + Math.abs(f) * 2, -f * 7 + 8]);
    });
    return p;
  }

  // Javelin: carried over the shoulder; `back` 0..1 arm drawn back, `out` 0..1 thrown.
  function javelin(cycle, back = 0, out = 0, angle = 20) {
    const p = run(cycle, 1 - out);
    const rad = (angle * Math.PI) / 180;
    const hand = [12, lerp(lerp(57, 52, back), 60, out), lerp(lerp(2, -15, back), 17, out)];
    p.arms[1] = arm([15, lerp(48, 50, out), lerp(2, -7, back) + out * 14], hand);
    const mix = (a, b) => a.map((v, i) => lerp(v, b[i], back));
    p.arms[0] = arm(mix(p.arms[0].elbow, [-12, 47, 9]), mix(p.arms[0].hand, [-10, 49, 19]));
    p.lean = lerp(3, -4, back) + out * 9;
    if (out < 0.5) {
      const dz = Math.cos(rad) * 28, dy = Math.sin(rad) * 28;
      p.props.push(stick([12, hand[1] - dy, hand[2] - dz], [12, hand[1] + dy * 0.8, hand[2] + dz * 0.8]));
    }
    return p;
  }

  // High jump and vault flights: `arch` 0..1 bends the back over the bar.
  function flop(arch, roll) {
    const p = make({ roll });
    p.legs = sides((s) => limb(
      [s * 5, lerp(14, 20, arch), lerp(3, -9, arch)], [s * 5, lerp(5, 18, arch), lerp(-2, -17, arch)]));
    p.arms = sides((s) => arm([s * 14, lerp(40, 54, arch), lerp(3, -5, arch)], [s * 13, lerp(32, 62, arch), lerp(6, -10, arch)]));
    return p;
  }

  // Both hands on the pole while it bends; feet leave the ground.
  function plant(bend) {
    const p = make({ lift: bend * 4, lean: bend * 3 });
    p.arms = sides((s) => arm([s * 9, 53, 8], [s * 3, 61, 12]));
    p.legs = sides((s) => limb([s * 5, 15 + (s > 0 ? bend * 10 : 0), (s > 0 ? 9 : -3) * (0.4 + bend)],
      [s * 5, 4 + bend * (s > 0 ? 9 : 4), s > 0 ? 4 : -9 * bend]));
    return p;
  }

  // On the board, waiting for the "go": knees bent and arms swung back; `k` 0..1.
  function takeoff(k) {
    const p = make({ lift: -9 * k, lean: 7 * k });
    p.legs = sides((s) => limb([s * 5, 12 - k, 10 * k], [s * 5, 2, 0]));
    p.arms = sides((s) => arm([s * 13.5, lerp(37, 43, k), -11 * k], [s * 14, lerp(30, 42, k), -23 * k]));
    return p;
  }

  // Diving: straight body, or tucked for somersaults.
  function dive(tuck, roll) {
    const p = make({ roll });
    p.legs = sides((s) => limb([s * 4, lerp(12, 28, tuck), lerp(0, 11, tuck)], [s * 4, lerp(2, 18, tuck), lerp(0, 5, tuck)]));
    p.arms = sides((s) => arm([s * lerp(9, 10, tuck), lerp(62, 36, tuck), lerp(0, 9, tuck)], [s * lerp(3, 7, tuck), lerp(74, 24, tuck), lerp(0, 12, tuck)]));
    return p;
  }

  // Freestyle: lying face down, arms turning, legs fluttering.
  function swim(t, breathing = 0) {
    const p = make({ roll: Math.PI / 2, nod: breathing * 2 });
    p.arms = sides((s) => {
      const a = t * Math.PI * 2 + (s > 0 ? Math.PI : 0);
      return arm([s * 13, 46 + Math.cos(a) * 10, Math.sin(a) * 9], [s * 12, 46 + Math.cos(a) * 20, Math.sin(a) * 15]);
    });
    p.legs = sides((s) => {
      const f = Math.sin(t * Math.PI * 6) * s;
      return limb([s * 4, 12, f * 3], [s * 4, 2, f * 7]);
    });
    return p;
  }

  // Rowing: sitting backwards to the finish; `k` 0 reach forward, 1 pulled to the chest.
  function row(k) {
    const p = make({ lift: -9, lean: lerp(5, -5, k) });
    p.legs = sides((s) => limb([s * 6, lerp(31, 18, k), lerp(8, 12, k)], [s * 5, 11, lerp(16, 22, k)]));
    p.arms = sides((s) => arm([s * 13, 35, lerp(10, -5, k)], [s * 7, 36, lerp(20, 5, k)]));
    sides((s) => p.props.push(stick([s * 7, 27, lerp(20, 5, k)], [s * 26, lerp(8, 14, k), lerp(-4, 22, k)], '#d8b47a')));
    return p;
  }

  // Kayaking with a double blade, seen from behind: `side` (-1 left, 1 right) is the
  // last stroke and `since` the seconds after it. The blade dips ahead and comes back
  // along that side, then the shaft swings over for the next one. No side: at rest.
  const PULL_T = 0.22, SWING_T = 0.2;
  function kayak(side, since = 0) {
    const flat = (s) => [s * 31, 39, 11];
    let blade = flat(1), s = 1, wet = 0;
    if (side) {
      s = side;
      const catchAt = [s * 23, 21, 30], exit = [s * 24, 21, -5];
      if (since < PULL_T) {
        const k = since / PULL_T;
        wet = Math.sin(Math.PI * k);
        blade = catchAt.map((v, i) => lerp(v, exit[i], k));
        blade[1] -= wet * 11;
      } else { // over to the other side, the blade there up and ready
        const k = smooth((since - PULL_T) / SWING_T);
        s = k < 0.5 ? side : -side;
        const next = [-side * 25, 31, 24];
        blade = k < 0.5 ? exit.map((v, i) => lerp(v, flat(side)[i], k * 2))
          : flat(-side).map((v, i) => lerp(v, next[i], k * 2 - 1));
        if (k >= 1) blade = next.slice();
      }
    }
    const hub = [0, 37, 11];
    const far = hub.map((v, i) => 2 * v - blade[i]); // the other end of the shaft
    const p = make({ lift: -10, lean: 5, sway: wet * s * 2 });
    p.legs = sides((q) => limb([q * 5, 17, 15], [q * 4, 8, 27]));
    p.arms = sides((q) => {
      const end = q === s ? blade : far;
      const hand = hub.map((v, i) => lerp(v, end[i], 0.38));
      const shoulder = [q * 10, 35, 4];
      const elbow = shoulder.map((v, i) => lerp(v, hand[i], 0.5) + [q * 5, -4, -3][i]);
      return arm([elbow[0], elbow[1] + 10, elbow[2]], [hand[0], hand[1] + 10, hand[2]]);
    });
    for (const end of [blade, far]) {
      const neck = hub.map((v, i) => lerp(v, end[i], 0.72));
      p.props.push(stick(hub, neck, '#e8e8f0', 1.5), stick(neck, end, '#d9283c', 5.5));
    }
    return { pose: p, blade, side: s, wet };
  }

  // Cycling: crouched on the bike, legs going round.
  function cycle(turn) {
    const p = make({ lift: -1, lean: 9 });
    p.legs = sides((s) => {
      const a = turn * Math.PI * 2 + (s > 0 ? Math.PI : 0);
      const foot = [s * 5, 11 + Math.sin(a) * 5, 4 + Math.cos(a) * 5];
      return limb([s * 5, 20 + Math.sin(a) * 4, 9 + Math.cos(a) * 3], foot);
    });
    p.arms = sides((s) => arm([s * 11, 33, 17], [s * 9, 28, 23]));
    return p;
  }

  // Climbing: `step` alternates which hand is high.
  function climb(step) {
    const high = Math.abs((((step % 2) + 2) % 2) - 1); // 0..1..0
    const p = make({ lift: bumpy(step) });
    p.arms = sides((s) => {
      const up = s < 0 ? high : 1 - high;
      return arm([s * 15, lerp(41, 57, up), 5], [s * 13, lerp(44, 72, up), 9]);
    });
    p.legs = sides((s) => {
      const up = s > 0 ? high : 1 - high;
      return limb([s * 13, lerp(12, 22, up), 5], [s * 10, lerp(2, 13, up), 7]);
    });
    return p;
  }
  const bumpy = (step) => Math.abs(Math.sin(step * Math.PI)) * 2;

  // Surfing: crouched, arms out.
  function surf(crouch, sway = 0) {
    const p = make({ lift: -3 - crouch * 6, sway });
    p.legs = sides((s) => limb([s * 11, 11 - crouch * 2, s * 6 + 3], [s * 10, 2, s * 9]));
    p.arms = sides((s) => arm([s * 19, 45 + s * sway, s * 5], [s * 28, 44 + s * sway * 2, s * 10]));
    return p;
  }

  // Beam: `lean` -1..1; `move` is the figure being shown.
  function balance(lean, move = null, k = 0) {
    const p = make({ sway: lean * 7 });
    p.arms = sides((s) => arm([s * 20, 45 - s * lean * 8, 0], [s * 30, 46 - s * lean * 15, 0]));
    p.legs = sides((s) => limb([s * 3, 12, 0], [s * 2, 2, 0]));
    if (move === 'up') p.arms = sides((s) => arm([s * 12, 45 + 14 * k, 0], [s * lerp(26, 6, k), 46 + 24 * k, 0]));
    if (move === 'down') {
      p.lift = -11 * k;
      p.legs = sides((s) => limb([s * 8, 12, 4 * k], [s * 3, 2, 0]));
    }
    if (move === 'left' || move === 'right') {
      const i = move === 'left' ? 0 : 1, s = i ? 1 : -1;
      p.legs[i] = limb([s * lerp(3, 14, k), lerp(12, 23, k), 0], [s * lerp(2, 27, k), lerp(2, 27, k), 0]);
    }
    return p;
  }

  // The gymnastic elements of the beam, `k` 0..1 through each one; `way` is -1 or 1.
  // Returns the pose, whether it is seen side on, how much she has turned around
  // herself and how high above the beam she is.
  function gym(name, k, way = 1) {
    const air = Math.sin(Math.PI * clamp(k)), through = smooth(k);
    const reach = smooth(air * 1.5); // gets there early and holds it
    const out = { side: false, turn: 0, hop: 0, move: make() };
    const p = out.move;
    const overhead = (e) => sides((s) => arm([s * lerp(13.5, 10, e), lerp(37, 60, e), 0], [s * lerp(14, 5, e), lerp(30, 74, e), 0]));
    if (name === 'SPLIT LEAP') {
      out.side = true;
      out.hop = air * 30;
      p.legs = sides((s) => limb([s * 4, lerp(12, 20, reach), -s * 14 * reach], [s * 4, lerp(2, 23, reach), -s * 29 * reach]));
      p.arms = sides((s) => arm([s * 14, lerp(37, 52, reach), -s * 9 * reach], [s * 15, lerp(30, 60, reach), -s * 19 * reach]));
    } else if (name === 'STRADDLE JUMP') {
      out.hop = air * 28;
      p.legs = sides((s) => limb([s * lerp(5, 18, reach), lerp(12, 21, reach), 0], [s * lerp(5, 32, reach), lerp(2, 26, reach), 0]));
      p.arms = sides((s) => arm([s * lerp(13.5, 22, reach), lerp(37, 54, reach), 0], [s * lerp(14, 31, reach), lerp(30, 65, reach), 0]));
    } else if (name === 'BACK FLIP') {
      out.side = true;
      out.hop = air * 40;
      out.move = dive(air, -through * Math.PI * 2);
    } else if (name === 'HANDSTAND') {
      out.hop = reach * 6;
      p.roll = way * reach * Math.PI;
      p.arms = overhead(reach);
      p.legs = sides((s) => limb([s * lerp(5, 9, reach), 12, 0], [s * lerp(5, 15, reach), 2, 0]));
    } else if (name === 'PIROUETTE') {
      out.turn = way * through * Math.PI * 4;
      out.hop = air * 4;
      p.arms = overhead(reach);
      p.legs[0] = limb([lerp(-5, -13, reach), lerp(12, 19, reach), 5 * reach], [-4, lerp(2, 13, reach), 3 * reach]);
    } else if (name === 'CARTWHEEL') {
      p.roll = way * through * Math.PI * 2;
      p.arms = sides((s) => arm([s * lerp(13.5, 17, reach), lerp(37, 56, reach), 0], [s * lerp(14, 25, reach), lerp(30, 69, reach), 0]));
      p.legs = sides((s) => limb([s * lerp(5, 12, reach), 12, 0], [s * lerp(5, 21, reach), 2, 0]));
    } else { // ARABESQUE: one leg high behind, arms open
      out.side = true;
      p.lean = 8 * reach;
      p.legs[1] = limb([5, lerp(12, 25, reach), -14 * reach], [5, lerp(2, 36, reach), -30 * reach]);
      p.arms = [arm([-14, lerp(37, 47, reach), 10 * reach], [-14, lerp(30, 50, reach), 22 * reach]),
        arm([17, lerp(37, 43, reach), -6 * reach], [24, lerp(30, 46, reach), -12 * reach])];
    }
    return out;
  }

  // Shooting a shotgun; `lift` raises the barrel (-1..1).
  function shoot(raise, kick = 0) {
    const p = make({ lean: -kick * 3 });
    p.legs = sides((s) => limb([s * 6, 12, s * 2 + 2], [s * 7, 2, s * 6]));
    const y = 50 + raise * 5;
    p.arms = [arm([-7, 43, 11], [-1, y, 17 - kick * 3]), arm([16, 44, 1], [5, 48, 7 - kick * 3])];
    p.props.push(stick([5, 47, 3 - kick * 3], [-2, y + 3 + raise * 9, 33 - kick * 3], '#7a5a34', 2.4));
    return p;
  }

  // Table tennis seen from behind: `swing` 0..1, `reach` -1..1 sideways.
  function paddle(swing, reach = 0) {
    const p = make({ sway: reach * 5, lift: -4 });
    p.legs = sides((s) => limb([s * 9, 11, 3], [s * 11, 2, -2]));
    const hand = [lerp(18, -3, swing) + reach * 8, lerp(35, 49, swing), lerp(9, 17, swing)];
    p.arms = [arm([-16, 38, 5], [-13, 38, 13]), arm([17, 39, 6], hand)];
    p.props.push({ type: 'paddle', at: [hand[0], hand[1] + 5, hand[2]] });
    return p;
  }

  // Kicking a ball, `k` 0..1 through the swing.
  function kick(k) {
    const p = make({ lean: lerp(3, -4, k) });
    p.legs = [limb([-5, 12, 3], [-5, 2, 2]), limb([5, lerp(15, 21, k), lerp(-7, 13, k)], [5, lerp(11, 16, k), lerp(-17, 23, k)])];
    p.arms = [arm([-17, 42, 6], [-22, 40, 11]), arm([17, 42, -6], [21, 37, -9])];
    return p;
  }

  // Goalkeeper facing the camera; `k` 0..1 dive towards `side`.
  function keeper(k, side = 1, t = 0) {
    const p = make({ lift: -5 * (1 - k) + wave(t * 1.5) * (1 - k), roll: 0 });
    p.legs = sides((s) => limb([s * lerp(10, 7, k), 11, 3 * (1 - k)], [s * lerp(12, 8, k), 2, 0]));
    p.arms = sides((s) => arm([s * lerp(18, 9, k), lerp(40, 60, k), 7 * (1 - k)], [s * lerp(24, 5, k), lerp(42, 74, k), 10 * (1 - k)]));
    p.side = side;
    return p;
  }

  // Fencing: `lunge` 0..1; `line` of the blade.
  function fence(lunge, line = 'high') {
    const p = make({ lift: -6 - lunge * 4, lean: lunge * 8 });
    p.legs = [
      limb([-5, 10, lerp(-6, -10, lunge)], [-5, 2, lerp(-11, -20, lunge)]),
      limb([5, lerp(14, 11, lunge), lerp(9, 17, lunge)], [5, 2, lerp(10, 22, lunge)]),
    ];
    const y = line === 'high' ? 49 : 34;
    const hand = [8, lerp(y, 46, lunge) + 5, lerp(15, 25, lunge)];
    p.arms = [arm([-14, 47, -9], [-13, 59, -13]), arm([11, lerp(y, 47, lunge), lerp(7, 15, lunge)], hand)];
    const rise = line === 'high' ? 9 : -9;
    p.props.push(stick(hand, [3, hand[1] + rise * (1 - lunge * 0.7), hand[2] + 20], '#ffffff', 0.7));
    return p;
  }

  // ---------- Training ----------

  // Squat and press: `squat` 0..1 bends the legs, `up` 0..1 takes the bar from the
  // shoulders to straight arms. The hands never leave it.
  function press(squat, up) {
    const lift = -10 * squat;
    const bar = lerp(46, 74, up) + lift;
    const z = lerp(8, 0, up);
    const p = make({ lift });
    p.legs = sides((s) => limb([s * lerp(6, 13, squat), lerp(12, 11, squat), 7 * squat], [s * lerp(6, 9, squat), 2, 0]));
    p.arms = sides((s) => arm([s * lerp(19, 16, up), lerp(36, 59, up), lerp(5, 0, up)], [s * 14, bar - lift, z]));
    p.props.push({ type: 'barbell', at: [0, bar, z], half: 29 });
    return p;
  }

  // Lotus position: legs crossed on the floor, hands resting on the knees.
  function lotus(breath = 0) {
    const p = make({ lift: -15 + breath });
    p.legs = sides((s) => limb([s * 18, 5, 5], [-s * 5, 3 + (s > 0 ? 2 : 0), s > 0 ? 12 : 9]));
    p.arms = sides((s) => arm([s * 15, 34, 3], [s * 18, 25 - breath, 8]));
    return p;
  }

  // Juggling three balls in a cascade; `t` counts throws.
  function juggle(t) {
    const p = make({ nod: 0 });
    const hands = sides((s) => {
      const dip = Math.sin((t * 1.5 + (s > 0 ? 0.5 : 0)) * Math.PI * 2);
      return [s * 12 - s * dip * 2, 35 + dip * 3, 14];
    });
    p.arms = sides((s) => arm([s * 16, 34, 3], hands[s < 0 ? 0 : 1]));
    ['#e8505b', '#5be37d', '#f9d56e'].forEach((color, i) => {
      const u = (t + (i * 2) / 3) % 2;           // one throw to each side
      const k = u % 1, from = u < 1 ? -1 : 1;
      const x = lerp(from * 12, -from * 12, k);
      p.props.push({ type: 'ball', at: [x, 39 + Math.sin(k * Math.PI) * 38, 16], size: 7, color });
    });
    return p;
  }

  // Target rifle held to the shoulder, aiming ahead; `kick` 0..1 is the recoil.
  function rifle(kick = 0) {
    const p = make({ lean: -kick * 2 });
    p.legs = sides((s) => limb([s * 6, 12, s * 3 + 1], [s * 7, 2, s * 8]));
    const back = kick * 2.5;
    const x = 7;
    const at = (y, z) => [x, y, z - back];
    const part = (a, b, color, width) => p.props.push(stick(a, b, color, width));
    p.arms = [arm([-4, 39, 15], [4, 48, 23 - back]), arm([16, 41, 0], [9, 45, 8 - back])];
    part(at(46, -1), at(50, 7), '#6b4526', 5.5);       // butt
    part(at(50, 6), at(51, 14), '#8a5a30', 4);         // grip
    part(at(46, 8), at(48, 10), '#2a2e38', 1.5);       // trigger
    part(at(51.5, 12), at(52, 21), '#4a5060', 3.6);    // receiver
    part(at(49.5, 20), at(50, 28), '#8a5a30', 3);      // fore-end
    part(at(52.5, 20), at(52.5, 45), '#2a2e38', 1.6);  // barrel
    part(at(52.5, 43), at(55, 43), '#2a2e38', 1);      // front sight
    part(at(53, 13), at(56, 13), '#2a2e38', 1);        // scope mounts
    part(at(53, 20), at(56, 20), '#2a2e38', 1);
    part(at(57, 10), at(57, 23), '#171a22', 3);        // scope
    part(at(57, 22), at(57, 25), '#171a22', 4);
    part(at(57, 24.5), at(57, 25.5), '#6fe0d0', 2.2);  // lens
    if (kick > 0.5) {
      part(at(52.5, 47), at(52.5, 53), '#f9d56e', 3);
      part(at(55, 48), at(57, 51), '#f39c4a', 1.5);
      part(at(50, 48), at(48, 51), '#f39c4a', 1.5);
    }
    return p;
  }

  const kinds = {
    run, javelin, flop, plant, takeoff, dive, swim, row, cycle, climb, surf, balance, gym,
    shoot, paddle, kick, keeper, fence, press, lotus, juggle, rifle, kayak,
  };

  // The loop shown on the setup screen of each event.
  const cycleOf = (t, T) => (t % T) / T;
  const demos = {
    sprint100: (t) => run(t * 3.4),
    climbing: (t) => climb(t * 1.6),
    javelin: (t) => {
      const u = t % 3, rest = 1 - smooth((u - 2.4) / 0.6);
      return javelin(t * 2.6, smooth((u - 0.8) / 0.7) * rest, smooth((u - 1.7) / 0.45) * rest, 25);
    },
  };

  const api = { kinds, demos, make };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Poses = api;
})(this);
