// What surfing looks like: the rider from behind inside the tube, the wall he carves,
// the shells and rocks coming, and the way out that closes. Rules in rules-skill.js.
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const R = 3;               // radius of the tube
  const NEAR = 5;            // how far from the camera the rider is
  const PER_METRE = 0.5;     // depth drawn for each metre of the ride
  const FAR = 36;            // nothing is drawn beyond
  const BAND = 4;            // metres of each ring of water
  const CLIMB = 1.3;         // radians up the wall at the edge of it
  const BACK = 0.55;         // yaw of the rider: his back, a little side on
  // Water of the wall, from near the camera to the light at the end: two shades in turn.
  const WALL = [
    ['#0a4478', '#0d5088'], ['#0f5f94', '#126da2'], ['#167eae', '#1a8cb8'],
    ['#2099bc', '#28a8c4'], ['#34bac9', '#44c6cf'], ['#5fd3d6', '#7bdedb'],
  ];
  const EYE = 0.55;          // height of the camera above the middle of the tube
  const SUNSET = ['#64498f', '#9a5590', '#d46a78', '#f08c5a', '#f8b45a', '#fbd57a'];

  // helpers: line, disc, poly and shade of scenes.js.
  function create({ view, avatar, helpers }) {
    const { ctx, rect, text } = view;
    const { line, disc, poly, shade } = helpers;
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
    const wrap = (v, size) => ((v % size) + size) % size;
    const hash = (n) => Math.abs(Math.sin(n * 127.1) * 43758.5) % 1;

    // The camera, behind and above the rider, leaning with him.
    function camera(s, stage) {
      const { w, h, portrait } = stage;
      const unit = portrait ? w * 0.165 : 30; // px for each unit at the rider
      const tall = portrait ? 2 : 1;          // upright screens stretch the tube
      const middle = portrait ? Math.round(h * 0.33) : 62;
      const bend = Math.sin(s.x * 0.022) * (portrait ? 16 : 34);
      const x = R * Math.sin(s.p * CLIMB) * 0.45;
      // The centre line of the tube at depth z, which curves away.
      const axis = (z) => w / 2 + bend * Math.max(0, 1 - NEAR / z);
      const scale = (z) => (unit * NEAR) / z;
      // The point of the wall at angle a (0 the bottom, to the right) and depth z.
      const at = (a, z, in_ = 1) => ({
        x: axis(z) + (R * in_ * Math.sin(a) - x) * scale(z),
        y: middle + (R * in_ * Math.cos(a) + EYE) * scale(z) * tall,
      });
      return { unit, tall, middle, axis, scale, at, centre: (z) => ({ x: axis(z) - x * scale(z), y: middle + EYE * scale(z) * tall }) };
    }

    function oval(cx, cy, rx, ry, color) {
      const { h } = view.layout;
      const from = Math.max(0, Math.floor(cy - ry)), to = Math.min(h, Math.ceil(cy + ry));
      for (let y = from; y < to; y++) {
        const k = (y + 0.5 - cy) / ry;
        if (Math.abs(k) >= 1) continue;
        const half = Math.round(rx * Math.sqrt(1 - k * k));
        rect(cx - half, y, half * 2, 1, color);
      }
    }

    // The ring of water at depth z, as seen.
    function ring(c, z, color) {
      const p = c.centre(z), r = R * c.scale(z);
      oval(p.x, p.y, r, r * c.tall, color);
    }

    // The wall in rings that rush past, lighter towards the way out.
    function tube(s, c, stage, hole) {
      const { w, h } = stage;
      rect(0, 0, w, h, WALL[0][0]);
      for (let i = Math.floor(s.x / BAND) - 2; i < Math.floor(s.x / BAND) + 20; i++) {
        const z = NEAR + (i * BAND - s.x) * PER_METRE;
        if (z < 2 || z > FAR || R * c.scale(z) < hole * 1.15) continue;
        const light = Math.min(WALL.length - 1, Math.floor(Math.max(0, z - 3) / 2.2));
        ring(c, z, WALL[light][wrap(i, 2)]);
      }
    }

    // The flat water he came in on, streaks along the wall and the lip pouring over.
    function water(s, c) {
      const edge = [];
      for (let i = -6; i <= 6; i++) { const p = c.at((i / 6) * 0.8, 2.6); edge.push([p.x, p.y]); }
      const far = [0.8, -0.8].map((a) => { const p = c.at(a, 24); return [p.x, p.y]; });
      ctx.globalAlpha = 0.26;
      poly([far[1], ...edge, far[0]], '#03203f');
      ctx.globalAlpha = 1;
      // The face of the wave, on the left, catches the light; ribs of water run up it.
      const arc = (from, to, z, in_ = 1) => Array.from({ length: 9 }, (_, i) => c.at(from + ((to - from) * i) / 8, z, in_));
      ctx.globalAlpha = 0.16;
      poly([...arc(-0.8, -2.2, 2.6), ...arc(-2.2, -0.8, 22)].map((p) => [p.x, p.y]), '#7ff0e0');
      ctx.globalAlpha = 1;
      for (let n = 0; n < 7; n++) {
        const z = NEAR + wrap(n * 3.1 - s.x * PER_METRE, 21.7) - 2;
        if (z < 3) continue;
        const rib = arc(-0.85, -2.1, z, 0.99);
        for (let i = 1; i < rib.length; i++) {
          const a = rib[i - 1], b = c.at(-0.85 - (1.25 * i) / 8, z + i * 0.22, 0.99);
          line(a.x, a.y, b.x, b.y, z < 8 ? 2 : 1, i < 3 ? '#2f9fc0' : i < 6 ? '#55c8d4' : '#a6ecec');
          rib[i] = b;
        }
      }
      // Foam where the walls meet the flat water, rushing past.
      for (const side of [-0.8, 0.8]) {
        for (let n = 0; n < 14; n++) {
          const z = NEAR + wrap(n * 1.5 - s.x * PER_METRE * 1.15, 21) - 2.2;
          if (z < 2.7) continue;
          const p = c.at(side, z, 0.99), q = c.at(side, z + 0.9, 0.99);
          line(p.x, p.y, q.x, q.y, z < 7 ? 3 : z < 12 ? 2 : 1, n % 3 ? '#bdf2f4' : '#fff');
          if (z < 11) disc(Math.round(p.x), Math.round(p.y - 1), n % 3 ? 2 : 3, '#eafcff');
        }
      }
      const run = (n, len, speed) => NEAR + wrap(n * len - s.x * speed, 22) * 1 - 2.4;
      for (let n = 0; n < 46; n++) {
        const a = hash(n) * TAU - Math.PI;
        const z = run(n, 3.7, PER_METRE * 1.25);
        const far_ = Math.min(FAR, z + 1.2 + hash(n + 5) * 2);
        if (z < 2.6) continue;
        const p = c.at(a, z, 0.99), q = c.at(a, far_, 0.99);
        const floor = Math.abs(a) < 0.8, roof = Math.abs(a) > 2.2;
        const color = roof ? '#eafcff' : floor ? '#2f79ac' : n % 3 ? '#5fd0da' : '#a6ecec';
        line(p.x, p.y, q.x, q.y, z < 7 ? 2 : 1, color);
      }
      // The sunset on the water, in a path from the way out.
      for (let n = 0; n < 16; n++) {
        const z = run(n, 1.4, PER_METRE);
        if (z < 3) continue;
        const p = c.at(Math.sin(n * 5 + s.time * 3) * 0.12, z, 0.99);
        const wide = Math.max(2, c.scale(z) * (0.25 + hash(n) * 0.3));
        rect(p.x - wide / 2, p.y, wide, 1, n % 3 ? '#f8b45a' : '#fff0b8');
      }
      // Water falling from the lip, on the open side.
      for (let n = 0; n < 24; n++) {
        const z = 4 + hash(n * 3) * 12;
        const fall = wrap(s.time * (0.7 + hash(n) * 0.6) + hash(n + 9), 1);
        const p = c.at(2.5 - fall * 0.9, z, 0.96), q = c.at(2.5 - fall * 0.9 - 0.18, z, 0.96);
        line(p.x, p.y, q.x, q.y, 1 + (z < 8), n % 4 ? '#bdf2f4' : '#fff');
      }
    }

    // The way out: the evening outside, ringed with foam that closes in.
    function exit(s, c, hole) {
      const { x, y } = c.centre(FAR), ry = hole * (c.tall > 1 ? 1.25 : 0.82);
      oval(x, y, hole + 2, ry + 2, '#8ce4ec');
      for (let row = Math.floor(-ry); row < ry; row++) {
        const k = (row + 0.5) / ry, half = Math.round(hole * Math.sqrt(Math.max(0, 1 - k * k)));
        const color = k > 0.18 ? '#2c5a9c' : SUNSET[Math.min(5, Math.floor(((k + 1) / 1.19) * 6))];
        rect(x - half, y + row, half * 2, 1, color);
      }
      const sun = Math.max(2, Math.round(hole * 0.24));
      disc(Math.round(x + hole * 0.2), Math.round(y), sun, '#fff0b8');
      rect(x - hole * 0.6, y + ry * 0.2, hole * 1.2, 1, '#fff0b8');
      for (let i = 1; i < 6; i++) rect(x + Math.sin(i * 4 + s.time * 3) * hole * 0.2, y + ry * (0.2 + i * 0.13), hole * 0.3, 1, '#f8b45a');
      const foam = 30, shut = 1 - clamp(s.gap / 0.35);
      for (let i = 0; i < foam; i++) {
        const a = (i / foam) * TAU, wob = Math.sin(s.time * 9 + i * 2.3);
        const out = 1.02 + wob * 0.06 - shut * 0.14 * hash(i);
        const upper = Math.sin(a) < 0.3;
        const size = Math.round((upper ? 2.5 : 1.5) + shut * 3 * hash(i + 2) + wob * 0.8);
        disc(Math.round(x + Math.cos(a) * hole * out), Math.round(y + Math.sin(a) * ry * out), Math.max(1, size), i % 3 ? '#eafcff' : '#bdf2f4');
      }
    }

    // Which way the wall runs on screen at angle a.
    const slope = (c, a, z) => {
      const p = c.at(a - 0.05, z), q = c.at(a + 0.05, z);
      return Math.atan2(q.y - p.y, q.x - p.x);
    };

    function shell(size, time) {
      const y = -11 - Math.sin(time * 6) * 2;
      const pts = [[0, y + 8]];
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        const r = i % 2 ? 10 : 11.5;
        pts.push([Math.cos(a) * r, y + 1 + Math.sin(a) * r]);
      }
      const grown = (k) => pts.map(([px, py]) => [px * k * size, (y + (py - y) * k) * size]);
      poly(grown(1.28), '#14101c');
      poly(grown(1), '#f9d56e');
      for (const dx of [-6, 0, 6]) line(0, (y + 7) * size, dx * size, (y - 7) * size, Math.max(1, 1.4 * size), '#f39c4a');
      rect(-5 * size, (y - 6) * size, 3 * size, 3 * size, '#fff6d0');
    }

    function rock(size) {
      const shape = [[-16, 1], [-11, -13], [-4, -9], [1, -23], [8, -12], [12, -15], [17, 1]];
      poly(shape.map(([x, y]) => [x * size * 1.14, y * size * 1.14 + size]), '#14101c');
      poly(shape.map(([x, y]) => [x * size, y * size]), '#5a3a72');
      poly([[1, -23], [8, -12], [5, -2], [-2, -10]].map(([x, y]) => [x * size, y * size]), '#8a5a9a');
      for (let i = -3; i <= 3; i++) disc(Math.round(i * 5.5 * size), Math.round((i % 2) * 1.5 * size), Math.max(1, Math.round(3.2 * size)), i % 2 ? '#eafcff' : '#bdf2f4');
    }

    function thing(s, c, t) {
      const z = NEAR + (t.d - s.x) * PER_METRE;
      if (t.gone || z < 3.2 || z > FAR - 2) return;
      const a = t.p * CLIMB, p = c.at(a, z, 0.98);
      // A little larger than life, to be seen from afar.
      const size = (c.scale(z) / c.unit) ** 0.62 * (c.tall > 1 ? 1.25 : 1.1);
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y));
      ctx.rotate(slope(c, a, z) * 0.85);
      if (t.rock) rock(size); else shell(size, s.time + t.d);
      ctx.restore();
    }

    // The board seen from behind and above, its nose ahead.
    function board(size) {
      const shape = [[-7, 9], [-10, -1], [-9, -13], [-4, -25], [0, -29], [4, -25], [9, -13], [10, -1], [7, 9]];
      poly(shape.map(([x, y]) => [x * size * 1.16, (y + 9) * size * 1.12 - 9 * size]), '#14101c');
      poly(shape.map(([x, y]) => [x * size, y * size]), '#f9d56e');
      rect(-1.5 * size, -26 * size, 3 * size, 34 * size, '#e8505b');
      rect(-7 * size, -12 * size, 2 * size, 14 * size, '#fff6d0');
    }

    function rider(s, c, look, person) {
      const size = c.tall > 1 ? c.unit / 40 : 0.58;
      const a = s.p * CLIMB, p = c.at(a, NEAR, 0.98);
      const lean = slope(c, a, NEAR) * 0.55;
      if (s.down > 0) {
        for (let i = 0; i < 44; i++) {
          disc(Math.round(p.x + Math.cos(i * 2.4) * (i % 8) * 5.5 * size), Math.round(p.y - 14 * size + Math.sin(i * 1.7) * 22 * size), 2 + (i % 3), i % 3 ? '#fff' : '#bdf2f4');
        }
        ctx.save(); // the board, thrown clear
        ctx.translate(Math.round(p.x + 22 * size), Math.round(p.y - Math.abs(Math.sin(s.down * 3)) * 40 * size));
        ctx.rotate(s.down * 9);
        board(size);
        ctx.restore();
        return;
      }
      // The wake, back towards the camera, and the spray off the rail he leans on.
      for (let i = 1; i < 13; i++) {
        const z = NEAR - i * 0.16, w = c.at(a - s.side * i * 0.035, z, 0.99);
        for (const side of [-1, 1]) {
          disc(Math.round(w.x + side * i * 1.5 * size + Math.sin(s.time * 13 + i) * 1.5), Math.round(w.y), Math.max(1, Math.round((4 - i / 4) * size)), i % 2 ? '#fff' : '#bdf2f4');
        }
      }
      const hard = clamp(Math.abs(s.side) / 1.4);
      for (let i = 0; i < Math.round(22 * hard); i++) {
        const t = wrap(s.time * 2.4 + i / 22, 1), way = -Math.sign(s.side);
        rect(p.x + way * (8 + t * 34) * size, p.y - Math.sin(t * Math.PI) * (10 + (i % 5) * 5) * size, 2, 2, '#fff');
      }
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y - 3));
      ctx.rotate(lean + s.side * 0.14);
      board(size);
      person(look, Poses.kinds.surf(0.6 + hard * 0.35, Math.sin(s.time * 3.4) * 1.5), 0, -5 * size, size, BACK);
      ctx.restore();
    }

    // How open the tube still is.
    function meter(s, x, y) {
      const wide = 84, color = s.gap > 0.5 ? '#3fff7f' : s.gap > 0.3 ? '#f9d56e' : '#ff3a4a';
      const word = I18n.t('TUBE'), long = word.length * 4 + 6;
      const left = Math.round(x - (wide + long) / 2);
      shade(left - 4, y - 3, wide + long + 8, 11, 0.7);
      text('TUBE', left, y, '#fff');
      rect(left + long, y, wide, 5, '#14101c');
      rect(left + long, y, wide * clamp(s.gap), 5, color);
    }

    return function draw(m, look, stage, person) {
      const s = m.state, spec = m.spec, { w, h, portrait, hud } = stage;
      const c = camera(s, stage);
      const hole = (portrait ? w * 0.2 : 34) * (0.22 + 0.78 * clamp(s.gap));
      tube(s, c, stage, hole);
      water(s, c);
      exit(s, c, hole);
      const ahead = s.things.filter((t) => t.d >= s.x).sort((p, q) => q.d - p.d);
      for (const t of ahead) thing(s, c, t);
      rider(s, c, look, person);
      for (const t of s.things) if (t.d < s.x) thing(s, c, t); // already past: in front of him
      // The wave coming down on him.
      const shut = s.down > 0 && s.flash && s.flash.text === 'THE TUBE SHUT!';
      if (shut) {
        ctx.globalAlpha = clamp(s.down - 0.8) * 0.85;
        rect(0, 0, w, h, '#bdf2f4');
        ctx.globalAlpha = 1;
      }
      if (m.phase !== 'play') return;
      const cx = portrait ? w / 2 : 62; // beside the way out
      shade(cx - 52, hud - 4, 104, 26, 0.65);
      text(`${Math.round(s.points)} PTS`, cx, hud, '#f9d56e', 2, 'center');
      text(`${Math.round(s.v * 3.6)} KM/H - ${Math.max(0, Math.ceil(spec.WAVE - s.time))}S`, cx, hud + 14, '#fff', 1, 'center');
      meter(s, cx, hud + 28);
      if (s.gap < 0.3 && s.down <= 0 && Math.floor(s.time * 5) % 2) text('THE TUBE IS CLOSING!', cx, hud + 40, '#ff8890', 1, 'center');
    };
  }

  root.SurfArt = { create };
})(this);
