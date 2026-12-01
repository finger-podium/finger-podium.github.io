// A small pixel painter for the event cards: shapes are described on a "stage" and
// rasterised at whatever size the card has, with lit and shaded rims, outlines and
// ordered dithering. No DOM access.
(function (root) {
  'use strict';

  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, k) => { const to = rgb(b); return hex(rgb(a).map((v, i) => v + (to[i] - v) * k)); };
  const shadeOf = (c) => mix(c, '#2a1250', 0.38);
  const lightOf = (c) => mix(c, '#fff6d8', 0.38);
  const INK = '#180a28';
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // ---------- Shapes: tests of a point of the stage ----------
  // Each knows the rectangle it fits in (`b`), so that only those pixels are visited.
  const within = (b, test) => Object.assign(test, { b });
  const box = (x, y, w, h) => within([x, y, x + w, y + h], (px, py) => px >= x && px < x + w && py >= y && py < y + h);
  const bounds = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  const poly = (pts) => within(bounds(pts), (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[j];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  });
  const oval = (cx, cy, rx, ry = rx) => within([cx - rx, cy - ry, cx + rx, cy + ry],
    (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1);
  const capsule = (a, b, ra, rb = ra) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], r = Math.max(ra, rb);
    return within([Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r], (x, y) => {
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) <= ra + (rb - ra) * t;
    });
  };
  const any = (...tests) => {
    const known = tests.every((t) => t.b);
    const test = (x, y) => tests.some((t) => t(x, y));
    return known ? within(bounds(tests.flatMap((t) => [t.b.slice(0, 2), t.b.slice(2)])), test) : test;
  };

  // A canvas of W x H pixels showing the stage so that `frame` [x0, y0, x1, y1] fits in
  // it (never enlarged), centred.
  function create(W, H, frame, most = 1) {
    const [x0, y0, x1, y1] = frame;
    const k = Math.min(most, W / (x1 - x0), H / (y1 - y0));
    const ox = W / 2 - (k * (x0 + x1)) / 2, oy = H / 2 - (k * (y0 + y1)) / 2;
    const sx = (x) => (x + 0.5 - ox) / k, sy = (y) => (y + 0.5 - oy) / k;
    const layer = () => new Array(W * H).fill(null);
    const base = layer();

    // The pixels a shape may cover, with `margin` more around: [x0, y0, x1, y1].
    function reach(test, margin = 0) {
      const b = test.b;
      if (!b) return [0, 0, W, H];
      return [Math.max(0, Math.floor(ox + b[0] * k) - margin), Math.max(0, Math.floor(oy + b[1] * k) - margin),
        Math.min(W, Math.ceil(ox + b[2] * k) + margin), Math.min(H, Math.ceil(oy + b[3] * k) + margin)];
    }

    // color: a color, or a function of (color already there, pixel x, pixel y).
    function fill(l, test, color) {
      const made = typeof color === 'function';
      const [left, top, right, bottom] = reach(test);
      for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
        if (test(sx(x), sy(y))) l[y * W + x] = made ? color(l[y * W + x], x, y) : color;
      }
    }
    const rect = (l, x, y, w, h, c) => fill(l, box(x, y, w, h), c);
    // A line at least a pixel thick, however small the card.
    const line = (l, a, b, r, c) => fill(l, capsule(a, b, Math.max(r, 0.55 / k)), c);
    // `size` pixels at a point of the stage.
    function dot(l, x, y, color, size = 1) {
      const px = Math.floor(ox + x * k), py = Math.floor(oy + y * k);
      for (let j = py; j < py + size; j++) for (let i = px; i < px + size; i++) {
        if (i >= 0 && j >= 0 && i < W && j < H) l[j * W + i] = color;
      }
    }

    // A solid with light from the top left, and a thin seam where it covers another.
    function solid(l, test, color, { shade = true, edge = true } = {}) {
      const [left, top, right, bottom] = reach(test, 2);
      if (right <= left || bottom <= top) return;
      const wide = right - left + 5;
      const hit = new Uint8Array(wide * (bottom - top + 5));
      for (let y = top - 2; y < bottom + 3; y++) for (let x = left - 2; x < right + 3; x++) {
        if (test(sx(x), sy(y))) hit[(y - top + 2) * wide + x - left + 2] = 1;
      }
      const on = (x, y) => hit[(y - top + 2) * wide + x - left + 2];
      const dark = shadeOf(color), pale = lightOf(color);
      for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
        const i = y * W + x;
        if (on(x, y)) {
          l[i] = !shade ? color : !on(x + 1, y + 1) || !on(x, y + 2) || !on(x + 2, y) ? dark : !on(x - 1, y - 1) ? pale : color;
        } else if (edge && l[i] && (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1))) l[i] = mix(l[i], INK, 0.55);
      }
    }

    // Puts `top` over `under`, with outlines of these colors around it (inner first).
    function stamp(top, outlines = [INK], under = base) {
      let mask = top.map(Boolean);
      const rings = [];
      for (const color of outlines) {
        const grown = mask.slice();
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (mask[i]) continue;
          if ((x && mask[i - 1]) || (x < W - 1 && mask[i + 1]) || (y && mask[i - W]) || (y < H - 1 && mask[i + W])) {
            grown[i] = true;
            rings.push([i, color]);
          }
        }
        mask = grown;
      }
      for (const [i, c] of rings) under[i] = c;
      top.forEach((c, i) => { if (c) under[i] = c; });
    }

    // Bands of color from top to bottom joined by dithering. stops: [[stage y, color]].
    // The first color goes on up and the last one down, between `from` and `to`.
    function sky(l, stops, from = -1e4, to = 1e4) {
      fill(l, (x, y) => y >= from && y < to, (_, x, y) => {
        const at = sy(y);
        let i = 0;
        while (i < stops.length - 2 && at >= stops[i + 1][0]) i++;
        const [a, ca] = stops[i], [b, cb] = stops[i + 1];
        const share = Math.max(0, Math.min(1, (at - a) / (b - a)));
        return share * 16 > BAYER[(y % 4) * 4 + (x % 4)] + 0.5 ? cb : ca;
      });
    }

    // An athlete from his joints. kit: {skin, hair, top, bottom, shoe, band, sleeve, legs}
    // j: {head, neck, hip, far: {knee, foot, toe, elbow, hand}, near: {...}, face: 1 | -1,
    // up: where the top of the head points, front: seen from the front}
    function athlete(l, j, kit, s = 1) {
      const far = j.front ? (c) => c : (c) => mix(c, '#2a1250', 0.25);
      const near = (c) => c;
      const arm = (a, tint) => {
        if (!a || !a.elbow) return;
        const from = a.from || j.neck; // the shoulder, when seen from the front
        solid(l, any(capsule(from, a.elbow, 3.1 * s, 2.6 * s), capsule(a.elbow, a.hand, 2.5 * s, 1.9 * s),
          oval(a.hand[0], a.hand[1], 2.4 * s)), tint(kit.skin));
        const sleeve = [(from[0] + a.elbow[0]) / 2, (from[1] + a.elbow[1]) / 2];
        if (kit.sleeve) solid(l, capsule(from, sleeve, 3.4 * s, 3 * s), tint(kit.top), { edge: false });
      };
      const leg = (a, tint) => {
        if (!a || !a.knee) return;
        solid(l, any(capsule(j.hip, a.knee, 4.4 * s, 3.1 * s), capsule(a.knee, a.foot, 3.1 * s, 2.1 * s)),
          tint(kit.legs || kit.skin));
        const mid = [j.hip[0] + (a.knee[0] - j.hip[0]) * 0.6, j.hip[1] + (a.knee[1] - j.hip[1]) * 0.6];
        solid(l, capsule(j.hip, mid, 4.8 * s, 4 * s), tint(kit.bottom), { edge: false });
        if (!kit.shoe) return;
        const d = [a.foot[0] - a.knee[0], a.foot[1] - a.knee[1]], n = Math.hypot(...d) || 1;
        const toe = a.toe || [a.foot[0] + (d[1] / n) * 4.5 * j.face * s, a.foot[1] - (d[0] / n) * 4.5 * j.face * s];
        solid(l, capsule(a.foot, toe, 2.8 * s, 2.2 * s), tint(kit.shoe));
      };
      if (j.front) { leg(j.far, far); leg(j.near, near); } else { arm(j.far, far); leg(j.far, far); }
      solid(l, capsule(j.hip, j.neck, 5 * s, (j.front ? 7.4 : 6.2) * s), kit.top);
      solid(l, oval(j.hip[0], j.hip[1], 5 * s), kit.bottom, { edge: false });
      if (!j.front) leg(j.near, near);
      head(l, j, kit, s);
      if (j.front) arm(j.far, far);
      arm(j.near, near);
    }

    // Face, hair on the crown and the back, ear, headband.
    function head(l, j, kit, s = 1) {
      const [hx, hy] = j.head, r = 6.2 * s, f = j.face || 1;
      const up = j.up || [0, -1], side = [-up[1] * f, up[0] * f]; // `side`: where he looks
      const at = (a, b) => [hx + (side[0] * a + up[0] * b) * s, hy + (side[1] * a + up[1] * b) * s];
      const along = (x, y, v) => ((x - hx) * v[0] + (y - hy) * v[1]) / s;
      solid(l, any(capsule(j.neck, j.head, 2.6 * s), oval(hx, hy, r)), kit.skin);
      const skull = oval(hx, hy, r + 0.4);
      solid(l, Object.assign((x, y) => {
        const a = along(x, y, side), b = along(x, y, up);
        if (!skull(x, y)) return false;
        return j.front ? b > 3 : b > 3 || (a < -4.2 && b > -2) || (a < -2 && b > 1);
      }, { b: skull.b }), kit.hair, { edge: false });
      if (kit.band) {
        const strip = (x, y) => skull(x, y) && along(x, y, up) > 2 && along(x, y, up) <= 3.6;
        solid(l, Object.assign(strip, { b: skull.b }), kit.band, { shade: false, edge: false });
      }
      const eyes = j.front ? [-2.4, 2.4] : [3];
      if (!j.front) dot(l, ...at(-1.6, -0.6), mix(kit.skin, '#8a2a30', 0.35));
      for (const a of eyes) {
        dot(l, ...at(a, 0.5), INK);
        if (k > 0.8) dot(l, ...at(a, -0.5), INK);
      }
      dot(l, ...at(j.front ? 0 : 3.4, -3), '#8a3f3a', j.front && k > 0.8 ? 2 : 1);
    }

    return { W, H, k, base, layer, fill, rect, line, dot, solid, stamp, sky, athlete, head };
  }

  const api = { create, mix, box, poly, oval, capsule, any, INK };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CardPaint = api;
})(this);
