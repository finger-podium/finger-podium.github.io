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
      poly([[0, lip], ...surface, [w, lip], [w, h], [0, h]], '#8a5a34');
      for (let x = 4; x < w; x += 15) {
        const p = (x - w / 2) / c.half;
        const from = Math.abs(p) > 1 ? lip : c.at(p).y;
        rect(x, from + 5, 3, h - from, '#6e4426');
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

    function skater(m, look, c, stage) {
      const s = m.state, spec = m.spec;
      const lipAngle = c.slope(0.999);
      if (s.phase === 'ride') {
        const u = clamp(s.t / spec.RIDE), p = -s.side * Math.cos(Math.PI * u);
        const q = c.at(p);
        const crouch = s.holding !== null ? 0.9 : s.pump !== null ? 0.05 : 0.35;
        rider(look, c, q.x, q.y, c.slope(p), { move: pose(crouch, 0.35) });
      } else if (s.phase === 'air') {
        const k = clamp(s.t / s.airTime), side = s.side;
        const lip = c.at(side);
        const tall = Math.min(s.high * c.metre, lip.y - stage.hud - 62 * c.scale);
        const x = lip.x - side * Math.sin(k * Math.PI) * 24 * c.scale;
        const y = lip.y - 4 * k * (1 - k) * tall;
        // Leaves and meets the wall nose along it; level at the top.
        const tilt = -side * Math.abs(lipAngle) * Math.cos(k * Math.PI) ** 2;
        const t = s.trick, q = t ? clamp(t.t / t.time) : 0, bell = Math.sin(q * Math.PI);
        let options = { move: pose(0.25, 0.8) };
        if (t && t.dir === 'up') options = { move: pose(0.25 + bell * 0.75, 0.9, bell, bell) };
        else if (t && t.dir === 'left') options = { move: pose(0.2 + bell * 0.5, 1, 0, bell), flip: Math.cos(q * TAU * 2), kick: bell * 9 * c.scale };
        else if (t && t.dir === 'right') options = { move: pose(0.4, 0.7), yaw: FRONT + q * TAU, long: Math.max(0.25, Math.abs(Math.cos(q * TAU))) };
        else if (t) options = { move: pose(bell, 0.5, 0, bell * 0.8), spin: -side * q * TAU };
        rider(look, c, x, y, tilt, options);
      } else if (s.phase === 'fall') {
        const q = c.at(s.side * 0.15), k = clamp(s.t / 0.35);
        // Down on the ramp, while the board rolls off on its own.
        ctx.save();
        ctx.translate(Math.round(c.at(-s.side * clamp(s.t * 0.6, 0, 0.7)).x), Math.round(c.at(-s.side * clamp(s.t * 0.6, 0, 0.7)).y - 6 * c.scale));
        board(c.scale);
        ctx.restore();
        ctx.save();
        ctx.translate(q.x, q.y - 9 * c.scale);
        ctx.rotate(s.side * (Math.PI / 2) * k);
        avatar.draw(ctx, 0, 24 * c.scale * k, c.scale, look, { move: pose(0.6, 0.9) }, FRONT);
        ctx.restore();
        for (let i = 0; i < 4; i++) rect(q.x + Math.cos(s.time * 7 + i * 1.57) * 14, q.y - 30 * c.scale + Math.sin(s.time * 7 + i * 1.57) * 4, 3, 3, '#f9d56e');
      } else {
        const p = s.side * -Math.cos(Math.PI * clamp(s.t / 0.8) * 0.5), q = c.at(p);
        rider(look, c, q.x, q.y, c.slope(p), { move: pose(0.1, 1) });
      }
    }

    // Where along the ride to let go.
    function pumpBar(m, stage, say) {
      const s = m.state, spec = m.spec, { w, h, bottom } = stage;
      const wide = 110, x = Math.round((w - wide) / 2), y = h - bottom - 14;
      const half = spec.PUMP_WIDTH * s.ease * 0.4;
      rect(x - 1, y - 1, wide + 2, 7, '#14101c');
      rect(x, y, wide, 5, '#555a78');
      rect(x + wide * (spec.PUMP_AT - spec.PUMP_WIDTH * s.ease), y, wide * spec.PUMP_WIDTH * s.ease * 2, 5, '#c9a227');
      rect(x + wide * (spec.PUMP_AT - half), y, wide * half * 2, 5, '#3fb858');
      const at = x + wide * clamp(s.t / spec.RIDE);
      poly([[at, y - 1], [at - 4, y - 8], [at + 4, y - 8]], '#fff');
      const word = s.pump !== null ? null : s.holding !== null ? say('LET GO IN THE GREEN', 'LET GO IN THE GREEN')
        : say('HOLD, LET GO IN THE GREEN', 'HOLD SPACE, LET GO IN THE GREEN');
      if (word) {
        const str = I18n.t(word);
        shade(w / 2 - str.length * 2 - 5, y - 21, str.length * 4 + 10, 11);
        text(word, w / 2, y - 18, s.holding !== null ? '#5be37d' : '#fff', 1, 'center');
      }
    }

    // The four tricks, how long each takes against the air left, and the one under way.
    function trickPad(m, stage) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait } = stage;
      const wide = portrait ? 82 : 74, rows = portrait ? 2 : 1;
      const left = Math.max(0, s.airTime - s.t);
      const cols = portrait ? 2 : 4, x0 = Math.round((w - cols * wide - (cols - 1) * 3) / 2);
      const y0 = h - bottom - rows * 17 - 9;
      ['up', 'down', 'left', 'right'].forEach((dir, i) => {
        const trick = spec.TRICKS[dir];
        const x = x0 + (i % cols) * (wide + 3), y = y0 + Math.floor(i / cols) * 17;
        const doing = s.trick && s.trick.dir === dir;
        const fits = trick.time <= left;
        shade(x, y, wide, 15, 0.8);
        if (doing) rect(x, y + 13, wide * clamp(s.trick.t / s.trick.time), 2, '#5be37d');
        else rect(x, y + 13, wide * Math.min(1, trick.time / spec.airTime(spec.HIGH)), 2, fits ? '#f9d56e' : '#8c2f35');
        const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
        const ax = x + 8, ay = y + 6, color = doing ? '#5be37d' : fits ? '#fff' : '#778';
        line(ax - dx * 4, ay - dy * 4, ax + dx * 3, ay + dy * 3, 2, color);
        poly([[ax + dx * 6, ay + dy * 6], [ax + dx + dy * 4, ay + dy + dx * 4], [ax + dx - dy * 4, ay + dy - dx * 4]], color);
        text(trick.name, x + 17, y + 4, color);
      });
      // The air left before the board has to be under the feet again.
      const bar = 110, bx = Math.round((w - bar) / 2);
      rect(bx - 1, y0 - 8, bar + 2, 5, '#14101c');
      rect(bx, y0 - 7, bar * clamp(left / spec.airTime(spec.HIGH)), 3, left < 0.45 ? '#e8505b' : '#4fc3f7');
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
      if (s.phase === 'air') {
        const held = s.landed.reduce((sum, l) => sum + l.points, 0);
        if (held) text(`+${held}`, w / 2, y + 18, '#5be37d', 2, 'center');
        trickPad(m, stage);
        if (s.airs === 0 && !s.landed.length && !s.trick) {
          const words = say('SWIPE FOR A TRICK', 'ARROWS OR DRAG: TRICK');
          const str = I18n.t(words);
          const at = portrait ? hud + 38 : 28;
          shade(w / 2 - str.length * 2 - 5, at - 3, str.length * 4 + 10, 11);
          text(words, w / 2, at, '#fff', 1, 'center');
        }
      } else if (s.phase === 'ride') pumpBar(m, stage, say);
    };
  }

  root.SkateArt = { create };
})(this);
