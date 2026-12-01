// What skateboarding looks like: the half-pipe seen from the side, the skater riding
// it and doing tricks above it, and what each swipe does. Rules in rules-skate.js.
(function (root) {
  'use strict';

  const TAU = Math.PI * 2, FRONT = Math.PI;
  const FLAT = 0.28;   // share of each half of the pipe that is flat
  const BEND = 0.97;   // how close to vertical the walls get

  // helpers: line, disc, poly, shade and outdoors of scenes.js.
  function create({ view, avatar, helpers }) {
    const { ctx, rect, text } = view;
    const { line, disc, poly, shade, outdoors } = helpers;
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;

    function pipe(stage) {
      const { w, h, portrait } = stage;
      const half = portrait ? Math.round(w * 0.42) : 104;
      const deep = portrait ? 96 : 50;
      const base = portrait ? Math.round(h * 0.75) : 142;
      const edge = 1 - Math.sqrt(1 - BEND * BEND);
      // Height of the ramp at p, -1 and 1 being the lips.
      const rise = (p) => {
        const k = clamp((Math.abs(p) - FLAT) / (1 - FLAT)) * BEND;
        return ((1 - Math.sqrt(1 - k * k)) / edge) * deep;
      };
      const at = (p) => ({ x: w / 2 + p * half, y: base - rise(p) });
      const slope = (p) => {
        const a = at(clamp(p - 0.03, -1, 1)), b = at(clamp(p + 0.03, -1, 1));
        return Math.atan2(b.y - a.y, b.x - a.x);
      };
      return { half, deep, base, at, slope, scale: portrait ? 1.15 : 0.68, metre: portrait ? 40 : 17 };
    }

    function ramp(c, stage) {
      const { w, h } = stage;
      const lip = c.base - c.deep;
      outdoors(c.base - c.deep * 0.3);
      const surface = [];
      for (let i = -30; i <= 30; i++) {
        const q = c.at(i / 30);
        surface.push([q.x, q.y]);
      }
      const outline = [[0, lip], ...surface, [w, lip], [w, h], [0, h]];
      ctx.save();
      ctx.beginPath();
      outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.clip();
      ctx.drawImage(Backdrops.floor(w, h - lip, 'wood'), 0, Math.round(lip));
      ctx.restore();
      for (let x = 4; x < w; x += 15) {
        const p = (x - w / 2) / c.half;
        const from = Math.abs(p) > 1 ? lip : c.at(p).y;
        rect(x, from + 5, 3, h - from, '#8a4a30');
      }
      for (let i = 1; i < surface.length; i++) line(...surface[i - 1], ...surface[i], 3, '#e8c58f');
      for (const side of [-1, 1]) {
        const x = w / 2 + side * c.half;
        rect(side < 0 ? 0 : x, lip - 1, side < 0 ? x : w - x, 3, '#e8c58f');
        disc(x, lip, 3, '#e4ebf7'); // the coping
      }
    }

    // The deck seen from the side at (0, 0) of the current frame; `flip` turns it over.
    function board(size, flip = 1, long = 1) {
      const wide = 30 * size * long, thick = Math.max(1, 4 * size * Math.abs(flip));
      const color = flip >= 0 ? '#d9283c' : '#f9d56e';
      line(-wide / 2, 0, wide / 2, 0, thick + 1.5, '#14101c');
      line(-wide / 2, 0, wide / 2, 0, thick, color);
      for (const side of [-1, 1]) {
        line(side * wide / 2, 0, side * (wide / 2 + 4 * size * long), -3 * size * flip, 2, color);
        const wy = (thick / 2 + 2.5 * size) * (flip >= 0 ? 1 : -1);
        disc(side * wide * 0.32, wy, Math.max(2, 3 * size), '#14101c');
        disc(side * wide * 0.32, wy, Math.max(1, 2 * size), '#f4f4f4');
      }
    }

    // crouch 0..1, arms out 0..1, grab 0..1 (a hand down to the board).
    function pose(crouch, out, grab = 0, tuck = 0) {
      const lift = -2 - crouch * 11;
      const left = [lerp(-14, -23, out), lerp(33, 45, out) + lift, 5];
      const right = [lerp(14, 23, out), lerp(33, 48, out) + lift, 5];
      const hand = [lerp(right[0], 8, grab), lerp(right[1], 6 + tuck * 8, grab), lerp(5, 10, grab)];
      return {
        lift, sway: 0, lean: 4 + crouch * 4 + grab * 5, spin: 0, roll: 0, gloves: false, props: [],
        legs: [-1, 1].map((side) => ({
          knee: [side * (11 + crouch * 5), 13 - crouch * 3 + tuck * 6, 5],
          foot: [side * 11, 2 + tuck * 8, 0],
        })),
        arms: [left, hand].map((p, i) => ({ elbow: [(i ? 1 : -1) * 17, (p[1] + 44 + lift) / 2 - 4, 3], hand: p })),
      };
    }

    // Skater and board with the wheels at (x, y), tipped `tilt`.
    function rider(look, c, x, y, tilt, { move, yaw = FRONT, flip = 1, long = 1, kick = 0, spin = 0 }) {
      const size = c.scale;
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.rotate(tilt);
      if (spin) { // head over heels around the middle of the body
        ctx.translate(0, -32 * size);
        ctx.rotate(spin);
        ctx.translate(0, 32 * size);
      }
      ctx.save();
      ctx.translate(0, -6 * size + kick);
      board(size, flip, long);
      ctx.restore();
      avatar.draw(ctx, 0, -8 * size, size, look, { move }, yaw);
      ctx.restore();
    }

    // Down on both knees, hands to the ramp; `down` 0..1 on the way down or back up.
    function kneel(down) {
      return {
        lift: -2 - down * 13, sway: 0, lean: 4 + down * 8, spin: 0, roll: 0, gloves: false, props: [],
        legs: [-1, 1].map((side) => ({
          knee: [side * lerp(10, 7, down), lerp(13, 2, down), lerp(5, 8, down)],
          foot: [side * lerp(11, 7, down), 2, lerp(0, -9, down)],
        })),
        arms: [-1, 1].map((side) => ({
          elbow: [side * lerp(17, 14, down), lerp(37, 25, down), lerp(3, 10, down)],
          hand: [side * lerp(21, 10, down), lerp(40, 15, down), lerp(5, 17, down)],
        })),
      };
    }

    function skater(m, look, c, stage) {
      const s = m.state, spec = m.spec;
      const lipAngle = c.slope(0.999);
      if (s.phase === 'ride') {
        const u = clamp(s.t / spec.RIDE), p = -s.side * Math.cos(Math.PI * u);
        const q = c.at(p);
        rider(look, c, q.x, q.y, c.slope(p), { move: pose(0.35, 0.35) });
      } else if (s.phase === 'air') {
        const k = clamp(s.k), side = s.side;
        const lip = c.at(side);
        const tall = Math.min(s.high * c.metre, lip.y - stage.hud - 62 * c.scale);
        const x = lip.x - side * Math.sin(k * Math.PI) * 24 * c.scale;
        const y = lip.y - 4 * k * (1 - k) * tall;
        // Leaves and meets the wall nose along it; level at the top.
        const tilt = -side * Math.abs(lipAngle) * Math.cos(k * Math.PI) ** 2;
        const t = s.combo, q = t ? clamp(t.turn) : 0, bell = Math.sin(q * Math.PI);
        let options = { move: pose(0.25, 0.8) };
        if (t && t.dir === 'up') options = { move: pose(0.25 + bell * 0.75, 0.9, bell, bell) };
        else if (t && t.dir === 'left') options = { move: pose(0.2 + bell * 0.5, 1, 0, bell), flip: Math.cos(q * TAU * 2), kick: bell * 9 * c.scale };
        else if (t && t.dir === 'right') options = { move: pose(0.4, 0.7), yaw: FRONT + q * TAU, long: Math.max(0.25, Math.abs(Math.cos(q * TAU))) };
        else if (t) options = { move: pose(bell, 0.5, 0, bell * 0.8), spin: -side * q * TAU };
        if (t && t.result === null) { // the air standing still around him
          for (let i = 1; i < 4; i++) {
            ctx.globalAlpha = 0.5 - i * 0.12;
            for (const dx of [-24, 18]) rect(x + dx * c.scale, y - (62 + i * 10) * c.scale, 2, 8 * c.scale, '#fff');
          }
          ctx.globalAlpha = 1;
        }
        rider(look, c, x, y, tilt, options);
      } else if (s.phase === 'fall') {
        // He comes down on his knees by the wall he left, slides to the flat and gets up,
        // while the board rolls off on its own.
        const slid = clamp(s.t / 0.8), p = s.side * lerp(0.62, 0.2, 1 - (1 - slid) ** 2);
        const q = c.at(p);
        const away = c.at(-s.side * clamp(s.t * 0.6, 0, 0.75));
        ctx.save();
        ctx.translate(Math.round(away.x), Math.round(away.y - 6 * c.scale));
        ctx.rotate(c.slope(-s.side * clamp(s.t * 0.6, 0, 0.75)));
        board(c.scale);
        ctx.restore();
        const down = 1 - clamp((s.t - (spec.FALL - 0.45)) / 0.4);
        ctx.save();
        ctx.translate(Math.round(q.x), Math.round(q.y));
        ctx.rotate(c.slope(p) * 0.7);
        avatar.draw(ctx, 0, 0, c.scale, look, { move: kneel(down) }, -s.side * (Math.PI / 2 + 0.5));
        ctx.restore();
        if (s.t < 0.7) {
          for (let i = 0; i < 8; i++) rect(q.x + s.side * (8 + s.t * 40 + (i % 4) * 5) * c.scale, q.y - (i % 3) * 4 - s.t * 12, 3, 3, '#e8c58f');
        }
      } else {
        const p = s.side * -Math.cos(Math.PI * clamp(s.t / 0.8) * 0.5), q = c.at(p);
        rider(look, c, q.x, q.y, c.slope(p), { move: pose(0.1, 1) });
      }
    }

    const WAY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    function arrow(x, y, dir, size, color) {
      const [dx, dy] = WAY[dir];
      line(x - dx * 4 * size, y - dy * 4 * size, x + dx * 2 * size, y + dy * 2 * size, 2 * size, color);
      poly([[x + dx * 6 * size, y + dy * 6 * size], [x + (dx + dy * 4) * size, y + (dy + dx * 4) * size], [x + (dx - dy * 4) * size, y + (dy - dx * 4) * size]], color);
    }

    // The four tricks to choose from.
    function trickPad(m, stage) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait } = stage;
      const wide = portrait ? 82 : 74, rows = portrait ? 2 : 1;
      const cols = portrait ? 2 : 4, x0 = Math.round((w - cols * wide - (cols - 1) * 3) / 2);
      const y0 = h - bottom - rows * 17 - 6;
      const late = s.k > spec.LATEST;
      ['up', 'down', 'left', 'right'].forEach((dir, i) => {
        const x = x0 + (i % cols) * (wide + 3), y = y0 + Math.floor(i / cols) * 17;
        const color = late ? '#778' : '#fff';
        shade(x, y, wide, 15, 0.8);
        arrow(x + 8, y + 7, dir, 1, color);
        text(spec.TRICKS[dir].name, x + 17, y + 5, color);
      });
    }

    // The three gestures to repeat: done ones green, the next one lit, a miss red.
    function sequence(m, stage) {
      const s = m.state, spec = m.spec, t = s.combo, { w, h, bottom, portrait } = stage;
      const box = portrait ? 38 : 28, gap = 6;
      const x0 = Math.round((w - spec.STEPS * box - (spec.STEPS - 1) * gap) / 2);
      const y = h - bottom - box - (portrait ? 14 : 5);
      const name = spec.TRICKS[t.dir].name;
      const said = I18n.t(name);
      shade(w / 2 - said.length * 2 - 5, y - 13, said.length * 4 + 10, 11);
      text(name, w / 2, y - 10, '#f9d56e', 1, 'center');
      t.arrows.forEach((dir, i) => {
        const x = x0 + i * (box + gap);
        const hit = i < t.done, next = i === t.done && t.result === null, lost = i === t.done && t.result === 'lost';
        const grow = next ? 2 : 0;
        rect(x - 2 - grow, y - 2 - grow, box + 4 + grow * 2, box + 4 + grow * 2, next ? '#fff' : '#14101c');
        rect(x - grow, y - grow, box + grow * 2, box + grow * 2, hit ? '#2f9e5a' : lost ? '#c22f3f' : '#1c1c34');
        arrow(x + box / 2, y + box / 2, dir, portrait ? 2.4 : 1.8, hit || lost || next ? '#fff' : '#8890b0');
      });
    }

    return function draw(m, look, stage, say) {
      const s = m.state, { w, hud, portrait } = stage;
      const c = pipe(stage);
      ramp(c, stage);
      skater(m, look, c, stage);
      if (m.phase !== 'play') return;
      // Points so far, with the ones still in the air.
      const y = portrait ? hud + 2 : 6;
      shade(w / 2 - 30, y - 3, 60, 17);
      text(String(s.score), w / 2, y, '#f9d56e', 2, 'center');
      if (s.phase !== 'air') return;
      if (s.combo) sequence(m, stage);
      else trickPad(m, stage);
      if (s.score === 0 && s.falls === 0) { // until the first one is in
        const words = s.combo ? say('REPEAT THE THREE ARROWS', 'REPEAT THE THREE ARROWS')
          : say('SWIPE TO CHOOSE A TRICK', 'ARROWS OR DRAG: CHOOSE A TRICK');
        const str = I18n.t(words);
        const at = portrait ? hud + 24 : 28;
        shade(w / 2 - str.length * 2 - 5, at - 3, str.length * 4 + 10, 11);
        text(words, w / 2, at, '#fff', 1, 'center');
      }
    };
  }

  root.SkateArt = { create };
})(this);
