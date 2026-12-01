// What basketball looks like: the shooter from behind, the moving basket, the line he
// aims with, the ball in the air and the time left to aim. Rules in rules-hoops.js.
(function (root) {
  'use strict';

  const BACK = 0; // yaw of the athlete

  // helpers: line, disc, poly, shade and indoors of scenes.js.
  function create({ view, avatar, helpers }) {
    const { ctx, rect, text } = view;
    const { line, disc, poly, shade, indoors } = helpers;
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;

    // Where everything stands on this screen. The basket sits where a line at its
    // angle, from the top of the jump, ends.
    function court(stage) {
      const { w, h, portrait, hud, bottom } = stage;
      const scale = portrait ? 1.35 : 0.72;
      const feet = portrait ? h - bottom - 54 : h - 7;
      const x = Math.round(w / 2);
      const release = { x, y: feet - 79 * scale - 20 * scale };
      const hoopY = portrait ? Math.max(hud + 54, Math.round(release.y - 108)) : 44;
      const hoopX = (degrees) => x + Math.tan((degrees * Math.PI) / 180) * (release.y - hoopY);
      // `size` grows the basket on upright phones, where there is room for it.
      // `over` is how far above the rim the ball climbs.
      return { scale, feet, x, release, hoopY, hoopX, floor: feet - 34 * scale, size: portrait ? 1.5 : 1.1, over: portrait ? 44 : 30 };
    }

    function ball(x, y, r) {
      disc(x, y, r + 1, '#14101c');
      disc(x, y, r, '#e8772e');
      rect(x - r, y, r * 2, 1, '#7a3412');
      rect(x, y - r, 1, r * 2, '#7a3412');
      if (r > 3) rect(x - r * 0.55, y - r * 0.6, 2, 2, '#ffb070');
    }

    function scenery(c, stage) {
      const { w, h } = stage;
      indoors(c.floor);
      // The stands, row above row.
      const rows = Math.max(3, Math.min(9, Math.floor((c.floor - 60) / 14)));
      for (let r = 0; r < rows; r++) {
        const y = c.floor - 22 - r * 9;
        rect(0, y + 5, w, 4, '#1a1330');
        for (let i = 0; i * 7 < w + 7; i++) {
          const n = (i * 31 + r * 17) % 23;
          const x = i * 7 + (r % 2) * 3;
          rect(x, y, 3, 3, ['#8a5a44', '#c48a66', '#6b3e2a'][n % 3]);
          rect(x - 1, y + 3, 5, 3, ['#4a5a9a', '#8a3f55', '#3f7a70', '#8a7a3f', '#5a4a80'][n % 5]);
        }
      }
      ctx.globalAlpha = 0.35;
      rect(0, c.floor - 22 - rows * 9, w, rows * 9 + 10, '#241b38');
      ctx.globalAlpha = 1;
      rect(0, c.floor - 12, w, 12, '#1c2a55');
      for (let x = 6; x < w; x += 34) rect(x, c.floor - 9, 20, 5, x % 68 < 34 ? '#f9d56e' : '#4ac6d4');
      rect(0, c.floor, w, h - c.floor, '#b8773f');
      for (let y = c.floor + 5; y < h; y += 7) rect(0, y, w, 1, '#a66834');
      // The painted key, narrowing away, and the three-point arc he shoots from.
      poly([[c.x - w * 0.16, c.floor], [c.x + w * 0.16, c.floor], [c.x + w * 0.24, c.floor + 22], [c.x - w * 0.24, c.floor + 22]], '#9c3f38');
      for (let i = -24; i <= 24; i++) {
        const u = i / 24;
        rect(c.x + u * w * 0.52, c.feet + 6 - u * u * (c.feet - c.floor) * 0.7, w * 0.025 + 1, 2, '#f4e6d0');
      }
    }

    // Draws around the point (x, y), `size` times as big.
    function sized(x, y, size, paint) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size);
      ctx.translate(-x, -y);
      paint();
      ctx.restore();
    }

    // The board and the rim; `swish` 0..1 shakes the net.
    function basket(x, y, swish) {
      rect(x - 1, y - 6, 3, 40, '#55556a');
      rect(x - 23, y - 27, 46, 30, '#14101c');
      rect(x - 22, y - 26, 44, 28, '#e8eef6');
      for (const [bx, by, bw, bh] of [[-9, -15, 18, 1], [-9, -15, 1, 13], [8, -15, 1, 13]]) rect(x + bx, y + by, bw, bh, '#d9283c');
      const sway = swish === null ? 0 : Math.sin(swish * 18) * 4 * (1 - swish);
      const drop = swish === null ? 0 : Math.sin(swish * Math.PI) * 4;
      for (let i = -2; i <= 2; i++) {
        line(x + i * 5, y + 3, x + i * 2.6 + sway, y + 17 + drop, 1, '#fff');
        if (i < 2) line(x + i * 5, y + 3, x + (i + 1) * 2.6 + sway, y + 17 + drop, 1, '#cfd6e0');
      }
    }
    const rim = (x, y, front) => {
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        if ((Math.sin(a) > 0) !== front) continue;
        rect(x + Math.cos(a) * 12 - 1, y + 2 + Math.sin(a) * 3.5 - 1, 3, 2.5, '#f0561c');
      }
    };

    // The path of a shot at `aim` degrees, v 0..1: a parabola that climbs over the rim and
    // drops into it. It leaves the hands and ends at the height of the hoop.
    function arc(c, aim, v) {
      const rise = c.release.y - c.hoopY, total = rise + c.over;
      const top = Math.sqrt(total) / (Math.sqrt(total) + Math.sqrt(c.over)); // when it peaks
      return [
        lerp(c.release.x, c.hoopX(aim), v),
        c.release.y - total * (1 - ((v - top) / top) ** 2),
      ];
    }

    // A ball on its way: along the line, and then in, off the iron or past it.
    function flying(b, s, spec, c) {
      const u = b.t / (spec.FLIGHT * spec.SCORES_AT);
      const far = c.size, end = arc(c, b.aim, 1);
      if (u <= 1 || !b.counted) {
        const v = Math.min(1, u), [x, y] = arc(c, b.aim, v);
        return { x, y, r: lerp(7.5, 4 * far, v), through: false };
      }
      const k = b.t - spec.FLIGHT * spec.SCORES_AT; // seconds since it got there
      if (b.made) { // down through the net, which carries it along
        const x = lerp(end[0], c.hoopX(s.basket), clamp(k / 0.12));
        return { x, y: end[1] + k * 110 * far + k * k * 120, r: 4 * far, through: true };
      }
      const out = b.side * (b.result === 'rim' ? 70 : 24);
      return { x: end[0] + out * k, y: end[1] - (b.result === 'rim' ? 70 * k : -180 * k) + k * k * 220, r: 4 * far, through: false };
    }

    // The rail the basket rides on.
    function rail(s, spec, c) {
      const from = c.hoopX(-spec.SWAY), to = c.hoopX(spec.SWAY), y = c.hoopY + 34 * c.size;
      rect(from - 12, y, to - from + 24, 3, '#14101c');
      rect(from - 11, y + 1, to - from + 22, 1, '#8890a0');
      for (const x of [from - 13, to + 10]) rect(x, y - 2, 3, 7, '#c9d1dc');
    }

    // The shooter from behind: crouching with the ball, up and following through.
    function shooter(m, look, c) {
      const s = m.state, up = m.spec.height(s.jump);
      const loaded = !!s.jump && !s.released;
      const after = !!s.jump && s.released;
      const reach = s.jump ? clamp(s.jump.t / m.spec.RISE) : 0;
      const bend = s.jump ? 0 : 4;
      const hands = after ? [[-6, 66, 8], [5, 74, 13]]
        : [[lerp(-6, -6, reach), lerp(36, 69, reach), lerp(12, 4, reach)], [lerp(6, 5, reach), lerp(36, 70, reach), lerp(12, 3, reach)]];
      const move = {
        lift: -bend, sway: 0, lean: bend * 0.6, spin: 0, roll: 0, gloves: false, props: [],
        legs: [-1, 1].map((side) => ({
          knee: [side * (6 + bend * 0.6), 12 - bend * 0.3, 2 + bend],
          foot: [side * 7, 2 + up * 5, 0],
        })),
        arms: hands.map((hand, i) => ({ elbow: [(i ? 1 : -1) * 15, (hand[1] + 40) / 2 - 3, hand[2] / 2 + 3], hand })),
      };
      const high = up * 22 * c.scale;
      ctx.globalAlpha = 0.35;
      for (let i = 0; i < 3; i++) rect(c.x - (16 - up * 5) * c.scale + i * 2, c.feet - 1 + i, (32 - up * 10) * c.scale - i * 4, 1, '#000');
      ctx.globalAlpha = 1;
      avatar.draw(ctx, c.x, c.feet - high, c.scale, look, { move }, BACK);
      if (loaded || (!s.jump && !s.balls.length && s.shot < m.spec.SHOTS)) {
        ball(c.x, c.feet - high - lerp(38, 79, reach) * c.scale, 6.5);
      }
    }

    // The balls still to be shot, beside him.
    function stand(m, c, portrait) {
      const s = m.state;
      const left = Math.max(0, m.spec.SHOTS - s.shot - 1);
      const x = c.x - (portrait ? 82 : 70), y = c.feet - 24;
      rect(x - 4, y + 6, 50, 3, '#c9d1dc');
      for (const dx of [-2, 42]) rect(x + dx, y + 6, 3, 18, '#8890a0');
      for (let i = 0; i < left; i++) ball(x + 3 + i * 12, y, 5);
    }

    // The curve the ball will fly along, all the way down to the hoop.
    function pointer(s, c) {
      const path = Array.from({ length: 49 }, (_, i) => arc(c, s.aim, i / 48));
      const to = path[path.length - 1];
      let next = 9 + ((s.time * 28) % 7), gone = 0; // distance of the next dot, and walked
      for (let i = 1; i < path.length; i++) {
        const [ax, ay] = path[i - 1], [bx, by] = path[i];
        const step = Math.hypot(bx - ax, by - ay);
        for (; next <= gone + step; next += 7) {
          const k = (next - gone) / step, x = lerp(ax, bx, k), y = lerp(ay, by, k);
          if (Math.hypot(to[0] - x, to[1] - y) < 7) continue; // the ring marks the end
          rect(x - 2.5, y - 2.5, 5, 5, '#14101c'); // read against the white board too
          rect(x - 1.5, y - 1.5, 3, 3, '#ffd23f');
        }
        gone += step;
      }
      for (const [wide, color] of [[4, '#14101c'], [2, '#ffd23f']]) { // where it ends
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          rect(to[0] + Math.cos(a) * 7 - wide / 2, to[1] + Math.sin(a) * 7 - wide / 2, wide, wide, color);
        }
      }
    }

    // The time left in the air to take aim.
    function airtime(m, stage) {
      const s = m.state, { w, h, bottom, portrait } = stage;
      if (!s.jump || s.released) return;
      const wide = 90, x = portrait ? Math.round(w / 2) - 45 : w - wide - 8, y = h - bottom - 24;
      const left = clamp((m.spec.RISE + m.spec.HANG - s.jump.t) / m.spec.HANG);
      rect(x - 1, y - 1, wide + 2, 7, '#14101c');
      rect(x, y, wide * left, 5, left < 0.3 ? '#e8505b' : '#4fc3f7');
    }

    // One dot per shot.
    function tally(m, stage) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait } = stage;
      const wide = spec.SHOTS * 10 - 4;
      const x = portrait ? Math.round((w - wide) / 2) : 8, y = h - bottom - (portrait ? 13 : 10);
      shade(x - 3, y - 3, wide + 6, 12);
      for (let i = 0; i < spec.SHOTS; i++) {
        const color = i < s.results.length ? (s.results[i] ? '#5be37d' : '#e8505b') : '#8890b0';
        rect(x + i * 10, y, 6, 6, color);
        if (i === s.results.length) rect(x + i * 10, y + 7, 6, 1, '#fff');
      }
    }

    return function draw(m, look, stage, say) {
      const s = m.state, spec = m.spec, { w, h, portrait } = stage;
      const c = court(stage);
      const x = c.hoopX(s.basket);
      scenery(c, stage);
      rail(s, spec, c);
      const through = s.balls.find((b) => b.made);
      const swish = through ? clamp((through.t - spec.FLIGHT * spec.SCORES_AT) / 0.45) : null;
      sized(x, c.hoopY, c.size, () => { basket(x, c.hoopY, swish); rim(x, c.hoopY, false); });
      const air = s.balls.map((b) => flying(b, s, spec, c));
      for (const p of air) if (p.through) ball(p.x, p.y, p.r);
      sized(x, c.hoopY, c.size, () => rim(x, c.hoopY, true));
      stand(m, c, portrait);
      shooter(m, look, c);
      if (m.phase === 'play' && s.jump && !s.released) pointer(s, c);
      for (const p of air) if (!p.through) ball(p.x, p.y, p.r);
      if (m.phase !== 'play') return;
      // How the last ball went: under the net, or clear of the basket on wide screens.
      if (s.flash) text(s.flash.text, portrait ? w / 2 : w * 0.2, portrait ? c.hoopY + 72 : 96, s.flash.good ? '#5be37d' : '#e8505b', 2, 'center');
      airtime(m, stage);
      tally(m, stage);
      if (s.shot === 0) {
        const words = say(['HOLD TO JUMP', 'AIM WHERE THE HOOP WILL BE', 'LET GO TO SHOOT'],
          ['HOLD SPACE OR THE MOUSE: JUMP', 'ARROWS OR DRAG: AIM AHEAD OF IT', 'LET GO TO SHOOT']).map((l) => I18n.t(l));
        const wide = Math.max(...words.map((l) => l.length)) * 4 + 12;
        const at = portrait ? { x: w / 2, y: h - stage.bottom - 52 } : { x: w - wide / 2 - 5, y: 112 };
        shade(at.x - wide / 2, at.y - 4, wide, words.length * 9 + 4);
        words.forEach((l, i) => text(l, at.x, at.y + i * 9, '#fff', 1, 'center'));
      }
    };
  }

  root.HoopsArt = { create };
})(this);
