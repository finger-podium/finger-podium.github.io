// What the three-point contest looks like: the shooter from behind, the basket he has
// to point at, the balls in the air and the timing of the jump. Rules in rules-hoops.js.
(function (root) {
  'use strict';

  const BACK = 0; // yaw of the athlete

  // helpers: line, disc, poly, shade and indoors of scenes.js.
  function create({ view, avatar, helpers }) {
    const { ctx, rect, text } = view;
    const { line, disc, poly, shade, indoors } = helpers;
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    let shown = 0, seen = null; // the basket as drawn, which slides to its place

    // Where everything stands on this screen. The basket sits where a push at its
    // angle, from the top of the jump, points.
    function court(stage) {
      const { w, h, portrait, hud, bottom } = stage;
      const scale = portrait ? 1.35 : 0.72;
      const feet = portrait ? h - bottom - 54 : h - 7;
      const x = Math.round(w / 2);
      const release = { x, y: feet - 79 * scale - 20 * scale };
      const hoopY = portrait ? Math.max(hud + 54, Math.round(release.y - 108)) : 48;
      const hoopX = (degrees) => x + Math.tan((degrees * Math.PI) / 180) * (release.y - hoopY);
      // `size` grows the basket on upright phones, where there is room for it.
      return { scale, feet, x, release, hoopY, hoopX, floor: feet - 34 * scale, size: portrait ? 1.5 : 1.1 };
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

    // A ball on its way: up to the basket and then in, off the iron or past it.
    function flying(b, spec, c) {
      const u = b.t / (spec.FLIGHT * spec.SCORES_AT);
      const hx = c.hoopX(b.from), hy = c.hoopY + 1;
      const side = b.off >= 0 ? 1 : -1, far = c.size;
      const end = b.made ? [hx, hy - 3]
        : b.result === 'rim' ? [hx + side * 11 * far, hy - 3]
          : [c.hoopX(b.aim) + side * 8 * far, hy - b.long * 22 * far + 6];
      const arc = 34 + b.long * 14;
      if (u <= 1) {
        return {
          x: lerp(c.release.x, end[0], u),
          y: lerp(c.release.y, end[1], u) - Math.sin(u * Math.PI) * arc,
          r: lerp(7.5, 4 * far, u), through: false,
        };
      }
      const k = (u - 1) * spec.FLIGHT * spec.SCORES_AT; // seconds since it got there
      if (b.made) return { x: hx, y: hy - 3 + k * 70 * far + k * k * 120, r: 4 * far, through: true };
      const out = b.result === 'rim' ? side * 70 : side * 20;
      return { x: end[0] + out * k, y: end[1] - (b.result === 'rim' ? 70 * k : -30 * k) + k * k * 220, r: 4 * far, through: false };
    }

    // The shooter from behind: crouching with the ball, up and following through.
    function shooter(m, look, c) {
      const s = m.state, up = m.spec.height(s.jump);
      const loaded = !!s.jump && !s.released;
      const after = !!s.jump && s.released;
      const reach = s.jump ? clamp(s.jump.t / (s.jump.top * 0.75)) : 0;
      const bend = s.jump ? 0 : 4;
      const hands = after ? [[-6, 66, 8], [5, 74, 13]]
        : [[lerp(-6, -6, reach), lerp(36, 69, reach), lerp(12, 4, reach)], [lerp(6, 5, reach), lerp(36, 70, reach), lerp(12, 3, reach)]];
      const walk = s.phase === 'move' ? Math.sin(s.t * 18) : 0;
      const move = {
        lift: -bend, sway: 0, lean: bend * 0.6, spin: 0, roll: 0, gloves: false, props: [],
        legs: [-1, 1].map((side) => {
          const step = walk * side * 5;
          return {
            knee: [side * (6 + bend * 0.6), 12 - bend * 0.3 + Math.max(0, step), 2 + bend],
            foot: [side * 7, 2 + up * 5 + Math.max(0, step), 0],
          };
        }),
        arms: hands.map((hand, i) => ({ elbow: [(i ? 1 : -1) * 15, (hand[1] + 40) / 2 - 3, hand[2] / 2 + 3], hand })),
      };
      const high = up * 22 * c.scale;
      const dx = s.phase === 'move' ? Math.sin(clamp(s.t / 0.9) * Math.PI) * 14 : 0;
      ctx.globalAlpha = 0.35;
      for (let i = 0; i < 3; i++) rect(c.x + dx - (16 - up * 5) * c.scale + i * 2, c.feet - 1 + i, (32 - up * 10) * c.scale - i * 4, 1, '#000');
      ctx.globalAlpha = 1;
      avatar.draw(ctx, c.x + dx, c.feet - high, c.scale, look, { move }, BACK);
      if (loaded || (!s.jump && s.phase === 'ready' && s.shot < m.spec.SHOTS)) {
        const last = s.shot % m.spec.BALLS === m.spec.BALLS - 1;
        const y = c.feet - high - lerp(38, 79, reach) * c.scale;
        ball(c.x, y, 6.5);
        if (last) for (let i = 0; i < 8; i++) rect(c.x + Math.cos(i * 0.785 + s.time * 3) * 10, y + Math.sin(i * 0.785 + s.time * 3) * 10, 1.5, 1.5, '#f9d56e');
      }
    }

    // The balls still in the rack, beside him.
    function stand(m, c, portrait) {
      const s = m.state, n = m.spec.BALLS;
      const left = s.shot >= m.spec.SHOTS ? 0 : n - (s.shot % n) - (s.phase === 'move' ? 0 : 1);
      const x = c.x - (portrait ? 70 : 58), y = c.feet - 24;
      rect(x - 4, y + 6, 38, 3, '#c9d1dc');
      for (const dx of [-2, 30]) rect(x + dx, y + 6, 3, 18, '#8890a0');
      for (let i = 0; i < left; i++) {
        const money = i === left - 1;
        ball(x + 3 + i * 12, y, 5);
        if (money) rect(x + i * 12, y - 9, 7, 2, '#f9d56e');
      }
    }

    // The arrow that says where the ball is being pushed.
    function pointer(s, c) {
      const a = (s.aim * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a);
      // Short of the basket, however close it is: the player has to judge the line.
      const long = Math.min(43, (c.release.y - c.hoopY) * 0.55);
      for (let d = 9; d < long - 6; d += 6) rect(c.release.x + dx * d - 1, c.release.y + dy * d - 1, 3, 3, '#fff');
      const tip = [c.release.x + dx * long, c.release.y + dy * long];
      for (const turn of [-0.7, 0.7]) { // the two strokes of the head
        const back = Math.atan2(-dy, -dx) + turn;
        line(tip[0], tip[1], tip[0] + Math.cos(back) * 8, tip[1] + Math.sin(back) * 8, 2.5, '#fff');
      }
    }

    // How far through the jump, with the stretch where the ball should leave.
    function timing(m, stage) {
      const s = m.state, { w, h, bottom, portrait } = stage;
      const wide = 90, x = portrait ? Math.round(w / 2) - 45 : w - wide - 8, y = h - bottom - 24;
      const half = Math.min(0.5, (m.spec.WINDOW * s.ease) / (s.jump ? s.jump.top * 2 : 1.1));
      rect(x - 1, y - 1, wide + 2, 7, '#14101c');
      rect(x, y, wide, 5, '#8c2f35');
      rect(x + wide * (0.5 - half), y, wide * half * 2, 5, '#3fb858');
      if (s.jump && !s.released) {
        const at = x + wide * clamp(s.jump.t / (s.jump.top * 2));
        poly([[at, y - 1], [at - 4, y - 8], [at + 4, y - 8]], '#fff');
      }
    }

    // One dot per ball of the contest, grouped by rack.
    function tally(m, stage) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait } = stage;
      const wide = spec.RACKS.length * (spec.BALLS * 6 + 5) - 5;
      const x = portrait ? Math.round((w - wide) / 2) : 8, y = h - bottom - (portrait ? 12 : 9);
      shade(x - 3, y - 3, wide + 6, 10);
      for (let i = 0; i < spec.SHOTS; i++) {
        const at = x + i * 6 + spec.rackOf(i) * 5;
        const money = spec.worth(i) > 1;
        const color = i < s.results.length ? (s.results[i] ? '#5be37d' : '#e8505b') : money ? '#f9d56e' : '#8890b0';
        rect(at, y, 4, 4, color);
        if (i === s.shot) rect(at, y + 5, 4, 1, '#fff');
      }
    }

    return function draw(m, look, stage, say) {
      const s = m.state, spec = m.spec, { w, h, hud, portrait } = stage;
      const c = court(stage);
      const coming = s.balls.find((b) => !b.counted);
      const goal = coming ? coming.from : s.basket;
      if (seen !== s || s.time === 0) { shown = goal; seen = s; }
      shown += (goal - shown) * 0.2;
      const x = c.hoopX(Math.abs(goal - shown) < 0.3 ? goal : shown);
      scenery(c, stage);
      const through = s.balls.find((b) => b.made && b.counted);
      const swish = through ? clamp((through.t - spec.FLIGHT * spec.SCORES_AT) / 0.45) : null;
      sized(x, c.hoopY, c.size, () => { basket(x, c.hoopY, swish); rim(x, c.hoopY, false); });
      const air = s.balls.map((b) => flying(b, spec, c));
      for (const p of air) if (p.through) ball(p.x, p.y, p.r);
      sized(x, c.hoopY, c.size, () => rim(x, c.hoopY, true));
      stand(m, c, portrait);
      shooter(m, look, c);
      for (const p of air) if (!p.through) ball(p.x, p.y, p.r);
      if (m.phase !== 'play') return;
      if ((s.jump && !s.released) || (s.phase === 'ready' && s.aim)) pointer(s, c);
      // How the last ball went: under the net, or clear of the basket on wide screens.
      if (s.flash) text(s.flash.text, portrait ? w / 2 : w * 0.2, portrait ? c.hoopY + 52 : 96, s.flash.good ? '#5be37d' : '#e8505b', 2, 'center');
      // The clock, red when it runs out.
      const seconds = Math.ceil(s.clock), cy = portrait ? hud + 2 : 6;
      shade(w / 2 - 20, cy - 3, 40, 17);
      text(`0:${String(seconds).padStart(2, '0')}`, w / 2, cy, seconds <= 8 ? '#e8505b' : '#f9d56e', 2, 'center');
      timing(m, stage);
      tally(m, stage);
      if (s.shot === 0) {
        const words = say(['HOLD TO JUMP', 'SLIDE TOWARDS THE BASKET', 'LET GO AT THE TOP'],
          ['HOLD SPACE OR THE MOUSE: JUMP', 'ARROWS OR DRAG: POINT AT IT', 'LET GO AT THE TOP']).map((l) => I18n.t(l));
        const wide = Math.max(...words.map((l) => l.length)) * 4 + 12;
        const at = portrait ? { x: w / 2, y: c.hoopY + 30 } : { x: w - wide / 2 - 5, y: 112 };
        shade(at.x - wide / 2, at.y - 4, wide, words.length * 9 + 4);
        words.forEach((l, i) => text(l, at.x, at.y + i * 9, '#fff', 1, 'center'));
      }
    };
  }

  root.HoopsArt = { create };
})(this);
