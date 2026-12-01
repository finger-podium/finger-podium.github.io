// The picture of every event card: an action shot with a place of its own. Scenes are
// drawn on a stage of 92 x 82 that goes on beyond its edges, so that they fill cards of
// any shape. No DOM access.
(function (root) {
  'use strict';

  const P = typeof require === 'function' ? require('./card-paint.js') : root.CardPaint;
  const { mix, box, poly, oval, capsule, any, INK } = P;

  const FRAME = [3, 2, 89, 80]; // the part of the stage every card shows whole
  const KIT = { skin: '#e8a672', hair: '#33190f', top: '#74c4f4', bottom: '#1c2a66', shoe: '#ffd23f', band: '#ffffff', sleeve: true };
  const kit = (more) => ({ ...KIT, ...more });
  const bare = (more) => kit({ shoe: null, band: null, sleeve: false, ...more }); // water sports
  // The same numbers for any size, spread over the stage and beyond its sides.
  const scatter = (n, y0, tall, paint) => {
    for (let i = 0; i < n * 3; i++) paint(((i * 37) % 276) - 92, y0 + ((i * i * 7 + i * 3) % tall), i);
  };
  const every = (from, to, step, paint) => { for (let x = from, i = 0; x < to; x += step, i++) paint(x, i); };

  // ---------- Places ----------
  // Open air: sky, sun, skyline or hills, and the ground from `at` down.
  function outdoors(p, { air, at = 52, ground, speck, sun, city, hills, lines = [] }) {
    const l = p.base;
    p.sky(l, air, -1e4, at);
    if (sun) p.solid(l, oval(sun[0], sun[1], sun[2]), sun[3], { edge: false });
    if (city) {
      every(-96, 190, 6, (x, i) => p.rect(l, x, at - 12 - ((i * 7) % 9), 6, 12 + ((i * 7) % 9), city));
      scatter(46, at - 15, 13, (x, y, i) => p.dot(l, x, y, i % 2 ? '#ffd070' : '#ff7aa0'));
    }
    if (hills) {
      every(-100, 200, 34, (x, i) => p.solid(l, oval(x, at + 5, 27, 15 + (i % 3) * 4), hills[i % hills.length], { shade: false, edge: false }));
    }
    p.rect(l, -200, at, 480, 300, ground);
    for (const [y, h, c] of lines) p.rect(l, -200, y, 480, h, c);
    if (speck) scatter(70, at + 1, 40, (x, y) => p.dot(l, x, y, speck));
  }

  // Indoors: dark stands with a crowd, spotlights and a floor.
  function arena(p, { air = [[0, '#150c33'], [30, '#3a1f6a'], [62, '#7a3a8a']], at = 64, floor, boards, lamps = [10, 74] }) {
    const l = p.base;
    p.sky(l, air, -1e4, at);
    scatter(150, at - 24, 22, (x, y, i) => {
      p.rect(l, x, y, 2, 2, ['#ffb070', '#74c4f4', '#ff7aa0', '#ffe066'][i % 4]);
      p.rect(l, x - 1, y + 2, 4, 2, '#241250');
    });
    for (const x of lamps) {
      p.fill(l, poly([[x, -40], [x + 5, -40], [x + 24, at - 2], [x - 14, at - 2]]),
        (c, px, py) => ((px + py) % 2 && c ? mix(c, '#b8a0ff', 0.2) : c));
      p.rect(l, x - 1, 0, 7, 3, '#fff6c0');
    }
    if (boards) {
      p.rect(l, -200, at - 6, 480, 6, '#1c2a55');
      every(-96, 190, 26, (x, i) => p.rect(l, x, at - 4, 16, 2, i % 2 ? '#ffd23f' : '#4ac6d4'));
    }
    p.rect(l, -200, at, 480, 300, floor);
  }

  // Water from `at` down, with glints.
  function water(p, at, stops = [[at, '#2fb8c8'], [82, '#1466a8']], glint = '#8ae4f4') {
    p.sky(p.base, stops, at);
    scatter(34, at + 3, 82 - at, (x, y, i) => p.rect(p.base, x, y, 3 + (i % 4), 1, glint));
  }
  const cloud = (p, x, y, c = '#ffffff') => p.solid(p.base, any(oval(x, y, 8, 3), oval(x + 6, y - 2, 5, 3)), c, { edge: false });
  const streaks = (p, list, c = '#fff6e0') => list.forEach(([x, y, w]) => p.rect(p.base, x, y, w, 1, c));
  // Drops or bits flung up around (x, y).
  function spray(p, l, x, y, c, wide = 1) {
    for (const [dx, h] of [[-13, 7], [-8, 13], [-2, 9], [5, 15], [11, 8]]) {
      p.solid(l, poly([[x + dx * wide - 3, y], [x + dx * wide + (dx > 0 ? 3 : -3), y - h * wide], [x + dx * wide + 3, y]]), c, { edge: false });
    }
    for (const [dx, dy] of [[-18, -12], [17, -14], [-11, -19], [9, -21], [21, -6]]) p.dot(l, x + dx * wide, y + dy * wide, c, 2);
  }

  // ---------- Things ----------
  function ball(p, l, x, y, r, color = '#f58a2e', seam = '#5a2408') {
    p.solid(l, oval(x, y, r), color);
    p.fill(l, (px, py) => oval(x, y, r - 0.6)(px, py) && (Math.abs(px - x) < 0.6 || Math.abs(py - y) < 0.6 ||
      Math.abs(Math.hypot(px - x - r * 1.15, py - y) - r * 0.8) < 0.55 ||
      Math.abs(Math.hypot(px - x + r * 1.15, py - y) - r * 0.8) < 0.55), seam);
  }
  function wheel(p, l, x, y, r) {
    p.solid(l, (px, py) => oval(x, y, r)(px, py) && !oval(x, y, r - 2.6)(px, py), '#26263c');
    p.fill(l, (px, py) => oval(x, y, r - 2.4)(px, py) && !oval(x, y, r - 3.5)(px, py), '#e8eef6');
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 6;
      p.line(l, [x - Math.cos(a) * (r - 3), y - Math.sin(a) * (r - 3)], [x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3)], 0.4, '#b8c0d8');
    }
    p.solid(l, oval(x, y, 2), '#ffd23f');
  }
  // A glove as big as `r`.
  const glove = (p, l, x, y, r, c) => {
    p.solid(l, any(oval(x, y, r, r * 0.92), oval(x - r * 0.2, y + r * 0.7, r * 0.55)), c);
    p.dot(l, x - r * 0.4, y - r * 0.5, '#ffffff', 2);
  };

  // An athlete, and what goes with him, outlined over the scene.
  const hero = (p, j, look, { under, over, s = 1 } = {}) => {
    const l = p.layer();
    if (under) under(l);
    p.athlete(l, j, look, s);
    if (over) over(l);
    p.stamp(l);
  };

  // ---------- The events ----------
  const SCENES = {
    sprint100(p) {
      outdoors(p, { air: [[0, '#4a2f8f'], [18, '#c4487a'], [34, '#ff8a4a'], [48, '#ffd070']], sun: [16, 40, 11, '#fff0a8'], city: '#4b2a6e', ground: '#d9503c', speck: '#b83a30', lines: [[52, 1, '#ffe9d8'], [59, 1, '#ffe9d8'], [70, 2, '#ffe9d8']] });
      streaks(p, [[2, 25, 20], [6, 33, 14], [0, 47, 18], [12, 58, 16], [4, 66, 24]]);
      hero(p, { face: 1, head: [60, 20], neck: [54, 28], hip: [41, 44], up: [0.35, -0.94],
        far: { knee: [26, 50], foot: [13, 44], elbow: [64, 38], hand: [73, 29] },
        near: { knee: [57, 53], foot: [52, 69], elbow: [40, 28], hand: [31, 39] } }, KIT);
    },
    hurdles400(p) {
      outdoors(p, { air: [[0, '#1e5ad0'], [24, '#4a9cf0'], [46, '#b8e8ff']], ground: '#d9503c', speck: '#b83a30', city: '#35508a', lines: [[52, 1, '#ffe9d8'], [62, 1, '#ffe9d8'], [74, 2, '#ffe9d8']] });
      cloud(p, 14, 15); cloud(p, 72, 9);
      streaks(p, [[1, 24, 16], [6, 34, 12], [0, 44, 14]]);
      hero(p, { face: 1, head: [52, 17], neck: [46, 23], hip: [36, 36], up: [0.4, -0.92],
        far: { knee: [24, 44], foot: [14, 36], elbow: [36, 22], hand: [29, 30] },
        near: { knee: [55, 35], foot: [72, 33], toe: [76, 29], elbow: [60, 29], hand: [69, 23] } },
      kit({ top: '#ffd23f', bottom: '#1c2a66', shoe: '#ff4f6a' }), { s: 0.95 });
      const l = p.layer(); // the hurdle in front of him
      for (const x of [47, 74]) p.solid(l, any(box(x, 46, 3, 28), box(x, 72, 9, 3)), '#e8eef6');
      p.solid(l, box(45, 44, 34, 6), '#ffffff');
      for (const x of [49, 59, 69]) p.rect(l, x, 44, 5, 6, '#2a3560');
      p.stamp(l);
    },
    longJump(p) {
      outdoors(p, { air: [[0, '#0a86d8'], [26, '#58c8f4'], [48, '#d4f6ff']], at: 54, hills: ['#2f9a6a', '#47b476'], ground: '#d9503c', lines: [[54, 1, '#ffe9d8']] });
      cloud(p, 66, 12); cloud(p, 10, 26);
      p.rect(p.base, 30, 60, 200, 22, '#f0d08a');
      p.rect(p.base, 25, 60, 5, 22, '#ffffff');
      scatter(60, 62, 20, (x, y, i) => { if (x > 31) p.dot(p.base, x, y, i % 2 ? '#c89a54' : '#fff0c0'); });
      hero(p, { face: 1, head: [43, 15], neck: [39, 23], hip: [40, 40],
        far: { knee: [55, 39], foot: [67, 49], elbow: [27, 15], hand: [25, 5] },
        near: { knee: [59, 45], foot: [73, 55], toe: [78, 52], elbow: [54, 22], hand: [64, 14] } },
      kit({ top: '#8a4fe0', bottom: '#2a1c5a', shoe: '#5be37d' }));
      for (const [x, y] of [[66, 66], [71, 62], [77, 65], [82, 59], [86, 68], [74, 70], [80, 73], [63, 72]]) p.dot(p.base, x, y, '#fff6d0', 2);
      streaks(p, [[6, 36, 16], [2, 44, 22], [10, 52, 14]]);
    },
    highJump(p) {
      outdoors(p, { air: [[0, '#3a2a9a'], [22, '#7a5ad8'], [44, '#f0a0c0'], [60, '#ffd8a0']], at: 62, city: '#4b2a6e', ground: '#d9503c' });
      const back = p.layer();
      p.solid(back, box(34, 60, 54, 17), '#2b72d8');
      p.rect(back, 34, 60, 54, 3, '#74c4f4');
      for (const x of [12, 83]) p.solid(back, box(x, 24, 3, 54), '#e8eef6');
      p.stamp(back);
      hero(p, { face: -1, up: [-0.95, 0.3], head: [22, 28], neck: [30, 25], hip: [50, 18],
        far: { knee: [67, 20], foot: [72, 36], elbow: [36, 35], hand: [46, 40] },
        near: { knee: [64, 12], foot: [75, 24], elbow: [22, 40], hand: [14, 49] } },
      kit({ top: '#5be37d', bottom: '#145a3a', shoe: '#ffffff', band: null }));
      const l = p.layer(); // the bar, just cleared
      p.solid(l, box(12, 43, 74, 3), '#ffd23f');
      for (const x of [20, 36, 52, 68]) p.rect(l, x, 43, 6, 3, '#e8404b');
      p.stamp(l);
    },
    poleVault(p) {
      outdoors(p, { air: [[0, '#06407a'], [28, '#1488c8'], [56, '#80e0e8']], at: 66, hills: ['#1f7a5a', '#2f9a6a'], ground: '#d9503c', lines: [[66, 1, '#ffe9d8']] });
      cloud(p, 14, 20); cloud(p, 74, 48);
      const back = p.layer();
      p.solid(back, box(52, 66, 50, 14), '#7040d8');
      p.rect(back, 52, 66, 50, 3, '#a880f4');
      p.solid(back, box(76, 22, 3, 56), '#e8eef6');
      for (let i = 0, from = [58, 76]; i < 4; i++) {
        const to = [[44, 62], [36, 46], [38, 32], [45, 22]][i];
        p.solid(back, capsule(from, to, 1.4), '#ffd23f', { edge: false });
        from = to;
      }
      p.stamp(back);
      hero(p, { face: 1, up: [-0.8, 0.6], head: [33, 31], neck: [41, 25], hip: [54, 13],
        far: { knee: [70, 11], foot: [83, 17], elbow: [43, 33], hand: [41, 40] },
        near: { knee: [68, 7], foot: [82, 7], elbow: [50, 29], hand: [46, 23] } },
      kit({ top: '#ff7a3d', bottom: '#22233f', shoe: '#ffffff' }), { s: 0.9 });
      const l = p.layer(); p.solid(l, box(56, 30, 36, 2.5), '#ffffff'); p.stamp(l);
    },
    javelin(p) {
      outdoors(p, { air: [[0, '#d8406a'], [20, '#ff8a4a'], [38, '#ffd070'], [52, '#fff0b8']], at: 55, sun: [72, 40, 10, '#fff6c8'], hills: ['#2a6a4a', '#1f5a44'], ground: '#3fae4a', speck: '#2a8a3a', lines: [[64, 1, '#e8ffd8']] });
      hero(p, { face: 1, head: [47, 28], neck: [43, 36], hip: [40, 51], up: [0.15, -0.99],
        far: { knee: [26, 60], foot: [13, 72], elbow: [57, 33], hand: [68, 27] },
        near: { knee: [57, 60], foot: [60, 74], elbow: [28, 31], hand: [20, 23] } },
      kit({ top: '#e8404b', bottom: '#f4f4f8', shoe: '#ffffff' }), { over: (l) => {
        p.solid(l, capsule([5, 29], [86, 7], 1.2), '#ffffff');
        p.solid(l, poly([[82, 5], [91, 5.5], [84, 11]]), '#ffd23f');
        p.solid(l, capsule([16, 26], [27, 23], 2), '#2b72d8', { edge: false });
        p.solid(l, oval(20, 24, 2.6), '#e8a672');
      } });
    },
    shotPut(p) {
      outdoors(p, { air: [[0, '#123a9a'], [26, '#2f7ae0'], [50, '#9adcff']], at: 54, city: '#2a4a86', ground: '#3fae4a', speck: '#2a8a3a' });
      cloud(p, 14, 14); cloud(p, 78, 38);
      p.solid(p.base, oval(34, 73, 30, 8), '#d8d8e4', { edge: false });
      p.solid(p.base, oval(34, 72, 26, 6), '#a8a8bc', { edge: false });
      hero(p, { face: 1, head: [38, 29], neck: [36, 37], hip: [33, 52], up: [0.1, -0.99],
        far: { knee: [19, 60], foot: [13, 72], elbow: [22, 33], hand: [12, 27] },
        near: { knee: [48, 61], foot: [49, 73], elbow: [53, 33], hand: [60, 20] } },
      kit({ top: '#1f9d55', bottom: '#14233f', shoe: '#ffffff' }), { s: 1.08 });
      const l = p.layer();
      p.solid(l, oval(72, 12, 6.2), '#b8c4dc');
      p.dot(l, 69, 9, '#ffffff', 2);
      p.stamp(l);
      for (const [a, b, n] of [[55, 28, 8], [66, 25, 11], [78, 24, 7]]) p.line(p.base, [a, b], [a + n * 0.5, b - n * 0.7], 0.6, '#ffffff');
    },
    weightlifting(p) {
      arena(p, { at: 66, floor: '#4a2a22', lamps: [8, 77] });
      p.solid(p.base, box(8, 70, 76, 14), '#c8884a', { edge: false });
      for (const y of [73, 77]) p.rect(p.base, 8, y, 76, 1, '#9a6034');
      hero(p, { front: true, face: 1, head: [46, 33], neck: [46, 39], hip: [46, 55],
        far: { knee: [33, 61], foot: [29, 72], toe: [24, 73], elbow: [30, 33], hand: [26, 17], from: [40, 42] },
        near: { knee: [59, 61], foot: [63, 72], toe: [68, 73], elbow: [62, 33], hand: [66, 17], from: [52, 42] } },
      kit({ top: '#e8404b', bottom: '#8a1f3a', shoe: '#ffd23f', band: '#ffffff', sleeve: false }), { s: 1.08, over: (l) => {
        p.solid(l, box(6, 15, 80, 3), '#d8e0f0');
        for (const side of [-1, 1]) {
          [[28, 24, '#e8404b'], [33, 20, '#2b72d8'], [37.5, 12, '#ffd23f']].forEach(([at, h, c]) => {
            p.solid(l, box(46 + side * at - 2.5, 16.5 - h / 2, 5, h), c);
          });
        }
        for (const x of [26, 66]) p.solid(l, oval(x, 17, 2.8), '#e8a672');
      } });
    },
    archery(p) {
      outdoors(p, { air: [[0, '#12306a'], [24, '#2a7aa8'], [46, '#a8e0b8'], [54, '#fff0b0']], at: 56, hills: ['#1a5a4a', '#237058'], ground: '#4ab84a', speck: '#2a8a3a' });
      const back = p.layer();
      for (const x of [68, 85]) p.solid(back, capsule([76.5, 38], [x, 73], 1.3), '#8a5a2a');
      ['#f4f4f4', '#2a2a3a', '#2b9ad6', '#e8404b', '#ffd23f'].forEach((c, i) => p.solid(back, oval(77, 39, 14 - i * 2.8, 17 - i * 3.4), c, { edge: false }));
      p.stamp(back);
      hero(p, { face: 1, head: [30, 28], neck: [27, 36], hip: [24, 53],
        far: { knee: [15, 63], foot: [11, 74], elbow: [40, 36], hand: [52, 35] },
        near: { knee: [35, 63], foot: [37, 74], elbow: [11, 35], hand: [27, 35] } },
      kit({ top: '#f4f4f8', bottom: '#14233f', shoe: '#8a5a2a', band: '#e8404b' }), { over: (l) => {
        for (const [a, b] of [[[50, 13], [57, 24]], [[57, 24], [53.5, 35]], [[53.5, 35], [57, 46]], [[57, 46], [50, 57]]]) p.solid(l, capsule(a, b, 1.5), '#c8742a', { edge: false });
        p.line(l, [50, 13], [27, 35], 0.45, '#ffffff'); p.line(l, [27, 35], [50, 57], 0.45, '#ffffff');
        p.solid(l, capsule([25, 35], [63, 35], 0.9), '#ffd23f', { edge: false });
        p.solid(l, poly([[61, 32], [68, 35], [61, 38]]), '#e8eef6');
        p.solid(l, oval(52, 36, 2.5), '#e8a672');
      } });
    },
    trap(p) {
      outdoors(p, { air: [[0, '#2a5ac8'], [24, '#58a8e8'], [48, '#e8f4c8']], at: 56, hills: ['#4a8a3a', '#5a9a44'], ground: '#7ab83a', speck: '#4a8a2a' });
      cloud(p, 30, 12);
      hero(p, { face: 1, head: [30, 36], neck: [24, 43], hip: [19, 58], up: [0.25, -0.97],
        far: { knee: [10, 67], foot: [6, 76], elbow: [40, 47], hand: [47, 36] },
        near: { knee: [31, 66], foot: [33, 77], elbow: [18, 50], hand: [30, 45] } },
      kit({ top: '#c8742a', bottom: '#3a4a2a', shoe: '#5a3a1a', band: '#ffd23f' }), { over: (l) => {
        p.solid(l, capsule([22, 48], [35, 42], 2.8, 1.8), '#8a4a22');
        p.solid(l, capsule([35, 41], [61, 28], 1.5), '#c9d1dc');
        p.solid(l, oval(46, 37, 2.5), '#e8a672');
      } });
      const l = p.layer(); // the clay, hit
      p.solid(l, oval(76, 15, 7, 4), '#ff7a2a');
      for (const [x, y, r] of [[66, 8, 3], [86, 9, 2.5], [68, 24, 2.5], [84, 24, 3], [77, 4, 2]]) p.solid(l, poly([[x - r, y], [x + r, y - r], [x + r * 0.4, y + r]]), '#ff7a2a');
      p.stamp(l);
      for (const [a, b] of [[[64, 27], [68, 24]], [[76, 15], [76.5, 15]]]) p.line(p.base, a, b, 0.7, '#ffffff');
      for (const [x, y] of [[74, 13], [80, 17], [70, 18], [81, 11]]) p.dot(p.base, x, y, '#fff6c0', 2);
    },
    golf(p) {
      outdoors(p, { air: [[0, '#1478d0'], [26, '#5ac0f0'], [48, '#d8f8e8']], at: 52, hills: ['#1f7a4a', '#2f9a5a'], ground: '#52c04a', speck: '#34a038' });
      cloud(p, 14, 12); cloud(p, 78, 28);
      p.solid(p.base, oval(70, 62, 24, 6), '#8ee468', { edge: false });
      const flag = p.layer();
      p.solid(flag, box(72, 33, 2, 29), '#f4f4f4');
      p.solid(flag, poly([[74, 33], [86, 38], [74, 43]]), '#e8404b');
      p.stamp(flag);
      hero(p, { face: 1, head: [33, 31], neck: [33, 39], hip: [29, 55], up: [0.15, -0.99],
        far: { knee: [19, 65], foot: [15, 76], elbow: [43, 29], hand: [34, 21] },
        near: { knee: [40, 65], foot: [42, 76], elbow: [25, 28], hand: [32, 19] } },
      kit({ top: '#e8404b', bottom: '#f0e4c8', shoe: '#ffffff', band: '#ffffff' }), { under: (l) => {
        p.solid(l, capsule([33, 19], [11, 36], 1), '#e8e8f4');
        p.solid(l, oval(10, 37, 3.5, 2.5), '#8890a8');
      }, over: (l) => p.solid(l, oval(33, 20, 2.8), '#e8a672') });
      const l = p.layer(); p.solid(l, oval(78, 10, 3.5), '#ffffff'); p.stamp(l);
      for (const [x, y] of [[48, 33], [55, 24], [62, 17], [69, 13]]) p.dot(p.base, x, y, '#ffffff', 2);
    },
    basketball(p) {
      arena(p, { floor: '#d98a46', lamps: [10, 40] });
      for (let y = 67; y < 140; y += 4) p.rect(p.base, -200, y, 480, 1, '#b86c34');
      p.line(p.base, [-20, 81], [110, 68], 0.8, '#fff0d0');
      const back = p.layer(); // board, net and rim
      const x = 70, y = 24;
      p.solid(back, poly([[x - 2, y - 17], [x + 22, y - 20], [x + 22, y + 7], [x - 2, y + 5]]), '#e4ecf8');
      for (const [a, b, w, h] of [[4, -11, 13, 2], [4, -11, 2, 12], [15, -12, 2, 12]]) p.rect(back, x + a, y + b, w, h, '#e8404b');
      for (let i = 0; i < 5; i++) {
        p.line(back, [x - 8 + i * 5, y + 5], [x - 5 + i * 3.5, y + 18], 0.6, '#ffffff');
        if (i < 4) p.line(back, [x - 8 + i * 5, y + 5], [x - 1.5 + i * 3.5, y + 18], 0.6, '#c4d0e4');
      }
      p.solid(back, capsule([x - 10, y + 4], [x + 14, y + 4], 1.9), '#ff6a1f');
      p.stamp(back);
      hero(p, { face: 1, head: [40, 29], neck: [39, 38], hip: [33, 54],
        far: { knee: [22, 59], foot: [17, 72], elbow: [28, 45], hand: [19, 39] },
        near: { knee: [46, 62], foot: [38, 74], elbow: [52, 30], hand: [59, 20] } },
      kit({ top: '#f4f4f8', bottom: '#6a3fc8', shoe: '#ff5d4a', sleeve: false, band: '#ff5d4a' }), { over: (l) => ball(p, l, 64, 14, 8) });
    },
    penalty(p) {
      outdoors(p, { air: [[0, '#0c1a52'], [24, '#24408a'], [46, '#5a78c0']], at: 54, city: '#18285a', ground: '#34a844', speck: '#228a36' });
      for (const x of [8, 80]) { p.rect(p.base, x, 3, 8, 5, '#fff6c0'); p.rect(p.base, x + 3, 8, 2, 14, '#8890b0'); }
      const goal = p.layer();
      for (let x = 40; x <= 96; x += 6) p.line(p.base, [x, 20], [x, 56], 0.4, '#8aa0d0');
      for (let y = 25; y <= 56; y += 6) p.line(p.base, [36, y], [96, y], 0.4, '#8aa0d0');
      p.solid(goal, any(box(34, 17, 140, 3), box(34, 17, 3, 41)), '#ffffff');
      p.stamp(goal);
      hero(p, { face: 1, up: [0.8, -0.6], head: [72, 31], neck: [66, 35], hip: [54, 43], // the keeper diving
        far: { knee: [46, 52], foot: [40, 57], elbow: [72, 24], hand: [80, 20] },
        near: { knee: [44, 46], foot: [37, 47], elbow: [78, 40], hand: [86, 34] } },
      kit({ top: '#ffd23f', bottom: '#22233f', shoe: '#22233f', band: null }), { s: 0.7, over: (l) => { for (const [x, y] of [[80, 20], [86, 34]]) glove(p, l, x, y, 2.8, '#ffffff'); } });
      hero(p, { face: 1, head: [20, 38], neck: [19, 46], hip: [20, 60], up: [-0.15, -0.99],
        far: { knee: [11, 68], foot: [6, 77], elbow: [8, 46], hand: [5, 55] },
        near: { knee: [34, 64], foot: [44, 70], toe: [48, 67], elbow: [30, 48], hand: [36, 42] } },
      kit({ top: '#74c4f4', bottom: '#14233f', shoe: '#ffffff' }));
      const l = p.layer();
      p.solid(l, oval(62, 67, 6.5), '#ffffff');
      p.solid(l, poly([[59, 65], [63, 63], [66, 67], [63, 71], [59, 69]]), '#22233f', { shade: false, edge: false });
      p.stamp(l);
      streaks(p, [[48, 66, 6], [46, 70, 8]], '#ffffff');
    },
    tableTennis(p) {
      arena(p, { air: [[0, '#062a3a'], [30, '#0c5a62'], [60, '#1a8a7a']], at: 66, floor: '#b8503c', lamps: [30, 66] });
      hero(p, { face: 1, head: [27, 27], neck: [23, 35], hip: [17, 52], up: [0.35, -0.94],
        far: { knee: [8, 62], foot: [4, 74], elbow: [11, 41], hand: [6, 49] },
        near: { knee: [28, 62], foot: [27, 76], elbow: [34, 45], hand: [43, 39] } },
      kit({ top: '#ffd23f', bottom: '#14233f', shoe: '#ffffff', band: '#e8404b' }), { over: (l) => {
        p.solid(l, capsule([42, 39], [46, 36], 1.6), '#c8884a');
        p.solid(l, oval(50, 31, 7, 8), '#e8283c');
        p.solid(l, oval(43, 39, 2.5), '#e8a672');
      } });
      const table = p.layer();
      p.solid(table, poly([[40, 55], [96, 52], [104, 62], [37, 66]]), '#1f6ad0', { edge: false });
      p.solid(table, poly([[37, 66], [104, 62], [104, 66], [37, 70]]), '#0f3a80');
      p.line(table, [39, 60.5], [100, 57], 0.5, '#ffffff');
      p.solid(table, box(71, 45, 2, 13), '#f4f4f4');
      p.rect(table, 71, 47, 2, 1, '#8890b0');
      for (const x of [43, 86]) p.solid(table, box(x, 68, 3, 12), '#c9d1dc');
      p.stamp(table);
      const l = p.layer(); p.solid(l, oval(80, 24, 3.8), '#ffffff'); p.stamp(l);
      for (const [x, y] of [[60, 29], [66, 26], [72, 24]]) p.dot(p.base, x, y, '#ffffff', 2);
    },
    boxing(p) {
      arena(p, { air: [[0, '#2a0820'], [30, '#6a1438'], [60, '#a8284a']], at: 66, floor: '#3a6ac8', lamps: [20, 66] });
      ['#e8404b', '#f4f4f4', '#2b62c9'].forEach((c, i) => p.rect(p.base, -200, 42 + i * 8, 480, 2, c));
      hero(p, { face: -1, head: [68, 31], neck: [69, 40], hip: [72, 56], up: [0.35, -0.94], // the one who takes it
        far: { knee: [66, 66], foot: [61, 76], elbow: [60, 48], hand: [55, 43] },
        near: { knee: [80, 66], foot: [84, 76], elbow: [82, 48], hand: [79, 37] } },
      kit({ top: '#e8a672', bottom: '#1f9d55', shoe: '#22233f', band: null, hair: '#14101c', sleeve: false }), { over: (l) => { glove(p, l, 55, 43, 6, '#2b72d8'); glove(p, l, 79, 37, 6, '#2b72d8'); } });
      hero(p, { face: 1, head: [27, 29], neck: [24, 38], hip: [18, 55], up: [0.3, -0.95],
        far: { knee: [8, 65], foot: [3, 76], elbow: [34, 48], hand: [40, 38] },
        near: { knee: [30, 65], foot: [30, 77], elbow: [40, 38], hand: [53, 31] } },
      kit({ top: '#e8a672', bottom: '#e8404b', shoe: '#22233f', band: '#e8404b', sleeve: false }), { over: (l) => { glove(p, l, 40, 40, 6, '#e8283c'); glove(p, l, 55, 30, 8.5, '#e8283c'); } });
      const l = p.layer(); // the hit
      p.solid(l, poly([[63, 14], [66, 20], [73, 17], [69, 23], [75, 27], [67, 26], [65, 32], [62, 25], [55, 22], [62, 21]]), '#ffe066', { shade: false });
      p.stamp(l);
    },
    fencing(p) {
      arena(p, { air: [[0, '#0a0c2a'], [30, '#1c2260'], [60, '#38409a']], at: 68, floor: '#22233f', lamps: [8, 78] });
      p.solid(p.base, box(-200, 70, 480, 7), '#b8bcd0', { edge: false });
      const white = (more) => kit({ top: '#f4f4f8', bottom: '#d8d8e8', legs: '#f0f0f8', shoe: '#8890a8', band: null, sleeve: true, skin: '#d8d8e8', ...more });
      const mask = (l, x, y, trim) => {
        p.solid(l, oval(x, y, 7, 7.5), '#4a5070');
        for (let i = -4; i <= 4; i += 2.6) p.line(l, [x + i, y - 5], [x + i, y + 5], 0.35, '#8890b0');
        p.rect(l, x - 6, y + 4, 12, 2, trim);
      };
      hero(p, { face: -1, head: [73, 30], neck: [72, 39], hip: [74, 53],
        far: { knee: [83, 60], foot: [87, 70], elbow: [82, 40], hand: [86, 29] },
        near: { knee: [62, 61], foot: [62, 71], elbow: [62, 45], hand: [53, 42] } },
      white(), { s: 0.9, over: (l) => { mask(l, 73, 30, '#2b72d8'); p.line(l, [53, 42], [40, 24], 0.7, '#e8eef6'); } });
      hero(p, { face: 1, head: [29, 33], neck: [27, 42], hip: [20, 55], up: [0.35, -0.94],
        far: { knee: [11, 64], foot: [3, 72], elbow: [15, 38], hand: [8, 29] },
        near: { knee: [36, 59], foot: [38, 71], elbow: [41, 45], hand: [52, 41] } },
      white(), { s: 0.9, over: (l) => { mask(l, 29, 33, '#e8404b'); p.line(l, [52, 41], [69, 43], 0.7, '#ffffff'); } });
      const l = p.layer();
      p.solid(l, poly([[68, 35], [70, 41], [76, 40], [71, 44], [74, 50], [68, 46], [63, 49], [66, 43], [61, 39], [67, 40]]), '#ffe066', { shade: false });
      p.stamp(l);
    },
    cycling(p) {
      arena(p, { air: [[0, '#1a0a3a'], [30, '#3a1a6a'], [52, '#6a2a8a']], at: 56, floor: '#c8884a', boards: true, lamps: [14, 70] });
      for (let y = 59; y < 130; y += 4) p.rect(p.base, -200, y, 480, 1, '#a86a34');
      p.rect(p.base, -200, 75, 480, 2, '#e8404b'); p.rect(p.base, -200, 79, 480, 2, '#2b72d8');
      streaks(p, [[0, 30, 16], [2, 42, 20], [0, 52, 12]]);
      hero(p, { face: 1, head: [63, 26], neck: [55, 31], hip: [36, 38], up: [0.45, -0.89],
        far: { knee: [53, 48], foot: [45, 60], toe: [51, 60], elbow: [63, 42], hand: [70, 44] },
        near: { knee: [46, 54], foot: [35, 64], toe: [41, 65], elbow: [60, 43], hand: [68, 46] } },
      kit({ top: '#5be37d', bottom: '#14233f', shoe: '#ffffff', band: null }), { s: 0.95, under: (l) => {
        wheel(p, l, 22, 60, 16); wheel(p, l, 71, 60, 16);
        for (const [a, b] of [[[22, 60], [34, 42]], [[34, 42], [62, 42]], [[62, 42], [71, 60]], [[34, 42], [44, 61]], [[44, 61], [62, 42]], [[44, 61], [22, 60]], [[62, 42], [69, 45]], [[34, 42], [34, 39]]]) p.solid(l, capsule(a, b, 1.5), '#e8404b', { edge: false });
      }, over: (l) => { // the helmet
        p.solid(l, poly([[52, 20], [62, 16], [71, 21], [71, 24], [61, 22], [57, 26]]), '#ffd23f');
      } });
    },
    climbing(p) {
      const l = p.base;
      p.sky(l, [[0, '#3a8ae0'], [82, '#b8e8ff']]);
      p.solid(l, poly([[10, -60], [92, -60], [86, 140], [18, 140]]), '#b8643c', { edge: false });
      scatter(110, -20, 130, (x, y, i) => { if (x > 18 && x < 84) p.dot(l, x, y, i % 2 ? '#8a4628' : '#d8844c', 2); });
      for (const x of [34, 66]) p.line(l, [x, -60], [x - 4, 140], 0.5, '#8a4628');
      [[24, 10, '#ffd23f'], [66, 14, '#5be37d'], [30, 36, '#f4f4f4'], [74, 42, '#ffd23f'], [27, 66, '#5be37d'], [62, 72, '#f4f4f4'], [52, 4, '#74c4f4'], [78, 66, '#74c4f4']]
        .forEach(([x, y, c]) => p.solid(l, poly([[x - 4, y + 2], [x - 1, y - 3], [x + 5, y], [x + 2, y + 3]]), c));
      p.line(l, [48, 38], [41, -60], 0.5, '#fff0c0');
      hero(p, { front: true, face: 1, head: [49, 27], neck: [49, 35], hip: [48, 51],
        far: { knee: [31, 52], foot: [30, 65], toe: [26, 67], elbow: [35, 33], hand: [31, 20], from: [43, 37] },
        near: { knee: [64, 61], foot: [60, 73], toe: [65, 74], elbow: [64, 25], hand: [66, 12], from: [55, 37] } },
      kit({ top: '#5be37d', bottom: '#22233f', shoe: '#e8404b', band: '#ffffff', sleeve: false }));
    },
    swimming(p) {
      const l = p.base;
      p.sky(l, [[0, '#0c5aa8'], [40, '#1488d0'], [82, '#2ac0e8']]);
      for (const y of [8, 68]) every(-96, 190, 5, (x, i) => p.solid(l, box(x, y, 4, 5), i % 2 ? '#e8404b' : '#f4f4f4', { edge: false }));
      scatter(40, 14, 52, (x, y, i) => p.rect(l, x, y, 4 + (i % 5), 1, '#6ad0f0'));
      hero(p, { face: 1, up: [0.5, -0.87], head: [60, 34], neck: [52, 40], hip: [28, 47],
        far: { knee: [15, 44], foot: [4, 48], elbow: [48, 52], hand: [37, 58] },
        near: { knee: [14, 52], foot: [2, 55], elbow: [61, 18], hand: [78, 28] } },
      bare({ top: '#e8a672', bottom: '#e8404b', hair: '#ffd23f' }), { s: 1.05, over: (g) => {
        p.solid(g, capsule([57, 29], [66, 34], 2.2), '#22233f'); // goggles
        p.dot(g, 63, 32, '#8ae4f4', 2);
      } });
      const foam = p.layer();
      p.solid(foam, any(oval(10, 57, 9, 4), oval(22, 60, 8, 3), oval(41, 52, 10, 4), oval(54, 50, 8, 3), oval(68, 47, 7, 3)), '#e8fcff', { edge: false });
      spray(p, foam, 79, 34, '#e8fcff', 0.55);
      p.stamp(foam, []);
      for (const [x, y] of [[4, 40], [10, 34], [18, 38], [72, 16], [86, 20], [34, 64]]) p.dot(l, x, y, '#ffffff', 2);
    },
    diving(p) {
      const l = p.base;
      outdoors(p, { air: [[0, '#ffc86a'], [22, '#ffe4a8'], [58, '#fff6d0']], at: 60, sun: [76, 18, 10, '#ffffff'], city: '#e8a078', ground: '#1488c8' });
      water(p, 60, [[60, '#1fa0d8'], [82, '#0c4a90']]);
      const tower = p.layer();
      p.solid(tower, any(box(-40, 11, 58, 5), box(3, 16, 7, 120)), '#dfe6f2');
      for (let y = 22; y < 62; y += 8) p.rect(tower, 3, y, 7, 2, '#9aa8c8');
      p.stamp(tower);
      hero(p, { face: -1, up: [-0.62, 0.78], head: [59, 54], neck: [52, 45], hip: [40, 30],
        far: { knee: [29, 21], foot: [19, 11], elbow: [39, 51], hand: [27, 54] },
        near: { knee: [33, 18], foot: [25, 6], elbow: [62, 37], hand: [74, 33] } },
      bare({ top: '#e8404b', bottom: '#e8404b', hair: '#241010' }));
      for (const [a, b, c, d] of [[18, 22, 28, 32], [27, 12, 33, 18], [16, 36, 24, 44]]) p.line(l, [a, b], [c, d], 0.6, '#e87848');
    },
    rowing(p) {
      outdoors(p, { air: [[0, '#5a3a9a'], [18, '#e0687a'], [34, '#ffb060'], [46, '#ffe498']], at: 48, sun: [18, 42, 12, '#fff6c0'], hills: ['#4a3a72', '#5a4684'], ground: '#2a7ab8' });
      water(p, 50, [[50, '#e08a78'], [58, '#4a8ac0'], [82, '#12487a']], '#ffd8a0');
      hero(p, { face: -1, head: [46, 28], neck: [44, 37], hip: [37, 53], up: [0.3, -0.95],
        far: { knee: [55, 40], foot: [62, 55], elbow: [53, 47], hand: [62, 44] },
        near: { knee: [57, 43], foot: [65, 57], elbow: [38, 48], hand: [52, 47] } },
      kit({ top: '#e8404b', bottom: '#14233f', shoe: '#ffffff', band: '#ffffff' }), { over: (l) => {
        p.solid(l, poly([[0, 54], [14, 62], [72, 63], [96, 52], [86, 52], [70, 56], [16, 56]]), '#f4f4f8');
        p.rect(l, 14, 60, 60, 1, '#e8404b');
        p.solid(l, capsule([64, 41], [21, 71], 1.4), '#e8c58f');
        p.solid(l, poly([[24, 66], [27, 71], [15, 80], [9, 75]]), '#2b72d8');
        p.solid(l, oval(52, 47, 2.6), '#e8a672');
      } });
      const l = p.layer(); spray(p, l, 14, 79, '#e8fcff', 0.5); p.stamp(l, []);
    },
    canoe(p) {
      outdoors(p, { air: [[0, '#1a6ac0'], [30, '#68c0e8'], [44, '#d8f4f8']], at: 44, hills: ['#1a6a4a', '#2a8a5a'], ground: '#1a8ab0' });
      water(p, 46, [[46, '#58c8d8'], [82, '#0a5a8a']], '#e0fcff');
      for (const [x, c] of [[10, '#2f9d45'], [78, '#e8404b']]) {
        const l = p.layer();
        for (let y = 2, i = 0; y < 40; y += 6, i++) p.solid(l, box(x, y, 4, 6), i % 2 ? '#f4f4f4' : c, { edge: false });
        p.stamp(l);
      }
      hero(p, { face: 1, head: [47, 28], neck: [44, 37], hip: [40, 54], up: [0.2, -0.98],
        far: { elbow: [54, 41], hand: [62, 49] },
        near: { elbow: [36, 41], hand: [29, 29] } },
      kit({ top: '#ff7a2a', bottom: '#22233f', band: null }), { over: (l) => {
        p.solid(l, any(oval(47, 24, 8, 6), box(39, 24, 17, 2)), '#e8404b'); // helmet
        p.solid(l, capsule([22, 22], [70, 56], 1.3), '#2a2a3a');
        p.solid(l, poly([[12, 12], [22, 15], [28, 27], [18, 24]]), '#ffffff');
        p.solid(l, poly([[66, 49], [76, 56], [80, 68], [69, 62]]), '#ffffff');
        for (const [x, y] of [[29, 29], [60, 49]]) p.solid(l, oval(x, y, 2.6), '#e8a672');
        p.solid(l, poly([[6, 56], [24, 53], [60, 53], [86, 55], [72, 66], [24, 67]]), '#ffd23f');
        p.solid(l, capsule([24, 58], [68, 58], 1.2), '#e8404b', { edge: false });
      } });
      const foam = p.layer();
      p.solid(foam, any(oval(14, 68, 12, 4), oval(30, 71, 14, 4), oval(54, 69, 12, 4), oval(70, 66, 12, 5), oval(84, 70, 10, 4)), '#f0fcff', { edge: false });
      spray(p, foam, 78, 66, '#f0fcff', 0.6);
      p.stamp(foam, []);
    },
    surfing(p) {
      const l = p.base;
      p.sky(l, [[0, '#2a78e0'], [24, '#64c4f4'], [46, '#c8f4f0']], -1e4, 48);
      p.solid(l, oval(74, 15, 9), '#ffe878', { edge: false });
      cloud(p, 60, 38); cloud(p, 78, 34);
      p.sky(l, [[48, '#2fb8c8'], [82, '#1466a8']], 48);
      // The wave: body, lip and foam.
      p.solid(l, poly([[-120, 150], [-120, 16], [8, 7], [22, 3], [37, 6], [46, 13], [48, 21], [41, 18], [31, 17], [24, 22], [21, 31], [23, 43], [31, 55], [46, 64], [66, 70], [190, 74], [190, 150]]), '#1690c0', { edge: false });
      p.fill(l, poly([[-120, 150], [-120, 34], [0, 34], [8, 48], [18, 62], [38, 73], [60, 78], [190, 82], [190, 150]]), '#0a4a8a');
      for (const [a, b, r] of [[[6, 20], [9, 40], 1.3], [[13, 13], [14, 34], 1], [[16, 46], [30, 62], 1.1], [[29, 10], [19, 17], 1], [[44, 68], [70, 74], 0.8]]) p.line(l, a, b, r, '#6ae0e0');
      p.solid(l, any(oval(-4, 15, 9), oval(8, 9, 6), oval(17, 5, 7), oval(28, 4, 6), oval(37, 8, 6), oval(44, 14, 5), oval(47, 21, 3.5)), '#f4feff', { edge: false });
      for (const [x, y] of [[50, 28], [45, 29], [53, 22], [41, 25], [52, 16], [56, 33], [48, 36]]) p.dot(l, x, y, '#f4feff', 2);
      hero(p, { face: 1, head: [52, 24], neck: [49, 33], hip: [44, 47],
        far: { knee: [32, 49], foot: [31, 62], elbow: [36, 32], hand: [25, 28] },
        near: { knee: [59, 51], foot: [57, 64], elbow: [61, 36], hand: [72, 29] } },
      bare({ top: '#ff7a3d', bottom: '#22233f' }), { under: (g) => {
        p.solid(g, poly([[13, 63], [22, 66], [48, 71], [70, 68], [85, 59], [74, 64], [48, 65], [26, 62]]), '#ffe066');
        p.line(g, [27, 65.5], [68, 66], 0.7, '#e8404b');
      } });
    },
    sailing(p) {
      outdoors(p, { air: [[0, '#1458c0'], [30, '#48a8ee'], [54, '#c8f0ff']], at: 56, sun: [16, 16, 9, '#ffe878'], ground: '#1a80b8' });
      water(p, 56, [[56, '#38b8d0'], [82, '#0a4a86']], '#c8f8ff');
      cloud(p, 76, 18); cloud(p, 20, 40);
      const far = p.layer();
      p.solid(far, poly([[76, 55], [76, 40], [84, 54]]), '#ffffff'); p.solid(far, box(70, 55, 16, 3), '#e8404b');
      p.stamp(far);
      const l = p.layer();
      p.solid(l, box(47, 4, 3, 62), '#c8884a');
      p.solid(l, poly([[50, 5], [66, 22], [74, 40], [77, 57], [50, 57]]), '#e8283c');
      p.solid(l, poly([[55, 24], [66, 27], [69, 33], [57, 31]]), '#ffffff', { edge: false });
      p.solid(l, poly([[46, 10], [32, 30], [20, 55], [46, 55]]), '#ffffff');
      p.solid(l, poly([[10, 60], [86, 60], [76, 72], [26, 72]]), '#f4f4f8');
      p.rect(l, 18, 65, 63, 2, '#2b72d8');
      p.stamp(l);
      // A sailor leaning out.
      hero(p, { face: -1, head: [20, 46], neck: [24, 51], hip: [34, 58], up: [-0.6, -0.8],
        far: { knee: [40, 51], foot: [46, 60], elbow: [28, 58], hand: [38, 52] },
        near: { knee: [42, 53], foot: [48, 62], elbow: [30, 59], hand: [40, 53] } },
      kit({ top: '#ffd23f', bottom: '#14233f', shoe: '#22233f', band: null }), { s: 0.55 });
      const foam = p.layer(); spray(p, foam, 17, 73, '#f0fcff', 0.6); p.solid(foam, any(oval(28, 73, 14, 2.5), oval(60, 74, 24, 2.5)), '#f0fcff', { edge: false }); p.stamp(foam, []);
    },
    beam(p) {
      arena(p, { air: [[0, '#1a0a3a'], [30, '#4a1a62'], [60, '#8a2a7a']], at: 66, floor: '#2b62c9', lamps: [16, 68] });
      const l = p.layer();
      for (const x of [14, 74]) p.solid(l, poly([[x, 62], [x + 4, 62], [x + 7, 78], [x - 3, 78]]), '#b8bcd0');
      p.solid(l, box(-40, 59, 176, 6), '#e8b878');
      p.rect(l, -40, 63, 176, 2, '#a8743f');
      p.stamp(l);
      // A split leap.
      hero(p, { face: 1, head: [47, 14], neck: [45, 22], hip: [45, 38],
        far: { knee: [27, 43], foot: [10, 45], toe: [6, 47], elbow: [32, 18], hand: [21, 10] },
        near: { knee: [63, 37], foot: [80, 32], toe: [84, 29], elbow: [58, 18], hand: [68, 7] } },
      bare({ top: '#ff4f8a', bottom: '#ff4f8a', hair: '#5a2a14', band: '#ffd23f' }));
      for (const [x, y] of [[12, 22], [78, 48], [66, 52], [24, 54]]) { p.dot(p.base, x, y, '#fff6c0', 2); }
    },
    skate(p) {
      outdoors(p, { air: [[0, '#3a1a72'], [22, '#a8387a'], [40, '#ff7a4a'], [54, '#ffc860']], at: 62, sun: [70, 44, 10, '#fff0a8'], city: '#4b2a6e', ground: '#6a4a8a' });
      const ramp = p.layer(); // the half-pipe, with its two lips
      const surface = (x) => 78 - 26 * (1 - Math.sqrt(1 - Math.min(1, Math.max(0, Math.abs(x - 46) - 14) / 28) ** 2 * 0.92)) / (1 - Math.sqrt(0.08));
      p.solid(ramp, (x, y) => y >= surface(x), '#a8683a', { edge: false });
      p.fill(ramp, (x, y) => y >= surface(x) && y < surface(x) + 2.5, '#f0d098');
      every(-96, 190, 9, (x) => p.fill(ramp, (px, py) => px >= x && px < x + 1.5 && py >= surface(px) + 5, '#86502c'));
      for (const x of [4, 88]) p.solid(ramp, oval(x, 52, 2.5), '#ffffff');
      p.stamp(ramp);
      hero(p, { face: 1, up: [0.3, -0.95], head: [50, 14], neck: [45, 21], hip: [41, 34],
        far: { knee: [30, 33], foot: [32, 46], elbow: [31, 17], hand: [21, 10] },
        near: { knee: [56, 37], foot: [52, 49], elbow: [57, 34], hand: [53, 52] } },
      kit({ top: '#5be37d', bottom: '#22233f', shoe: '#ffffff', band: '#e8404b' }), { under: (l) => {
        p.solid(l, poly([[19, 44], [24, 49], [63, 54], [72, 49], [63, 51], [25, 46]]), '#e8283c');
        for (const x of [28, 59]) p.solid(l, oval(x, x < 40 ? 52 : 56, 2.8), '#ffffff');
      } });
      for (const [a, b, c, d] of [[16, 60, 22, 52], [10, 48, 14, 40], [26, 64, 30, 58]]) p.line(p.base, [a, b], [c, d], 0.6, '#fff0d0');
    },
  };

  // The picture of the event `id`, W x H pixels: a color for each, row by row.
  function render(id, W, H) {
    const painter = P.create(W, H, FRAME);
    SCENES[id](painter);
    return painter.base;
  }

  const api = { render, IDS: Object.keys(SCENES), FRAME };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CardArt = api;
})(this);
