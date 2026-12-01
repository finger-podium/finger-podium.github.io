// The venues of the intros: a small 3D set per event, drone shots over it, and the infield
// pieces the athletics events add to the stadium of render.js. The camera uses the poses of
// flyover.js: {x, y} point looked at, heading, dist, h, focal, aim, plus its height z.
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined';
  const Flyover = node ? require('./flyover.js') : root.Flyover;
  const Poses = node ? require('./poses.js') : root.Poses;
  const { kinds, make } = Poses;

  const NEAR = 0.8;
  const PI = Math.PI;
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => k * k * (3 - 2 * k);
  const noise = (a, b) => Math.abs(Math.sin(a * 12.9 + b * 78.2) * 43758.5) % 1;
  const CROWD = ['#e8505b', '#f9d56e', '#4ac6d4', '#f4f4f4', '#8a5cc4', '#f39c4a'];
  const WALLS = ['#e8505b', '#f4f4f4', '#2b62c9', '#f9d56e'];

  // ---------- Pieces ----------
  // The ground is painted first, in the order given; everything else from far to near.

  const poly = (p, c, bias = 0) => ({ t: 'poly', p, c, bias });
  const line = (a, b, w, c, bias = 0) => ({ t: 'line', a, b, w, c, bias });
  const ball = (at, r, c, bias = 0) => ({ t: 'ball', at, r, c, bias });
  const sign = (at, words, size, c = '#f9d56e', back = '#10101c') => ({ t: 'sign', at, words, size, c, back, bias: -0.5 });
  // `who` 0 is the player; `face` the compass heading of the athlete.
  const man = (at, face, pose, who = 0, bias = -1) => ({ t: 'man', at, face, pose, who, bias });
  const move = (m) => ({ move: m });

  // Flat on the ground (or at height z).
  const area = (x0, y0, x1, y1, c, z = 0) => poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], c);
  function disc(x, y, r, c, z = 0, sides = 20) {
    const p = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * 2 * PI;
      p.push([x + r * Math.cos(a), y + r * Math.sin(a), z]);
    }
    return poly(p, c);
  }
  // A painted line on the ground, `w` meters wide.
  function stripe(x0, y0, x1, y1, w, c, z = 0) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / len) * (w / 2), ny = ((x1 - x0) / len) * (w / 2);
    return poly([[x0 + nx, y0 + ny, z], [x1 + nx, y1 + ny, z], [x1 - nx, y1 - ny, z], [x0 - nx, y0 - ny, z]], c);
  }
  const frame = (x0, y0, x1, y1, w, c, z = 0) => [
    stripe(x0, y0, x1, y0, w, c, z), stripe(x0, y1, x1, y1, w, c, z),
    stripe(x0, y0, x0, y1, w, c, z), stripe(x1, y0, x1, y1, w, c, z),
  ];
  function arc(x, y, r, from, to, w, c, z = 0, steps = 16) {
    return Array.from({ length: steps }, (_, i) => {
      const a = from + ((to - from) * i) / steps, b = from + ((to - from) * (i + 1)) / steps;
      return stripe(x + r * Math.cos(a), y + r * Math.sin(a), x + r * Math.cos(b), y + r * Math.sin(b), w, c, z);
    });
  }
  // An upright wall from one point of the ground to another.
  const wall = (x0, y0, x1, y1, z0, z1, c, bias = 0) =>
    poly([[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]], c, bias);
  // A box: its four sides and the top. Only the faces turned to the camera are painted.
  function box(x0, y0, x1, y1, z0, z1, side, top = side, edge = side) {
    const face = (p, c, n) => ({ t: 'poly', p, c, bias: 0, n });
    return [
      face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], side, [0, -1, 0]),
      face([[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], side, [0, 1, 0]),
      face([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], edge, [-1, 0, 0]),
      face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], edge, [1, 0, 0]),
      { ...face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], top, [0, 0, 1]), bias: -0.05 },
    ];
  }
  const post = (x, y, z0, z1, w, c) => line([x, y, z0], [x, y, z1], w, c);

  // A stand along a straight edge; (ox, oy) points away from the field.
  function stand(x0, y0, x1, y1, ox, oy, { low = 1, high = 5, deep = 6, rows = 4, seed = 1 } = {}) {
    const len = Math.hypot(x1 - x0, y1 - y0), count = Math.max(1, Math.round(len / 5));
    return Array.from({ length: count }, (_, k) => {
      const at = (u) => [lerp(x0, x1, u), lerp(y0, y1, u)];
      const a = at(k / count), b = at((k + 1) / count);
      const fans = [];
      for (let row = rows - 1; row >= 0; row--) {
        for (let seat = 0; seat < 6; seat++) {
          const t = (row + 0.5) / rows, p = at((k + (seat + 0.5) / 6) / count);
          fans.push({
            at: [p[0] + ox * deep * t, p[1] + oy * deep * t, lerp(low, high, t)],
            c: CROWD[Math.floor(noise(k + seed, row * 7 + seat) * CROWD.length)],
          });
        }
      }
      return {
        t: 'stand', bias: 0.5, fans, out: [ox, oy],
        front: [[...a, 0], [...b, 0], [...b, low], [...a, low]],
        slope: [[...a, low], [...b, low], [b[0] + ox * deep, b[1] + oy * deep, high], [a[0] + ox * deep, a[1] + oy * deep, high]],
        paint: WALLS[((k >> 1) + seed) % WALLS.length], seats: k % 2 ? '#2b2b45' : '#33334f',
      };
    });
  }
  // Stands on the four sides of a rectangle.
  const bowl = (x0, y0, x1, y1, how) => [
    ...stand(x0, y0, x1, y0, 0, -1, { ...how, seed: 1 }), ...stand(x0, y1, x1, y1, 0, 1, { ...how, seed: 2 }),
    ...stand(x0, y0, x0, y1, -1, 0, { ...how, seed: 3 }), ...stand(x1, y0, x1, y1, 1, 0, { ...how, seed: 4 }),
  ];
  const lights = (x, y, tall = 12) => [post(x, y, 0, tall, 0.35, '#222a44'), ball([x, y, tall + 0.4], 0.8, '#222a44', -0.1),
    ball([x, y, tall + 0.4], 0.45, '#fff6b0', -0.2)];
  const tree = (x, y, s = 1) => [post(x, y, 0, 2.2 * s, 0.45 * s, '#6b4526'),
    ball([x, y, 3 * s], 1.6 * s, '#2c7d38'), ball([x + 0.7 * s, y - 0.4 * s, 3.8 * s], 1.1 * s, '#3f9e45', -0.1)];
  const palm = (x, y, s = 1) => [line([x, y, 0], [x + 0.8 * s, y, 4.5 * s], 0.35 * s, '#8a5a30'),
    ...[[-2, 0, -0.6], [2, 0, -0.5], [-1.2, 1, 0.5], [1.4, -1, 0.6], [0, 0, 1]].map(([dx, dy, dz]) =>
      line([x + 0.8 * s, y, 4.5 * s], [x + (0.8 + dx) * s, y + dy * s, (4.5 + dz) * s], 0.5 * s, '#2c7d38', -0.1))];
  const flags = (x0, y0, x1, y1, z, count) => [line([x0, y0, z], [x1, y1, z], 0.06, '#ddd'),
    ...Array.from({ length: count }, (_, i) => {
      const u = (i + 0.5) / count, x = lerp(x0, x1, u), y = lerp(y0, y1, u);
      return line([x, y, z], [x, y, z - 0.35], 0.18, CROWD[i % CROWD.length], -0.1);
    })];
  // Short strokes on water or grass, drifting with time.
  function ripples(x0, y0, x1, y1, count, t, c, speed = 1) {
    return Array.from({ length: count }, (_, i) => {
      const wide = x1 - x0;
      const x = x0 + ((noise(i, 1) * wide + t * speed * (0.5 + noise(i, 3))) % wide);
      const y = lerp(y0, y1, noise(i, 2));
      return area(x, y, x + 1.4, y + 0.14, c);
    });
  }

  // ---------- Venues ----------
  // spot: where the athlete waits, facing `face`; the last shot ends behind him.
  // radius: how much there is to see from above. detail: the low pass of the middle shot.
  // build(t) -> {ground: [...], things: [...]}

  const VENUES = {};
  const venue = (id, place, o) => { VENUES[id] = { id, place, face: 0, sky: 'day', ...o }; };

  venue('archery', 'PODIUM ARCHERY RANGE', {
    base: '#3f9e45', spot: [0, 0], radius: 26, centre: [15, 0],
    detail: { from: [24, -9], to: [30, 5], heading: 0.35, dist: 11, h: 3 },
    build(t) {
      const ground = [], things = [];
      for (let x = -8; x < 48; x += 6) ground.push(area(x, -14, x + 3, 14, '#358a3c'));
      ground.push(stripe(0.8, -12, 0.8, 12, 0.18, '#f4f4f4'), stripe(30, -12, 30, 12, 0.1, '#f4f4f4'));
      for (let k = -2; k <= 2; k++) {
        const y = k * 4.5;
        ground.push(stripe(0.8, y + 2.25, 30, y + 2.25, 0.07, '#cfe6c0'));
        things.push(line([31, y - 1, 0], [30.6, y, 1.6], 0.14, '#8a5a30'), line([31, y + 1, 0], [30.6, y, 1.6], 0.14, '#8a5a30'));
        ['#f4f4f4', '#14142a', '#4ac6d4', '#e8505b', '#f9d56e'].forEach((c, i) =>
          things.push(ball([30.4, y, 1.6], 1.15 - i * 0.22, c, -0.1 - i * 0.01)));
        if (k) things.push(man([0, y], 0, move(make({})), Math.abs(k) + (k > 0 ? 2 : 0)));
      }
      for (const y of [-12, 12]) things.push(post(22, y, 0, 3.5, 0.1, '#ddd'),
        line([22, y, 3.4], [22, y + 1.1 + 0.2 * Math.sin(t * 6 + y), 3.2], 0.45, '#e8505b'));
      things.push(...stand(-4, -15, 36, -15, 0, -1, { seed: 3 }), ...stand(-4, 15, 36, 15, 0, 1, { seed: 5 }));
      for (let y = -14; y <= 14; y += 4) things.push(...tree(42, y, 1.2));
      const bow = make({});
      bow.arms = [{ elbow: [-8, 46, 14], hand: [-1, 48, 26] }, { elbow: [17, 48, -2], hand: [6, 50, 8] }];
      bow.props.push({ type: 'bow', grip: [-1, 48, 25], nock: [6, 50, 8] });
      things.push(man([0, 0], 0, move(bow)));
      return { ground, things };
    },
  });

  venue('trap', 'PODIUM SHOOTING RANGE', {
    base: '#3f9e45', spot: [0, 0], radius: 24, centre: [12, 0],
    detail: { from: [14, -8], to: [16, 8], heading: 0.15, dist: 10, h: 2.4 },
    build(t) {
      const ground = [], things = [];
      for (let x = -8; x < 60; x += 8) ground.push(area(x, -22, x + 4, 22, '#358a3c'));
      for (let k = -2; k <= 2; k++) {
        const y = k * 3.4, x = Math.abs(k) * 0.9;
        ground.push(area(x - 0.8, y - 0.9, x + 0.8, y + 0.9, '#a9a9bd'), ...frame(x - 0.8, y - 0.9, x + 0.8, y + 0.9, 0.1, '#f4f4f4'));
        if (k) things.push(man([x, y], 0, move(kinds.shoot(0)), k + 3));
      }
      ground.push(area(12.5, -4, 17.5, 4, '#8a7a5a'));
      things.push(...box(14, -3, 16, 3, 0, 0.9, '#667', '#889', '#556'));
      for (let i = 0; i < 3; i++) { // clays on their way
        const k = (t * 0.55 + i / 3) % 1, side = (i - 1) * 9;
        things.push(line([15 + k * 22, side * k - 0.35, 1 + Math.sin(k * 2.4) * 6],
          [15 + k * 22, side * k + 0.35, 1 + Math.sin(k * 2.4) * 6], 0.22, '#f39c4a'));
      }
      for (let y = -24; y <= 24; y += 4) things.push(...tree(44 + noise(y, 1) * 6, y, 1.3));
      things.push(...stand(-2, -17, 14, -17, 0, -1, { rows: 3, high: 3.5 }), ...stand(-2, 17, 14, 17, 0, 1, { rows: 3, high: 3.5, seed: 4 }));
      things.push(man([0, 0], 0, move(kinds.shoot(0.2))));
      return { ground, things };
    },
  });

  venue('basketball', 'PODIUM ARENA', {
    base: '#241b38', sky: 'hall', spot: [5.5, 0], radius: 17, centre: [0, 0],
    detail: { from: [7, -3], to: [11.5, 1], heading: 0.3, dist: 8, h: 3.4 },
    build() {
      const ground = [area(-17, -11, 17, 11, '#8a5a30'), area(-14, -7.5, 14, 7.5, '#c98a4c')], things = [];
      for (let x = -14; x < 14; x += 2) ground.push(area(x, -7.5, x + 1, 7.5, '#bd7f42'));
      for (const s of [-1, 1]) {
        ground.push(area(s * 8.2, -2.4, s * 14, 2.4, '#a8452f'), ...frame(s * 8.2, -2.4, s * 14, 2.4, 0.12, '#f4f4f4'),
          ...arc(s * 8.2, 0, 2.4, s > 0 ? PI / 2 : -PI / 2, s > 0 ? PI * 1.5 : PI / 2, 0.12, '#f4f4f4'),
          ...arc(s * 12.4, 0, 6.7, s > 0 ? PI / 2 : -PI / 2, s > 0 ? PI * 1.5 : PI / 2, 0.12, '#f4f4f4', 0, 24));
        things.push(post(s * 14.8, 0, 0, 3.2, 0.3, '#667'), line([s * 14.8, 0, 3.2], [s * 13.2, 0, 3.4], 0.2, '#667'),
          wall(s * 13.2, -0.9, s * 13.2, 0.9, 2.9, 3.95, '#e8ecf4', -0.1),
          wall(s * 13.18, -0.3, s * 13.18, 0.3, 3.1, 3.55, '#e8505b', -0.2),
          wall(s * 13.18, -0.22, s * 13.18, 0.22, 3.17, 3.48, '#e8ecf4', -0.3));
        const rim = [s * 12.75, 0];
        things.push(...arc(rim[0], rim[1], 0.35, 0, 2 * PI, 0.08, '#f39c4a', 3.05, 10).map((p) => ({ ...p, bias: -0.4 })));
        for (const dy of [-0.3, 0, 0.3]) things.push(line([rim[0], dy, 3.05], [rim[0], dy * 0.6, 2.55], 0.04, '#f4f4f4', -0.4));
      }
      ground.push(...frame(-14, -7.5, 14, 7.5, 0.14, '#f4f4f4'), stripe(0, -7.5, 0, 7.5, 0.14, '#f4f4f4'),
        ...arc(0, 0, 1.8, 0, 2 * PI, 0.14, '#f4f4f4'));
      things.push(...bowl(-18, -12, 18, 12, { high: 6, rows: 5 }));
      for (let i = 0; i < 4; i++) things.push(ball([7.2 + i * 0.45, -2.2, 0.8], 0.2, '#f39c4a'));
      things.push(...box(6.9, -2.5, 9, -1.9, 0, 0.55, '#667', '#889'));
      const hold = make({});
      hold.arms = [{ elbow: [-10, 38, 9], hand: [-4, 40, 15] }, { elbow: [10, 38, 9], hand: [4, 40, 15] }];
      hold.props.push({ type: 'ball', at: [0, 43, 17], size: 10, color: '#f39c4a' });
      things.push(man([5.5, 0], 0, move(hold)), man([-3, 3], PI, move(kinds.run(0.2, 0.2)), 3));
      return { ground, things };
    },
  });

  venue('golf', 'PODIUM LINKS', {
    base: '#3f9e45', spot: [0, 0], radius: 45, centre: [32, 0],
    detail: { from: [52, 3], to: [60, -1], heading: -0.1, dist: 13, h: 4 },
    build(t) {
      const ground = [disc(20, 0, 11, '#4fae4a'), area(14, -8, 52, 8, '#4fae4a'), disc(60, 0, 10, '#4fae4a'),
        disc(3, 0, 4, '#4fae4a'), area(-2, -1.6, 3, 1.6, '#62c95a')];
      for (let x = 10; x < 54; x += 8) ground.push(area(x, -8, x + 4, 8, '#46a042'));
      ground.push(disc(60, 0, 6.5, '#62c95a'), disc(54, -7, 2.6, '#e8cf8a'), disc(66, 5, 2.2, '#e8cf8a'),
        disc(36, 17, 9, '#2b7fc9'), disc(42, 20, 6, '#2b7fc9'), ...ripples(30, 13, 44, 22, 14, t, '#8fd0f4'),
        disc(61, 0, 0.3, '#14142a'));
      const things = [post(61, 0, 0, 3, 0.12, '#f4f4f4'),
        poly([[61, 0, 3], [61, 1.3 + 0.2 * Math.sin(t * 5), 2.75], [61, 0, 2.4]], '#e8505b', -0.1),
        ball([0.9, 0.2, 0.08], 0.08, '#f4f4f4', -1.2)];
      for (let x = -6; x <= 78; x += 6) {
        things.push(...tree(x, -15 - noise(x, 1) * 7, 1 + noise(x, 2) * 0.8));
        if (x < 24 || x > 52) things.push(...tree(x, 15 + noise(x, 3) * 7, 1 + noise(x, 4) * 0.8));
      }
      for (let y = -12; y <= 12; y += 5) things.push(...tree(77, y, 1.5));
      things.push(...stand(55, -12, 69, -12, 0, -1, { rows: 2, high: 2.4, deep: 3 }), sign([3.5, 2.3, 1.1], 'HOLE 1', 0.45));
      const address = make({ lean: 4 });
      address.arms = [{ elbow: [-8, 36, 9], hand: [-1, 29, 14] }, { elbow: [8, 36, 9], hand: [1, 29, 14] }];
      address.props.push({ type: 'stick', from: [0, 30, 14], to: [0, 3, 26], width: 1.3, color: '#cfd3dc' },
        { type: 'stick', from: [0, 3, 26], to: [5, 3, 26], width: 2.6, color: '#8890a0' });
      things.push(man([0, -0.3], PI / 2, move(address)));
      return { ground, things };
    },
  });

  venue('penalty', 'PODIUM ARENA', {
    base: '#2c7d38', spot: [20, 0], radius: 40, centre: [4, 0],
    detail: { from: [27, -8], to: [31, 2], heading: 0.35, dist: 11, h: 2.6 },
    build() {
      const ground = [], things = [];
      for (let x = -36; x < 36; x += 6) ground.push(area(x, -23, x + 3, 23, '#3f9e45'), area(x + 3, -23, x + 6, 23, '#358a3c'));
      ground.push(...frame(-33, -20, 33, 20, 0.2, '#f4f4f4'), stripe(0, -20, 0, 20, 0.2, '#f4f4f4'),
        ...arc(0, 0, 7, 0, 2 * PI, 0.2, '#f4f4f4', 0, 28));
      for (const s of [-1, 1]) {
        ground.push(...frame(s * 33, -11, s * 19, 11, 0.2, '#f4f4f4'), ...frame(s * 33, -5.5, s * 28, 5.5, 0.2, '#f4f4f4'),
          disc(s * 23, 0, 0.3, '#f4f4f4'));
        const back = s * 35.2, post0 = s * 33;
        for (let y = -3.6; y <= 3.61; y += 0.9) things.push(line([back, y, 0], [back, y, 2], 0.05, '#cfd3dc', 0.3),
          line([back, y, 2], [post0, y, 2.4], 0.05, '#cfd3dc', 0.2));
        for (let z = 0.4; z < 2.1; z += 0.4) things.push(line([back, -3.6, z], [back, 3.6, z], 0.05, '#cfd3dc', 0.3));
        things.push(post(post0, -3.6, 0, 2.4, 0.22, '#fff'), post(post0, 3.6, 0, 2.4, 0.22, '#fff'),
          line([post0, -3.6, 2.4], [post0, 3.6, 2.4], 0.22, '#fff'));
      }
      things.push(...bowl(-39, -25, 39, 25, { high: 8, rows: 5, deep: 9 }), ...lights(-42, -28, 18), ...lights(42, 28, 18),
        ...lights(42, -28, 18), ...lights(-42, 28, 18));
      things.push(man([32.6, 0], PI, move(kinds.keeper(0, 1, 0)), 3), ball([23, 0, 0.25], 0.25, '#f4f4f4'),
        man([20, 0.4], 0, move(kinds.kick(0))));
      return { ground, things };
    },
  });

  venue('tableTennis', 'PODIUM HALL', {
    base: '#241b38', sky: 'hall', spot: [-2.4, 0], radius: 11, centre: [0, 0],
    detail: { from: [0, -1], to: [1.2, 0.5], heading: PI / 2 - 0.5, dist: 4.6, h: 2.3 },
    build(t) {
      const ground = [area(-9, -6, 9, 6, '#4a3a34'), area(-6, -3.8, 6, 3.8, '#8a4a3a')], things = [];
      for (const [x, y] of [[-1.25, -0.65], [-1.25, 0.65], [1.25, -0.65], [1.25, 0.65]]) things.push(post(x, y, 0, 0.75, 0.1, '#556'));
      const top = [poly([[-1.4, -0.78, 0.76], [1.4, -0.78, 0.76], [1.4, 0.78, 0.76], [-1.4, 0.78, 0.76]], '#f4f4f4', 0.2),
        poly([[-1.36, -0.74, 0.77], [1.36, -0.74, 0.77], [1.36, 0.74, 0.77], [-1.36, 0.74, 0.77]], '#1f8a4c', 0.19),
        line([-1.36, 0, 0.78], [1.36, 0, 0.78], 0.03, '#f4f4f4', -0.05)];
      things.push(...top);
      for (let y = -0.85; y <= 0.86; y += 0.17) things.push(line([0, y, 0.77], [0, y, 0.93], 0.02, '#cfd3dc', -0.15));
      things.push(line([0, -0.85, 0.93], [0, 0.85, 0.93], 0.05, '#f4f4f4', -0.2));
      const k = (t * 0.9) % 2, x = k < 1 ? lerp(-1.5, 1.5, k) : lerp(1.5, -1.5, k - 1);
      things.push(ball([x, 0.25 * Math.sin(t * 2), 0.9 + 0.35 * Math.abs(Math.sin(x * 1.9))], 0.07, '#f4f4f4', -0.6));
      for (const s of [-1, 1]) {
        for (let x2 = -6; x2 < 6; x2 += 3) things.push(wall(x2, s * 3.8, x2 + 2.8, s * 3.8, 0, 0.75, '#2b62c9'));
        for (let y = -3.8; y < 3.8; y += 2.6) things.push(wall(s * 6, y, s * 6, y + 2.4, 0, 0.75, '#2b62c9'));
        things.push(sign([s * 5.9, 0, 0.45], 'FINGER PODIUM', 0.25, '#f4f4f4', '#2b62c9'));
      }
      things.push(...bowl(-10, -7, 10, 7, { high: 4.5, rows: 4, deep: 4 }));
      things.push(man([2.4, 0.3], PI, move(kinds.paddle(0.3, 0.2)), 3), man([-2.4, -0.3], 0, move(kinds.paddle(0, -0.2))));
      return { ground, things };
    },
  });

  venue('fencing', 'PODIUM HALL', {
    base: '#241b38', sky: 'hall', spot: [-2.2, 0], radius: 13, centre: [0, 0],
    detail: { from: [-0.5, 0], to: [1, 0], heading: PI / 2 - 0.35, dist: 5.5, h: 1.9 },
    build(t) {
      const ground = [area(-12, -7, 12, 7, '#2f2850'), disc(0, 0, 5.5, '#3a3262'), area(-8, -1, 8, 1, '#cfd3dc'),
        ...frame(-7.6, -0.8, 7.6, 0.8, 0.08, '#667'), stripe(0, -1, 0, 1, 0.12, '#14142a'),
        stripe(-2, -1, -2, 1, 0.1, '#14142a'), stripe(2, -1, 2, 1, 0.1, '#14142a')];
      const things = [...bowl(-14, -8, 14, 8, { high: 5.5, rows: 4, deep: 5 })];
      for (const x of [-9, -3, 3, 9]) things.push(sign([x, 7.9, 1.2], 'FINGER PODIUM', 0.3, '#f4f4f4', '#2b3a8a'),
        sign([x, -7.9, 1.2], 'FINGER PODIUM', 0.3, '#f4f4f4', '#2b3a8a'));
      things.push(...box(-0.9, 2.2, 0.9, 3, 0, 0.8, '#445', '#667'), sign([0, 2.2, 1.35], '0 - 0', 0.4));
      const k = Math.max(0, Math.sin(t * 2.2));
      const own = kinds.fence(k * 0.8), rival = kinds.fence(Math.max(0, -Math.sin(t * 2.2)) * 0.6);
      things.push(man([-2, 0], 0, move(own)), man([2, 0], PI, move(rival), 3));
      return { ground, things };
    },
  });

  venue('boxing', 'PODIUM ARENA', {
    base: '#161024', sky: 'hall', spot: [-1.6, 0], spotZ: 1, radius: 13, centre: [0, 0],
    detail: { from: [0, -0.5], to: [0.5, 0.5], heading: PI / 2 - 0.9, dist: 7.5, h: 3 },
    build(t) {
      const ground = [area(-10, -10, 10, 10, '#201836')], things = [];
      // The sides of the apron, in the order the painter checks which ones face the camera.
      const apron = [
        wall(-3.6, -3.6, 3.6, -3.6, 0, 1, '#1d3f8a'), wall(-3.6, 3.6, 3.6, 3.6, 0, 1, '#1d3f8a'),
        wall(-3.6, -3.6, -3.6, 3.6, 0, 1, '#17336f'), wall(3.6, -3.6, 3.6, 3.6, 0, 1, '#17336f')];
      // The far sides of the apron hide behind the canvas: only the near ones show.
      const canvas = [area(-3.6, -3.6, 3.6, 3.6, '#3d6ea8', 1), area(-3, -3, 3, 3, '#5a8ac4', 1.01), disc(0, 0, 1.2, '#cfd3dc', 1.02)];
      things.push({ t: 'ring', walls: apron, top: canvas, bias: 6 });
      const corners = [[-3.2, -3.2, '#d52b1e'], [3.2, -3.2, '#f4f4f4'], [3.2, 3.2, '#2b62c9'], [-3.2, 3.2, '#f4f4f4']];
      corners.forEach(([x, y, c], i) => {
        const [nx, ny] = corners[(i + 1) % 4];
        things.push(line([x, y, 1], [x, y, 2.45], 0.22, c));
        [['#d52b1e', 1.5], ['#f4f4f4', 1.9], ['#2b62c9', 2.3]].forEach(([color, z]) => {
          for (let k = 0; k < 4; k++) {
            things.push(line([lerp(x, nx, k / 4), lerp(y, ny, k / 4), z], [lerp(x, nx, (k + 1) / 4), lerp(y, ny, (k + 1) / 4), z], 0.07, color));
          }
        });
      });
      things.push(...bowl(-9, -9, 9, 9, { low: 0.6, high: 5.5, rows: 5, deep: 6 }),
        ...lights(-8, -8, 7), ...lights(8, 8, 7));
      const guard = (sway) => {
        const m = make({ gloves: true, sway, lift: -2 });
        m.legs = [{ knee: [-7, 11, 3], foot: [-8, 2, 5] }, { knee: [7, 11, -3], foot: [8, 2, -6] }];
        m.arms = [{ elbow: [-12, 35, 8], hand: [-6, 49, 15] }, { elbow: [12, 35, 6], hand: [6, 48, 12] }];
        return m;
      };
      things.push(man([-1.3, 0, 1], 0, move(guard(Math.sin(t * 5) * 3)), 0, -1.5),
        man([1.3, 0, 1], PI, { move: { ...guard(Math.sin(t * 4 + 2) * 3), glove: '#2b62c9' } }, 3, -1.5));
      return { ground, things };
    },
  });

  venue('weightlifting', 'PODIUM HALL', {
    base: '#241b38', sky: 'hall', spot: [-0.8, 0], radius: 12, centre: [0, 0],
    detail: { from: [0.2, -0.8], to: [0.2, 0.8], heading: PI - 0.55, dist: 4.8, h: 1.5 },
    build() {
      const ground = [area(-11, -8, 11, 8, '#3a2c44'), area(-2.6, -2.6, 2.6, 2.6, '#8a5a30'), area(-2, -2, 2, 2, '#c98a4c'),
        area(-2, -2, 2, -0.9, '#4b4b66'), area(-2, 0.9, 2, 2, '#4b4b66'), ...frame(-2.6, -2.6, 2.6, 2.6, 0.1, '#f9d56e')];
      const things = [...bowl(-12, -9, 12, 9, { high: 5, rows: 5, deep: 5 }), sign([8, 0, 3.2], 'FINGER PODIUM', 0.6),
        sign([8, 0, 2.2], '140 KG', 0.5, '#f4f4f4')];
      for (const y of [-2.4, 0, 2.4]) {
        things.push(...box(5.6, y - 0.7, 6.4, y + 0.7, 0, 0.9, '#2b62c9', '#4a82e0'));
        things.push(ball([5.5, y, 1.15], 0.2, '#f4f4f4'));
      }
      things.push(line([0.5, -1.15, 0.34], [0.5, 1.15, 0.34], 0.07, '#cfd3dc', -1.4));
      for (const s of [-1, 1]) {
        things.push(...box(-3.8, s * 3.2 - 0.4, -3, s * 3.2 + 0.4, 0, 0.6, '#667', '#889'));
        for (const [at, r, c] of [[0.8, 0.34, '#c8342f'], [0.98, 0.26, '#2f6fd0'], [1.12, 0.18, '#e8c23a']]) {
          things.push(line([0.5, s * at, 0.34 - r], [0.5, s * at, 0.34 + r], 0.15, c, -1.5));
        }
      }
      const ready = make({});
      ready.legs = [{ knee: [-7, 12, 2], foot: [-7, 2, 0] }, { knee: [7, 12, 2], foot: [7, 2, 0] }];
      things.push(man([-0.6, 0], 0, move(ready)));
      return { ground, things };
    },
  });

  venue('beam', 'PODIUM GYM', {
    base: '#241b38', sky: 'hall', spot: [-1.6, 0], spotZ: 1.25, radius: 14, centre: [0, 0],
    detail: { from: [0, -0.5], to: [1.5, 0.5], heading: PI / 2 - 0.4, dist: 6, h: 2 },
    build(t) {
      const ground = [area(-13, -9, 13, 9, '#3a3262'), area(-6, -2.4, 6, 2.4, '#2b62c9'), ...frame(-6, -2.4, 6, 2.4, 0.15, '#f4f4f4'),
        area(-11, 3.6, -3, 7.6, '#c8342f'), area(3, -7.6, 11, -3.6, '#2f9e8a')];
      const things = [...box(-2.5, -0.12, 2.5, 0.12, 1.05, 1.25, '#b07a3c', '#e0b070')];
      for (const x of [-2, 2]) things.push(post(x, 0, 0, 1.05, 0.16, '#8890a0'), line([x, -0.6, 0.05], [x, 0.6, 0.05], 0.1, '#8890a0'));
      for (const x of [-9, -6.4]) things.push(post(x, 5, 0, 2.5, 0.1, '#cfd3dc'), post(x, 6.4, 0, 2.5, 0.1, '#cfd3dc'),
        line([x, 5, 2.5], [x, 6.4, 2.5], 0.09, '#e0b070'));
      things.push(...box(6, -6.3, 8.6, -5.1, 0.5, 1.1, '#8a5a30', '#b07a3c'),
        ...bowl(-14, -10, 14, 10, { high: 5, rows: 5, deep: 5 }), sign([13.9, 0, 5.6], 'FINGER PODIUM', 0.7));
      things.push(man([-0.6, 0, 1.25], 0, move(kinds.balance(Math.sin(t * 1.7) * 0.25)), 0, -1.5));
      return { ground, things };
    },
  });

  venue('climbing', 'PODIUM CLIMBING PARK', {
    base: '#7a7a92', spot: [6.4, -2.3], radius: 24, centre: [7, 0],
    detail: { from: [8, -4], to: [8, 4], heading: 0.25, dist: 12, h: 6.5 },
    build(t) {
      const ground = [area(-10, -12, 9, 12, '#8a8aa4'), area(5.5, -4.4, 8.6, 4.4, '#2b62c9')];
      const things = [...box(9, -5, 10.2, 5, 0, 13, '#a8603c', '#c07048', '#8a4a30'), sign([8.9, 0, 12.2], 'SPEED WALL', 0.8)];
      things.push(line([8.9, 0, 0], [8.9, 0, 11.2], 0.2, '#6a3a26', -0.3));
      for (const side of [-1, 1]) {
        for (let i = 0; i < 16; i++) {
          const y = side * (1 + noise(i, side + 2) * 3.4), z = 0.8 + i * 0.65;
          things.push(ball([8.8, y, z], 0.2, i % 3 ? '#f9d56e' : '#5be37d', -0.4));
        }
        things.push(line([8.8, side * 2.4, 12.9], [7, side * 2.4, 0.2], 0.04, '#222a44', -0.5),
          sign([8.9, side * 2.5, 10.8], side < 0 ? '1' : '2', 0.6, '#f4f4f4'));
      }
      things.push(...stand(-6, -13, 8, -13, 0, -1, { rows: 3, high: 3.6 }), ...stand(-6, 13, 8, 13, 0, 1, { rows: 3, high: 3.6, seed: 4 }),
        ...lights(10, -9, 11), ...lights(10, 9, 11));
      things.push(man([8.4, 2.4, 2.4 + (t % 6) * 0.9], 0, move(kinds.climb(t * 1.8)), 3, -1.5),
        man([6.4, -2.3], 0, move(kinds.run(0, 0))), man([5.2, 4.4], 0.5, move(make({})), 4));
      return { ground, things };
    },
  });

  // Lanes of buoys along x.
  function laneRopes(from, to, ys, step, r) {
    const out = [];
    for (const y of ys) {
      for (let x = from, i = 0; x <= to; x += step, i++) {
        out.push(ball([x, y, 0.05], r, x - from < 5 || to - x < 5 ? '#e8505b' : i % 2 ? '#f4f4f4' : '#4ac6d4'));
      }
    }
    return out;
  }

  venue('swimming', 'PODIUM AQUATICS CENTER', {
    base: '#241b38', sky: 'hall', spot: [-1.2, -1.2], spotZ: 0.6, radius: 32, centre: [22, 0],
    detail: { from: [10, -7], to: [22, -4], heading: 0.5, dist: 10, h: 3 },
    build(t) {
      const ground = [area(-9, -14, 54, 14, '#a9a9bd'), area(0, -9, 45, 9, '#2b8fd9'),
        ...ripples(0, -9, 43, 9, 70, t, '#8fd0f4')];
      for (let k = -3; k < 3; k++) ground.push(stripe(2, k * 2.8 + 1.4, 43, k * 2.8 + 1.4, 0.18, '#1d5f9a'));
      ground.push(...frame(0, -9, 45, 9, 0.4, '#f4f4f4'));
      const things = laneRopes(0.8, 44, [-8.4, -5.6, -2.8, 0, 2.8, 5.6, 8.4], 1.3, 0.13);
      for (let k = -3; k < 3; k++) {
        const y = k * 2.8 + 1.4;
        things.push(...box(-1.1, y - 0.45, -0.1, y + 0.45, 0, 0.6, '#f4f4f4', '#cfd3dc'), sign([-1.15, y, 0.3], String(k + 4), 0.32, '#10101c', '#f9d56e'));
        if (k !== -1) things.push(man([-0.6, y, 0.6], 0, move(kinds.plant(1)), k + 4));
      }
      things.push(...flags(5, -10, 5, 10, 2.6, 16), ...flags(40, -10, 40, 10, 2.6, 16),
        ...bowl(-11, -16, 56, 16, { high: 7, rows: 5, deep: 8 }), sign([55, 0, 8], 'FINGER PODIUM', 1.4));
      things.push(man([-0.6, -1.4, 0.6], 0, move(kinds.plant(1)), 0, -1.5));
      return { ground, things };
    },
  });

  venue('diving', 'PODIUM AQUATICS CENTER', {
    base: '#241b38', sky: 'hall', spot: [-0.6, 0], spotZ: 10.2, radius: 19, centre: [3, 0],
    detail: { from: [2, -2], to: [2, 2], z: 4, heading: 0.9, dist: 15, h: 9 },
    end: { dist: 6.5, h: 13.4, aim: 0.58 },
    build(t) {
      const ground = [area(-10, -11, 18, 11, '#a9a9bd'), area(0, -7, 14, 7, '#2b8fd9'), ...ripples(0, -7, 12, 7, 40, t, '#8fd0f4', 0.5),
        ...frame(0, -7, 14, 7, 0.4, '#f4f4f4')];
      const things = [];
      for (const y of [-1.1, 1.1]) things.push(post(-3.4, y, 0, 10, 0.45, '#cfd3dc'), post(-1.4, y, 0, 10, 0.45, '#cfd3dc'));
      for (const [z, x1] of [[10, 0.4], [7.5, 0], [5, -0.4]]) {
        things.push(...box(-3.6, -1.3, x1, 1.3, z - 0.25, z, '#8890a0', '#e8ecf4', '#667'));
        things.push(line([-3.6, -1.3, z + 1], [-1.6, -1.3, z + 1], 0.08, '#e8505b', -0.2),
          line([-3.6, 1.3, z + 1], [-1.6, 1.3, z + 1], 0.08, '#e8505b', -0.2), sign([x1 + 0.05, -1.6, z - 0.1], `${z}M`, 0.4, '#f4f4f4'));
      }
      for (let z = 0.4; z < 10; z += 0.5) things.push(line([-3.7, -0.4, z], [-3.7, 0.4, z], 0.09, '#8890a0'));
      things.push(...bowl(-12, -13, 20, 13, { high: 6, rows: 5, deep: 6 }), sign([19.8, 0, 7.4], 'FINGER PODIUM', 0.9),
        ...box(4, 8.4, 7, 9.8, 0, 0.8, '#2b62c9', '#4a82e0'));
      things.push(man([-0.2, 0, 10], 0, move(kinds.balance(0, 'up', 0.5 + 0.5 * Math.sin(t * 1.5))), 0, -1.6));
      return { ground, things };
    },
  });

  // A hull on the water, pointing along x.
  const hull = (x, y, long, wide, c, trim = '#f4f4f4') => [
    poly([[x - long / 2, y, 0.05], [x - long / 4, y - wide / 2, 0.3], [x + long / 4, y - wide / 2, 0.3], [x + long / 2, y, 0.35],
      [x + long / 4, y + wide / 2, 0.3], [x - long / 4, y + wide / 2, 0.3]], c, 0.3),
    line([x - long / 4, y - wide / 2, 0.3], [x + long / 4, y - wide / 2, 0.3], 0.08, trim, 0.2),
    line([x - long / 4, y + wide / 2, 0.3], [x + long / 4, y + wide / 2, 0.3], 0.08, trim, 0.2),
  ];
  const HULLS = ['#f9d56e', '#e8505b', '#8a5cc4', '#5be37d', '#f39c4a', '#f4f4f4'];

  venue('rowing', 'PODIUM LAGOON', {
    base: '#3f9e45', spot: [0, -1.8], spotZ: 0, radius: 34, centre: [18, 0],
    detail: { from: [30, -8], to: [42, -3], heading: 0.45, dist: 13, h: 3.4 },
    end: { dist: 7, h: 3 },
    build(t) {
      const ground = [area(-30, -13, 75, 13, '#2b7fc9'), ...ripples(-24, -13, 72, 13, 90, t, '#8fd0f4', 0.8)];
      const things = laneRopes(-6, 52, [-9, -4.5, 0, 3.6, 7.2, 10.8], 2.6, 0.18);
      [-7.2, -1.8, 1.8, 5.4, 9].forEach((y, i) => {
        const k = 0.5 + 0.5 * Math.sin(t * 2.4 + i), mine = y === -1.8;
        things.push(...hull(0, y, 6, 1, HULLS[mine ? 0 : (i % 5) + 1]));
        for (const s of [-1, 1]) things.push(line([0, y + s * 0.5, 0.45], [lerp(-1.1, 1.1, k), y + s * 1.8, 0.05], 0.08, '#e8ecf4', -0.3));
        things.push(man([0, y, -0.2], PI, move(kinds.row(k)), mine ? 0 : i + 1, -1.5));
      });
      things.push(post(52, -11, 0, 4.5, 0.35, '#ddd'), post(52, 11, 0, 4.5, 0.35, '#ddd'), wall(52, -11, 52, 11, 3.6, 4.6, '#f9d56e'),
        sign([51.9, 0, 4.1], 'FINISH', 0.6, '#10101c', '#f9d56e'), ...stand(18, -15, 52, -15, 0, -1, { rows: 3, high: 3.6 }),
        sign([-3, -12, 1.4], 'START', 0.6));
      for (let x = -20; x <= 74; x += 6) {
        things.push(...tree(x, 17 + noise(x, 1) * 6, 1.4));
        if (x < 16 || x > 54) things.push(...tree(x, -17 - noise(x, 2) * 6, 1.4));
      }
      return { ground, things };
    },
  });

  venue('canoe', 'PODIUM WHITEWATER', {
    base: '#3f9e45', spot: [0, 0], radius: 30, centre: [18, 0],
    detail: { from: [14, -2], to: [26, 2], heading: 0.25, dist: 9, h: 3.4 },
    build(t) {
      const ground = [area(-26, -10, 64, 10, '#8a6a44'), area(-26, -6.5, 64, 6.5, '#2b7fc9'),
        ...ripples(-24, -6.5, 62, 6.5, 120, t, '#cdeaff', 4)];
      const things = [];
      for (let x = -14; x < 60; x += 4.6) {
        const y = (noise(x, 5) - 0.5) * 9;
        if (Math.abs(x) < 5) continue;
        const r = 0.6 + noise(x, 6) * 0.5;
        ground.push(disc(x - 0.2, y, r * 1.25, '#cdeaff', 0.01, 10));
        things.push(poly([[x, y - r, 0], [x - 0.2, y - r * 0.5, r * 0.7], [x, y + r * 0.2, r * 0.9], [x + 0.2, y + r, 0]], '#6b6b80'),
          poly([[x - 0.25, y - r * 0.5, r * 0.65], [x - 0.25, y + r * 0.1, r * 0.82], [x - 0.25, y + r * 0.3, r * 0.3]], '#8a8aa4', -0.1));
      }
      for (let i = 0; i < 6; i++) {
        const x = 7 + i * 8.5, y = i % 2 ? 2.4 : -2.4, c = i % 3 === 2 ? '#e8505b' : '#3fae4a';
        for (const s of [-0.9, 0.9]) {
          for (let k = 0; k < 4; k++) things.push(line([x, y + s, 0.35 + k * 0.4], [x, y + s, 0.75 + k * 0.4], 0.2, k % 2 ? '#f4f4f4' : c));
        }
        things.push(line([x, y - 5, 2.6], [x, y + 5, 2.6], 0.05, '#222a44'), sign([x, y, 2.9], String(i + 1), 0.45, '#10101c', '#f9d56e'));
      }
      for (let x = -22; x <= 62; x += 5) things.push(...tree(x, 13 + noise(x, 1) * 5, 1.2), ...tree(x + 2, -13 - noise(x, 2) * 5, 1.2));
      things.push(...stand(12, -10.5, 34, -10.5, 0, -1, { rows: 3, high: 3 }));
      const stroke = Math.sin(t * 3);
      const m = kinds.row(0.5);
      m.props.push({ type: 'stick', from: [-22, 34 - stroke * 9, 14], to: [22, 34 + stroke * 9, 14], width: 1.6, color: '#e8ecf4' });
      things.push(...hull(0, 0, 3.6, 1, '#f9d56e', '#e8505b'), man([0, 0, -0.25], 0, move(m), 0, -1.5),
        ...hull(40, 1.5, 3.6, 1, '#e8505b'), man([40, 1.5, -0.25], 0, move(kinds.row(0.5 + stroke / 2)), 3, -1.5));
      return { ground, things };
    },
  });

  const sail = (x, y, c, lean, s = 1) => [
    line([x + 0.3 * s, y, 0.3], [x + 0.3 * s, y + lean, 6 * s], 0.14 * s, '#e8ecf4', -0.1),
    poly([[x + 0.3 * s, y + lean, 5.9 * s], [x - 2 * s, y + lean * 0.2, 1.4 * s], [x + 0.3 * s, y + lean * 0.2, 1.2 * s]], '#f4f4f4'),
    poly([[x + 0.35 * s, y + lean * 0.8, 4.9 * s], [x + 2 * s, y, 0.8 * s], [x + 0.35 * s, y, 1.1 * s]], c),
  ];

  venue('sailing', 'PODIUM BAY', {
    base: '#2b7fc9', spot: [0, 0], radius: 36, centre: [20, 0],
    detail: { from: [20, -6], to: [28, 4], heading: 0.35, dist: 15, h: 4 },
    end: { dist: 9, h: 3.6 },
    build(t) {
      const ground = [...ripples(-45, -40, 80, 40, 220, t, '#8fd0f4', 1.2)];
      const things = [];
      for (const [x, y, c] of [[14, -4, '#e8505b'], [26, 5, '#f9d56e'], [38, -5, '#e8505b'], [50, 3, '#f9d56e']]) {
        const bob = 0.12 * Math.sin(t * 3 + x);
        things.push(ball([x, y, 0.6 + bob], 0.8, c), post(x, y, 1, 2.4 + bob, 0.1, '#222a44'), ball([x, y, 2.5 + bob], 0.2, c));
      }
      [[-2, 6, 1], [6, -9, 2], [16, 9, 3], [30, -12, 4], [33, 13, 5], [-8, -7, 4]].forEach(([x, y, i]) => {
        const lean = 0.5 * Math.sin(t * 1.4 + i);
        things.push(...hull(x, y, 4.4, 1.5, HULLS[i % 6], '#222a44'), ...sail(x, y, HULLS[(i + 1) % 6], lean),
          man([x - 1, y, 0.1], 0, move(kinds.surf(0.5, lean)), i, -0.5));
      });
      for (let x = -40; x <= 80; x += 7) things.push(...box(x, 48, x + 5, 52, 0, 2 + noise(x, 1) * 6, '#51669c', '#6a80b8', '#44588a'));
      things.push(wall(-45, 46, 85, 46, 0, 0.8, '#e8cf8a'), ...hull(0, 0, 4.4, 1.5, '#f4f4f4', '#e8505b'),
        ...sail(0.6, 0.9, '#4ac6d4', 0.3), man([-0.8, -0.1, 0.15], 0, move(kinds.surf(0.4, Math.sin(t * 2))), 0, -1.5));
      return { ground, things };
    },
  });

  venue('surfing', 'PODIUM BEACH', {
    base: '#1d6f9c', sky: 'sunset', spot: [0, 0], radius: 34, centre: [12, 0],
    detail: { from: [17, -8], to: [19, 6], heading: 0.1, dist: 12, h: 2.2 },
    build(t) {
      const ground = [area(-40, -40, -4, 40, '#e8cf8a'), area(-6, -40, -4, 40, '#f4f0d8'), ...ripples(-3, -30, 60, 30, 130, t, '#7fc4dc', -2)];
      const things = [];
      for (const [x0, tall, wide] of [[20, 3.4, 26], [36, 2, 34]]) {
        for (let y = -wide; y < wide; y += 2) {
          const lift = tall * (0.75 + 0.25 * Math.sin(y * 0.3 + t * 2));
          things.push(poly([[x0 - 3, y, 0], [x0 - 3, y + 2, 0], [x0, y + 2, lift * 0.7], [x0, y, lift * 0.7]], '#2a9fc0', 0.4),
            poly([[x0, y, lift * 0.7], [x0, y + 2, lift * 0.7], [x0 - 0.8, y + 2, lift], [x0 - 0.8, y, lift]], '#53c4d4', 0.2),
            ball([x0 - 0.9, y + 1 + Math.sin(t * 5 + y), lift], 0.45 + 0.25 * noise(y, x0), '#f4f4f4', -0.2));
        }
      }
      for (let y = -26; y <= 26; y += 7.5) if (Math.abs(y) > 5) things.push(...palm(-9 - noise(y, 1) * 6, y, 0.9 + noise(y, 2) * 0.4));
      things.push(...stand(-22, -16, -22, 16, -1, 0, { rows: 3, high: 3 }), sign([-6, 7, 1.6], 'PODIUM BEACH', 0.5),
        line([-6, 7, 0], [-6, 7, 1.3], 0.15, '#8a5a30'));
      for (const [x, y, i] of [[12, -6, 2], [28, 8, 3]]) {
        things.push(...hull(x, y, 2.4, 0.7, HULLS[i]), man([x, y, 0.2], PI / 2, move(kinds.surf(0.6, Math.sin(t * 3 + i) * 1.5)), i, -1));
      }
      const board = make({});
      things.push(man([0, 0], 0, move(board)), line([0.1, 0.75, 0], [0.1, 0.75, 2.3], 0.5, '#f9d56e', -1.2),
        line([0.1, 0.75, 0.3], [0.1, 0.75, 2], 0.12, '#e8505b', -1.3));
      return { ground, things };
    },
  });

  // The cycling track: an oval banked towards the outside.
  function velodrome() {
    const ground = [], R = 12, half = 18, steps = 40;
    const at = (u, n) => {
      const bend = PI * R, total = 4 * half + 2 * bend;
      let s = u * total, x, y, a;
      if (s < 2 * half) { x = -half + s; y = -R; a = -PI / 2; } else if ((s -= 2 * half) < bend) {
        a = -PI / 2 + s / R; x = half + R * Math.cos(a); y = R * Math.sin(a);
      } else if ((s -= bend) < 2 * half) { x = half - s; y = R; a = PI / 2; } else {
        s -= 2 * half; a = PI / 2 + s / R; x = -half + R * Math.cos(a); y = R * Math.sin(a);
      }
      return [x + n * Math.cos(a), y + n * Math.sin(a), Math.max(0, n) * 0.32];
    };
    for (let i = 0; i < steps * 2; i++) {
      const a = i / (steps * 2), b = (i + 1) / (steps * 2);
      for (const [n0, n1, c] of [[-1.5, 0, '#2b8fd9'], [0, 2.6, '#c98a4c'], [2.6, 5.4, '#bd7f42'], [5.4, 7, '#a86c36']]) {
        ground.push(poly([at(a, n0), at(b, n0), at(b, n1), at(a, n1)], c));
      }
      for (const [n, c] of [[0.1, '#14142a'], [0.9, '#e8505b'], [4, '#2b62c9']]) {
        ground.push(poly([at(a, n), at(b, n), at(b, n + 0.16), at(a, n + 0.16)], c));
      }
    }
    return { ground, at };
  }
  const TRACK = velodrome();
  // A bicycle seen along its heading.
  function bike(x, y, z, heading, c) {
    const fx = Math.cos(heading), fy = Math.sin(heading), out = [];
    const p = (along, up) => [x + fx * along, y + fy * along, z + up];
    for (const mid of [-0.62, 0.62]) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * 2 * PI, b = ((i + 1) / 10) * 2 * PI;
        out.push(line(p(mid + 0.38 * Math.cos(a), 0.38 + 0.38 * Math.sin(a)), p(mid + 0.38 * Math.cos(b), 0.38 + 0.38 * Math.sin(b)), 0.07, '#14142a', -0.4));
      }
    }
    for (const [a, b] of [[[-0.62, 0.38], [-0.1, 0.4]], [[-0.1, 0.4], [-0.3, 0.9]], [[-0.3, 0.9], [0.42, 0.85]], [[-0.1, 0.4], [0.42, 0.85]],
      [[0.62, 0.38], [0.4, 1]], [[-0.62, 0.38], [-0.3, 0.9]]]) out.push(line(p(...a), p(...b), 0.08, c, -0.5));
    return out;
  }

  venue('cycling', 'PODIUM VELODROME', {
    base: '#241b38', sky: 'hall', spot: [-6, -13.3], spotZ: 0.4, radius: 36, centre: [0, 0],
    detail: { from: [8, -14], to: [20, -11], heading: 0.35, dist: 8, h: 3.2 },
    build(t) {
      const ground = [area(-34, -22, 34, 22, '#3a3262'), ...TRACK.ground, area(-16, -6, 16, 6, '#2f9e8a'),
        ...frame(-16, -6, 16, 6, 0.3, '#f4f4f4'), stripe(-4, -13.5, -4, -7, 0.3, '#f4f4f4')];
      const things = [...bowl(-36, -22, 36, 22, { low: 3, high: 8, rows: 4, deep: 7 }), sign([0, 0, 2.5], 'FINGER PODIUM', 0.9)];
      for (const [u, i] of [[0.3, 1], [0.34, 3], [0.62, 4], [0.85, 5]]) {
        const w = (u + t * 0.045) % 1, a = TRACK.at(w, 1.6), b = TRACK.at(w + 0.004, 1.6);
        const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
        things.push(...bike(a[0], a[1], a[2], heading, HULLS[i]), man([a[0], a[1], a[2] + 0.1], heading, move(kinds.cycle(t * 1.6 + i)), i, -0.45));
      }
      const y = -13.3;
      things.push(...bike(-6, y, 0.4, 0, '#e8505b'), man([-6, y, 0.5], 0, move(kinds.cycle(0.2)), 0, -0.6));
      return { ground, things };
    },
  });

  venue('skate', 'PODIUM SKATEPARK', {
    base: '#7a7a92', spot: [-7.3, 0], spotZ: 3.2, radius: 18, centre: [0, 0],
    detail: { from: [0, -2], to: [2, 2], z: 1.5, heading: PI / 2 - 0.55, dist: 13, h: 4.2 },
    end: { dist: 6, h: 5.4 },
    build(t) {
      const ground = [area(-20, -13, 20, 13, '#8a8aa4'), area(-4.5, -4, 4.5, 4, '#b07a3c')];
      const things = [], flat = 3, rise = 3.2;
      for (const s of [-1, 1]) {
        const at = (k) => [s * (flat + rise * Math.sin(k * PI / 2)), rise * (1 - Math.cos(k * PI / 2))];
        for (let i = 0; i < 8; i++) {
          const [x0, z0] = at(i / 8), [x1, z1] = at((i + 1) / 8);
          things.push(poly([[x0, -4, z0], [x0, 4, z0], [x1, 4, z1], [x1, -4, z1]], i % 2 ? '#c98a4c' : '#bd7f42', 4));
          for (const y of [-4, 4]) things.push(poly([[x0, y, 0], [x1, y, 0], [x1, y, z1], [x0, y, z0]], '#8a5a30', 3.5));
        }
        const lip = s * (flat + rise);
        things.push(...box(Math.min(lip, lip + s * 2.6), -4, Math.max(lip, lip + s * 2.6), 4, 0, rise, '#8a5a30', '#d8a060', '#74481f').map((p) => ({ ...p, bias: 1.5 })),
          line([lip, -4, rise], [lip, 4, rise], 0.18, '#e8ecf4', -0.3));
        for (const y of [-4, 4]) things.push(post(lip + s * 2.6, y, rise, rise + 1, 0.12, '#e8505b'));
      }
      things.push(sign([9, 0, 4.9], 'PODIUM SKATEPARK', 0.55));
      for (let y = -15; y <= 15; y += 6) things.push(...tree(17, y, 1.4), ...tree(-17, y, 1.4));
      things.push(...stand(-9, -10, 9, -10, 0, -1, { rows: 3, high: 3.4 }), ...stand(-9, 10, 9, 10, 0, 1, { rows: 3, high: 3.4, seed: 4 }));
      const k = Math.sin(t * 1.6), a = Math.abs(k);
      const rx = Math.sign(k) * (flat * Math.min(1, a * 2) + rise * Math.sin(Math.max(0, a * 2 - 1) * PI / 2.4));
      const rz = rise * (1 - Math.cos(Math.max(0, a * 2 - 1) * PI / 2.4));
      things.push(man([rx, 1.5, rz + 0.15], PI / 2, move(kinds.surf(0.6)), 3, -5),
        line([rx - 0.5, 1.5, rz + 0.1], [rx + 0.5, 1.5, rz + 0.1], 0.14, '#e8505b', -4.9),
        man([-7, 0, rise + 0.15], 0, move(kinds.surf(0.25)), 0, -2),
        line([-7.5, 0, rise + 0.08], [-6.4, 0, rise + 0.08], 0.14, '#f9d56e', -1.9));
      return { ground, things };
    },
  });

  // ---------- The athletics events: pieces on the infield of the stadium ----------

  const FIELD_Y = -14;
  // detail: the middle shot, from inside the field, with the stands and the adverts behind.
  const field = (spot, detail, build) => ({ spot, detail, build, chase: { x: spot[0], y: spot[1], heading: 0, dist: 5.5, h: 2.7, focal: 160, aim: 0.84 } });
  const across = (from, to, heading, dist, h) => ({ from: [from, FIELD_Y], to: [to, FIELD_Y], heading: -PI / 2 + heading, dist, h });
  const uprights = (x, tall, bar) => [
    post(x, FIELD_Y - 2.4, 0, tall, 0.14, '#e8ecf4'), post(x, FIELD_Y + 2.4, 0, tall, 0.14, '#e8ecf4'),
    ...Array.from({ length: 6 }, (_, k) => line([x, FIELD_Y - 2.4 + k * 0.8, bar], [x, FIELD_Y - 1.6 + k * 0.8, bar], 0.1, k % 2 ? '#e8505b' : '#f4f4f4', -0.1)),
  ];
  function sector(x, spread, reach, marks) {
    const out = [];
    for (const s of [-1, 1]) out.push(stripe(x, FIELD_Y, x + reach, FIELD_Y + s * reach * spread, 0.16, '#f4f4f4'));
    for (const m of marks) out.push(stripe(x + m, FIELD_Y - m * spread, x + m, FIELD_Y + m * spread, 0.1, '#cfe6c0'));
    return out;
  }
  const markers = (x, spread, marks) => marks.map((m) => sign([x + m, FIELD_Y - m * spread - 1, 0.6], String(m), 0.5, '#10101c', '#f4f4f4'));

  const FIELDS = {
    highJump: field([0, FIELD_Y], across(7, 10, 0.45, 12, 3.4), () => ({
      ground: [disc(7, FIELD_Y, 9, '#cf5a3c')],
      things: [...box(10, FIELD_Y - 2.4, 13.5, FIELD_Y + 2.4, 0, 0.8, '#2b62c9', '#4a82e0', '#1d4a9a'), ...uprights(9.4, 2.6, 1.9),
        sign([9.4, FIELD_Y + 3.6, 1.4], '1.90', 0.45), man([0, FIELD_Y], 0, move(make({})))],
    })),
    poleVault: field([-6, FIELD_Y], across(9, 14, 0.5, 15, 4.6), () => {
      const m = make({});
      m.arms = [{ elbow: [-3, 37, 9], hand: [4, 39, 14] }, { elbow: [15, 35, -2], hand: [10, 33, 5] }];
      m.props.push({ type: 'stick', from: [13, 28, -12], to: [-8, 66, 60], width: 1.6, color: '#f4f4f4' });
      return {
        ground: [area(-12, FIELD_Y - 0.8, 14, FIELD_Y + 0.8, '#cf5a3c'), stripe(-12, FIELD_Y - 0.8, 14, FIELD_Y - 0.8, 0.1, '#f4f4f4'),
          stripe(-12, FIELD_Y + 0.8, 14, FIELD_Y + 0.8, 0.1, '#f4f4f4'), area(13, FIELD_Y - 0.3, 14.2, FIELD_Y + 0.3, '#667')],
        things: [...box(14.6, FIELD_Y - 2.6, 19.5, FIELD_Y + 2.6, 0, 1.2, '#2b62c9', '#4a82e0', '#1d4a9a'), ...uprights(14.4, 5.4, 4.5),
          sign([14.4, FIELD_Y + 3.8, 3], '4.50', 0.5), man([-6, FIELD_Y], 0, move(m))],
      };
    }),
    javelin: field([-22, FIELD_Y], across(-14, -4, -0.5, 14, 3.6), () => ({
      ground: [area(-30, FIELD_Y - 1.6, -10, FIELD_Y + 1.6, '#cf5a3c'), stripe(-30, FIELD_Y - 1.6, -10, FIELD_Y - 1.6, 0.12, '#f4f4f4'),
        stripe(-30, FIELD_Y + 1.6, -10, FIELD_Y + 1.6, 0.12, '#f4f4f4'), stripe(-10, FIELD_Y - 1.7, -10, FIELD_Y + 1.7, 0.35, '#f4f4f4'),
        ...sector(-10, 0.27, 48, [10, 20, 30, 40])],
      things: [...markers(-10, 0.27, [10, 20, 30, 40]), line([21, FIELD_Y + 2, 0], [23, FIELD_Y + 2.6, 1.8], 0.1, '#e8ecf4'),
        man([-22, FIELD_Y], 0, move(kinds.javelin(0.1, 0.3, 0, 22)))],
    })),
    shotPut: field([-4, FIELD_Y], across(-3, 2, 0.35, 9, 2.8), () => ({
      ground: [...sector(-4, 0.34, 28, [8, 12, 16, 20]), disc(-4, FIELD_Y, 1.5, '#f4f4f4'), disc(-4, FIELD_Y, 1.3, '#a9a9bd'),
        area(-2.8, FIELD_Y - 0.7, -2.6, FIELD_Y + 0.7, '#f4f4f4')],
      things: [...markers(-4, 0.34, [8, 12, 16, 20]), ball([9, FIELD_Y + 1, 0.14], 0.14, '#8890a0'),
        man([-4, FIELD_Y], 0, { speed: 0, cycle: 0, air: false, hold: true })],
    })),
  };

  // The middle shots of the track events that are not the run along the boards.
  const TRACK_DETAILS = {
    // In front of the starting line.
    sprint100: { from: [-40.4, -38.6], to: [-40.4, -35], heading: PI - 0.35, dist: 8, h: 1.9 },
    // Past the sand.
    longJump: { from: [1, -36.2], to: [8, -36.2], heading: -PI / 2 + 0.7, dist: 11, h: 5.4 },
  };

  // Places of the events held on the stadium of render.js.
  const STADIUM = ['sprint100', 'hurdles400', 'longJump', 'highJump', 'poleVault', 'javelin', 'shotPut'];
  const inStadium = (id) => STADIUM.includes(id);
  const place = (id) => (inStadium(id) ? 'PODIUM STADIUM' : VENUES[id].place);

  // ---------- The drone ----------

  // The camera `t` seconds into the intro of a venue.
  function pose(id, t, portrait) {
    const v = VENUES[id];
    const shot = Flyover.shotAt(t);
    const k = shot.at / shot.time;
    const [cx, cy] = v.centre, R = v.radius;
    const far = portrait ? 1.35 : 1;
    const hall = v.sky === 'hall' ? 0.85 : 1;
    if (shot.id === 'aerial') {
      const turn = portrait ? lerp(-0.25, 0.2, k) : lerp(0.35, 1.05, k);
      return {
        x: cx, y: cy, z: 0, heading: v.face + turn, dist: R * far * hall * lerp(1.75, 1.4, k),
        h: R * far * hall * lerp(0.95, 0.7, k), focal: 172, aim: portrait ? 0.56 : 0.62,
      };
    }
    if (shot.id === 'boards') {
      const d = v.detail;
      return {
        x: lerp(d.from[0], d.to[0], k), y: lerp(d.from[1], d.to[1], k), z: d.z || 0,
        heading: v.face + d.heading + lerp(-0.08, 0.08, k), dist: d.dist * (portrait ? 1.2 : 1),
        // Upright screens look down more, to fill their height with the venue.
        h: lerp(d.h * 1.15, d.h, k) + (portrait ? (d.h - (d.z || 0)) * 0.55 : 0), focal: portrait ? 175 : 165,
        aim: portrait ? 0.55 : d.z ? 0.55 : 0.68,
      };
    }
    const e = smooth(k);
    const end = ending(id, portrait);
    const start = {
      x: lerp(end.x, cx, 0.4), y: lerp(end.y, cy, 0.4), z: end.z, heading: end.heading - 1.1,
      dist: Math.max(end.dist * 2.6, R * 0.8), h: end.h + Math.max(5, R * 0.35), focal: 170, aim: 0.62,
    };
    const out = {};
    for (const key of Object.keys(end)) out[key] = lerp(start[key], end[key], e);
    return out;
  }
  // Where the last shot stops: behind the athlete.
  function ending(id, portrait) {
    const v = VENUES[id], z = v.spotZ || 0;
    const e = v.end || { dist: 5, h: z + 2.6 };
    return {
      x: v.spot[0], y: v.spot[1], z, heading: v.face, dist: e.dist * (portrait ? 1.05 : 1),
      h: e.h + (portrait ? 1.5 : 0), focal: 160, aim: portrait ? 0.68 : e.aim || 0.8,
    };
  }

  // ---------- Painting ----------

  // Paints pieces through a lens: {to(point) -> {d, r, h}, screen(v) -> {x, y, s},
  // ctx, rect, text, W, H}. `man(piece, spot)` draws an athlete.
  function painter(lens) {
    const { to, screen, ctx, rect, W, H } = lens;

    function fill(points, color) {
      const view = points.map(to), out = [];
      for (let i = 0; i < view.length; i++) {
        const a = view[i], b = view[(i + 1) % view.length];
        if (a.d >= NEAR) out.push(a);
        if ((a.d >= NEAR) !== (b.d >= NEAR)) {
          const k = (NEAR - a.d) / (b.d - a.d);
          out.push({ d: NEAR, r: lerp(a.r, b.r, k), h: lerp(a.h, b.h, k) });
        }
      }
      if (out.length < 3) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      out.forEach((v, i) => {
        const p = screen(v);
        if (i) ctx.lineTo(Math.round(p.x), Math.round(p.y));
        else ctx.moveTo(Math.round(p.x), Math.round(p.y));
      });
      ctx.closePath();
      ctx.fill();
    }

    function stroke(a, b, w, color) {
      let p = to(a), q = to(b);
      if (p.d < NEAR && q.d < NEAR) return;
      const cut = (from, other) => {
        const k = (NEAR - from.d) / (other.d - from.d);
        return { d: NEAR, r: lerp(from.r, other.r, k), h: lerp(from.h, other.h, k) };
      };
      if (p.d < NEAR) p = cut(p, q);
      if (q.d < NEAR) q = cut(q, p);
      const m = screen(p), n = screen(q);
      const wide = Math.max(1, w * (m.s + n.s) / 2);
      const dx = n.x - m.x, dy = n.y - m.y, len = Math.hypot(dx, dy);
      if (len < 0.5) { rect(m.x - wide / 2, m.y - wide / 2, wide, wide, color); return; }
      // A thick line as a quad, squared off at both ends.
      const ux = (dx / len) * (wide / 2), uy = (dy / len) * (wide / 2);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(m.x - ux - uy, m.y - uy + ux);
      ctx.lineTo(n.x + ux - uy, n.y + uy + ux);
      ctx.lineTo(n.x + ux + uy, n.y + uy - ux);
      ctx.lineTo(m.x - ux + uy, m.y - uy - ux);
      ctx.closePath();
      ctx.fill();
    }

    const mean = (points) => points.reduce((sum, p) => sum + to(p).d, 0) / points.length;
    function depth(item) {
      if (item.t === 'poly') return mean(item.p);
      if (item.t === 'line') return mean([item.a, item.b]);
      if (item.t === 'stand') return mean(item.slope);
      if (item.t === 'ring') return mean([[0, 0, 1]]);
      return to(item.at.length > 2 ? item.at : [...item.at, 0]).d;
    }

    function paint(item) {
      if (item.t === 'poly') fill(item.p, item.c);
      else if (item.t === 'line') stroke(item.a, item.b, item.w, item.c);
      else if (item.t === 'ball') {
        const v = to(item.at);
        if (v.d < NEAR) return;
        const p = screen(v), r = Math.max(0.6, item.r * p.s);
        if (p.x < -r || p.x > W + r || p.y < -r || p.y > H + r) return;
        for (let y = Math.round(p.y - r); y < Math.round(p.y + r); y++) {
          const half = Math.sqrt(Math.max(0, r * r - (y + 0.5 - p.y) ** 2));
          rect(p.x - half, y, half * 2, 1, item.c);
        }
      } else if (item.t === 'sign') {
        const v = to(item.at);
        if (v.d < NEAR) return;
        const p = screen(v), size = Math.min(4, Math.floor((item.size * p.s) / 5));
        const long = lens.long(item.words);
        if (size < 1) return; // too far to read
        const wide = long * 4 * size - size;
        rect(p.x - wide / 2 - size - 1, p.y - 3.5 * size, wide + 2 * size + 2, 7 * size, item.back);
        lens.text(item.words, p.x, p.y - 2.5 * size, item.c, size, 'center');
      } else if (item.t === 'stand') {
        // Seen from behind, the front wall is hidden by the seats.
        const [a] = item.front;
        const behind = (lens.eye.x - a[0]) * item.out[0] + (lens.eye.y - a[1]) * item.out[1] > 0;
        if (behind) fill(item.front, item.paint);
        fill(item.slope, item.seats);
        if (!behind) fill(item.front, item.paint);
        for (const f of item.fans) {
          const v = to(f.at);
          if (v.d < NEAR + 1) continue;
          const p = screen(v), size = Math.max(1, 0.45 * p.s);
          rect(p.x - size / 2, p.y - size, size, size, f.c);
        }
      } else if (item.t === 'ring') {
        const { x, y } = lens.eye;
        const seen = [y < -3.6, y > 3.6, x < -3.6, x > 3.6];
        item.walls.forEach((w, i) => { if (seen[i]) fill(w.p, w.c); });
        for (const top of item.top) fill(top.p, top.c);
      } else if (item.t === 'man') {
        const v = to(item.at.length > 2 ? item.at : [...item.at, 0]);
        if (v.d < NEAR + 0.6) return;
        lens.man(item, screen(v));
      }
    }

    // Faces of boxes turned away from the camera are not painted.
    const facing = (item) => !item.n || (lens.eye.x - item.p[0][0]) * item.n[0] +
      (lens.eye.y - item.p[0][1]) * item.n[1] + (lens.eye.z - item.p[0][2]) * item.n[2] > 0;

    return { fill, paint, depth, facing };
  }

  // The set of one event on a renderer. `athlete(who)` gives the look of each athlete.
  function create({ view, avatar, athlete }) {
    const { ctx, rect, text } = view;

    function sky(v, horizon, heading) {
      const { w: W, h: H } = view.layout;
      if (v.sky === 'hall') {
        rect(0, 0, W, H, '#1a1430');
        const slide = (x) => (((x - heading * 120) % (W + 40)) + W + 40) % (W + 40) - 20;
        for (let i = 0; i < 90; i++) {
          rect(slide(noise(i, 1) * W * 3), noise(i, 2) * Math.max(10, horizon), 2, 2, i % 9 ? '#56407a' : '#fff6b0');
        }
        // The roof: girders with their lamps, closer together towards the horizon.
        for (let row = 0, y = horizon - 34; y > 6; row++, y -= 24 + row * 12) {
          rect(0, y, W, 2, '#2e2450');
          for (let i = 0; i < 6; i++) {
            const x = slide(i * ((W + 40) / 6) + row * 23);
            rect(x - 1, y + 2, 12, 3, '#40346a'); rect(x + 1, y + 5, 8, 2, '#fff6b0');
            for (let k = 0; k < 14; k += 2) rect(x + 16 + k, y - k, 2, 2, '#2e2450');
          }
        }
      } else {
        const colors = v.sky === 'sunset' ? ['#5a3f86', '#b0558a', '#e8707a', '#f39c4a', '#f9d56e'] : ['#3b6fd4', '#3b6fd4', '#6fa8ee', '#6fa8ee', '#6fa8ee'];
        const top = Math.max(0, horizon);
        colors.forEach((c, i) => rect(0, (top * i) / colors.length, W, top / colors.length + 1, c));
        const placeAt = (angle) => {
          let a = (heading - angle) % (2 * PI);
          if (a > PI) a -= 2 * PI;
          if (a < -PI) a += 2 * PI;
          return W / 2 + a * 165;
        };
        if (v.sky === 'sunset') {
          const x = placeAt(0.15);
          for (let dy = -14; dy < 0; dy++) {
            const half = Math.sqrt(196 - dy * dy);
            rect(x - half, horizon + dy, half * 2, 1, '#fff0b0');
          }
        } else {
          for (let i = 0; i < 22; i++) {
            const tall = 5 + ((i * 37) % 11);
            rect(placeAt((i / 22) * 2 * PI), horizon - tall, 22, tall, i % 2 ? '#51669c' : '#44588a');
          }
        }
        for (let i = 0; i < 8; i++) {
          const x = placeAt((i / 8) * 2 * PI + 0.3), y = 7 + ((i * 7) % 17) + view.layout.top;
          rect(x, y, 30, 4, '#fff'); rect(x + 6, y - 3, 16, 3, '#fff');
        }
      }
      if (horizon < H) rect(0, Math.max(0, horizon), W, H - Math.max(0, horizon), v.base);
    }

    // `at` is the seconds into the intro (or into the loop of the set).
    function draw(id, at) {
      const v = VENUES[id];
      const { w: W, h: H, portrait } = view.layout;
      const cam = pose(id, at, portrait);
      const horizon = Math.round(cam.aim * H - ((cam.h - cam.z) * cam.focal) / cam.dist);
      const fx = Math.cos(cam.heading), fy = Math.sin(cam.heading);
      const eye = { x: cam.x - fx * cam.dist, y: cam.y - fy * cam.dist, z: cam.h };
      const lens = {
        ctx, rect, text, W, H, eye,
        long: (words) => I18n.t(words).length,
        to: ([x, y, z = 0]) => {
          const dx = x - eye.x, dy = y - eye.y;
          return { d: dx * fx + dy * fy, r: dx * fy - dy * fx, h: z };
        },
        screen: (p) => ({ x: W / 2 + (p.r * cam.focal) / p.d, y: horizon + ((eye.z - p.h) * cam.focal) / p.d, s: cam.focal / p.d }),
        man(item, spot) {
          avatar.draw(ctx, spot.x, spot.y, spot.s / 40, athlete(item.who), item.pose, cam.heading - item.face);
        },
      };
      const paint = painter(lens);
      sky(v, horizon, cam.heading);
      const set = v.build(at);
      for (const item of set.ground) paint.paint(item);
      const things = set.things.filter(paint.facing)
        .map((item) => ({ item, d: paint.depth(item) + (item.bias || 0) }))
        .filter((e) => e.d > -2)
        .sort((a, b) => b.d - a.d);
      for (const { item } of things) paint.paint(item);
    }

    return { draw };
  }

  const api = { VENUES, FIELDS, TRACK_DETAILS, STADIUM, inStadium, place, pose, ending, painter, create };
  if (node) module.exports = api;
  else root.Venues = api;
})(this);
