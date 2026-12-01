// The scenery behind the screens, in the look of the event cards: dithered skies,
// skylines and stands, painted once with card-paint.js and kept.
(function (root) {
  'use strict';
  const P = root.CardPaint;
  const { mix, box, poly, oval, any } = P;
  // Painting is slow, so every picture is kept; the oldest go once there are too many.
  const cache = new Map();
  const KEPT = 48;
  // Heights that follow a moving camera come in steps, so that few pictures are needed.
  // Callers anchor those pictures by their bottom edge (the floors by their top one).
  const STEP = 24, TALLEST = 480;
  const stepped = (v, least = STEP) => Math.min(TALLEST, Math.ceil(Math.max(least, v) / STEP) * STEP);

  function toCanvas(pixels, W, H) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), image = g.createImageData(W, H);
    pixels.forEach((color, i) => {
      if (!color) return;
      const v = parseInt(color.slice(1), 16);
      image.data.set([v >> 16, (v >> 8) & 255, v & 255, 255], i * 4);
    });
    g.putImageData(image, 0, 0);
    return c;
  }
  function painted(key, W, H, draw) {
    let c = cache.get(key);
    if (c) cache.delete(key); // to the back of the queue
    else {
      const p = P.create(W, H, [0, 0, W, H]);
      draw(p, p.base);
      c = toCanvas(p.base, W, H);
      if (cache.size >= KEPT) cache.delete(cache.keys().next().value);
    }
    cache.set(key, c);
    return c;
  }
  const hash = (i, n) => ((i * i * 7919 + i * 104729) % 100003) % n;

  const SKIES = {
    sunset: [[0, '#2c1f78'], [0.3, '#7a3496'], [0.55, '#d8486e'], [0.75, '#ff8a4a'], [1, '#ffd878']],
    day: [[0, '#1458c8'], [0.45, '#3a94ec'], [0.75, '#7cc8f8'], [1, '#d0f2ff']],
    night: [[0, '#0a0824'], [0.45, '#1c1650'], [0.8, '#40287a'], [1, '#7a3a8a']],
  };
  // Open sky down to `base`: bands of color, sun, clouds.
  function air(p, l, W, base, name, sun) {
    p.sky(l, SKIES[name].map(([at, c]) => [at * base, c]), -1e4, 1e5);
    if (sun) p.solid(l, oval(sun[0], sun[1], sun[2]), sun[3] || '#fff0a8', { edge: false });
  }
  function clouds(p, l, W, list, color) {
    for (const [x, y, s] of list) {
      for (const dx of [0, W, -W]) p.solid(l, any(oval(x + dx, y, 14 * s, 5 * s), oval(x + dx + 10 * s, y - 4 * s, 9 * s, 5 * s), oval(x + dx - 9 * s, y + s, 8 * s, 3.5 * s)), color, { edge: false });
    }
  }
  function skyline(p, l, W, base, color, light, step = 11) {
    for (let x = 0, i = 0; x < W; x += step, i++) {
      const tall = 12 + hash(i + 3, 22);
      p.solid(l, box(x, base - tall, step + 0.5, tall), i % 2 ? color : mix(color, '#000000', 0.12), { shade: false, edge: false });
      for (let k = 0; k < 5; k++) p.dot(l, x + 1 + hash(i * 9 + k, step - 2), base - tall + 2 + hash(i * 5 + k * 3, Math.max(1, tall - 4)), k % 2 ? light : '#ff7aa0');
    }
  }
  // Rows of spectators between two heights.
  function crowd(p, l, W, from, to, quiet = true) {
    const tone = quiet ? (c) => mix(c, '#2c1a5c', 0.55) : (c) => c;
    p.rect(l, 0, from, W, to - from, '#2a1650');
    for (let y = from + 2, r = 0; y < to - 2; y += 5, r++) {
      for (let x = (r % 2) * 3, i = 0; x < W; x += 6, i++) {
        const n = hash(i * 31 + r * 977, 60);
        p.rect(l, x + 1, y, 3, 3, tone(['#e8a672', '#c07a50', '#8a5236'][n % 3]));
        p.rect(l, x, y + 3, 5, 3, tone(['#ffb070', '#74c4f4', '#ff6a90', '#ffe066', '#7a5ad8', '#5be37d'][n % 6]));
      }
      p.rect(l, 0, y + 5, W, 1, '#1a0e38');
    }
  }
  function floodlight(p, l, x, top, base) {
    p.rect(l, x, top, 2, base - top, '#3a2a68');
    p.solid(l, box(x - 6, top - 7, 14, 8), '#2a1c50', { edge: false });
    for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) p.rect(l, x - 4 + j * 4, top - 5 + k * 3, 2, 2, '#fff6c0');
  }
  function cones(p, l, xs, from, to) {
    for (const x of xs) p.fill(l, poly([[x, from], [x + 6, from], [x + 36, to], [x - 24, to]]), (c, px, py) => ((px + py) % 2 && c ? mix(c, '#c8b0ff', 0.2) : c));
  }

  // The distance behind the 3D views, `W` wide and repeating: sky at dusk or by day,
  // with the city and the floodlights if there are any.
  function horizonStrip(W, tall, { mood = 'sunset', city = true } = {}) {
    const H = stepped(tall);
    return painted(`strip ${W}x${H} ${mood} ${city}`, W, H, (p, l) => {
      const dusk = mood === 'sunset';
      air(p, l, W, H, mood, dusk && [W * 0.18, H - (city ? 24 : 4), 15]);
      clouds(p, l, W, [[W * 0.1, H * 0.3, 1], [W * 0.46, H * 0.18, 0.8], [W * 0.78, H * 0.42, 1.2]], dusk ? '#ffb0b8' : '#ffffff');
      if (!city) return;
      skyline(p, l, W, H, dusk ? '#4b2a6e' : '#35508a', '#ffd070', 13);
      for (const f of [0.34, 0.66, 0.94]) floodlight(p, l, Math.round(W * f), Math.max(8, H - 52), H);
    });
  }
  // The roof of a hall, `W` wide and repeating: girders with their lamps, closer
  // together towards the floor.
  function roof(W, tall) {
    const H = stepped(tall);
    return painted(`roof ${W}x${H}`, W, H, (p, l) => {
      air(p, l, W, H, 'night');
      for (let row = 0, y = H - 34; y > 6; row++, y -= 24 + row * 12) {
        p.rect(l, 0, y, W, 2, '#3a2a68');
        for (let i = 0; i < 8; i++) {
          const x = (i * W) / 8 + ((row * 23) % 40);
          for (let k = 0; k < 14; k += 2) p.rect(l, x + 16 + k, y - k, 2, 2, '#3a2a68');
          p.fill(l, poly([[x - 1, y + 5], [x + 11, y + 5], [x + 22, y + 24], [x - 12, y + 24]]), (c, u, v) => ((u + v) % 2 && c ? mix(c, '#c8b0ff', 0.22) : c));
          p.rect(l, x - 1, y + 2, 12, 3, '#4b3a80'); p.rect(l, x + 1, y + 5, 8, 2, '#fff6c0');
        }
      }
    });
  }
  // Behind a side view: sky, skyline and stands down to `base`.
  function outdoors(w, h, base, scroll) {
    const W = 480, H = stepped(base, 60);
    const back = painted(`out ${H}`, W, H, (p, l) => {
      air(p, l, W, H, 'day', [70, H * 0.22, 14, '#fff4b0']);
      clouds(p, l, W, [[150, H * 0.2, 1.1], [320, H * 0.36, 0.9], [440, H * 0.14, 0.8]], '#ffffff');
      skyline(p, l, W, H - 22, '#35508a', '#ffd070');
      crowd(p, l, W, H - 24, H);
    });
    return { back, offset: -(((scroll % W) + W) % W), W, H, fill: '#d0f2ff' };
  }
  // An indoor hall down to `floor`.
  function arena(W, floor, lamps) {
    const H = stepped(floor, 40);
    return painted(`arena ${W}x${H}`, W, H, (p, l) => {
      air(p, l, W, H, 'night');
      const rows = Math.min(H * 0.34, 54);
      cones(p, l, lamps || [W * 0.1, W * 0.84], 0, H - rows);
      for (const x of lamps || [W * 0.1, W * 0.84]) p.solid(l, box(x - 1, 0, 8, 4), '#fff6c0', { edge: false });
      crowd(p, l, W, H - rows - 8, H - 8);
      p.rect(l, 0, H - 8, W, 8, '#1c2a68');
      for (let x = 6; x < W; x += 30) p.rect(l, x, H - 5, 18, 3, x % 60 < 30 ? '#ffd23f' : '#4ac6d4');
    });
  }
  function sea(w, h) {
    return painted(`sea ${w}x${h}`, w, h, (p, l) => {
      p.sky(l, [[0, '#2fc0d8'], [h * 0.25, '#1688c8'], [h, '#0a3a78']], -1e4, 1e5);
      for (let i = 0; i < (w * h) / 260; i++) p.rect(l, hash(i, w), 2 + hash(i + 999, h - 3), 3 + (i % 7), 1, '#8ae4f4');
      p.rect(l, 0, 0, w, 1, '#e8fcff');
    });
  }

  // ---------- Grounds ----------

  const size = (v) => Math.max(1, Math.ceil(v));
  // A lawn seen from low down: mow stripes that widen as they come closer.
  function turf(w, h) {
    const W = size(w), H = stepped(h);
    return painted(`turf ${W}x${H}`, W, H, (p, l) => {
      p.sky(l, [[0, '#1c7a52'], [H * 0.3, '#2c9c54'], [H, '#58c860']], -1e4, 1e5);
      for (let y = 0, deep = 4; y < H; y += deep * 2, deep += 3) {
        p.fill(l, box(0, y + deep, W, deep), (c) => (c ? mix(c, '#0c5a48', 0.25) : c));
      }
      for (let i = 0; i < (W * H) / 90; i++) p.rect(l, hash(i, W), 3 + hash(i + 417, size(H - 3)), 1, 2, i % 3 ? '#8ae068' : '#17704a');
      p.rect(l, 0, 0, W, 1, '#180a28');
      p.rect(l, 0, 1, W, 1, '#c8f488');
    });
  }
  const FLOORS = { // far, middle, near, joint
    wood: ['#8a4a30', '#d0803e', '#f0a850', '#a85c30'],
    gym: ['#3a1c40', '#7a3a4a', '#a85a50', '#5a2840'],
    blue: ['#16205a', '#2a4ea8', '#4a8ae8', '#1c3078'],
    canvas: ['#2a3a88', '#3a72c8', '#6ab0f0', null],
  };
  // The floor of a hall, of boards when it has joints.
  function floor(w, h, name) {
    const W = size(w), H = stepped(h);
    return painted(`floor ${name} ${W}x${H}`, W, H, (p, l) => {
      const [far, middle, near, joint] = FLOORS[name];
      p.sky(l, [[0, far], [H * 0.35, middle], [H, near]], -1e4, 1e5);
      if (joint) {
        for (let y = 5, r = 0; y < H; y += 7, r++) {
          p.rect(l, 0, y, W, 1, joint);
          for (let x = hash(r, 40); x < W; x += 46) p.rect(l, x, y - 6, 1, 6, joint);
        }
      }
      p.rect(l, 0, 0, W, 1, '#180a28');
      p.rect(l, 0, 1, W, 1, mix(near, '#fff6d8', 0.4));
    });
  }
  // A climbing wall: panels, bolts and chalk.
  function rockface(w, h) {
    const W = size(w), H = size(h);
    return painted(`wall ${W}x${H}`, W, H, (p, l) => {
      p.sky(l, [[0, '#e88a48'], [H * 0.5, '#c8643e'], [H, '#8a3a48']], -1e4, 1e5);
      for (let y = 0, r = 0; y < H; y += 34, r++) {
        p.rect(l, 0, y, W, 1, '#7a3038'); p.rect(l, 0, y + 1, W, 1, '#ffb070');
        p.rect(l, (r % 2 ? W * 0.3 : W * 0.7), y, 1, 34, '#7a3038');
      }
      for (let i = 0; i < (W * H) / 120; i++) p.rect(l, hash(i, W), hash(i + 77, H), 2, 1, i % 4 ? '#a84a3a' : '#ffd8a8');
      p.rect(l, 0, 0, 2, H, '#ffc080'); p.rect(l, W - 2, 0, 2, H, '#6a2840');
    });
  }

  // ---------- Whole screens ----------

  // The night at the stadium behind the title: the stands up to `ground`, then the track.
  function stadium(view, base) {
    const { W, H, ctx } = view, ground = Math.round(base);
    ctx.drawImage(painted(`title ${W}x${H} ${ground}`, W, H, (p, l) => {
      air(p, l, W, ground, 'sunset');
      for (let i = 0; i < W / 5; i++) p.rect(l, hash(i, W), hash(i + 71, size(ground * 0.34)), 1, 1, '#ffe8c0');
      const horizon = ground - Math.min(78, ground * 0.34);
      clouds(p, l, W, [[W * 0.12, horizon - 42, 1.1], [W * 0.86, horizon - 62, 0.9]], '#ff9ab0');
      skyline(p, l, W, horizon + 4, '#4b2a6e', '#ffd070', 13);
      for (const x of [14, W - 16]) floodlight(p, l, x, horizon - 46, horizon + 4);
      crowd(p, l, W, horizon, ground - 6, false);
      p.rect(l, 0, ground - 6, W, 6, '#1c2a68');
      for (let x = 6; x < W; x += 30) p.rect(l, x, ground - 4, 18, 2, x % 60 < 30 ? '#ffd23f' : '#4ac6d4');
      // The track, coming towards us.
      p.sky(l, [[ground, '#b83c48'], [H, '#ee7040']], ground, 1e5);
      for (let n = -5; n <= 5; n++) {
        p.fill(l, poly([[W / 2 + n * W * 0.13, ground], [W / 2 + n * W * 0.13 + 1, ground], [W / 2 + n * W * 0.42 + 3, H], [W / 2 + n * W * 0.42, H]]), '#fff0d0');
      }
      p.rect(l, 0, ground, W, 1, '#fff0d0');
    }), 0, 0);
  }
  // Behind the menus: a quiet night over the city.
  function menu(view) {
    const { W, H, ctx } = view;
    ctx.drawImage(painted(`menu ${W}x${H}`, W, H, (p, l) => {
      p.sky(l, [[0, '#0c0a22'], [H * 0.55, '#191244'], [H, '#38205c']], -1e4, 1e5);
      for (let i = 0; i < (W * H) / 900; i++) p.dot(l, hash(i, W), hash(i + 311, size(H * 0.75)), i % 4 ? '#4b3a80' : '#a898e0');
      skyline(p, l, W, H, '#1a0f3a', '#8a6a50', 15);
    }), 0, 0);
  }
  // The backdrop of the athlete preview: a hall of w x h px with its corner at (x, y).
  function stage(ctx, x, y, w, h, floorAt) {
    const top = Math.max(1, Math.round(floorAt - y));
    const hall = arena(Math.ceil(w), top);
    ctx.drawImage(hall, Math.round(x), Math.round(floorAt) - hall.height);
    ctx.drawImage(floor(w, h - top, 'blue'), Math.round(x), Math.round(floorAt));
  }

  root.Backdrops = { stadium, menu, stage, turf, floor, rockface, horizonStrip, roof, outdoors, arena, sea, painted, crowd, air, clouds, skyline, floodlight, cones, hash };
})(this);
