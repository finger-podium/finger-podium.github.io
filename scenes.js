// What the newer events look like: one drawing function per event, with its own
// gauges. The rules live in rules-*.js.
(function (root) {
  'use strict';

  const SKINS = [['#e0a070', '#3a2418'], ['#c98a5c', '#6b3e1d'], ['#e0a070', '#111111'],
    ['#f0c090', '#222222'], ['#8d5a3b', '#0d0a08'], ['#d99a6c', '#c9a227']];
  const SIDE = Math.PI / 2;   // yaw of an athlete heading right
  const FRONT = Math.PI;
  const TAU = Math.PI * 2;

  function create({ view, avatar }) {
    const { ctx, rect, text } = view;
    const { kinds } = Poses;
    const space = Scene3d.create(view); // for the events seen from behind
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;

    // Sizes that depend on the screen.
    function stage() {
      const { w, h, horizon, portrait, top, bottom } = view.layout;
      const scale = portrait ? 1.25 : 1;
      return {
        w, h, top, bottom, portrait, horizon, scale, ppm: 40 * scale,
        ground: portrait ? Math.round(h * 0.72) : 142,
        hud: top + 24, // first free row under the HUD
      };
    }

    // ---------- Drawing helpers ----------

    function line(x0, y0, x1, y1, size, color) {
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let i = 0; i <= steps; i++) {
        rect(x0 + ((x1 - x0) * i) / steps - size / 2, y0 + ((y1 - y0) * i) / steps - size / 2, size, size, color);
      }
    }
    function disc(cx, cy, r, color) {
      for (let dy = -r; dy < r; dy++) {
        const half = Math.round(Math.sqrt(r * r - (dy + 0.5) ** 2));
        rect(cx - half, cy + dy, half * 2, 1, color);
      }
    }
    function poly(points, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](Math.round(x), Math.round(y)));
      ctx.closePath();
      ctx.fill();
    }
    function shade(x, y, w, h, alpha = 0.72) {
      ctx.globalAlpha = alpha;
      rect(x, y, w, h, '#10101c');
      ctx.globalAlpha = 1;
    }
    const wrap = (v, size) => ((v % size) + size) % size;

    // Sky with stands down to `base`, scrolled by `scroll` pixels.
    function outdoors(base, scroll = 0) {
      const { w, h } = stage();
      rect(0, 0, w, Math.max(0, base * 0.55), '#3b6fd4');
      rect(0, base * 0.55, w, Math.max(0, h - base * 0.55), '#6fa8ee');
      for (let i = -1; i < w / 16 + 1; i++) {
        const n = i + Math.floor(scroll / 16);
        const x = i * 16 - wrap(scroll, 16), tall = 24 + wrap(n * 7, 13);
        rect(x, base - tall, 16, tall, n % 2 ? '#51669c' : '#44588a');
        for (let k = 0; k < 8; k++) {
          rect(x + 2 + wrap(k * 5 + n * 3, 12), base - tall + 3 + wrap(k * 7 + n, tall - 6), 2, 2,
            ['#f9d56e', '#f4f4f4', '#e8505b', '#5be37d'][wrap(n + k, 4)]);
        }
      }
    }
    function indoors(base) {
      const { w, h } = stage();
      rect(0, 0, w, h, '#241b38');
      for (let i = 0; i < 160; i++) rect(wrap(i * 37, w), wrap(i * 23, Math.max(10, base - 8)), 2, 2, '#56407a');
    }
    // Ripples on water between two heights, sliding with `scroll`.
    function water(from, to, scroll = 0) {
      const { w } = stage();
      rect(0, from, w, to - from, '#2b7fc9');
      for (let i = 0; i < (to - from) * w / 700; i++) {
        rect(wrap(i * 53 - scroll * (0.4 + (i % 3) * 0.3), w + 12) - 12, from + 2 + wrap(i * 17, Math.max(1, to - from - 4)), 7, 1, '#8fd0f4');
      }
    }

    let touching = true;
    // Prompts name the finger gesture on phones and the key on computers.
    const say = (finger, key) => (touching ? finger : key);

    const looks = new Map();
    function lookOf(a, i) {
      const key = `${a.country}${i}${a.name}`;
      if (!looks.has(key)) {
        looks.set(key, {
          skin: SKINS[i % 6][0], hair: SKINS[i % 6][1], kit: Countries.byId(a.country).kit,
          name: a.name === 'YOU' ? '' : a.name, number: String(a.isPlayer ? 10 : i + 1),
          country: a.country, headband: a.isPlayer,
        });
      }
      return looks.get(key);
    }
    const person = (look, move, x, y, scale, yaw = SIDE) =>
      avatar.draw(ctx, x, y, scale, look, { move }, yaw);

    // A gauge: label, bar filled to `value` and an optional sweet range.
    function gauge(label, value, x, y, w, good, color = '#f9d56e') {
      shade(x - 3, y - 9, w + 6, 19);
      text(label, x, y - 7, '#fff');
      rect(x, y, w, 6, '#333');
      if (good) rect(x + good[0] * w, y, (good[1] - good[0]) * w, 6, '#1f6f3a');
      const inside = good && value >= good[0] && value <= good[1];
      rect(x, y + 1, clamp(value) * w, 4, inside ? '#5be37d' : color);
    }
    // Gauges stack at the bottom of the screen; slot 0 is the lowest.
    function slot(n = 0, width = null) {
      const { w, h, bottom, portrait } = stage();
      const size = width || (portrait ? 150 : 110);
      return [portrait ? Math.round((w - size) / 2) : w - size - 8, h - bottom - 12 - n * 23, size];
    }
    function banner(str, color, size = 2, dy = 0) {
      const { w, horizon, portrait } = stage();
      text(str, w / 2, (portrait ? horizon - 14 : 40) + dy, color, size, 'center');
    }
    // A banner on a dark plate, for words over a busy background.
    function sign(words, color, size = 2, dy = 0) {
      const str = I18n.t(words);
      const { w, horizon, portrait } = stage();
      const y = (portrait ? horizon - 14 : 40) + dy, wide = str.length * 6 * size + 8;
      shade(Math.round((w - wide) / 2), y - 4, wide, 7 * size + 8, 0.75);
      text(str, w / 2, y, color, size, 'center');
    }
    function arrow(dir, x, y, color) {
      const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
      line(x - dx * 14, y - dy * 14, x + dx * 14, y + dy * 14, 5, color);
      for (const side of [-1, 1]) line(x + dx * 15, y + dy * 15, x + dx * 4 + dy * 10 * side, y + dy * 4 + dx * 10 * side, 5, color);
    }

    // Where everybody is in a race.
    function course(m, distance) {
      const { w, hud, portrait } = stage();
      const x = portrait ? 8 : 90, y = hud + (portrait ? 22 : -14), len = portrait ? w - 16 : w - 180;
      shade(x - 4, y - 7, len + 8, 17);
      rect(x, y + 3, len, 1, '#9ab');
      rect(x + len, y - 2, 2, 10, '#fff');
      for (let i = m.athletes.length - 1; i >= 0; i--) {
        const a = m.athletes[i];
        const s = a.isPlayer ? m.state.s : a.plan[0] ? RaceRules.along(distance, a.plan[0], m.state.time) : 0;
        const px = x + (s / distance) * len;
        Countries.drawFlag(ctx, a.country, px - 5, y + (a.isPlayer ? -3 : 0), 10.5, 7);
        if (a.isPlayer) rect(px - 1, y + 5, 3, 3, '#f9d56e');
      }
    }
    const ahead = (m, i, distance) => RaceRules.along(distance, m.athletes[i].plan[0], m.state.time);

    // ---------- Races and run-ups, seen from behind ----------

    function behind(focal = stage().portrait ? 170 : 140) {
      Object.assign(space.camera, { x: 0, h: 2.4, z: -4.4, focal });
      space.backdrop();
    }
    // A strip of ground along the track, from x0 to x1.
    const strip = (x0, x1, color, z0 = -3, z1 = 90) =>
      space.poly([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], color);
    const across = (z, color, half, deep = 0.25) => strip(-half, half, color, z, z + deep);
    // An athlete standing at a point of the world, with the back to the camera.
    function stand(who, move, x, z, y = 0, shadow = true) {
      const p = space.project(x, y, z), g = space.project(x, 0, z);
      if (!p) return null;
      const k = p.s / 40;
      if (shadow) {
        ctx.globalAlpha = 0.3;
        rect(g.x - 11 * k, g.y - 2 * k, 22 * k, 4 * k, '#000');
        ctx.globalAlpha = 1;
      }
      person(who, move, p.x, p.y, k, 0);
      return { x: p.x, y: p.y, k };
    }
    // Everybody in a race, farthest first. draw(index, x, z) shows one of them.
    function field(m, distance, spread, draw) {
      const s = m.state.s;
      m.athletes.map((a, i) => ({
        i, x: [0, -1, 1, -2, 2, 3][i] * spread, z: i ? (ahead(m, i, distance) - s) * 0.9 : 0,
      }))
        .filter((r) => r.z > -2.5 && r.z < 60)
        .sort((a, b) => b.z - a.z || (a.i ? -1 : 1))
        .forEach((r) => draw(r.i, r.x, r.z));
    }
    // A big button; lit when it is the one to press.
    function button(x, y, wide, tall, lit, word, label = null) {
      const name = I18n.t(word);
      const size = name.length * 8 > wide - 4 ? 1 : 2;
      rect(x, y + 3, wide, tall, '#10101c');
      rect(x, y, wide, tall, lit ? '#f9d56e' : '#6a6a88');
      if (lit) rect(x + 3, y + 3, wide - 6, 3, '#fff6d0');
      text(name, x + wide / 2, y + tall / 2 - (label ? 9 : 5), '#10101c', size, 'center');
      if (label) text(label, x + wide / 2, y + tall / 2 + 5, '#10101c', 1, 'center');
    }
    // Two big buttons for the thumbs. `lit` says which: 'left', 'right' or neither.
    function pads(lit, label) {
      const { w, h, bottom, portrait } = stage();
      const wide = portrait ? w / 2 - 10 : 54, tall = portrait ? 70 : 48;
      const y = h - bottom - tall - (portrait ? 8 : 6);
      [['LEFT', 'A', 6], ['RIGHT', 'L', w - wide - 6]].forEach(([name, key, x], i) => {
        button(x, y, wide, tall, lit === (i ? 'right' : 'left'), say(name, key), label);
      });
      return y;
    }
    const otherSide = (side) => (side === 'left' ? 'right' : 'left');

    function sprint100(m, look) {
      const s = m.state, { w, h, bottom, portrait } = stage();
      behind();
      const lane = portrait ? 1.8 : 2.4;
      strip(-lane * 4, lane * 4, '#cf5a3c');
      for (let n = -3; n <= 4; n++) strip((n - 0.5) * lane - 0.05, (n - 0.5) * lane + 0.05, '#f3e9dc');
      for (let d = Math.ceil((s.s - 4) / 5) * 5; d < s.s + 50; d += 5) {
        if (d > 0 && d < 100) across((d - s.s) * 0.9, '#d97a60', lane * 3.5, 0.1);
      }
      across((100 - s.s) * 0.9, '#fff', lane * 3.5, 0.6);
      across(-s.s * 0.9 + 0.5, '#fff', lane * 3.5, 0.15);
      field(m, 100, lane, (i, x, z) => {
        const metres = i ? ahead(m, i, 100) : s.s;
        const moving = i ? m.state.time > 0 : s.speed > 0.4;
        stand(i ? lookOf(m.athletes[i], i) : look, moving ? kinds.run(i ? metres * 0.34 + i : s.cycle) : kinds.run(0, 0), x, z);
      });
      course(m, 100);
      // The button to tap lights up; it blinks off after each tap so that two in a row show.
      const y = pads(m.phase === 'play' && (s.wait > 0.07 || !s.strides) ? s.ask : null);
      gauge('SPEED', s.speed / 12.5, portrait ? (w - 150) / 2 : (w - 110) / 2,
        portrait ? y - 14 : h - bottom - 12, portrait ? 150 : 110);
    }

    // A swimmer seen from behind. `arm(side)` says where that arm is: 0 reaching ahead,
    // 1 at the hip, and whether it is coming back over the water.
    function swimmer(who, x, z, arm) {
      const at = (dx, dz, y = 0.1) => space.project(x + dx, y, z + dz);
      const o = at(0, 0);
      if (!o) return;
      const k = (o.s / 40) * (stage().portrait ? 1.5 : 1.15);
      for (let i = 0; i < 9; i++) { // the kick
        const f = at(((i % 3) - 1) * 0.3 + Math.sin(i * 7 + z * 3) * 0.1, -1 - i * 0.12);
        if (f) disc(f.x, f.y, Math.max(1, Math.round(2.5 * k)), '#e8f6ff');
      }
      for (const side of [-1, 1]) {
        const { pull, over } = arm(side);
        const hand = over ? at(side * (0.75 + Math.sin(Math.PI * pull) * 0.3), lerp(-0.4, 1.1, pull), Math.sin(Math.PI * pull) * 0.55)
          : at(side * (0.55 + Math.sin(Math.PI * pull) * 0.35), lerp(1.2, -0.5, pull), 0.05);
        if (!hand) continue;
        line(o.x + side * 10 * k, o.y - 7 * k, hand.x, hand.y, Math.max(1, 5 * k), who.skin);
        if (!over) disc(hand.x, hand.y, Math.max(1, Math.round(4 * k)), '#e8f6ff');
      }
      rect(o.x - 10 * k, o.y - 10 * k, 20 * k, 22 * k, who.skin);
      rect(o.x - 10 * k, o.y + 6 * k, 20 * k, 6 * k, who.kit.short);
      const hx = o.x;
      rect(hx - 6 * k, o.y - 20 * k, 12 * k, 11 * k, who.kit.shirt);
    }

    // The two arm buttons: the ring around the next one fills while the other pulls.
    function armButtons(s, spec) {
      const { w, h, bottom, portrait } = stage();
      const r = portrait ? 32 : 21;
      const y = h - bottom - r - (portrait ? 16 : 9);
      const next = s.last ? otherSide(s.last) : null;
      ['left', 'right'].forEach((side, i) => {
        const x = portrait ? (i ? w - 50 : 50) : i ? w - r - 12 : r + 12;
        const turn = !next || next === side;
        const fill = Math.min(1, spec.fill(s)), full = fill >= spec.FULL;
        disc(x, y, r + 3, '#10101c');
        disc(x, y, r, turn && full ? '#5be37d' : turn ? '#f9d56e' : '#6a6a88');
        text(say(side.toUpperCase(), i ? 'L' : 'A'), x, y - 5, '#10101c', portrait ? 2 : 1, 'center');
        if (!turn || !next) return;
        for (let a = 0; a < 1; a += 0.0125) {
          const angle = a * TAU - Math.PI / 2;
          const done = a <= fill, size = done ? 6 : 2;
          rect(x + Math.cos(angle) * (r + 8) - size / 2, y + Math.sin(angle) * (r + 8) - size / 2, size, size,
            done ? (full ? '#5be37d' : '#fff') : '#cfeaff');
        }
      });
      return y - r;
    }

    function swimming(m, look) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait, hud } = stage();
      const { camera, poly, project, backdrop } = space;
      Object.assign(camera, { x: 0, h: portrait ? 3 : 2.1, z: -4.2, focal: portrait ? 168 : 150 });
      backdrop();
      strip(-40, 40, '#2a86c8');
      for (let z = -3 - wrap(s.s * 0.9, 3); z < 60; z += 3) strip(-12, 12, '#3396d8', z, z + 0.7);
      for (const x of [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5]) {
        for (let z = -2 - wrap(s.s * 0.9, 1.2), n = Math.floor(s.s * 0.75); z < 40; z += 1.2, n++) {
          const p = project(x, 0.05, z);
          if (p) disc(p.x, p.y, Math.max(1, Math.round(0.09 * p.s)), wrap(n, 6) < 3 ? '#fff' : '#d9283c');
        }
      }
      const wall = (100 - s.s) * 0.9 + 0.8; // the finish
      if (wall <= 45) {
        poly([[-9, 0, wall], [9, 0, wall], [9, 0.7, wall], [-9, 0.7, wall]], '#c9c9d6');
        poly([[-9, 0.55, wall], [9, 0.55, wall], [9, 0.7, wall], [-9, 0.7, wall]], '#f4f4f4');
      }
      field(m, 100, 2.2, (i, x, z) => {
        if (i) {
          const phase = ahead(m, i, 100) * 0.55 + i * 0.3;
          swimmer(lookOf(m.athletes[i], i), x, z, (side) => {
            const t = wrap(phase + (side > 0 ? 0.5 : 0), 1) * 2;
            return t < 1 ? { pull: t, over: false } : { pull: 2 - t < 0 ? 0 : t - 1, over: true };
          });
          return;
        }
        // Your arms follow the taps: the tapped one pulls, the other comes back.
        const k = clamp(spec.fill(s));
        swimmer(look, x, z, (side) => {
          const name = side < 0 ? 'left' : 'right';
          if (!s.hold) return { pull: 0, over: false };
          return s.hold.side === name ? { pull: k, over: false } : { pull: k, over: k < 1 };
        });
      });
      course(m, 100);
      return armButtons(s, spec);
    }

    // A boat and its rower, `z` metres ahead of the camera's reference. k: 0 reach, 1 pulled.
    function shell(who, x, z, k, color, heading = 0) {
      const { project, poly, disc: dot, line: oar } = space;
      // A point of the boat, `dx` to the right of its middle and `dz` ahead of it.
      const cos = Math.cos(heading), sin = Math.sin(heading);
      const on = (dx, y, dz) => [x + dx * cos + dz * sin, y, z + dz * cos - dx * sin];
      poly([[-0.35, -1.5], [0.35, -1.5], [0.3, 1.8], [0, 3.4], [-0.3, 1.8]].map(([dx, dz]) => on(dx, 0.2, dz)), color);
      for (const side of [-1, 1]) {
        const a = project(...on(side * 0.35, 0.55, 0)), b = project(...on(side * 1.55, 0.05, 0.7 - 1.6 * k));
        if (a && b) {
          oar(a.x, a.y, b.x, b.y, 2, '#e8e8f0');
          dot(b.x, b.y, Math.max(2, 0.17 * b.s), color);
        }
      }
      const p = project(...on(0, -0.3, -0.2));
      if (p) person(who, kinds.row(k), p.x, p.y, p.s / 40, FRONT);
    }

    function rowing(m, look) {
      const s = m.state, { w, h, bottom, portrait, hud } = stage();
      const { camera, project, poly, disc: dot, backdrop } = space;
      Object.assign(camera, { x: 0, h: 3, z: -8.5, focal: portrait ? 210 : 220 });
      backdrop();
      poly([[-80, 0, -7], [80, 0, -7], [80, 0, 120], [-80, 0, 120]], '#2f6fc4');
      for (let z = -6 - wrap(s.s, 4); z < 60; z += 4) poly([[-80, 0, z], [80, 0, z], [80, 0, z + 1.4], [-80, 0, z + 1.4]], '#2a64b4');
      for (const x of [-5.6, -1.85, 1.85, 5.6]) {
        for (let n = 0, z = -4 - wrap(s.s, 2.5); z < 55; z += 2.5, n++) {
          const p = project(x, 0.05, z);
          const red = (n + Math.floor(s.s / 2.5)) % 3 === 0;
          if (p) dot(p.x, p.y, Math.max(1, 0.1 * p.s), red ? '#d9283c' : '#f4f4f4');
        }
      }
      const pulled = Math.max(s.oars.left, s.oars.right);
      const k = pulled > 0 ? Math.sin((Math.PI * (0.4 - pulled)) / 0.4) : 0;
      // Rivals in the lanes at both sides, farthest first.
      [[1, -3.7, '#f9d56e'], [2, 3.7, '#d9283c']]
        .map(([i, x, color]) => ({ i, x, color, gap: ahead(m, i, 200) - s.s }))
        .sort((a, b) => b.gap - a.gap)
        .forEach(({ i, x, color, gap }) => {
          if (gap > -3 && gap < 45) {
            shell(lookOf(m.athletes[i], i), x, gap * 0.9, 0.5 - 0.5 * Math.cos(ahead(m, i, 200) * 1.7), color);
          }
        });
      shell(look, 0, 0, k, '#f4f4f4', 0);
      course(m, 200);
      // A button for each oar and one for both, across the screen like the three thirds.
      const wide = Math.floor(w / 3) - 6, tall = portrait ? 72 : 22; // low on wide screens, to see the boat
      const py = h - bottom - tall - (portrait ? 8 : 6), width = portrait ? 150 : 110;
      const live = m.phase === 'play' && s.pause <= 0;
      gauge('SPEED', s.speed / 7.5, portrait ? Math.round((w - width) / 2) : 8, py - 12, width);
      if (live) sign({ left: 'LEFT OAR!', right: 'RIGHT OAR!', both: 'BOTH OARS!' }[s.ask], '#f9d56e', 2, portrait ? -16 : 2);
      [['left', 'LEFT', 'A'], ['both', 'BOTH', 'SPACE'], ['right', 'RIGHT', 'L']].forEach(([oar, name, key], i) => {
        const bw = portrait ? wide : 62, x = portrait ? 3 + i * Math.floor(w / 3) : [6, Math.round((w - bw) / 2), w - bw - 6][i];
        button(x, py, bw, tall, live && s.ask === oar, say(name, key));
      });
    }

    // A bicycle and its rider seen from behind.
    function bike(who, x, z, turn, color) {
      stand(who, kinds.cycle(turn), x, z, 0.42, false);
      const q = space.project(x, 0, z - 0.3);
      if (!q) return;
      const k = q.s / 40;
      const oval = (cy, rx, ry, c) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(q.x, cy, rx * k, ry * k, 0, 0, TAU);
        ctx.fill();
      };
      rect(q.x - 17 * k, q.y - 47 * k, 34 * k, 3 * k, '#e8e8f0');
      rect(q.x - 2 * k, q.y - 45 * k, 4 * k, 18 * k, color);
      oval(q.y - 16 * k, 6, 17, '#14101c');
      oval(q.y - 16 * k, 3, 13, '#9a9aaa');
      oval(q.y - 16 * k, 1.5, 10, '#14101c');
      rect(q.x - 9 * k, q.y - 30 * k, 18 * k, 3 * k, color);
    }

    function cycling(m, look) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait } = stage();
      behind();
      const lane = portrait ? 2.1 : 2.8;
      strip(-12, 12, '#c9925a');
      for (let x = -12; x < 12; x += 1) strip(x, x + 0.04, '#a87540');
      for (let n = -3; n <= 4; n++) strip((n - 0.5) * lane - 0.07, (n - 0.5) * lane + 0.07, '#f4f4f4');
      for (let z = 4 - wrap(s.s * 0.9, 6); z < 50; z += 6) across(z, '#b9834c', 12, 0.18);
      across((500 - s.s) * 0.9, '#2b62c9', 12, 0.7);
      const paint = ['#2b62c9', '#d9283c', '#222222', '#f9d56e', '#5be37d', '#8a5cc4'];
      field(m, 500, lane, (i, x, z) => {
        const metres = i ? ahead(m, i, 500) : s.s;
        bike(i ? lookOf(m.athletes[i], i) : look, x, z, metres * 0.4, paint[i]);
      });
      course(m, 500);
      const y = pads(s.last === 'left' ? 'right' : 'left', 'PEDAL'); // one is always asked for
      const [from, to] = spec.green(s);
      const gy = portrait ? y - 14 : h - bottom - 12;
      const [cx, lx, size] = portrait ? [10, w / 2 + 8, w / 2 - 18] : [w / 2 - 86, w / 2 + 8, 78];
      gauge('CADENCE', 0, cx, gy, size);
      rect(cx + from * size, gy, (to - from) * size, 6, '#3fbf5f');
      rect(cx + clamp(s.cadence) * size - 1, gy - 2, 3, 10, '#fff');
      gauge('LEGS', s.legs, lx, gy, size, null, s.legs < 0.3 ? '#e8505b' : '#74acdf');
      if (s.cadence > to) sign('TOO FAST: LEGS BURNING!', '#ff6b75', 1, portrait ? 4 : 0);
    }

    // The climbing walls: yours, wide, and the rival's beside it.
    function walls(s) {
      const { w, ground, scale, portrait } = stage();
      const wide = portrait ? Math.round(w * 0.68) : 150, other = portrait ? w - wide - 16 : 70;
      const x = portrait ? 5 + wide / 2 : Math.round(w / 2 - 38);
      const ppm = 62 * scale, camera = Math.max(0, s.y - 0.4);
      return {
        wide, other, x, ppm,
        foe: x + wide / 2 + 6 + other / 2,
        at: (metres) => ground - (metres - camera) * ppm,
      };
    }
    // Where the circles of one hold are on your wall.
    function holdSpots(s, i) {
      const { wide, x, at } = walls(s);
      const need = s.holds[i], out = 30 + s.spread[i] * (wide / 2 - 44);
      const y = at((i / 30) * 15 + (stage().portrait ? 1.35 : 0.8));
      return (need === 'both' ? ['left', 'right'] : [need]).map((side) => ({ side, y, x: x + (side === 'left' ? -out : out) }));
    }
    // What a touch lands on: the side of the lit circle, or 'miss'.
    function holdAt(px, py, s) {
      if (s.next >= s.holds.length) return 'miss';
      const hit = holdSpots(s, s.next).find((c) => Math.hypot(px - c.x, py - c.y) < 19);
      return hit ? hit.side : 'miss';
    }

    function climbing(m, look) {
      const s = m.state, { w, h, scale, hud, portrait } = stage();
      const { wide, other, x, foe: fx, at, ppm } = walls(s);
      outdoors(at(0) - 4);
      rect(0, at(0), w, h, '#3f9e45');
      // The one to beat: the fastest of the others.
      let foe = 1;
      m.athletes.forEach((a, i) => { if (i && a.plan[0] < m.athletes[foe].plan[0]) foe = i; });
      const theirs = RaceRules.along(15, m.athletes[foe].plan[0], s.time);
      for (const [cx, size] of [[x, wide], [fx, other]]) {
        const x0 = cx - size / 2;
        rect(x0, Math.max(0, at(15.6)), size, at(0) - Math.max(0, at(15.6)), '#b8683c');
        for (let i = 0; i < 60; i++) rect(x0 + wrap(i * 41, size - 4), at(wrap(i * 1.7, 15.4)), 3, 2, '#9a5230');
        rect(x0, at(15), size, 4, '#f9d56e');
      }
      // The rival's wall carries plain holds: only yours light up.
      for (let i = 0; i < 30; i++) {
        const y = at((i / 30) * 15 + (stage().portrait ? 1.35 : 0.8));
        if (y > -10 && y < h + 10) disc(fx + (i % 2 ? 9 : -9), y, 3, '#7a5a34');
      }
      person(lookOf(m.athletes[foe], foe), kinds.climb(Math.floor((theirs / 15) * 30)), fx, at(theirs), scale * 0.62, 0);
      person(look, kinds.climb(s.next + (s.slip > 0 ? 0.3 : 0)), x, at(s.y), scale * 0.9, 0);
      // Your holds, over the climber: the lit one, and the two that follow, faint.
      for (let i = Math.min(29, s.next + 2); i >= Math.max(0, s.next - 4); i--) {
        for (const c of holdSpots(s, i)) {
          if (c.y < -14 || c.y > h + 14) continue;
          const color = s.holds[i] === 'both' ? '#e8505b' : '#5be37d';
          if (i === s.next && m.phase === 'play') {
            const beat = Math.floor(s.time * 8) % 2;
            disc(c.x, c.y, 15 + beat, '#10101c');
            disc(c.x, c.y, 13 + beat, s.slip > 0 ? '#777' : '#fff');
            disc(c.x, c.y, 10, s.slip > 0 ? '#555' : color);
          } else if (i > s.next) {
            ctx.globalAlpha = i - s.next > 1 ? 0.35 : 0.6;
            disc(c.x, c.y, 6, color);
            ctx.globalAlpha = 1;
          } else disc(c.x, c.y, 4, '#7a5a34');
        }
      }
      const top = hud + (portrait ? 34 : 4);
      [[x, 'YOU', '#f9d56e'], [fx, 'RIVAL', '#fff']].forEach(([cx, label, color]) => {
        shade(cx - 15, top - 3, 30, 11);
        text(label, cx, top, color, 1, 'center');
      });
      // Out of sight, say how far apart.
      const feet = at(theirs);
      if (feet < top + 20 || feet - 50 * scale > h) {
        const above = theirs > s.y;
        text(`${above ? '+' : '-'}${Math.abs(theirs - s.y).toFixed(1)}M`, fx, above ? top + 14 : h - 24, '#fff', 1, 'center');
      }
      course(m, 15);
    }

    function canoe(m, look) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait, hud } = stage();
      const { camera, poly, project, line: bar, backdrop } = space;
      const REACH = 3.6; // metres of river each way for x = -1..1
      const mine = s.x * REACH;
      Object.assign(camera, { x: mine * (portrait ? 0.72 : 0.6), h: 3, z: -4.4, focal: portrait ? 200 : 150 });
      backdrop();
      strip(-60, 60, '#3f9e45');
      strip(-5, 5, '#2a86c8');
      const flow = s.s * 0.9;
      for (let i = 0; i < 40; i++) {
        const z = wrap(i * 7 - flow, 40) - 2, x = wrap(i * 37, 90) / 10 - 4.5;
        const p = project(x, 0, z);
        if (p) rect(p.x - 0.3 * p.s, p.y, 0.6 * p.s, Math.max(1, 0.06 * p.s), '#cfeeff');
      }
      // Rocks along both banks.
      for (let n = 11; n >= 0; n--) {
        const z = wrap(n * 6.5 - flow, 78) - 3;
        const p = project(n % 2 ? 5.2 : -5.2, 0, z);
        if (p) disc(p.x, p.y, Math.max(1, Math.round((0.45 + (n % 3) * 0.15) * p.s)), '#6a6a80');
      }
      const half = spec.gap(s) * REACH;
      const next = s.gates.find((g) => g.passed === null);
      for (const g of s.gates.slice().reverse()) {
        const z = (g.at - s.s) * 0.9;
        if (z < -2 || z > 45) continue;
        const color = g.passed === null ? '#2fae52' : g.passed ? '#5be37d' : '#d9283c';
        const gx = g.x * REACH;
        for (const side of [-1, 1]) {
          for (let step = 0; step < 4; step++) {
            const x = gx + side * (half + 0.1), y = 0.4 + step * 0.35;
            poly([[x - 0.09, y, z], [x + 0.09, y, z], [x + 0.09, y + 0.35, z], [x - 0.09, y + 0.35, z]], step % 2 ? '#fff' : color);
          }
        }
        const a = project(gx - half - 0.4, 1.9, z), b = project(gx + half + 0.4, 1.9, z);
        if (a && b) {
          bar(a.x, a.y, b.x, b.y, 1, '#333');
          if (g === next) {
            const c = project(gx, 2.5, z);
            if (c) poly([[gx - 0.35, 2.7, z], [gx + 0.35, 2.7, z], [gx, 2.2, z]], '#f9d56e');
          }
        }
      }
      const finish = (150 - s.s) * 0.9;
      if (finish < 45) across(finish, '#fff', 5, 0.5);
      // A kayak and its paddler, `z` metres ahead of the camera's reference.
      const kayak = (who, bx, z, color, dip) => {
        const hull = (grow, y, tint) => poly([[bx - 0.38 - grow, y, z + 0.08 - grow], [bx + 0.38 + grow, y, z + 0.08 - grow],
          [bx + 0.33 + grow, y, z + 1.95], [bx, y, z + 3 + grow * 3], [bx - 0.33 - grow, y, z + 1.95]], tint);
        hull(0.07, 0.15, '#14101c');
        hull(0, 0.17, color);
        const seat = project(bx, 0.17, z + 1);
        if (!seat) return;
        const k = seat.s / 40;
        const pose = kinds.row(0.5);
        pose.props = [];
        ctx.save();
        ctx.beginPath(); // the legs are inside the boat
        ctx.rect(0, 0, w, seat.y + 1);
        ctx.clip();
        person(who, pose, seat.x, seat.y + 18 * k, k, 0);
        ctx.restore();
        const cy = seat.y - 22 * k, ends = [-1, 1].map((side) => [seat.x + side * 36 * k, cy + (dip === side ? 22 : dip ? -20 : 0) * k]);
        line(...ends[0], ...ends[1], Math.max(1, 2 * k), '#e8e8f0');
        for (const [ex, ey] of ends) disc(ex, ey, Math.max(1, Math.round(5 * k)), '#d9283c');
        if (dip) for (let i = 0; i < 4; i++) rect(ends[(dip + 1) / 2][0] + (-7 + i * 5) * k, ends[(dip + 1) / 2][1] + (4 + (i % 2) * 3) * k, 3, 2, '#e8f8ff');
      };
      // Everybody on the water, farthest first; yours is at depth 0.
      const paint = ['#d9283c', '#2b62c9', '#5be37d', '#f4f4f4', '#8a5cc4'];
      const fleet = s.boats.map((b, i) => ({ z: (b.s - s.s) * 0.9, draw: (z) => kayak(lookOf(m.athletes[i + 1], i + 1),
        b.x * REACH, z, paint[i % paint.length], m.phase === 'play' ? (Math.floor(b.s * 0.9 + i) % 2 ? 1 : -1) : 0) }));
      fleet.push({ z: 0, draw: () => kayak(look, mine, 0, '#f9d56e', s.paddle > 0 ? (s.last === 'left' ? -1 : 1) : 0) });
      fleet.filter((b) => b.z > -2.6 && b.z < 42).sort((a, b) => b.z - a.z).forEach((b) => {
        ctx.globalAlpha = b.z < -0.8 ? 0.55 : 1; // one right behind must not hide yours
        b.draw(b.z);
        ctx.globalAlpha = 1;
      });
      // Who is coming from behind, and on which line: let one in front of you hit you.
      const chasing = [];
      s.boats.forEach((b, i) => {
        const gap = s.s - b.s;
        if (m.phase === 'play' && gap > 2.9 && gap < 11) chasing.push({ x: b.x * REACH, gap, color: paint[i % paint.length] });
      });
      course(m, 150);
      const done = s.gates.filter((g) => g.passed !== null).length;
      if (m.phase === 'play') text(`GATE ${done}/${spec.GATES}  +${s.penalty}S`, w / 2, hud + (portrait ? 44 : 10), s.penalty ? '#ff8890' : '#fff', 1, 'center');
      const y = steerPads(s.steer);
      const width = portrait ? 150 : 110;
      for (const c of chasing) { // arrows over the pads, bigger the closer it is
        const p = project(c.x, 0.1, -1.2);
        if (!p) continue;
        const ax = clamp(p.x, 14, w - 14), ay = portrait ? y - 42 : h - bottom - 38;
        const r = c.gap < 6 ? 9 : 6;
        line(ax - r, ay + r, ax, ay, 5, '#14101c');
        line(ax, ay, ax + r, ay + r, 5, '#14101c');
        line(ax - r, ay + r, ax, ay, 3, c.color);
        line(ax, ay, ax + r, ay + r, 3, c.color);
      }
      gauge('SPEED', s.speed / 6, Math.round((w - width) / 2), portrait ? y - 14 : h - bottom - 12, width);
    }

    // Two buttons that steer: both ready to be pressed, the held one white.
    function steerPads(held) {
      const { w, h, bottom, portrait } = stage();
      const wide = portrait ? w / 2 - 10 : 66, tall = portrait ? 62 : 30;
      const y = h - bottom - tall - (portrait ? 14 : 8);
      [[-1, '< LEFT'], [1, 'RIGHT >']].forEach(([side, name], i) => {
        const x = i ? w - wide - 6 : 6, down = held === side;
        button(x, y + (down ? 2 : 0), wide, tall, true, name);
        if (down) rect(x + 3, y + 5, wide - 6, 3, '#ffffff');
      });
      return y;
    }

    // A sailing boat seen from behind, leaning by `lean` radians around its keel.
    function dinghy(who, x, z, lean, color, crew) {
      const p = space.project(x, 0, z);
      if (!p) return;
      const k = p.s / 40;
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y));
      ctx.rotate(lean);
      rect(-1 * k, -104 * k, Math.max(1, 2 * k), 100 * k, '#8a5a2a');
      ctx.globalAlpha = crew ? 0.78 : 1; // buoys ahead show through your sails
      poly([[2 * k, -102 * k], [38 * k, -30 * k], [2 * k, -30 * k]], color);
      poly([[-2 * k, -88 * k], [-24 * k, -32 * k], [-2 * k, -32 * k]], '#fff');
      ctx.globalAlpha = 1;
      if (crew) person(who, kinds.surf(0.7), -11 * k, -3 * k, k * 0.72, 0);
      poly([[-24 * k, -9 * k], [24 * k, -9 * k], [13 * k, 5 * k], [-13 * k, 5 * k]], '#14101c');
      poly([[-22 * k, -8 * k], [22 * k, -8 * k], [12 * k, 4 * k], [-12 * k, 4 * k]], '#f4f4f4');
      ctx.restore();
    }

    function sailing(m, look) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait } = stage();
      const { camera, project, backdrop } = space;
      Object.assign(camera, { x: s.x * 0.75, h: portrait ? 3.7 : 2.3, z: portrait ? -4.2 : -5.2, focal: portrait ? 170 : 150 });
      backdrop();
      strip(-90, 90, '#1f6fc0', camera.z + 0.4);
      const run = s.s * 0.9;
      for (let z = 58 - wrap(run, 3.5); z > -3; z -= 3.5) {
        for (let x = -25; x < 25; x += 5) {
          const roll = Math.sin(s.time * 3 + x + z + run) * 0.12;
          const a = project(x, 0, z), b = project(x + 2, 0.2 + roll, z);
          if (a && b) line(a.x, a.y, b.x, b.y, Math.max(1, 0.07 * a.s), '#7fc4f0');
        }
      }
      const finish = (spec.distance - s.s) * 0.9;
      if (finish < 50) across(finish, '#fff', 8, 0.6);
      const next = s.buoys.find((b) => b.passed === null);
      // Buoys and rivals, farthest first.
      const things = s.buoys.map((b) => ({ z: (b.at - s.s) * 0.9, buoy: b }))
        .concat([1, 2, 3, 4, 5].map((i) => ({ z: (ahead(m, i, spec.distance) - s.s) * 0.9, rival: i })))
        .filter((t) => t.z > -2.5 && t.z < 50)
        .sort((a, b) => b.z - a.z);
      for (const t of things) {
        if (t.rival) {
          const i = t.rival;
          if (t.z > 1.5) dinghy(null, [0, -9, 9, -13, 13, 17][i], t.z, Math.sin(s.time * 1.5 + i) * 0.15, ['#d9283c', '#f9d56e', '#5be37d', '#8a5cc4', '#f4a13c'][i - 1]);
          continue;
        }
        const b = t.buoy, p = project(b.x, 0, t.z);
        if (!p) continue;
        const r = Math.max(2, Math.round(0.55 * p.s));
        disc(p.x, p.y - r, r + 1, '#14101c');
        disc(p.x, p.y - r, r, b.red ? '#d9283c' : '#f9d56e');
        if (r > 6) text(b.red ? 'R' : 'L', p.x, p.y - r - 5, b.red ? '#fff' : '#10101c', 2, 'center');
        if (b === next) { // which way round
          const side = b.red ? 1 : -1;
          const y = p.y - 2 * r - Math.max(8, 0.5 * p.s), reach = Math.max(8, 0.7 * p.s);
          line(p.x, y, p.x + side * reach, y, 4, '#fff');
          for (const dy of [-1, 1]) line(p.x + side * (reach + 3), y, p.x + side * (reach - 5), y + dy * 7, 4, '#fff');
        }
      }
      const lean = s.helm * 0.26; // into the turn
      dinghy(look, s.x, 0, lean, '#74acdf', true);
      for (let i = 0; i < 8; i++) {
        const p = project(s.x + ((i % 4) - 1.5) * 0.25, 0, -0.6 - (i % 3) * 0.4);
        if (p) rect(p.x, p.y, 4, 2, '#e8f8ff');
      }
      course(m, spec.distance);
      // Power arrows.
      const base = h - bottom - (portrait ? 40 : 28);
      const mid = portrait ? w / 2 : 50, low = portrait ? 0 : 20; // in a corner on wide screens
      text('POWER', mid, base - 20 + low, '#fff', 1, 'center');
      for (let i = 0; i < spec.ARROWS; i++) {
        const x = mid + (i - 2) * 17, color = i < s.power ? '#f9d56e' : '#2b2b4a';
        poly([[x, base + low - 12], [x + 7, base + low - 4], [x - 7, base + low - 4]], color);
        rect(x - 3, base + low - 4, 6, 8, color);
      }
    }

    // ---------- Field ----------

    function flying(s) {
      const { w, portrait, horizon } = stage();
      const p = clamp(s.time / 1.8), { mark } = s.flight;
      const metres = mark * p;
      // The camera chases the javelin down the field.
      Object.assign(space.camera, { x: 0, h: 4, z: metres - 9, focal: portrait ? 170 : 140 });
      space.backdrop();
      for (const side of [-1, 1]) {
        space.poly([[side * 2, 0, 0], [side * 2.2, 0, 0], [side * 32, 0, 100], [side * 31.4, 0, 100]], '#f4f4f4');
      }
      for (let d = 10; d <= 100; d += 10) {
        const half = 2 + d * 0.3;
        across(d, '#f4f4f4', half, 0.25);
        const label = space.project(0, 0, d);
        if (label && label.d < 34) text(`${d} M`, 4, label.y - 7, '#fff');
      }
      const high = 1.6 + Math.sin(Math.PI * p) * 3.4, tip = Math.cos(Math.PI * p) * 0.8;
      const a = space.project(-0.5, high - tip, metres - 1.2), b = space.project(0.5, high + tip, metres + 1.2);
      if (a && b) {
        line(a.x, a.y, b.x, b.y, 2, '#f4f4f4');
        rect(b.x - 2, b.y - 2, 4, 4, '#d9283c');
      }
      if (!s.foul && !s.done) text(`${metres.toFixed(1)} M`, w / 2, portrait ? horizon - 70 : 8, '#fff', 2, 'center');
    }

    // The take-off or release angle, up to `max` degrees, with the best ones in green:
    // large and low in the screen, as it is what the next tap is about.
    function angleDial(angle, best, max, show) {
      const { portrait, w, h, bottom } = stage();
      const r = portrait ? 104 : 62;
      const x = portrait ? Math.round((w - r) / 2) : w - r - 22, y = h - bottom - (portrait ? 46 : 12);
      const inside = show && Math.abs(angle - best) <= 7;
      shade(x - 14, y - r - 28, r + 30, r + 38, 0.8);
      text(inside ? `${Math.round(angle)} DEG  NOW!` : `${Math.round(angle)} DEG`, x + r / 2 + 1, y - r - 22,
        inside ? '#5be37d' : '#f9d56e', portrait ? 2 : 1, 'center');
      const at = (a, d) => [x + Math.cos((a * Math.PI) / 180) * d, y - Math.sin((a * Math.PI) / 180) * d];
      for (let a = 0; a <= max; a += 0.6) {
        const good = show && Math.abs(a - best) <= 7;
        const [px, py] = at(a, r);
        if (good) line(...at(a, r - 8), ...at(a, r + 5), 3, inside ? '#8cffaa' : '#3fbf5f');
        else rect(px - 1, py - 1, 2, 2, '#9ab');
      }
      line(x, y, ...at(angle, r - 4), 6, '#10101c');
      line(x, y, ...at(angle, r - 5), 3, inside ? '#5be37d' : '#fff');
      disc(x, y, 5, '#f4f4f4');
    }

    function javelin(m, look) {
      const s = m.state, spec = m.spec, { portrait } = stage();
      if (s.phase === 'flight') { flying(s); return; }
      behind();
      const left = spec.LINE - s.s;
      strip(-2, 2, '#cf5a3c', -4, left);
      for (let d = Math.ceil((s.s - 4) / 4) * 4; d < spec.LINE; d += 4) across(d - s.s, '#d97a60', 2, 0.1);
      across(left - spec.ARM_ZONE, '#f9d56e', 2, 0.2);
      across(left, '#f4f4f4', 2, 0.45);
      for (const side of [-1, 1]) {
        space.poly([[side * 0.1, 0, left], [side * 0.3, 0, left], [side * 15, 0, left + 60], [side * 14.4, 0, left + 60]], '#fff');
      }
      const move = s.speed < 0.4 ? kinds.javelin(0, 0, 0, 8) : kinds.javelin(s.cycle, s.phase === 'angle' ? 1 : 0, 0, 8);
      move.props = []; // seen from behind it is drawn here, to show the angle
      const p = stand(look, move, 0, 0);
      const rad = ((s.phase === 'angle' ? s.angle : 8) * Math.PI) / 180;
      const hx = p.x + 14 * p.k, hy = p.y - 56 * p.k, reach = 38 * p.k;
      const dx = Math.cos(rad) * reach * 0.8, dy = Math.sin(rad) * reach * 1.25 + 3;
      line(hx - dx, hy + dy, hx + dx, hy - dy, 2, '#e8e8f0');
      rect(hx + dx - 2, hy - dy - 2, 4, 4, '#d9283c');
      if (s.phase === 'angle') angleDial(s.angle, spec.BEST_THROW, 65, true);
      if (!s.done) {
        const str = I18n.t(`LINE IN ${Math.max(0, left).toFixed(1)} M`), y = stage().hud + (portrait ? 18 : -14);
        shade(stage().w / 2 - str.length * 2 - 5, y - 4, str.length * 4 + 10, 13);
        text(str, stage().w / 2, y, left < 4 ? '#ff8890' : '#fff', 1, 'center');
      }
      if (s.phase === 'angle') sign(say('TAP IN THE GREEN!', 'SPACE IN THE GREEN!'), '#f9d56e', portrait ? 1 : 2);
      else if (!s.done && s.s > spec.LINE - spec.ARM_ZONE) sign(say('SWIPE DOWN: AIM!', 'SPACE: AIM!'), '#f9d56e');
    }

    function crossbar(x, y, knocked) {
      rect(x - 1, y, 3, 2000, '#ddd');
      if (knocked) line(x - 20, y + 18, x + 18, y + 30, 2, '#e8505b');
      else rect(x - 14, y - 2, 28, 3, '#f9d56e');
    }

    // High jump, always seen from behind. A clean jump passes with daylight over a bar
    // that stays on its pegs; a touch (or running into it) sends it tumbling.
    function highJump(m, look) {
      const s = m.state, spec = m.spec, { w, portrait } = stage();
      const air = s.phase === 'air', crash = s.phase === 'crash';
      const flight = air ? clamp(s.time / 1.5, 0, 1.15) : 0;
      // The camera climbs with the jumper and stays up to watch the landing.
      behind();
      space.camera.h += 0.7 * Math.sin((Math.PI / 2) * clamp(flight * 2));
      space.backdrop();
      const bar = spec.JUMP_AT + 0.6 - s.s;
      strip(-12, 12, '#cf5a3c', -4, bar + 0.4);
      for (let d = Math.ceil((s.s - 4) / 3) * 3; d < spec.JUMP_AT; d += 3) across(d - s.s, '#d97a60', 12, 0.1);
      across(spec.JUMP_AT - spec.JUMP_ZONE - s.s, '#f9d56e', 3, 0.2);
      across(spec.JUMP_AT - 0.6 - s.s, '#5be37d', 0.8, 0.3);
      const MAT = 0.5;
      space.poly([[-3.2, MAT, bar + 0.5], [3.2, MAT, bar + 0.5], [3.2, MAT, bar + 4], [-3.2, MAT, bar + 4]], '#4a7ad8');
      space.poly([[-3.2, 0, bar + 0.5], [3.2, 0, bar + 0.5], [3.2, MAT, bar + 0.5], [-3.2, MAT, bar + 0.5]], '#2b52a8');

      // Seconds since the bar was knocked off its pegs.
      const since = !s.down ? 0 : crash ? s.time : air ? Math.max(0, s.time - 0.75) : 0;
      // One end of the bar: it hops up, then drops onto the mat, bouncing once.
      const end = (x, late) => {
        const t = Math.max(0, since - late);
        let y = s.bar + 1.6 * t - 4.9 * t * t;
        const floor = MAT + 0.04;
        if (since > 0 && y < floor) {
          const after = t - (1.6 + Math.sqrt(1.6 * 1.6 + 19.6 * (s.bar - floor))) / 9.8;
          y = floor + Math.max(0, 1.2 * after - 4.9 * after * after);
        }
        return [x * (1 - 0.06 * Math.min(1, t)), y, bar + Math.min(1, t * 1.4) * (late ? 1.5 : 0.9)];
      };
      const one = end(-2.2, 0), two = end(2.2, 0.12);
      const between = (k, up = 0) => [lerp(one[0], two[0], k), lerp(one[1], two[1], k) + up, lerp(one[2], two[2], k)];
      const theBar = () => {
        space.poly([between(0, -0.025), between(1, -0.025), between(1, 0.105), between(0, 0.105)], '#14101c');
        for (let i = 0; i < 10; i++) {
          space.poly([between(i / 10), between((i + 1) / 10), between((i + 1) / 10, 0.08), between(i / 10, 0.08)], i % 2 ? '#fff' : '#d9283c');
        }
      };
      const uprights = () => {
        for (const x of [-2.27, 2.27]) {
          space.poly([[x - 0.07, 0, bar], [x + 0.07, 0, bar], [x + 0.07, 2.55, bar], [x - 0.07, 2.55, bar]], '#e8e8f0');
        }
      };

      let z = 0, jumper;
      if (air) {
        // Up over the bar and down onto the mat, turning the back to it.
        z = flight < 0.5 ? flight * 2 * bar : bar + (flight - 0.5) * 3;
        const foul = s.jump.peak < s.bar + spec.TOUCH;
        const top = foul ? Math.min(s.jump.peak, s.bar) - 0.02 : Math.max(s.jump.peak - s.bar, 0.1) + s.bar + 0.42;
        const middle = lerp(flight < 0.5 ? 0.9 : MAT + 0.35, top, Math.sin(Math.PI * Math.min(1, flight)) ** 0.5);
        jumper = () => stand(look, kinds.flop(clamp(flight * 2), Math.min(1, flight * 2) * 1.5), 0, z, middle - 0.9, false);
      } else if (crash) { // stumbles into it and stops
        const lean = Math.sin(Math.PI * clamp(s.time * 1.6));
        z = lean * 0.12;
        jumper = () => stand(look, { ...kinds.run(0.5, 0), roll: lean * 0.35 }, 0, z);
      } else {
        jumper = () => stand(look, s.speed < 0.4 ? kinds.run(0, 0) : kinds.run(s.cycle), 0, 0);
      }
      uprights();
      // Whatever is farther goes first.
      if (z > (one[2] + two[2]) / 2) { jumper(); theBar(); } else { theBar(); jumper(); }

      if (since > 0 && since < 0.35) { // the knock
        const p = space.project(0, s.bar, bar);
        if (p) {
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2, r = 14 + since * 70;
            line(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, p.x + Math.cos(a) * (r + 7), p.y + Math.sin(a) * (r + 7), 2, '#f9d56e');
          }
        }
      }
      text(`BAR ${s.bar.toFixed(2)}`, w / 2, stage().hud + (portrait ? 14 : -16), '#f9d56e', 2, 'center');
      if (s.phase === 'angle') {
        angleDial(s.angle, spec.BEST_JUMP, 90, true);
        sign(say('TAP IN THE GREEN!', 'SPACE IN THE GREEN!'), '#f9d56e', portrait ? 1 : 2);
      } else if (s.phase === 'run' && !s.done && s.s > spec.JUMP_AT - spec.JUMP_ZONE) {
        sign(say('SWIPE UP AT THE GREEN', 'SPACE AT THE GREEN'), '#f9d56e', portrait ? 1 : 2);
      }
    }

    // The square where lines are traced (pole vault) or crossed (fencing).
    function drawBox() {
      const { w, h, hud, portrait, bottom } = stage();
      const y = portrait ? hud + 44 : hud + 4;
      // Room under it for the timer and the words.
      const size = portrait ? Math.min(w - 16, Math.round(h * 0.5)) : Math.min(132, h - bottom - y - 28);
      return { x: Math.round((w - size) / 2), y, size };
    }

    // A thick stroke through points of the draw box.
    function path(points, size, color) {
      const f = drawBox(), at = ([x, y]) => [f.x + x * f.size, f.y + y * f.size];
      for (let i = 1; i < points.length; i++) line(...at(points[i - 1]), ...at(points[i]), size, color);
    }

    function poleVault(m, look) {
      const s = m.state, spec = m.spec, { w, portrait } = stage();
      const flight = s.phase === 'air' ? clamp(s.time / 1.7, 0, 1.15) : 0;
      const peak = s.phase === 'air' ? (s.clear || s.jump.peak) + 0.15 : 0;
      // Metres to the box, and to the bar just past it.
      const box = (spec.BOX - s.s) * 0.9, bar = box + 1.3;
      const z = s.phase !== 'air' ? 0 : flight < 0.5 ? flight * 2 * bar : bar + (flight - 0.5) * 3;
      const high = s.phase !== 'air' ? 0
        : flight < 0.5 ? lerp(0, peak, Math.sin(Math.PI * flight))
          : Math.max(0.7, peak * Math.sin(Math.PI * Math.min(1, flight)));
      Object.assign(space.camera, { x: 0, h: 2.4 + high * 0.55, z: -4.4, focal: portrait ? 150 : 100 });
      space.backdrop();
      strip(-12, 12, '#3f9e45');
      strip(-1.6, 1.6, '#cf5a3c', -4, box);
      for (let d = Math.ceil((s.s - 4) / 3) * 3; d < spec.BOX; d += 3) across((d - s.s) * 0.9, '#d97a60', 1.6, 0.1);
      across(box - 0.5, '#2a2e38', 0.35, 0.5);
      const { poly, project } = space;
      const mat = () => {
        const z0 = bar + 0.3, z1 = bar + 4;
        poly([[-3, 0.7, z0], [3, 0.7, z0], [3, 0.7, z1], [-3, 0.7, z1]], '#4a7ad8');
        poly([[-3, 0, z0], [3, 0, z0], [3, 0.7, z0], [-3, 0.7, z0]], '#2b52a8');
      };
      const uprights = () => {
        const down = s.judged && s.clear < s.bar;
        const fall = down ? clamp((flight - 0.5) * 2.5) * (s.bar - 0.75) : 0;
        for (const x of [-2.1, 2.1]) {
          poly([[x - 0.07, 0, bar], [x + 0.07, 0, bar], [x + 0.07, s.bar + 0.4, bar], [x - 0.07, s.bar + 0.4, bar]], '#e8e8f0');
        }
        for (let i = 0; i < 10; i++) {
          const x = -2.1 + i * 0.42, y = s.bar - fall - (down ? fall * 0.04 * i : 0);
          poly([[x, y, bar], [x + 0.42, y, bar], [x + 0.42, y + 0.09, bar], [x, y + 0.09, bar]], i % 2 ? '#fff' : '#d9283c');
        }
      };
      mat();
      if (s.phase === 'air') {
        const foot = project(0.2, 0, box - 0.5);
        const jumper = () => {
          const p = stand(look, kinds.flop(clamp(flight * 1.6), Math.min(1, flight * 1.6) * 1.8), 0, z, high, false);
          // The pole stays with the hands on the way up, and falls back after.
          if (foot) {
            if (flight < 0.45 && p) line(foot.x, foot.y, p.x + 6 * p.k, p.y - 30 * p.k, 2, '#f4f4f4');
            else line(foot.x, foot.y, foot.x - 26, foot.y - 70, 2, '#f4f4f4');
          }
        };
        if (z > bar) { jumper(); uprights(); } else { uprights(); jumper(); }
      } else {
        uprights();
        const move = s.speed < 0.4 ? kinds.run(0, 0) : kinds.run(s.cycle);
        const p = stand(look, move, 0, 0);
        const tip = project(0, 2.6 - clamp((s.s - spec.BOX + 8) / 7) * 2.4, Math.min(box - 0.5, 4.5));
        if (p && tip) line(p.x + 13 * p.k, p.y - 30 * p.k, tip.x, tip.y, 2, '#f4f4f4');
      }
      text(`BAR ${s.bar.toFixed(2)}`, w / 2, stage().hud + (portrait ? 14 : -16), '#f9d56e', 2, 'center');
      if (s.phase === 'draw') {
        const f = drawBox();
        shade(f.x, f.y, f.size, f.size, 0.6);
        path(s.guide, 11, '#2f6fc4');
        path(s.guide, 3, '#cfeaff');
        const at = ([x, y]) => [f.x + x * f.size, f.y + y * f.size];
        const [sx, sy] = at(s.guide[0]), end = s.guide[s.guide.length - 1], before = s.guide[s.guide.length - 4];
        const [ex, ey] = at(end), turn = Math.atan2(end[1] - before[1], end[0] - before[0]);
        for (const side of [-1, 1]) line(ex, ey, ex - Math.cos(turn + side * 0.6) * 14, ey - Math.sin(turn + side * 0.6) * 14, 4, '#cfeaff');
        disc(sx, sy, 9 + (Math.floor(s.time * 6) % 2), '#10101c');
        disc(sx, sy, 8, '#5be37d');
        text('START', sx, sy + (sy > f.y + f.size - 22 ? -18 : 13), '#5be37d', 1, 'center');
        if (s.trail) path(s.trail, 5, '#f9d56e');
        const left = 1 - s.time / (spec.DRAW_TIME * s.ease);
        rect(f.x, f.y + f.size + 3, f.size, 5, '#333');
        rect(f.x, f.y + f.size + 3, f.size * clamp(left), 5, left < 0.3 ? '#e8505b' : '#5be37d');
        text(say('TRACE THE ARC!', 'DRAG ALONG THE ARC!'), w / 2, f.y + f.size + 14, '#f9d56e', 2, 'center');
      } else if (s.phase === 'run' && s.s > spec.BOX - 8) sign('KEEP RUNNING!', '#f9d56e', 1, 6);
    }

    function diving(m, look) {
      const s = m.state, spec = m.spec, { w, h, ground, scale, portrait } = stage();
      const ppm = 22 * scale;
      // How much of the fall is done: opening early drops straight to the water.
      let p = 0;
      if (s.phase === 'air') p = clamp(s.time / spec.FLIGHT);
      else if (s.phase === 'open') {
        const from = s.opened / spec.FLIGHT;
        p = lerp(from, 1, clamp(s.time / spec.OPEN_FALL) ** 1.4);
      } else if (s.phase === 'water') p = 1;
      const waiting = m.phase === 'start' || s.phase === 'ready';
      const top = spec.TOWER;
      const height = waiting ? top : Math.max(0, top + 5 * p - (top + 5) * p * p);
      // Where the diver stays on screen: under the start banner, then higher up.
      const { horizon } = stage();
      const start = portrait ? horizon + 140 : ground - 10, falling = portrait ? horizon + 60 : horizon + 40;
      const anchor = waiting ? start : lerp(start, falling, clamp(s.total / 0.5));
      const camera = Math.max(0, height - (ground - anchor) / ppm);
      const surface = ground + camera * ppm;
      outdoors(surface - 6);
      // Clouds up the tower: they rush past as he falls.
      for (let i = 0; i < 14; i++) {
        const cy = surface - (7 + i * 3.1) * ppm;
        if (cy < -12 || cy > h) continue;
        const cx = wrap(i * 97 + s.total * 4, w + 60) - 30;
        rect(cx, cy, 30, 6, '#e8f2ff');
        rect(cx + 7, cy - 4, 15, 4, '#e8f2ff');
      }
      if (surface < h + 10) water(surface, h + 10, s.total * 6);
      const board = surface - top * ppm, edge = w * (portrait ? 0.24 : 0.3);
      const foot = Math.min(h, surface), head = Math.max(0, board);
      rect(8, head, 4, foot - head, '#9a9ab0');
      rect(22, head, 4, foot - head, '#7a7a94');
      // A brace every two metres and the height painted every five.
      for (let metre = 0; metre <= top; metre += 1) {
        const y = surface - metre * ppm;
        if (y < -8 || y > h + 8) continue;
        if (metre % 2 === 0) line(10, y, 24, y - 2 * ppm, 1, '#8a8aa6');
        if (metre && metre % 5 === 0) {
          rect(8, y, 24, 2, '#f4f4f4');
          if (y > stage().hud + 24) text(`${metre} M`, 36, y - 3, '#fff'); // clear of MENU
        }
      }
      rect(0, board, edge, 5, '#c9c9d6');
      // A leap out from the board, then drifting on while falling.
      const leap = 1 - (1 - clamp(s.total / 0.55)) ** 2;
      const x = waiting ? edge - 14 : edge - 14 + leap * (portrait ? 76 : 70) + p * (portrait ? 16 : 24);
      const y = surface - height * ppm;
      // The big button: a tap anywhere does the same.
      const button = (live) => {
        const wide = portrait ? 150 : 90, tall = portrait ? 44 : 30;
        const bx = portrait ? (w - wide) / 2 : w - wide - 8, by = h - stage().bottom - tall - (portrait ? 14 : 8);
        rect(bx, by + 3, wide, tall, '#10101c');
        rect(bx, by, wide, tall, live ? '#f9d56e' : '#8a8aa8');
        text(say('OPEN!', 'SPACE'), bx + wide / 2, by + tall / 2 - 5, '#10101c', 2, 'center');
      };
      // Full turns so far, next to the diver; the number jumps when it grows.
      const count = (r) => {
        if (!s.turns) return;
        const since = (s.angle - s.turns * TAU) / spec.spinSpeed(s);
        const size = since < 0.2 && s.phase === 'air' ? 4 : 3;
        // Level with him; upright there is no room, so it sits over his shoulder.
        const label = `X${s.turns}`, cx = Math.min(w - 16, x + (portrait ? r + 1 : r + 18));
        const cy = portrait ? y - r + 1 : y;
        shade(cx - 15, cy - 17, 30, 34);
        text(label, cx, cy - 5 - size * 2, '#f9d56e', size, 'center');
        text(s.turns === 1 ? 'SPIN' : 'SPINS', cx, cy + 8, '#fff', 1, 'center');
      };
      if (s.phase === 'water') {
        const size = 10 + s.splash * 50;
        for (let i = 0; i < 30; i++) {
          const a = i * 2.4, d = ((i % 5) / 5 + 0.3) * size * Math.min(1, s.time * 2);
          rect(x + Math.cos(a) * d, surface - Math.abs(Math.sin(a)) * d * Math.max(0, 1 - s.time / 1.4), 3, 3, '#e8f8ff');
        }
        const { somersaults, difficulty, judges, ok } = s.score;
        const yy = stage().horizon - 22;
        shade(w / 2 - 66, yy - 4, 132, 29);
        text(`${somersaults} SPIN${somersaults === 1 ? '' : 'S'}`, w / 2, yy, '#fff', 1, 'center');
        text(ok ? `JUDGES ${judges.toFixed(1)}  X ${difficulty.toFixed(1)}`
          : s.opened === null ? 'NEVER OPENED: NO SCORE' : 'OUTSIDE THE GREEN: NO SCORE',
        w / 2, yy + 9, ok ? '#f9d56e' : '#ff8890', 1, 'center');
      } else if (!waiting) {
        const open = s.phase === 'open';
        const tuck = open ? clamp(1 - s.time / 0.15) : clamp(s.time / 0.2);
        const r = 44 * scale;
        entryRing(x, y, r, s.angle, spec.zone(s));
        person(look, kinds.dive(tuck, s.angle), x, y + 34 * scale, scale);
        count(r);
        const left = `${Math.ceil(height)} M`; // to go to the water
        shade(w - 46, stage().hud + (portrait ? 14 : 2), 42, 13);
        text(left, w - 25, stage().hud + (portrait ? 17 : 5), height < 8 ? '#ff8890' : '#fff', 1, 'center');
        button(!open);
      } else {
        // On "set" he gets ready to jump.
        const set = m.phase === 'start' && m.start.phase === 'set';
        person(look, set ? kinds.takeoff(clamp(m.start.time / 0.25)) : kinds.dive(0, 0), x, y, scale);
        button(false);
      }
    }

    // Around the diver: red, with the green wedge the head must be in at the water, and a
    // needle showing where the head points.
    function entryRing(x, y, r, angle, zone) {
      for (let a = -Math.PI; a < Math.PI; a += 0.05) {
        const good = Math.abs(a) <= zone;
        const px = x + Math.sin(a) * r, py = y + Math.cos(a) * r;
        rect(px - (good ? 3 : 2), py - (good ? 3 : 2), good ? 6 : 4, good ? 6 : 4, good ? '#3fff7f' : '#d9283c');
      }
      const hx = x + Math.sin(angle) * r, hy = y - Math.cos(angle) * r;
      line(x + (hx - x) * 0.82, y + (hy - y) * 0.82, hx, hy, 3, '#fff');
      disc(hx, hy, 4, '#fff');
    }

    // ---------- Balance, aim and duels ----------

    // The beach evening behind: sky, sun, clouds, an island and two slower swells.
    function surfSky(s, sea) {
      const { w, h, portrait } = stage();
      const line0 = Math.round(sea - (portrait ? 62 : 46)); // the horizon of the sea
      const sky = ['#3d3a7c', '#64498f', '#9a5590', '#d46a78', '#f08c5a', '#f8b45a', '#fbd57a'];
      sky.forEach((color, i) => {
        const from = Math.floor((line0 * i) / sky.length), to = Math.floor((line0 * (i + 1)) / sky.length);
        rect(0, from, w, to - from + 1, color);
        if (i) for (let x = (i % 2) * 3; x < w; x += 6) rect(x, from - 2, 3, 2, color); // dithered edge
      });
      const sun = { x: w * 0.76, y: line0 - (portrait ? 20 : 14), r: portrait ? 17 : 13 };
      disc(sun.x, sun.y, sun.r + 3, '#fbc86a');
      disc(sun.x, sun.y, sun.r, '#fff0b8');
      for (let i = 1; i < 4; i++) rect(sun.x - sun.r - 3, sun.y + i * (sun.r / 3.4), sun.r * 2 + 6, i * 0.8, '#fbd57a');
      for (let i = 0; i < 4; i++) { // clouds
        const x = wrap(i * 83 + 30 - s.x * 0.5, w + 70) - 50, y = line0 * (0.35 + (i % 3) * 0.17);
        rect(x + 6, y - 3, 22 + (i % 2) * 10, 3, '#ffc9a0');
        rect(x, y, 40 + (i % 2) * 14, 4, '#e8909c');
        rect(x + 10, y + 4, 24, 2, '#a85c8e');
      }
      rect(0, line0, w, h - line0, '#2c5a9c');
      const isle = wrap(40 - s.x * 0.9, w + 160) - 80;
      poly([[isle - 34, line0], [isle - 14, line0 - 10], [isle + 8, line0 - 13], [isle + 36, line0]], '#4a2f62');
      line(isle + 2, line0 - 12, isle + 6, line0 - 26, 2, '#33204a');
      for (const [dx, dy] of [[-9, 2], [-6, -4], [3, -6], [10, -2], [9, 4]]) line(isle + 6, line0 - 26, isle + 6 + dx, line0 - 26 + dy, 2, '#33204a');
      for (let i = 0; i < 34; i++) { // the sun on the water
        const y = line0 + 2 + (i % 17) * 2.4, wide = 3 + wrap(i * 7, 9);
        const x = sun.x + Math.sin(i * 5 + s.time * 2.4) * (4 + (i % 17) * 1.5) - wide / 2;
        rect(x, y, wide, 1, i % 3 ? '#f8b45a' : '#fff0b8');
      }
      [[0.3, 30, 7, portrait ? 34 : 24, '#2f74b0', '#8cc8e0'], [0.55, 21, 9, portrait ? 17 : 12, '#2488bc', '#a8dce8']]
        .forEach(([speed, long, tall, above, color, foam]) => {
          const top = [];
          for (let x = 0; x <= w + 4; x += 4) {
            const t = (x + s.x * 11 * speed) / long;
            top.push([x, sea - above + Math.sin(t) * tall + Math.sin(t * 2.3) * tall * 0.4]);
          }
          poly([[0, h], ...top, [w + 4, h]], color);
          for (const [x, y] of top) if (Math.sin((x + s.x * 11 * speed) / long) < -0.55) rect(x, y, 4, 2, foam);
        });
    }

    // The wave the board rides: bands of ever deeper water, light shining through the
    // high parts, foam sliding down the faces and the tall crests breaking.
    // The sea under its surface: [px down, colour].
    const SEA_BANDS = [[0, '#35d0c8'], [5, '#1aa8c0'], [15, '#1182b4'], [32, '#0c619c'], [58, '#09457c'], [96, '#072e5a']];
    const sunk = (down, x) => down + Math.sin(x * 0.7 + down) * down * 0.12; // how deep a band starts at x
    function surfWave(s, spec, sx, sy, ppm, left) {
      const { w, h } = stage();
      const world = (x) => s.x + (x - left) / ppm;
      const surface = [];
      for (let x = -4; x <= w + 4; x += 3) surface.push([x, sy(spec.water(s.crests, world(x)).y)]);
      const body = (down, color) => poly([[-4, h], ...surface.map(([x, y]) => [x, y + sunk(down, world(x))]), [w + 4, h]], color);
      SEA_BANDS.forEach(([down, color]) => body(down, color));
      // Streaks of foam running along the faces.
      for (let n = Math.floor(world(-10) / 1.7); n * 1.7 < world(w + 10); n++) {
        const x = n * 1.7, deep = 8 + wrap(n * 13, 44);
        const a = spec.water(s.crests, x), b = spec.water(s.crests, x + 0.9);
        rect(sx(x), sy(a.y) + deep, 3, 1, '#7fdcea');
        line(sx(x), sy(a.y) + deep, sx(x + 0.9), sy(b.y) + deep, 1, deep < 22 ? '#8ce4ec' : '#3f9cc8');
      }
      for (const [x, y] of surface) {
        rect(x, y - 1, 3, 2, '#eafcff');
        if (wrap(Math.floor(world(x) * 2.3), 4) === 0) rect(x, y + 2, 3, 2, '#bdf2f4');
      }
    }

    // Each tall crest is a breaking wave: the rider climbs its back and takes off over
    // it, and ahead the lip is thrown forward, curling down to the right. Under it the
    // hollow is one round sweep, from the tip over the top, back down the face and into
    // the flat water. Points are measured from the crest: x in lip lengths, y in wave
    // heights (downwards); a height of null sits on the water. This is the top: up the
    // back of the wave to the tip of the lip, which never rises above the rider.
    const CURL_OUT = [[-0.4, null], [-0.2, null], [0.04, -0.01], [0.5, -0.05], [0.98, 0.0], [1.38, 0.13], [1.65, 0.35]];
    // The hollow: its middle (in lip lengths) and its radius (in wave heights).
    const HOLLOW = { across: 1.2, radius: 0.37, widest: 0.64 };
    // A smooth curve through some points: `n` steps between each two.
    function smoothed(points, n = 5) {
      const out = [];
      for (let i = 0; i < points.length - 1; i++) {
        const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
        for (let j = 0; j < n; j++) {
          const t = j / n;
          out.push([0, 1].map((a) => 0.5 * (2 * p[1][a] + (p[2][a] - p[0][a]) * t +
            (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * t * t + (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * t * t * t)));
        }
      }
      out.push(points[points.length - 1]);
      return out;
    }
    // The water of a breaking wave, shaded pixel by pixel the way light goes through it:
    // darkest deep down and in the pit under the curl, glowing turquoise where it is thin,
    // with lines of flow that turn around the hollow. Painted once for each wave.
    const SEA = ['#06284f', '#09396a', '#0c4c82', '#0f6196', '#1278a8', '#1a93b6', '#29b0c2', '#4bcdcb', '#86e6da', '#d8fbf0'];
    const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const bodies = new WeakMap();
    // The straight pieces of a path, and the distance from a point to the nearest one.
    const pieces = (path) => path.slice(1).map(([bx, by], i) => {
      const [ax, ay] = path[i], dx = bx - ax, dy = by - ay;
      return { ax, ay, dx, dy, over: 1 / (dx * dx + dy * dy || 1),
        x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) };
    });
    function away(list, px, py) {
      let best = Infinity;
      for (const q of list) {
        // Pieces whose box is already further than the best one are skipped.
        const bx = px < q.x0 ? q.x0 - px : px > q.x1 ? px - q.x1 : 0, by = py < q.y0 ? q.y0 - py : py > q.y1 ? py - q.y1 : 0;
        if (bx * bx + by * by >= best) continue;
        let t = ((px - q.ax) * q.dx + (py - q.ay) * q.dy) * q.over;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - q.ax - q.dx * t, ey = py - q.ay - q.dy * t, d = ex * ex + ey * ey;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    }
    // Where a shape's outline crosses the row at height y, from left to right.
    function crossings(shape, y) {
      const out = [];
      for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
        const [ax, ay] = shape[i], [bx, by] = shape[j];
        if (ay > y !== by > y) out.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
      }
      return out.sort((p, q) => p - q);
    }
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    function surfBody(outer, inner, water, world, x, y, long, high) {
      const left = x - 2.1 * long, right = x + 2.3 * long, floor = y + high * 1.5;
      // The top: up the back of the wave and along the lip to its tip. Then back under the
      // lip, down the face and out into the flat water ahead.
      const top = [];
      for (let px = left; px < x - 0.4 * long; px += 4) top.push([px, water(px)]);
      top.push(...outer);
      const under = inner.slice().reverse();
      for (let px = inner[0][0] + 4; px <= right; px += 4) under.push([px, water(px)]);
      const shape = [...top, ...under, [right, floor], [left, floor]];
      const x0 = Math.floor(left), y0 = Math.floor(y - high * 0.15);
      const image = document.createElement('canvas');
      image.width = Math.ceil(right - left) + 1;
      image.height = Math.ceil(floor - y0) + 1;
      const paint = image.getContext('2d');
      const pixels = paint.createImageData(image.width, image.height);
      const surface = pieces(top), rim = pieces(inner);
      const sea = SEA.map(rgb), bands = SEA_BANDS.map(([down, color]) => [down, rgb(color)]);
      // What lies in each column: the water level and where along the sea it is.
      const columns = Array.from({ length: image.width }, (_, i) => [water(x0 + i + 0.5), world(x0 + i + 0.5)]);
      for (let j = 0; j < image.height; j++) {
        const py = y0 + j + 0.5, cuts = crossings(shape, py);
        let cut = 0;
        for (let i = 0; i < image.width; i++) {
          const px = x0 + i + 0.5;
          while (cut < cuts.length && cuts[cut] <= px) cut++;
          if (cut % 2 === 0) continue; // outside the wave
          const noise = (DITHER[(j % 4) * 4 + (i % 4)] + 0.5) / 16;
          const deep = (py - y) / high;
          const skin = away(surface, px, py), hollow = away(rim, px, py);
          const u = (px - x) / long;
          let tone = 4.6 - 3.8 * clamp(deep);
          tone += 4.2 * Math.exp(-skin / (high * 0.07)); // light along the surface
          // Thin water lets the light through: the lip, and the rim of the hollow.
          const lip = clamp((u - 0.15) / 0.9) * clamp(1 - deep / 0.75);
          tone += 3.2 * lip * Math.exp(-hollow / (high * 0.2)) + 5 * Math.exp(-hollow / 1.8);
          // The shadow of the pit, under the root of the lip and down the face.
          tone -= 3.6 * Math.exp(-(((u - 0.42) / 0.44) ** 2) - (((deep - 0.56) / 0.36) ** 2));
          // Lines of flow that follow the curve of the hollow, up the face and over into
          // the lip, wider apart further out.
          const ring = Math.sin(Math.pow(hollow, 0.72) * 1.3 + Math.sin(px * 0.045 + py * 0.08) * 1.3);
          if (hollow > 2.5) tone += (ring > 0.62 ? 1.25 : ring < -0.7 ? -0.8 : 0) * clamp(1.25 - hollow / (high * 1.1));
          const to = sea[Math.max(0, Math.min(sea.length - 1, Math.floor(tone + noise - 0.5)))];
          // Under the surface it melts into the colours of the sea around it.
          const under = py - columns[i][0];
          let mix = 1;
          if (under > 0) {
            mix = clamp((px - left) / (1.1 * long)) * clamp((right - px) / (0.9 * long)) * clamp((floor - py) / (0.9 * high));
            mix = Math.floor(mix * 12 + noise) / 12;
          }
          let from = to;
          if (mix < 1) for (const [down, color] of bands) if (under >= sunk(down, columns[i][1])) from = color;
          const at = (j * image.width + i) * 4;
          for (let k = 0; k < 3; k++) pixels.data[at + k] = from[k] + (to[k] - from[k]) * mix;
          pixels.data[at + 3] = 255;
        }
      }
      paint.putImageData(pixels, 0, 0);
      return { image, dx: x0 - Math.round(x), dy: y0 - Math.round(y), high: Math.round(high) };
    }

    function surfBreakers(s, spec, sx, sy, ppm) {
      const { w } = stage();
      for (const c of s.crests) {
        const x = sx(c.x), y = sy(c.h);
        const long = (spec.BREAK / 1.2) * ppm;      // px of one lip length
        const high = y < 0 ? 0 : sy(0) - y;         // px of the wave
        if (!c.size || !high || x < -2 * long || x > w + 2 * long) continue;
        const water = (px) => sy(spec.water(s.crests, c.x + (px - x) / ppm).y);
        const place = ([u, v], i) => {
          const px = x + u * long;
          return [px, v === null ? water(px) + 1 : y + v * high + Math.sin(s.time * 6 + c.x + i * 0.7) * i * 0.2];
        };
        // The round hollow, resting on the flat water; its right side is the tip.
        const ry = high * HOLLOW.radius, rx = Math.min(ry, long * HOLLOW.widest);
        const cx = x + HOLLOW.across * long, cy = sy(0) - ry;
        const outer = smoothed([...CURL_OUT.map(place), [cx + rx, cy]]);
        // From the bottom of the circle, back and over the top, to the tip.
        const inner = outer.map((_, i) => {
          const turn = Math.PI * 1.5 * (1 - i / (outer.length - 1));
          return [cx + Math.cos(turn) * rx, cy - Math.sin(turn) * ry];
        });
        // A line of the sheet, `f` of the way from the skin to the inner edge.
        const layer = (f) => outer.map((p, i) => [p[0] + (inner[i][0] - p[0]) * f, p[1] + (inner[i][1] - p[1]) * f]);
        const last = outer.length - 1;
        let body = bodies.get(c);
        if (!body || body.high !== Math.round(high)) {
          const world = (px) => c.x + (px - x) / ppm;
          bodies.set(c, (body = surfBody(outer, inner, water, world, x, y, long, high)));
        }
        ctx.drawImage(body.image, Math.round(x) + body.dx, Math.round(y) + body.dy);
        // Water racing up the face and over into the lip: thin broken lines of light.
        [[0.34, '#2f9fc0'], [0.58, '#58c6d0'], [0.8, '#a8f0e4']].forEach(([f, color], band) => {
          const flow = layer(f);
          for (let i = Math.floor(last * 0.34); i < last; i++) {
            if (wrap(i + band * 4 - Math.floor(s.time * 22), 11) > 3) continue;
            line(...flow[i], ...flow[i + 1], 1, color);
          }
        });
        // The foam along the top, thicker towards the tip: shaded below, white above.
        const skin = layer(0.04);
        const from = Math.floor(last * 0.28);
        for (const [dx, dy, shrink, color] of [[-1, 2.4, 0, '#9fd4ee'], [0, 0, 0, '#ffffff']]) {
          for (let i = from; i <= last; i++) {
            const grow = (i - from) / (last - from);
            const r = Math.max(1, 0.4 + grow * grow * 4.6 + Math.sin(i * 2.3 + s.time * 11) * 0.8 - shrink);
            disc(skin[i][0] + dx, skin[i][1] + dy + (i % 3), Math.round(r), color);
          }
        }
        // The tip breaking into fingers and drops that pour down to the water.
        const tip = skin[last], fall = Math.max(8, sy(0) - tip[1]);
        for (let i = 0; i < 4; i++) {
          const reach = fall * (0.3 + 0.12 * i) + Math.sin(s.time * 9 + i) * 3;
          const px = tip[0] + 4 - i * 3.5, py = tip[1] + i;
          line(px, py, px - reach * 0.2, py + reach, 3 - Math.floor(i / 2), '#ffffff');
        }
        for (let i = 0; i < 26; i++) {
          const t = wrap(s.time * 1.9 + i * 0.618, 1);
          const px = tip[0] + Math.sin(i * 2.7) * 8 - t * 8, py = tip[1] + 3 + t * fall;
          rect(px, py, i % 4 ? 1 : 2, i % 4 ? 2 : 3, i % 3 ? '#ffffff' : '#bdf2f4');
        }
        for (let i = 0; i < 30; i++) { // spray flung forward off the lip
          const t = wrap(s.time * 1.5 + i / 30, 1);
          const px = x + (0.95 + t * 1.3) * long + (i % 3) * 4;
          const py = y + high * (t * t * 0.75) - Math.sin(t * Math.PI * 0.7) * (3 + (i % 4) * 3);
          rect(px, py, t > 0.6 ? 1 : 2, t > 0.6 ? 1 : 2, '#ffffff');
        }
        for (let i = 0; i < 34; i++) { // white water churning where the lip comes down
          const t = wrap(s.time * 2.1 + i * 0.618, 1);
          const px = tip[0] - 14 + t * 34 + (i % 5) * 4;
          const py = water(px) - Math.sin(t * Math.PI) * (2 + (i % 4) * 3);
          disc(px, py, Math.max(1, Math.round((1 - t) * (2.4 + (i % 3)))), i % 4 ? '#ffffff' : '#cdeff8');
        }
      }
    }

    // What sells the speed: streaks of air and water flying past, and the swell in the
    // foreground rushing by faster than the wave.
    function surfRush(s, sea) {
      const { w, h } = stage();
      const rush = clamp((s.vx - 6) / 9);
      ctx.globalAlpha = 0.55 * rush;
      for (let i = 0; i < 16; i++) {
        const long = 12 + (i % 4) * 9;
        const x = wrap(i * 61 - s.x * (22 + (i % 3) * 7), w + long + 40) - long - 20;
        rect(x, sea - 105 + wrap(i * 37, 150), long, 1, '#ffffff');
      }
      ctx.globalAlpha = 1;
      const base = Math.max(sea + 62, h - 46);
      const top = [];
      for (let x = 0; x <= w + 5; x += 5) {
        const t = (x + s.x * 21) / 26;
        top.push([x, base + Math.sin(t) * 7 + Math.sin(t * 2.7) * 3]);
      }
      poly([[0, h + 10], ...top, [w + 5, h + 10]], '#05213f');
      for (const [x, y] of top) rect(x, y - 1, 5, 2, '#2f7ab0');
      for (let i = 0; i < 22; i++) {
        const long = 8 + (i % 5) * 6;
        const x = wrap(i * 47 - s.x * (24 + (i % 4) * 5), w + long + 30) - long - 15;
        rect(x, base + 8 + wrap(i * 11, Math.max(12, h - base - 8)), long, 1 + (i % 6 === 0 ? 1 : 0), i % 3 ? '#4f9cc8' : '#bdf2f4');
      }
    }

    function surfboard(size) {
      const shape = (grow) => [[-27 - grow, -1], [-21, -4 - grow], [6, -5 - grow], [20, -4 - grow], [31 + grow, -7 - grow],
        [24, 1 + grow], [6, 3 + grow], [-20, 3 + grow]].map(([x, y]) => [x * size, y * size]);
      poly(shape(1.5), '#14101c');
      poly(shape(0), '#f9d56e');
      rect(-20 * size, -1.5 * size, 40 * size, 2 * size, '#e8505b');
      rect(-20 * size, -4 * size, 34 * size, 1, '#fff6d0');
      poly([[-21 * size, 3 * size], [-14 * size, 3 * size], [-23 * size, 10 * size]], '#14101c'); // the fin
    }

    function surfing(m, look) {
      const s = m.state, spec = m.spec, { w, h, portrait } = stage();
      const ppm = portrait ? 11 : 10.5, size = portrait ? 0.85 : 0.7;
      // Heights are stretched so that the waves tower; slopes on screen follow.
      const tall = portrait ? 1.8 : 1.4, up = ppm * tall;
      const seen = (angle) => Math.atan2(Math.sin(angle) * tall, Math.cos(angle));
      const left = w * 0.26, sea = portrait ? h * 0.72 : 148; // room to see what comes
      const lift = Math.max(0, s.y - (portrait ? 7 : 4.5)); // the camera follows a big air up
      const sx = (x) => left + (x - s.x) * ppm;
      const sy = (y) => sea - (y - lift) * up;
      const at = (x) => spec.water(s.crests, x);
      surfSky(s, sea + Math.min(40, lift * ppm * 0.4));
      surfWave(s, spec, sx, sy, ppm, left);
      surfBreakers(s, spec, sx, sy, ppm);
      surfRush(s, sea);
      // Where it will come down, and whether the board matches it.
      if (s.air && m.level.name !== 'hard') {
        let x = s.x, y = s.y, vy = s.vy;
        for (let i = 0; i < 150 && (vy > 0 || y > at(x).y); i++) {
          x += s.vx / 40;
          vy -= 10 / 40;
          y += vy / 40;
          if (i % 4 === 0) rect(sx(x), sy(y) - 2, 2, 2, '#fff');
        }
        const slope = at(x).slope;
        const off = Math.abs(Math.atan2(Math.sin(s.angle - slope), Math.cos(s.angle - slope)));
        const dx = Math.cos(seen(slope)) * 22, dy = Math.sin(seen(slope)) * 22, py = sy(at(x).y) - 3;
        line(sx(x) - dx, py + dy, sx(x) + dx, py - dy, 5, '#14101c');
        line(sx(x) - dx, py + dy, sx(x) + dx, py - dy, 3, off < 0.55 * s.ease ? '#3fff7f' : '#ff3a4a');
      }
      const x = sx(s.x), y = sy(s.y);
      if (s.down > 0) {
        for (let i = 0; i < 34; i++) disc(x + Math.cos(i * 2.4) * (i % 7) * 4.5, y - 6 + Math.sin(i * 1.7) * 15, 2 + (i % 3), i % 3 ? '#fff' : '#bdf2f4');
        ctx.save(); // the board, thrown clear
        ctx.translate(Math.round(x + 18), Math.round(y - Math.abs(Math.sin(s.down * 2.2)) * 30));
        ctx.rotate(s.down * 7);
        surfboard(size);
        ctx.restore();
      } else {
        if (!s.air) { // the wake, back along the water, and the spray off the tail
          for (let i = 1; i < 22; i++) {
            const wx = s.x - 2.2 - i * 0.28;
            ctx.globalAlpha = 1 - i / 23;
            disc(sx(wx), sy(at(wx).y) - 1 + Math.sin(s.time * 11 + i) * 1.5, Math.max(1, 4 - Math.floor(i / 6)), '#fff');
          }
          ctx.globalAlpha = 1;
          for (let i = 0; i < 14; i++) {
            const t = wrap(s.time * 2.6 + i / 14, 1);
            rect(x - 22 * size - t * 26, y - Math.sin(t * Math.PI) * (6 + (i % 5) * 3), 2, 2, '#fff');
          }
        }
        ctx.save();
        ctx.translate(Math.round(x), Math.round(y));
        ctx.rotate(-seen(s.angle));
        surfboard(size);
        person(look, kinds.surf(s.air ? 0.85 : 0.4, s.air ? 0 : Math.sin(s.time * 3) * 1.5), 0, -3 * size, size, FRONT);
        ctx.restore();
      }
      const yy = stage().hud, cx = portrait ? w / 2 : w * 0.34; // clear of the instructions
      shade(cx - 52, yy - 4, 104, 26, 0.55);
      text(`${Math.round(s.points)} PTS`, cx, yy, '#f9d56e', 2, 'center');
      text(`${Math.round(s.vx * spec.PACE * 3.6)} KM/H - ${Math.max(0, Math.ceil(spec.WAVE - s.time))}S`, cx, yy + 14, '#fff', 1, 'center');
      if (s.air && s.time > 4) banner('MATCH THE SLOPE!', '#fff', 1, portrait ? -40 : 14);
    }

    function beam(m, look) {
      const s = m.state, { w, ground, scale, horizon, portrait, hud } = stage();
      indoors(ground - 20);
      rect(0, ground + 14, w, 400, '#2b62c9');
      const deck = ground - 14;
      rect(20, deck, w - 40, 9, '#d9a86a');
      rect(20, deck + 7, w - 40, 2, '#a9743f');
      for (const x of [34, w - 40]) rect(x, deck + 9, 6, 36, '#9a9ab0');
      const d = s.doing, k = d ? clamp(d.t / m.spec.SHOW) : 0;
      const reach = Math.min(w / 2 - (portrait ? 46 : 90), 110);
      const spot = d ? d.from + (s.spot - d.from) * (0.5 - Math.cos(Math.PI * k) / 2) : s.spot;
      const x = w / 2 + spot * reach;
      if (d) {
        const gym = kinds.gym(d.name, k, d.dir === 'left' ? -1 : 1);
        person(look, gym.move, x, deck + 1 - gym.hop * scale * 1.15, scale * 1.15, (gym.side ? SIDE : FRONT) + gym.turn);
      } else {
        const lean = s.wobble > 0 ? Math.sin(s.wobble * 22) * s.wobble : 0;
        const move = kinds.balance(lean);
        move.roll = lean * 0.5;
        person(look, move, x, deck + 1, scale * 1.15, FRONT);
      }
      const y = portrait ? hud + 112 : 78, cueX = portrait ? w / 2 : w / 2 - 78, c = s.cue;
      if (c) {
        const left = 1 - c.t / c.limit;
        shade(cueX - 30, y - 28, 60, 66, 0.75);
        for (const [dx, dy] of [[0, 0], [2, 0], [0, 2]]) arrow(c.dir, cueX + dx - 1, y + dy - 1, left < 0.35 ? '#e8505b' : '#f9d56e');
        rect(cueX - 24, y + 28, 48, 5, '#333');
        rect(cueX - 24, y + 28, 48 * clamp(left), 5, left < 0.35 ? '#e8505b' : '#5be37d');
      }
      const cx = portrait ? w / 2 : w * 0.34; // clear of the instructions
      text(`ELEMENT ${s.asked}/${m.spec.CUES}`, cx, hud, '#f9d56e', 2, 'center');
      text(`CLEAN ${s.hit}  FALLS ${s.falls}`, cx, hud + 13, '#fff', 1, 'center');
      if (d) text(d.name, w / 2, ground + (portrait ? 34 : 22), '#fff', portrait ? 2 : 1, 'center');
    }

    // The part of the screen the clays fly over.
    function range() {
      const { w, ground, hud } = stage();
      return { x: 0, y: hud + 18, w, h: ground - hud - 18 };
    }

    function trap(m, look) {
      const s = m.state, { w, h, ground, scale } = stage();
      const f = range();
      outdoors(ground - 8);
      rect(0, ground - 8, w, h, '#3f9e45');
      rect(w / 2 - 18, ground - 10, 36, 8, '#55556a');
      const px = (p) => f.x + p.x * f.w, py = (p) => f.y + p.y * f.h;
      const c = s.clay;
      if (c) {
        if (c.broken) {
          for (let i = 0; i < 14; i++) rect(px(c) + Math.cos(i * 2.4) * c.broken * (30 + (i % 4) * 18), py(c) + Math.sin(i * 2.4) * c.broken * 40 + c.broken ** 2 * 60, 3, 3, '#f39c4a');
        } else {
          rect(px(c) - 7, py(c) - 2, 14, 5, '#14101c');
          rect(px(c) - 6, py(c) - 1, 12, 3, '#f39c4a');
          rect(px(c) - 3, py(c) - 3, 6, 2, '#f39c4a');
        }
      }
      const move = kinds.shoot(clamp((0.5 - s.aim.y) * 1.6, -1, 1), s.shot ? 1 - s.shot.t * 4 : 0);
      person(look, move, w / 2, ground + 30 * scale, scale * 1.2, (s.aim.x - 0.5) * 1.1);
      const x = px(s.aim), y = py(s.aim), color = s.shot ? '#fff' : '#e8505b';
      for (let a = 0; a < TAU; a += 0.2) rect(x + Math.cos(a) * 13, y + Math.sin(a) * 13, 1, 1, color);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) line(x + dx * 5, y + dy * 5, x + dx * 18, y + dy * 18, 1, color);
      if (s.shot) disc(x, y, Math.round(3 + s.shot.t * 30), '#fff4');
      for (let i = 0; i < 15; i++) {
        const [bx, by] = [w / 2 - 74 + i * 10, h - stage().bottom - 12];
        rect(bx, by, 8, 8, '#10101c');
        if (i < s.results.length) rect(bx + 1, by + 1, 6, 6, s.results[i] ? '#f39c4a' : '#555');
      }
      text(`${s.hits} HITS`, w / 2, stage().hud, '#f9d56e', 2, 'center');
    }

    function tableTennis(m) {
      const s = m.state, { w, h, ground, scale, horizon, portrait, bottom } = stage();
      indoors(horizon);
      rect(0, horizon + 4, w, h, '#4a3a33');
      const near = { y: portrait ? Math.round(h * 0.8) : ground, half: Math.min(w * 0.36, 90) };
      const far = { y: horizon + 26, half: near.half }; // as wide at his end as at ours
      const spot = (x, depth) => {
        const k = depth / (1 + (1 - depth) * 0.45); // closer points spread more
        const y = near.y + (far.y - near.y) * k;
        return [w / 2 + x * (near.half + (far.half - near.half) * k) * 0.82, y];
      };
      const foe = lookOf(m.athletes[1], 1);
      person(foe, kinds.paddle(s.ball && s.ball.dir > 0 && s.ball.depth > 0.8 ? 1 : 0, 0),
        w / 2 + s.rivalX * far.half * 0.8, far.y + 8, scale * 0.8, FRONT);
      poly([[w / 2 - far.half, far.y], [w / 2 + far.half, far.y], [w / 2 + near.half, near.y], [w / 2 - near.half, near.y]], '#1f9d45');
      line(w / 2 - far.half, far.y, w / 2 + far.half, far.y, 1, '#fff');
      line(w / 2 - near.half, near.y, w / 2 + near.half, near.y, 2, '#fff');
      for (const side of [-1, 1]) line(w / 2 + side * far.half, far.y, w / 2 + side * near.half, near.y, 1, '#fff');
      line(w / 2, far.y, w / 2, near.y, 1, '#9fd8ac');
      rect(w / 2 - near.half, near.y + 2, near.half * 2, 5, '#14663a');
      const [, zone] = spot(0, 0.09);
      ctx.globalAlpha = 0.25;
      rect(w / 2 - near.half, zone, near.half * 2, near.y - zone, '#f9d56e');
      ctx.globalAlpha = 1;
      const net = spot(0, 0.5)[1], half = (near.half + far.half) / 2 + 8;
      rect(w / 2 - half, net - 10, half * 2, 2, '#fff');
      for (let x = -half; x < half; x += 6) rect(w / 2 + x, net - 8, 1, 9, '#ccd');
      const b = s.ball;
      if (b) {
        const depth = clamp(b.depth, -0.25, 1);
        const [x, y] = spot(b.x, depth);
        const lob = b.dir < 0 && b.high;
        const hop = b.dir === 0 ? 14 + Math.abs(Math.sin(s.time * 4)) * 10
          : Math.abs(Math.sin(depth * Math.PI * (lob ? 1 : 1.5) + 0.3)) * (lob ? 56 : b.dir > 0 && b.power > 0.7 ? 12 : 22);
        const size = Math.max(2, Math.round(5 - depth * 2.5));
        rect(x - 3, y - 1, 6, 2, '#14663a');
        // A fast ball leaves a trail.
        if (b.dir > 0 && (b.power > 0.7 || b.smash)) {
          for (let i = 1; i <= 4; i++) {
            const [tx, ty] = spot(b.x - (b.to - b.from) * i * 0.04, Math.max(0, depth - i * 0.05));
            disc(tx, ty - 8 - hop, Math.max(1, size - i * 0.6), i < 3 ? '#f9d56e' : '#f39c4a');
          }
        }
        disc(x, y - 8 - hop, size + (lob ? 2 : 0), lob ? '#f9d56e' : '#fff');
      }
      // The paddle waits near the middle and goes for the ball as it comes close; then
      // drifts back. It turns through each stroke.
      let follow = 0, side = 0;
      if (b && b.dir < 0) { follow = clamp((0.65 - b.depth) / 0.45); side = b.x; }
      else if (b && b.dir > 0) { follow = clamp(1 - (b.depth - 0.1) / 0.4); side = b.from; }
      const home = w / 2 + 16, reach = spot(clamp(side, -1, 1), 0.07)[0] + (side < -0.15 ? -9 : 9);
      const px = lerp(home, b && b.dir === 0 ? w / 2 + 18 : reach, follow);
      const restTurn = 0.45 + (clamp(side, -1, 1) * 0.7 - 0.45) * follow;
      const through = s.swing > 0 ? 1 - s.swing / m.spec.SWING : null;
      paddle(px, near.y + 12, restTurn, through, s.stroke);
      duelScore(m, s);
      if (s.speed && b && b.dir > 0) text(`${s.speed} KM/H`, w / 2, stage().hud + 19, s.speed > 85 ? '#f39c4a' : '#fff', portrait ? 2 : 1, 'center');
      if (m.phase !== 'play' || !b) return;
      const words = b.dir === 0 ? say('SWIPE UP TO SERVE', 'SPACE TO SERVE')
        : b.dir < 0 && b.depth < 0.28 ? (b.high ? say('HIGH: SWIPE FAST!', 'HIGH: SPACE!') : say('SWIPE NOW!', 'SPACE NOW!')) : null;
      if (words) text(words, w / 2, portrait ? h - bottom - 24 : h - 14, '#f9d56e', b.dir === 0 && !portrait ? 1 : 2, 'center');
    }

    // The table tennis paddle at rest turned by `rest`, or `through` 0..1 of a stroke:
    // it winds to the outside and sweeps across; a cut goes flat and down.
    function paddle(x, y, rest, through, stroke) {
      const at = (p) => {
        const k = 1 - (1 - p) ** 2, { hand, cut } = stroke;
        const wound = Math.sin(Math.PI * p);
        return cut
          ? { x: x - hand * 22 * k * (1 - p * 0.5), y: y - 20 * (1 - k) * wound + 12 * wound, turn: hand * lerp(0.2, 2.1, k) }
          : { x: x - hand * 20 * wound, y: y - 30 * wound, turn: hand * lerp(1.5, -1.5, k) };
      };
      const blade = (pose, alpha) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(Math.round(pose.x), Math.round(pose.y));
        ctx.rotate(pose.turn);
        const oval = (r, color) => poly(Array.from({ length: 14 }, (_, i) => [Math.cos((i / 14) * TAU) * r, Math.sin((i / 14) * TAU) * r * 1.08]), color);
        rect(-5, 11, 10, 22, '#10101c');
        rect(-3, 12, 6, 20, '#c8964f');
        rect(-3, 12, 2, 20, '#e8bd7a');
        oval(16, '#10101c');
        oval(14, stroke.cut && through !== null ? '#2a2a3a' : '#d52b1e');
        rect(-8, -9, 7, 3, '#ff8a7a');
        ctx.restore();
      };
      if (through === null) return blade({ x, y, turn: rest }, 1);
      for (let i = 3; i > 0; i--) if (through - i * 0.14 > 0) blade(at(through - i * 0.14), 0.4 - i * 0.1);
      blade(at(through), 1);
    }

    function duelScore(m, s) {
      const { w, hud } = stage();
      const [me, foe] = m.athletes;
      shade(w / 2 - 46, hud - 3, 92, 17);
      Countries.drawFlag(ctx, me.country, w / 2 - 42, hud + 1, 12, 8);
      Countries.drawFlag(ctx, foe.country, w / 2 + 30, hud + 1, 12, 8);
      text(`${s.mine} - ${s.theirs}`, w / 2, hud, '#f9d56e', 2, 'center');
    }

    // Where the goal, the ball and the kicker of the penalties go.
    function goal() {
      const { w, h, ground, scale, horizon, hud, portrait, bottom } = stage();
      const kick = portrait ? scale * 0.82 : 0.46;
      const feet = portrait ? h - bottom - 34 : h - 4;
      const ball = Math.round(feet - 72 * kick - 4);
      const half = Math.min(w * 0.42, 90);
      const mouth = portrait ? Math.min(Math.round(horizon + (ground - horizon) * 0.42), ball - 14) : ball - 17;
      const tall = Math.min(Math.round(half * 0.76), mouth - hud - (portrait ? 34 : 38));
      return { x: w / 2, mouth, half, tall, ball, feet, kick };
    }
    // Screen position of one of the eight spots.
    function spotXY(i) {
      const g = goal(), [x, y] = Events.specs.penalty.SPOTS[i];
      return [g.x + x * g.half, g.mouth - y * g.tall];
    }
    // The spot under a touch, or null.
    function spotAt(px, py) {
      const g = goal();
      let best = null, near = Math.max(18, g.half * 0.3);
      Events.specs.penalty.SPOTS.forEach((_, i) => {
        const [x, y] = spotXY(i), d = Math.hypot(px - x, py - y);
        if (d < near) { near = d; best = i; }
      });
      return best;
    }

    function penalty(m, look) {
      const s = m.state, spec = m.spec, { w, h, portrait, bottom } = stage();
      const g = goal(), { mouth, half, tall } = g;
      outdoors(mouth - 20);
      rect(0, mouth - 6, w, h, '#3f9e45');
      for (let y = mouth + 6; y < h; y += 26) rect(0, y, w, 12, '#399040');
      rect(g.x - half, mouth - tall, half * 2, tall, '#2b3a55');
      for (let x = -half; x <= half; x += 9) rect(g.x + x, mouth - tall, 1, tall, '#5a6a8a');
      for (let y = 0; y < tall; y += 9) rect(g.x - half, mouth - tall + y, half * 2, 1, '#5a6a8a');
      rect(g.x - half - 3, mouth - tall - 3, half * 2 + 6, 3, '#fff');
      for (const side of [-1, 1]) rect(g.x + side * half - (side < 0 ? 3 : 0), mouth - tall - 3, 3, tall + 3, '#fff');
      const mine = s.turn === 'shoot';
      const foe = lookOf(m.athletes[1], 1);
      const goalie = mine ? foe : look, shooter = mine ? look : foe;
      const shot = s.shot, p = shot ? clamp(shot.t / shot.time) : 0;

      // Keeper: waits in the middle and dives to a spot as the ball flies.
      const dive = shot ? shot.keeper : null;
      const [tx, ty] = dive === null ? [0, 0] : spec.SPOTS[dive];
      const k = dive === null ? 0 : p * Math.max(Math.abs(tx), ty > 0.6 ? 0.45 : 0.2);
      const move = kinds.keeper(k, 1, s.time);
      move.roll = Math.sign(tx) * p * Math.abs(tx) * 1.4 * (dive === null ? 0 : 1);
      const lift = dive === null ? 0 : p * Math.max(0, ty - 0.3) * tall * 0.3;
      person(goalie, move, g.x + (dive === null ? 0 : tx * half * p * 0.85), mouth + 2 - lift, stage().scale * 0.8, FRONT);

      // Spots to choose from, before the ball leaves, over the keeper.
      const chosen = mine ? s.spot : s.dive && s.dive.spot;
      if (!shot) {
        spec.SPOTS.forEach((_, i) => {
          const [x, y] = spotXY(i), on = chosen === i;
          const cursor = !touching && chosen === null && s.cursor === i;
          disc(x, y, on ? 8 : 6, on || cursor ? '#f9d56e' : '#ffffff');
          disc(x, y, on ? 5 : 4, on ? '#d9283c' : '#2b3a55');
          rect(x - 1, y - 1, 2, 2, '#fff');
        });
      }
      let bx = g.x, by = g.ball, size = 7;
      if (shot) {
        // Saved balls end in the keeper's hands; missed ones leave the goal.
        let [x, y] = spotXY(shot.spot);
        if (shot.result === 'out') {
          if (shot.x) x = g.x + shot.x * half * 1.5;
          else y = shot.y > 0.5 ? mouth - tall * 1.4 : mouth - tall * 1.35;
        }
        bx = lerp(g.x, x, p);
        by = lerp(g.ball, y, p) - Math.sin(Math.PI * p) * 12;
        size = lerp(7, 4, p);
      }
      const kicker = kinds.kick(shot ? 1 : 0);
      // The rival's body gives away a side, truthfully or not.
      if (!mine && s.incoming && !shot && s.incoming.t > 0.6) kicker.sway = -s.incoming.hint * 9;
      const approach = !mine && s.incoming && !shot ? 1 - clamp(s.incoming.t / 1.7) : 0;
      person(shooter, kicker, g.x - 4 - approach * 14, g.feet + approach * 3, g.kick, 0.15);
      disc(bx, by, Math.round(size), '#14101c'); disc(bx, by, Math.round(size) - 1, '#fff'); rect(bx - 1, by - 1, 3, 3, '#14101c');
      duelScore(m, s);
      for (const [row, list] of [[0, s.log.mine], [1, s.log.theirs]]) {
        list.slice(-8).forEach((goal_, i) => disc(w / 2 + (row ? 14 : -14) + (row ? 1 : -1) * i * 8, stage().hud + 21, 3, goal_ ? '#5be37d' : '#e8505b'));
      }
      if (shot) return;
      if (mine && s.spot !== null) {
        // The power bar: weak is saved, too strong goes out.
        const width = portrait ? 150 : 100;
        const x = portrait ? (w - width) / 2 : w - width - 8, y = h - bottom - (portrait ? 18 : 14);
        const [from, to] = spec.green(s), mark = spec.power(s);
        shade(x - 3, y - 11, width + 6, 24);
        text(say('TAP IN THE GREEN', 'SPACE IN THE GREEN'), x + width / 2, y - 8, '#fff', 1, 'center');
        rect(x, y, width, 8, '#8a8aa8');
        rect(x + from * width, y, (to - from) * width, 8, '#3fbf5f');
        rect(x + to * width, y, (1 - to) * width, 8, '#d9283c');
        rect(x + mark * width - 1, y - 2, 3, 12, '#fff');
      } else {
        const str = I18n.t(mine ? say('TAP ONE OF THE 8 SPOTS', 'ARROWS - THEN SPACE')
          : s.dive ? 'READY...' : say('TAP WHERE TO DIVE', 'ARROWS - THEN SPACE'));
        const x = portrait ? w / 2 : str.length * 2 + 10;
        const y = portrait ? h - bottom - 18 : h - 14;
        shade(x - str.length * 2 - 5, y - 4, str.length * 4 + 10, 13);
        text(str, x, y, '#f9d56e', 1, 'center');
      }
    }
    // ---------- Fencing ----------

    // A filled shape with a dark edge, in screen points.
    function plate(points, color, edge = 2) {
      ctx.beginPath();
      points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
      ctx.closePath();
      if (edge) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = edge * 2;
        ctx.strokeStyle = '#10101c';
        ctx.stroke();
      }
      ctx.fillStyle = color;
      ctx.fill();
    }
    function oval(x, y, rx, ry, color, edge = 0) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      if (edge) {
        ctx.lineWidth = edge * 2;
        ctx.strokeStyle = '#10101c';
        ctx.stroke();
      }
      ctx.fillStyle = color;
      ctx.fill();
    }
    // A limb through some points: [from, to, width, color] pieces, edged as one.
    function limbs(points, widths, color) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const [extra, ink] of [[3, '#10101c'], [0, color]]) {
        for (let i = 1; i < points.length; i++) {
          ctx.beginPath();
          ctx.moveTo(...points[i - 1]);
          ctx.lineTo(...points[i]);
          ctx.lineWidth = widths[i - 1] + extra;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';
    }

    // The weapon: grip, bell guard and a blade that thins towards its button.
    function sword(hilt, tip, wide, color) {
      const dx = tip[0] - hilt[0], dy = tip[1] - hilt[1], long = Math.hypot(dx, dy) || 1;
      const ux = dx / long, uy = dy / long;
      const at = (along, across) => [hilt[0] + ux * along - uy * across, hilt[1] + uy * along + ux * across];
      limbs([at(-wide * 2.4, 0), at(0, 0)], [wide * 0.8], '#3a3f52');
      plate([at(0, wide * 0.62), at(long, wide * 0.2), at(long + 2, 0), at(long, -wide * 0.2), at(0, -wide * 0.62)], color, 1.5);
      plate([at(2, wide * 0.1), at(long - 3, 0.2), at(2, -wide * 0.32)], '#ffffff', 0);
      disc(...at(long, 0), Math.max(2, Math.round(wide * 0.35)), '#f2c14e');
      // The bell: a dish seen at a slant, across the blade.
      ctx.save();
      ctx.translate(...at(1, 0));
      ctx.rotate(Math.atan2(uy, ux));
      oval(0, 0, wide * 0.75, wide * 1.55, '#8c95ab', 1.5);
      oval(wide * 0.18, 0, wide * 0.5, wide * 1.15, '#cdd5e6');
      oval(wide * 0.3, -wide * 0.4, wide * 0.18, wide * 0.42, '#ffffff');
      ctx.restore();
    }

    // The sword arm, from the shoulder to the gloved hand, with the elbow hanging.
    function swordArm(shoulder, hand, size) {
      const elbow = [(shoulder[0] + hand[0]) / 2, (shoulder[1] + hand[1]) / 2 + size * 1.5];
      limbs([shoulder, elbow, hand], [size * 1.35, size], '#e8edf7');
      const cuff = [lerp(elbow[0], hand[0], 0.68), lerp(elbow[1], hand[1], 0.68)];
      limbs([cuff, hand], [size * 1.2], '#8c95ab');
      oval(hand[0], hand[1], size * 0.8, size * 0.8, '#b9c1d4', 1.5);
    }

    // The rival, facing you in white with the mask on. (x, y) between his feet, `u`
    // pixels per unit, lunge 0..1. Returns where his sword arm starts.
    function rivalFencer(who, x, y, u, lunge) {
      const P = (px, py) => [x + px * u, y - py * u];
      const sink = lunge * 5;
      const at = (px, py) => P(px, py - sink);
      limbs([at(5, 31), P(17 + lunge * 3, 19), P(18 + lunge * 5, 3)], [7 * u, 5 * u], '#c3cce0'); // back leg
      limbs([P(18 + lunge * 5, 3), P(23 + lunge * 5, 2)], [4.5 * u], '#2b3148');
      limbs([at(-10, 49), P(15, 53 - sink), P(23, 62 - sink), P(20, 69 - sink)], [6 * u, 4.5 * u, 3 * u].map((v) => v), '#c3cce0');
      limbs([at(-4, 31), P(-14 - lunge * 5, 18 - lunge * 2), P(-12 - lunge * 7, 2)], [8 * u, 6 * u], '#eef2fb'); // front leg
      limbs([P(-12 - lunge * 7, 2), P(-14 - lunge * 7, -1)], [6.5 * u], '#3a415c');
      limbs([P(-13.2 - lunge * 6, 11), P(-12 - lunge * 7, 3)], [5 * u], '#dfe5f2'); // sock
      plate([at(-9, 33), at(9, 33), at(8, 25), at(1, 27), at(-8, 25)], '#d7deee', 1.5);
      plate([at(-13, 52), at(-6, 55), at(6, 55), at(13, 51), at(10, 40), at(8, 31), at(-8, 31), at(-10, 41)], '#eef2fb');
      plate([at(2, 54), at(13, 51), at(10, 40), at(8, 31), at(2, 31)], '#c3cce0', 0); // the side in shadow
      plate([at(-12, 51), at(-8, 53), at(8, 33), at(4, 32)], who.kit.shirt, 0); // sash of the country
      limbs([at(-1.5, 52), at(-1.5, 33)], [0.5 * u], '#aab4cc');
      const [fx, fy] = at(1, 46);
      Countries.drawFlag(ctx, who.country, Math.round(fx), Math.round(fy), Math.max(8, Math.round(7 * u)), Math.max(5, Math.round(4.7 * u)));
      // Mask: a white shell around a dark mesh, and the bib under it.
      const [mx, my] = at(-1, 63);
      plate([at(-8, 59), at(6, 59), at(4, 52), at(-1, 49), at(-6, 52)], '#d7deee', 1.5);
      oval(mx, my, 8.6 * u, 10 * u, '#eef2fb', 1.5);
      oval(mx - 0.6 * u, my + 0.6 * u, 6.6 * u, 8.2 * u, '#1b2030');
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(mx - 0.6 * u, my + 0.6 * u, 6.6 * u, 8.2 * u, 0, 0, TAU);
      ctx.clip();
      for (let k = -8; k <= 8; k += 2.2) {
        rect(mx + k * u, my - 10 * u, 1, 20 * u, '#4a5372');
        rect(mx - 9 * u, my + k * u, 18 * u, 1, '#4a5372');
      }
      oval(mx - 3.4 * u, my - 3 * u, 1.4 * u, 3.6 * u, 'rgba(190,210,255,0.45)');
      ctx.restore();
      plate([at(-3.5, 73.4), at(1.5, 73.4), at(2.5, 70), at(-4.5, 70)], who.kit.shirt, 0);
      return at(-11, 49);
    }

    // You, from behind: shoulders, back and the back of the mask.
    function ownFencer(who, x, y, u) {
      const P = (px, py) => [x + px * u, y - py * u];
      plate([P(-22, -8), P(-19, 22), P(-12, 31), P(-5, 34), P(7, 34), P(15, 30), P(19, 20), P(17, -8)], '#eef2fb');
      plate([P(-22, -8), P(-19, 22), P(-12, 31), P(-9, 24), P(-13, -8)], '#c3cce0', 0);
      plate([P(-9, 29), P(10, 29), P(9, 8), P(-8, 8)], '#d7deee', 0);
      plate([P(-9, 29), P(10, 29), P(10, 25), P(-9, 25)], who.kit.shirt, 0);
      if (who.name) text(who.name.slice(0, 8), x + 0.5 * u, y - 22 * u, '#14142a', 1, 'center');
      Countries.drawFlag(ctx, who.country, Math.round(x - 4 * u), Math.round(y - 17 * u), Math.round(10 * u), Math.round(6.6 * u));
      const [mx, my] = P(1, 45);
      limbs([P(1, 36), P(1, 33)], [9 * u], '#c3cce0');
      oval(mx, my, 10 * u, 11 * u, '#2a3146', 1.5);
      oval(mx + u, my - u, 8 * u, 9 * u, '#3b4460');
      limbs([P(1, 55), P(1, 37)], [3.4 * u], '#eef2fb'); // the strap
      limbs([P(-8.5, 44), P(10.5, 44)], [2.6 * u], who.kit.shirt);
    }

    // The hall: stands, lights, the boards and the piste running away from you.
    function fencingHall(s, base) {
      const { w, h } = stage();
      ['#0e0b1e', '#151030', '#1d1640', '#261c50'].forEach((color, i) => rect(0, (base * i) / 4, w, base / 4 + 1, color));
      for (let row = 0; row < 7; row++) { // the crowd
        const y = base - 62 + row * 7;
        rect(0, y + 4, w, 4, '#221a45');
        for (let i = 0; i < w / 7 + 1; i++) {
          const n = i * 13 + row * 29;
          const x = i * 7 + (row % 2) * 3 + wrap(n, 3) - 2;
          const jump = s.move === 'scored' || s.move === 'struck' ? Math.abs(Math.sin(s.t * 9 + n)) * 2 : 0;
          rect(x, y - jump, 4, 4, ['#6a5a94', '#4f4478', '#8a6a8c', '#5a6a9c'][wrap(n, 4)]);
          rect(x + 1, y - 2 - jump, 2, 2, '#a88a86');
          if (wrap(n * 7 + Math.floor(s.time * 6), 211) === 0) disc(x + 2, y, 2, '#ffffff'); // a camera
        }
      }
      for (const side of [0.18, 0.82]) { // spotlights
        ctx.globalAlpha = 0.08;
        plate([[w * side - 5, 0], [w * side + 5, 0], [w * 0.5 + (side - 0.5) * w * 0.2 + 34, base + 24], [w * 0.5 + (side - 0.5) * w * 0.2 - 34, base + 24]], '#cfe0ff', 0);
        ctx.globalAlpha = 1;
        oval(w * side, 2, 7, 4, '#fff6d0');
      }
      rect(0, base - 13, w, 13, '#10101c');
      rect(0, base - 12, w, 10, '#2b3f8c');
      for (let x = 6; x < w; x += 78) text('FINGER PODIUM', x + 30, base - 10, '#f9d56e', 1, 'center');
      rect(0, base, w, h - base, '#2a2038');
      for (let y = base + 6; y < h; y += 7 + (y - base) * 0.12) rect(0, y, w, 1, '#342848');
      const far = 30, near = w * 0.82, mid = w / 2;
      plate([[mid - far, base + 2], [mid + far, base + 2], [mid + near, h], [mid - near, h]], '#8e97ad');
      plate([[mid - far * 0.6, base + 2], [mid + far * 0.6, base + 2], [mid + near * 0.66, h], [mid - near * 0.66, h]], '#a9b2c8', 0);
      for (const k of [0.07, 0.2, 0.46, 0.86]) { // its lines, closer together far away
        const y = lerp(base + 2, h, k), half = lerp(far, near, k);
        rect(mid - half, y, half * 2, 1 + k * 2, k === 0.2 ? '#f4f4f4' : '#6a738c');
      }
    }

    function spark([x, y], k) {
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7 + 0.3, from = 4 + k * 26, to = from + 14 * (1 - k) + (i % 3) * 4;
        line(x + Math.cos(a) * from, y + Math.sin(a) * from, x + Math.cos(a) * to, y + Math.sin(a) * to, 3, i % 2 ? '#fff' : '#f9d56e');
      }
      if (k < 0.5) disc(x, y, Math.round(10 * (1 - k)), '#fff');
    }

    const swing = []; // where the tip of your sword has just been
    // The rival's sword as last drawn, and where it set off from for the next move.
    let foeSword = null, foeFrom = null, foeClock = 0;
    // The spots of his body as last drawn: where a thrust can go.
    let foeSpots = {};
    const SPOT_AT = { mask: [-1, 63], shoulder: [11, 49], chest: [0, 44], belly: [0, 33], leg: [-14, 18] };
    // The spot nearest to a point of the screen, if it is on him.
    function spotOf(px, py) {
      let best = null, reach = stage().portrait ? 26 : 20;
      for (const [name, [x, y]] of Object.entries(foeSpots)) {
        const d = Math.hypot(px - x, py - y);
        if (d < reach) { best = name; reach = d; }
      }
      return best;
    }

    function fencing(m, look, finger) {
      const s = m.state, spec = m.spec, { w, h, ground, portrait, bottom } = stage();
      const base = ground - (portrait ? 34 : 24);
      const f = drawBox(), at = ([x, y]) => [f.x + x * f.size, f.y + y * f.size];
      const mix = (a, c, k) => [lerp(a[0], c[0], k), lerp(a[1], c[1], k)];
      const ease = (k) => k * k * (3 - 2 * k);
      // The thrust in slow motion: how far through, and how it ends.
      const thrust = s.move === 'thrust' ? clamp(s.t / spec.THRUST) : null;
      const after = s.move === 'scored' || s.move === 'dodged';
      const evading = s.result === 'dodge' ? (thrust !== null ? ease(clamp((thrust - 0.35) / 0.55)) : s.move === 'dodged' ? 1 - ease(clamp(s.t / 0.6)) : 0) : 0;
      const u = portrait ? 2 : 1.45;
      const homeX = w * (portrait ? 0.62 : 0.57), homeY = ground + (portrait ? 10 : 4) - 5;
      const spotHome = (name) => [homeX + SPOT_AT[name][0] * u, homeY - SPOT_AT[name][1] * u];
      // The camera closes in on the spot while the thrust lasts.
      const close = thrust !== null ? ease(clamp(thrust / 0.35)) : after && s.target ? 1 - ease(clamp((s.t - 0.3) / 0.4)) : 0;
      ctx.save();
      if (close > 0 && s.target) {
        const [cx, cy] = spotHome(s.target), zoom = 1 + (portrait ? 0.4 : 0.15) * close;
        ctx.translate(cx, cy);
        ctx.scale(zoom, zoom);
        ctx.translate(-cx, -cy);
      }
      fencingHall(s, base);

      // ---- the rival: his sword never rests until it is your turn to stop it
      const foe = lookOf(m.athletes[1], 1);
      const hurt = s.move === 'open' || s.move === 'scored' || s.move === 'thrust' || s.move === 'dodged';
      const gone = s.move === 'struck' ? clamp(s.t * 5) : 0;
      const ready = s.move === 'guard' ? clamp(s.t / s.wait) : 0;
      const lunge = s.move === 'struck' ? gone : s.move === 'attack' ? 0.55 : ready * 0.4;
      const reel = s.move === 'open' ? Math.sin(s.t * 22) * 4 * clamp(1 - s.t) : s.move === 'scored' ? 8 * clamp(s.t * 4) : 0;
      const bounce = s.move === 'guard' ? Math.sin(s.time * 7) * 2.5 : 0;
      // Getting out of the way: ducking under, hopping over or stepping aside.
      const away = { mask: [10, 17], shoulder: [-22, 6], chest: [24, 4], belly: [24, -2], leg: [6, -22] }[s.target] || [0, 0];
      const jolt = s.move === 'scored' ? Math.sin(clamp(s.t * 4) * Math.PI / 2) * 6 : 0;
      const fx = homeX + reel + bounce + away[0] * u * evading + jolt;
      const fy = ground + (portrait ? 10 : 4) + lunge * 6 - (hurt ? 5 : 0) + away[1] * u * evading;
      ctx.globalAlpha = 0.35;
      oval(fx, fy, 30 * u, 4 * u, '#000');
      ctx.globalAlpha = 1;
      const shoulder = rivalFencer(foe, fx, fy, u, hurt ? 0 : lunge);
      foeSpots = Object.fromEntries(Object.entries(SPOT_AT).map(([name, [x, y]]) => [name, [fx + x * u, fy - y * u]]));
      const long = f.size * 0.42;
      const engarde = [[shoulder[0] - u * 9, shoulder[1] + u * 12], [shoulder[0] - u * 9 + long * 0.35, shoulder[1] + u * 12 - long * 0.94]];
      // Where a line puts his sword: the grip at the end nearer to his shoulder.
      const across = (target) => {
        let [a, c] = [at(target.a), at(target.b)];
        const from = (p) => Math.hypot(p[0] - shoulder[0], p[1] - shoulder[1]);
        if (from(c) < from(a)) [a, c] = [c, a];
        return [a, c];
      };
      let held = engarde, wide = portrait ? 6 : 5;
      if (s.move === 'guard' && m.phase === 'play') {
        if (!foeFrom || s.t < foeClock) foeFrom = foeSword || engarde;
        const goal = across(s.upcoming);
        const k = ready * ready * (3 - 2 * ready), loose = Math.sin(Math.PI * Math.min(1, ready * 1.05)) * f.size;
        held = [0, 1].map((end) => {
          const p = mix(foeFrom[end], goal[end], k);
          const turn = s.time * (end ? 7.5 : 5) + end * 1.7;
          return [p[0] + Math.cos(turn) * loose * (end ? 0.2 : 0.07), p[1] + Math.sin(turn * 1.3) * loose * (end ? 0.15 : 0.07)];
        });
        foeClock = s.t;
      } else {
        foeFrom = null;
        if (s.move === 'attack') held = across(s.line); // frozen: stop it now
        else if (s.move === 'struck') {
          const [a, c] = across(s.line);
          held = [mix(a, [a[0] + 16, a[1] + 56], gone), mix(c, [c[0] + 26, c[1] + 84], gone)];
          wide += gone * 5;
        } else if (hurt && s.cover) { // knocked back, it only covers one spot
          const k = s.move === 'open' ? clamp(s.t * 6) : 1;
          const [sx, sy] = foeSpots[s.cover];
          const hand = [sx - u * 15, sy + u * 9], point = [sx + u * 13, sy - u * 15];
          held = [mix(engarde[0], hand, k), mix(engarde[1], point, k)];
        }
      }
      foeSword = held;
      const [hand, tip] = held;
      const coming = s.move === 'attack' ? clamp(s.t / spec.tell(s)) : 0;
      if (s.move === 'attack') { // a glow around the blade that has stopped
        ctx.globalAlpha = 0.35 + 0.2 * (Math.floor(s.t * 10) % 2);
        limbs([hand, tip], [wide * 3.4], coming > 0.65 ? '#ff4d5e' : '#ffd23c');
        ctx.globalAlpha = 1;
      } else if (s.move === 'guard') { // the path of the point
        ctx.globalAlpha = 0.25;
        limbs([tip, mix(tip, hand, 0.35)], [wide * 1.6], '#cfefff');
        ctx.globalAlpha = 1;
      }
      swordArm(shoulder, hand, 3.4 * u);
      sword(hand, tip, wide, coming > 0.65 ? '#ffb4bc' : '#d8dfee');
      if (s.move === 'open') { // the places to go for
        const beat = Math.floor(s.t * 8) % 2;
        for (const [px, py] of Object.values(foeSpots)) {
          for (let a = 0; a < TAU; a += TAU / 16) rect(px + Math.cos(a) * (8 + beat) - 1, py + Math.sin(a) * (8 + beat) - 1, 3, 3, '#10101c');
          for (let a = 0; a < TAU; a += TAU / 16) rect(px + Math.cos(a) * (8 + beat) - 1, py + Math.sin(a) * (8 + beat) - 1, 2, 2, '#3fff7f');
          rect(px - 1, py - 1, 3, 3, '#ffffff');
        }
      }

      // ---- you, from behind the shoulder, the sword following your finger
      const mine = portrait ? 2.1 : 1.5;
      // He leans into his own thrust.
      const driving = thrust !== null ? ease(thrust) : after && s.target ? 1 - ease(clamp(s.t / 0.5)) : 0;
      const x = w * (portrait ? 0.2 : 0.25) + driving * 16, y = h - bottom - (portrait ? 4 : 0) - driving * 6;
      ownFencer(look, x, y, mine);
      const root = [x + 15 * mine, y - 27 * mine];
      const rest = [root[0] + (portrait ? 22 : 24), root[1] - 4];
      const blade = portrait ? 92 : 66;
      // The hand goes some of the way; the blade points at the target.
      const reachFor = (target) => {
        const grip = mix(rest, target, 0.28);
        const dx = target[0] - grip[0], dy = target[1] - grip[1], d = Math.hypot(dx, dy) || 1;
        return [grip, [grip[0] + (dx / d) * blade, grip[1] + (dy / d) * blade]];
      };
      const guard = [rest[0] - 14, rest[1] - 90];
      let target = guard;
      if (s.slash) {
        const through = clamp(s.slash.t / 0.12);
        target = mix(at(s.slash.a), at(s.slash.b), 1 - (1 - through) ** 2);
        // The sweep of the cut.
        ctx.globalAlpha = 0.5 * clamp(1 - s.slash.t / 0.3);
        for (let k = 0; k < through; k += 0.2) {
          const one = reachFor(mix(at(s.slash.a), at(s.slash.b), k))[1];
          const two = reachFor(mix(at(s.slash.a), at(s.slash.b), Math.min(through, k + 0.2)))[1];
          poly([root, one, two], k > through - 0.45 ? '#cfefff' : '#74acdf');
        }
        ctx.globalAlpha = 1;
        path([s.slash.a, mix(s.slash.a, s.slash.b, through)], 3, '#cfefff');
      } else if (finger) target = [finger.x, finger.y];
      let [grip, point] = reachFor(target);
      if (driving > 0 && s.target) { // the point travels all the way to the spot
        const aim = spotHome(s.target);
        const from = reachFor(guard);
        const dx = aim[0] - root[0], dy = aim[1] - root[1], d = Math.hypot(dx, dy) || 1;
        // Past him if he got away, short of him if his sword is there.
        const far = s.result === 'dodge' ? 26 : s.result === 'parry' ? -8 : 1;
        const end = [aim[0] + (dx / d) * far, aim[1] + (dy / d) * far];
        point = mix(from[1], end, driving);
        grip = mix(from[0], [end[0] - (dx / d) * blade * 1.15, end[1] - (dy / d) * blade * 1.15], driving);
      }
      if (finger && !s.slash && thrust === null) swing.push({ tip: point, at: s.time });
      while (swing.length && (s.time - swing[0].at > 0.18 || swing[0].at > s.time)) swing.shift();
      ctx.globalAlpha = 0.3;
      for (let i = 1; i < swing.length; i++) poly([grip, swing[i - 1].tip, swing[i].tip], '#cfefff');
      ctx.globalAlpha = 1;
      swordArm(root, grip, 5 * mine);
      if (thrust !== null) { // ghosts of the blade behind it
        const from = reachFor(guard);
        for (const [back, alpha] of [[0.16, 0.18], [0.08, 0.3]]) {
          ctx.globalAlpha = alpha;
          limbs([mix(grip, from[0], back * 2), mix(point, from[1], back * 2)], [4], '#cfefff');
        }
        ctx.globalAlpha = 1;
      }
      sword(grip, point, portrait ? 7 : 6, '#9fe4ff');
      if (thrust !== null && s.result === 'parry' && thrust > 0.82) spark(spotHome(s.target), (thrust - 0.82) / 0.4);
      if (s.move === 'scored' && s.t < 0.45) spark(foeSpots[s.target], s.t / 0.45);
      if (s.move === 'dodged' && s.result === 'parry' && s.t < 0.3) spark(spotHome(s.target), 0.45 + s.t);
      ctx.restore(); // the camera is back for the signs
      if (close > 0) { // cinema bars
        const tall = Math.round((portrait ? 34 : 12) * close);
        rect(0, portrait ? stage().hud + 20 : 0, w, tall, '#05040c');
        rect(0, h - tall, w, tall, '#05040c');
        if (thrust !== null) text('SLOW MOTION', w / 2, h - tall + Math.round(tall / 2) - 3, '#cfefff', 1, 'center');
      }

      // What to do now goes over everything, your own fencer included.
      // On wide screens they go to the side: his head is at the top of the middle.
      const signs = stage().hud + (portrait ? 58 : 40), middle = portrait ? w / 2 : w * 0.24;
      const bar = portrait ? f.size : 104;
      if (s.move === 'attack') {
        // Across his sword is where yours has to go.
        const [ax, ay] = at(s.line.a), [bx, by] = at(s.line.b);
        const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
        const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = -dy / length, ny = dx / length;
        if (!s.tried) {
          for (const side of [-1, 1]) {
            for (let k = 14; k <= 32; k += 6) rect(mx + nx * k * side - 2, my + ny * k * side - 2, 4, 4, '#ffffff');
            const ex = mx + nx * 39 * side, ey = my + ny * 39 * side;
            plate([[ex + nx * 6 * side, ey + ny * 6 * side], [ex - ny * 6, ey + nx * 6], [ex + ny * 6, ey - nx * 6]], '#ffffff', 1.5);
          }
        }
        rect(f.x - 1, f.y + f.size + 2, f.size + 2, 6, '#10101c');
        rect(f.x, f.y + f.size + 3, f.size * (1 - coming), 4, coming > 0.65 ? '#e8505b' : '#f9d56e');
      } else if (s.move === 'open') {
        const left = 1 - s.t / spec.opening(s);
        rect(middle - bar / 2 - 1, signs - 9, bar + 2, 6, '#10101c');
        rect(middle - bar / 2, signs - 8, bar * clamp(left), 4, '#3fff7f');
      }

      if (s.move === 'open' && s.t < 0.3) spark(mix(at(s.line.a), at(s.line.b), 0.5), s.t / 0.3);
      if (s.move === 'struck') {
        ctx.globalAlpha = 0.3 * clamp(1 - s.t);
        rect(0, 0, w, h, '#d9283c');
        ctx.globalAlpha = 1;
      }
      duelScore(m, s);
      if (m.phase !== 'play') return;
      const words = s.move === 'attack' && !s.tried ? 'BLOCK!' : s.move === 'open' ? say('TAP A SPOT!', 'CLICK A SPOT!') : null;
      if (!words) return;
      const said = I18n.t(words);
      const where = s.move === 'open' ? signs : f.y + f.size + 14; // over his head, clear of the spots
      const wx = s.move === 'open' ? middle : w / 2;
      shade(Math.round(wx - said.length * 4 - 4), where - 3, said.length * 8 + 8, 17);
      text(words, wx, where, s.move === 'open' ? '#3fff7f' : '#f9d56e', 2, 'center');
    }

    const scenes = {
      sprint100, swimming, rowing, cycling, climbing, canoe, sailing, javelin, highJump, poleVault, diving,
      surfing, beam, trap, tableTennis, penalty, fencing,
      golf: (m, look) => golfArt(m, look, stage(), say),
      basketball: (m, look) => hoopsArt(m, look, stage(), say),
      skate: (m, look) => skateArt(m, look, stage(), say),
    };
    const helpers = { line, disc, poly, shade, indoors, outdoors };
    const hoopsArt = HoopsArt.create({ view, avatar, helpers });
    const skateArt = SkateArt.create({ view, avatar, helpers });
    const golfArt = GolfArt.create({ view, avatar, helpers: { line, disc, poly, shade } });

    return {
      draw(m, touch = true, finger = null) {
        touching = touch;
        scenes[m.spec.id](m, lookOf(m.player, 0), finger);
        const flash = m.state.flash;
        if (flash && m.phase === 'play' && m.spec.id !== 'basketball') { // it places its own
          const { w, horizon, portrait } = stage();
          // The high jump keeps the bar in sight: its words go on the track. Where the
          // middle of the screen is busy, they go right under the score.
          const { hud } = stage();
          const y = m.spec.id === 'highJump' ? (portrait ? horizon + 90 : 156)
            // On wide screens the golfer fills the bottom of the green: words go on top.
            : m.spec.id === 'golf' ? (portrait ? view.layout.h - 62 : m.state.roll || m.state.phase === 'putt' ? 8 : 140)
              : m.spec.id === 'skate' ? (portrait ? hud + 44 : 44)
              : ['beam', 'fencing'].includes(m.spec.id) ? hud + (portrait ? 34 : 26)
              : portrait ? horizon + 12 : 66;
          text(flash.text, w / 2, y, flash.good ? '#5be37d' : '#e8505b', 2, 'center');
        }
      },
      range,
      stage,
      goal,
      spotAt,
      holdAt,
      spotOf,
      drawBox,
    };
  }

  root.Scenes = { create };
})(this);
