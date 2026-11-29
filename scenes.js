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
    // A marker that moves along a bar from -1 to 1, with a target.
    function needle(label, value, x, y, w, target = null) {
      shade(x - 3, y - 9, w + 6, 20);
      text(label, x + w / 2, y - 7, '#fff', 1, 'center');
      rect(x, y + 2, w, 3, '#333');
      rect(x + w / 2, y, 1, 7, '#9ab');
      if (target !== null) rect(x + ((clamp(target, -1, 1) + 1) / 2) * w - 4, y, 9, 7, '#1f6f3a');
      rect(x + ((clamp(value, -1, 1) + 1) / 2) * w - 1, y - 1, 3, 9, '#f9d56e');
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
    // Two big buttons for the thumbs; the one to tap next is lit.
    function pads(last, label) {
      const { w, h, bottom, portrait } = stage();
      const wide = portrait ? w / 2 - 10 : 54, tall = portrait ? 70 : 48;
      const y = h - bottom - tall - (portrait ? 8 : 6);
      [['LEFT', 'A', 6], ['RIGHT', 'L', w - wide - 6]].forEach(([name, key, x], i) => {
        const next = last !== (i ? 'right' : 'left');
        rect(x, y + 3, wide, tall, '#10101c');
        rect(x, y, wide, tall, next ? '#f9d56e' : '#8a8aa8');
        text(say(name, key), x + wide / 2, y + tall / 2 - (label ? 9 : 5), '#10101c', 2, 'center');
        if (label) text(label, x + wide / 2, y + tall / 2 + 5, '#10101c', 1, 'center');
      });
      return y;
    }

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
      const y = pads(s.last);
      gauge('SPEED', s.speed / 12.5, portrait ? (w - 150) / 2 : (w - 110) / 2,
        portrait ? y - 14 : h - bottom - 12, portrait ? 150 : 110);
    }

    // A swimmer seen from behind. `arm(side)` says where that arm is: 0 reaching ahead,
    // 1 at the hip, and whether it is coming back over the water.
    function swimmer(who, x, z, arm, breathing) {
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
      const hx = o.x + breathing * 5 * k;
      rect(hx - 6 * k, o.y - 20 * k, 12 * k, 11 * k, who.kit.shirt);
      if (breathing) rect(hx + (breathing > 0 ? 1 : -6) * k, o.y - 17 * k, 5 * k, 7 * k, who.skin); // the face
    }

    // The two arm buttons, with the ring that fills while one is held.
    function armButtons(s, spec) {
      const { w, h, bottom, portrait } = stage();
      const r = portrait ? 32 : 21;
      const y = h - bottom - r - (portrait ? 16 : 9);
      ['left', 'right'].forEach((side, i) => {
        const x = portrait ? (i ? w - 50 : 50) : i ? w - r - 12 : r + 12;
        const held = s.hold && s.hold.side === side;
        const next = !s.hold && s.last !== side;
        disc(x, y, r + 3, '#10101c');
        disc(x, y, r, held || next ? '#f9d56e' : '#8a8aa8');
        text(held ? 'HOLD' : say(side.toUpperCase(), i ? 'L' : 'A'), x, y - 5, '#10101c', portrait ? 2 : 1, 'center');
        if (!held) return;
        const fill = spec.fill(s), full = fill >= spec.FULL[0] && fill <= spec.FULL[1];
        const color = full ? '#5be37d' : fill > 1 ? '#e8505b' : '#fff';
        for (let a = 0; a < 1; a += 0.0125) {
          const turn = a * TAU - Math.PI / 2;
          const done = a <= fill;
          const goal = a >= spec.FULL[0]; // where to let go
          const size = done ? 6 : goal ? 5 : 2;
          rect(x + Math.cos(turn) * (r + 8) - size / 2, y + Math.sin(turn) * (r + 8) - size / 2, size, size,
            done ? color : goal ? '#1f6f3a' : '#cfeaff');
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
      // The walls: the turn at 50 m and the finish.
      for (const wall of [50, 100]) {
        const z = (wall - s.s) * 0.9 + 0.8;
        if ((wall === 50 && s.turned) || z > 45) continue;
        poly([[-9, 0, z], [9, 0, z], [9, 0.7, z], [-9, 0.7, z]], '#c9c9d6');
        poly([[-9, 0.55, z], [9, 0.55, z], [9, 0.7, z], [-9, 0.7, z]], '#f4f4f4');
      }
      field(m, 100, 2.2, (i, x, z) => {
        if (i) {
          const phase = ahead(m, i, 100) * 0.55 + i * 0.3;
          swimmer(lookOf(m.athletes[i], i), x, z, (side) => {
            const t = wrap(phase + (side > 0 ? 0.5 : 0), 1) * 2;
            return t < 1 ? { pull: t, over: false } : { pull: 2 - t < 0 ? 0 : t - 1, over: true };
          }, 0);
          return;
        }
        // Your arms follow the buttons: the held one pulls, the other comes back.
        const k = clamp(spec.fill(s));
        swimmer(look, x, z, (side) => {
          const name = side < 0 ? 'left' : 'right';
          if (s.hold) return s.hold.side === name ? { pull: k, over: false } : { pull: k, over: true };
          return s.last === name ? { pull: 1, over: false } : { pull: 0, over: false };
        }, s.breathing);
      });
      course(m, 100);
      const top = armButtons(s, spec);
      const width = portrait ? 150 : 110, gx = Math.round((w - width) / 2);
      if (m.phase === 'play') gauge(say('AIR - TILT TO BREATHE', 'AIR - ARROWS: BREATHE'), s.air, gx,
        portrait ? hud + 48 : hud + 14, width, null, s.air < 0.3 ? '#e8505b' : '#74acdf');
      if (!s.turned && s.s > 44) banner(say('SWIPE UP: TURN!', 'SPACE: TURN!'), '#f9d56e', 2, portrait ? 0 : 20);
      else if (s.air < 0.2) banner('BREATHE!', '#e8505b', 2, portrait ? 0 : 20);
      return top;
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

    // Where the two thumbs row, as [left, right] boxes.
    function oarPads() {
      const { w, h, bottom, portrait } = stage();
      const wide = portrait ? 84 : 48, tall = portrait ? 96 : 54;
      const y = h - bottom - tall - (portrait ? 24 : 6);
      return portrait ? [[w / 4 - wide / 2, y, wide, tall], [(w * 3) / 4 - wide / 2, y, wide, tall]]
        : [[6, y, wide, tall], [w - wide - 6, y, wide, tall]];
    }

    // Which way the wind blows, large: one to three arrow heads, blinking when it turns.
    function windSign(s, below = 0) {
      const { w, hud, portrait } = stage();
      const dir = Math.sign(s.windTo), count = 1 + Math.min(2, Math.floor((Math.abs(s.windTo) - 0.5) * 6));
      const color = s.since < 1.4 && Math.floor(s.since * 7) % 2 === 0 ? '#fff' : '#f9d56e';
      const tall = portrait ? 30 : 18, deep = tall * 0.45, gap = deep + (portrait ? 9 : 6);
      const thick = portrait ? 6 : 4, size = portrait ? 3 : 2;
      const arrows = (count - 1) * gap + deep, word = 15 * size; // "WIND" is 4 letters
      // Upright the word sits over the arrows; lying, on the side the wind comes from.
      const cy = (portrait ? hud + 74 : 33) + below;
      const middle = portrait ? w / 2 : w / 2 + (dir * (word + 8)) / 2;
      if (portrait) text('WIND', w / 2, cy - tall / 2 - 21, color, size, 'center');
      else text('WIND', w / 2 - (dir * (arrows + 8)) / 2, cy - 5, color, size, 'center');
      const drift = dir * (Math.floor(s.time * 10) % 4); // they creep the way it blows
      for (let i = 0; i < count; i++) {
        const x = middle - (dir * arrows) / 2 + dir * i * gap + drift;
        for (const [extra, ink] of [[3, '#10101c'], [0, color]]) {
          line(x, cy - tall / 2, x + dir * deep, cy, thick + extra, ink);
          line(x + dir * deep, cy, x, cy + tall / 2, thick + extra, ink);
        }
      }
    }

    function rowing(m, look) {
      const s = m.state, spec = m.spec, { w, h, bottom, portrait } = stage();
      const { camera, project, poly, disc: dot, backdrop } = space;
      // The camera follows only half way, so the drift in the lane shows.
      Object.assign(camera, { x: s.x * 0.45, h: 3, z: -8.5, focal: portrait ? 210 : 220 });
      backdrop();
      poly([[-80, 0, -7], [80, 0, -7], [80, 0, 120], [-80, 0, 120]], '#2f6fc4');
      for (let z = -6 - wrap(s.s, 4); z < 60; z += 4) poly([[-80, 0, z], [80, 0, z], [80, 0, z + 1.4], [-80, 0, z + 1.4]], '#2a64b4');
      // Ripples running with the wind.
      for (let i = 0; i < 26; i++) {
        const x = wrap(i * 3.7 + s.time * s.wind * 3.5, 14) - 7, z = wrap(i * 5.3 - s.s, 30) - 3;
        const a = project(x, 0.02, z), b = project(x + s.wind * 0.8, 0.02, z);
        if (a && b) line(a.x, a.y, b.x, b.y, 1, '#8fd0f4');
      }
      const edge = spec.LANE + 0.55;
      for (const x of [-5.6, -edge, edge, 5.6]) {
        const near = Math.abs(x) === edge && Math.sign(x) * s.x > spec.LANE - 0.45;
        for (let n = 0, z = -4 - wrap(s.s, 2.5); z < 55; z += 2.5, n++) {
          const p = project(x, 0.05, z);
          const red = (n + Math.floor(s.s / 2.5)) % 3 === 0;
          if (p) dot(p.x, p.y, Math.max(1, (near ? 0.15 : 0.1) * p.s), near ? '#f9d56e' : red ? '#d9283c' : '#f4f4f4');
        }
      }
      const k = s.stroke < 0.35 ? s.stroke / 0.35 : Math.max(0, 1 - (s.stroke - 0.35) / 0.5);
      // Rivals in the lanes at both sides, farthest first.
      [[1, -3.7, '#f9d56e'], [2, 3.7, '#d9283c']]
        .map(([i, x, color]) => ({ i, x, color, gap: ahead(m, i, 200) - s.s }))
        .sort((a, b) => b.gap - a.gap)
        .forEach(({ i, x, color, gap }) => {
          if (gap > -3 && gap < 45) {
            shell(lookOf(m.athletes[i], i), x, gap * 0.9, 0.5 - 0.5 * Math.cos(ahead(m, i, 200) * 1.7), color);
          }
        });
      shell(look, s.x, 0, k, '#f4f4f4', s.heading * 1.8); // the turn drawn larger than it is
      course(m, 200);
      if (m.phase === 'play') windSign(s);
      const pads = oarPads(), width = portrait ? 150 : 110, gx = Math.round((w - width) / 2);
      const tired = s.energy < spec.TIRED;
      // Upright: above and below the oars. Lying: side by side, under the boat.
      gauge('ENERGY', s.energy, portrait ? gx : 64, portrait ? pads[0][1] - 12 : h - 12, portrait ? width : 92,
        null, tired ? '#e8505b' : '#5be37d');
      gauge('SPEED', s.speed / 7.2, portrait ? gx : 164, portrait ? h - bottom - 12 : h - 12, portrait ? width : 92);
      pads.forEach(([x, y, wide, tall], i) => {
        const hot = s.stroke < 0.25, cx = x + wide / 2, power = i ? s.oars.right : s.oars.left;
        shade(x, y, wide, tall, 0.55);
        // How hard this oar pulled in the last stroke.
        if (s.stroke < 0.7 && power) {
          ctx.globalAlpha = 0.6;
          rect(x + 1, y + tall - 1 - power * (tall - 2), wide - 2, power * (tall - 2), '#2f9e5a');
          ctx.globalAlpha = 1;
          if (portrait) text(`${Math.round(power * 100)}`, cx, y + tall - 11, '#fff', 1, 'center');
        }
        for (const side of [y, y + tall - 1]) rect(x, side, wide, 1, hot ? '#f9d56e' : '#9ab');
        for (const side of [x, x + wide - 1]) rect(side, y, 1, tall, hot ? '#f9d56e' : '#9ab');
        text(say(i ? 'RIGHT OAR' : 'LEFT OAR', i ? 'L' : 'A'), cx, y + 4, '#fff', 1, 'center');
        arrow('down', cx, y + tall / 2 + 2, hot ? '#f9d56e' : '#9ab');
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
      const y = pads(s.last, 'PEDAL');
      const [from, to] = spec.green(s);
      const gy = portrait ? y - 14 : h - bottom - 12;
      const [cx, lx, size] = portrait ? [10, w / 2 + 8, w / 2 - 18] : [w / 2 - 86, w / 2 + 8, 78];
      gauge('CADENCE', 0, cx, gy, size);
      rect(cx + from * size, gy, (to - from) * size, 6, '#3fbf5f');
      rect(cx + clamp(s.cadence) * size - 1, gy - 2, 3, 10, '#fff');
      gauge('LEGS', s.legs, lx, gy, size, null, s.legs < 0.3 ? '#e8505b' : '#74acdf');
      if (s.cadence > to) banner('TOO FAST: LEGS BURNING!', '#e8505b', 1, portrait ? 4 : 0);
    }

    function climbing(m, look) {
      const s = m.state, { w, h, ground, scale, hud, portrait } = stage();
      const ppm = 62 * scale;
      const camera = Math.max(0, s.y - 0.4);
      const at = (metres) => ground - (metres - camera) * ppm;
      outdoors(at(0) - 4);
      rect(0, at(0), w, h, '#3f9e45');
      const wide = Math.min(94, Math.floor((w - 12) / 2));
      // The one to beat: the fastest of the others, on the same route.
      let foe = 1;
      m.athletes.forEach((a, i) => { if (i && a.plan[0] < m.athletes[foe].plan[0]) foe = i; });
      const theirs = RaceRules.along(15, m.athletes[foe].plan[0], s.time);
      const lanes = [
        { x: w / 2 - wide / 2 - 3, who: look, y: s.y, next: s.next, slip: s.slip },
        { x: w / 2 + wide / 2 + 3, who: lookOf(m.athletes[foe], foe), y: theirs, next: Math.floor((theirs / 15) * 30), slip: 0 },
      ];
      for (const lane of lanes) {
        const x0 = lane.x - wide / 2;
        rect(x0, Math.max(0, at(15.6)), wide, at(0) - Math.max(0, at(15.6)), '#b8683c');
        for (let i = 0; i < 60; i++) rect(x0 + wrap(i * 41, wide - 4), at(wrap(i * 1.7, 15.4)), 3, 2, '#9a5230');
        rect(x0, at(15), wide, 4, '#f9d56e');
        // One hold per move, at the height the hands reach.
        s.holds.forEach((need, i) => {
          const y = at((i / 30) * 15 + 1.75);
          if (y < -10 || y > h + 10) return;
          const next = i === lane.next;
          for (const side of need === 'both' ? [-1, 1] : [need === 'left' ? -1 : 1]) {
            const x = lane.x + side * 25 * scale;
            if (next) disc(x, y, 9, Math.floor(s.time * 8) % 2 ? '#ffffff' : '#f9d56e');
            disc(x, y, next ? 6 : 4, i < lane.next ? '#7a5a34' : need === 'both' ? '#e8505b' : '#5be37d');
          }
        });
        person(lane.who, kinds.climb(lane.next + (lane.slip > 0 ? 0.3 : 0)), lane.x, at(lane.y), scale * 0.9, 0);
      }
      const top = hud + (portrait ? 34 : 4);
      ['YOU', 'RIVAL'].forEach((label, i) => {
        shade(lanes[i].x - 15, top - 3, 30, 11);
        text(label, lanes[i].x, top, i ? '#fff' : '#f9d56e', 1, 'center');
      });
      // Out of sight, say how far apart.
      const feet = at(theirs);
      if (feet < top + 20 || feet - 60 * scale > h) {
        const above = theirs > s.y;
        text(`${above ? '+' : '-'}${Math.abs(theirs - s.y).toFixed(1)}M`, lanes[1].x, above ? top + 14 : h - 48, '#fff', 2, 'center');
      }
      course(m, 15);
      const need = s.holds[s.next];
      if (need) {
        const [x, y, size] = slot(0);
        shade(x - 3, y - 9, size + 6, 20);
        text(need === 'both' ? say('BOTH SIDES TOGETHER!', 'PRESS SPACE!')
          : say(`TAP ${need.toUpperCase()}`, `PRESS ${need === 'left' ? 'A' : 'L'}`), x + size / 2, y - 2,
          need === 'both' ? '#e8505b' : '#5be37d', 1, 'center');
      }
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
      // The kayak and its paddler.
      poly([[mine - 0.45, 0.15, 0], [mine + 0.45, 0.15, 0], [mine + 0.4, 0.15, 2], [mine, 0.15, 3.2], [mine - 0.4, 0.15, 2]], '#14101c');
      poly([[mine - 0.38, 0.17, 0.08], [mine + 0.38, 0.17, 0.08], [mine + 0.33, 0.17, 1.95], [mine, 0.17, 3], [mine - 0.33, 0.17, 1.95]], '#f9d56e');
      const seat = project(mine, 0.17, 1);
      if (seat) {
        const k = seat.s / 40;
        const pose = kinds.row(0.5);
        pose.props = [];
        ctx.save();
        ctx.beginPath(); // the legs are inside the boat
        ctx.rect(0, 0, w, seat.y + 1);
        ctx.clip();
        person(look, pose, seat.x, seat.y + 18 * k, k, 0);
        ctx.restore();
        const dip = s.paddle > 0 ? (s.last === 'left' ? -1 : 1) : 0;
        const cy = seat.y - 22 * k, ends = [-1, 1].map((side) => [seat.x + side * 36 * k, cy + (dip === side ? 22 : dip ? -20 : 0) * k]);
        line(...ends[0], ...ends[1], Math.max(2, 2 * k), '#e8e8f0');
        for (const [ex, ey] of ends) disc(ex, ey, Math.max(2, Math.round(5 * k)), '#d9283c');
        if (dip) for (let i = 0; i < 4; i++) rect(ends[(dip + 1) / 2][0] - 7 + i * 5, ends[(dip + 1) / 2][1] + 4 + (i % 2) * 3, 3, 2, '#e8f8ff');
      }
      course(m, 150);
      const done = s.gates.filter((g) => g.passed !== null).length;
      if (m.phase === 'play') text(`GATE ${done}/${spec.GATES}  +${s.penalty}S`, w / 2, hud + (portrait ? 44 : 10), s.penalty ? '#ff8890' : '#fff', 1, 'center');
      const pads = oarPads(), width = portrait ? 150 : 110, gx = Math.round((w - width) / 2);
      gauge('SPEED', s.speed / 6, gx, h - bottom - 12, width);
      pads.forEach(([x, y, wide, tall], i) => {
        const side = i ? 'right' : 'left', lit = s.last !== side, cx = x + wide / 2;
        shade(x, y, wide, tall, 0.55);
        const color = lit ? '#f9d56e' : '#9ab';
        for (const edge of [y, y + tall - 1]) rect(x, edge, wide, 1, color);
        for (const edge of [x, x + wide - 1]) rect(edge, y, 1, tall, color);
        text(say(i ? 'RIGHT' : 'LEFT', i ? 'L' : 'A'), cx, y + 4, '#fff', 1, 'center');
        arrow('down', cx, y + tall / 2 + 2, color);
      });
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
      const lean = s.down > 0 ? (s.heel >= 0 ? 1 : -1) * 1.35 : s.heel * 0.55;
      dinghy(look, s.x, 0, lean, '#74acdf', true);
      for (let i = 0; i < 8; i++) {
        const p = project(s.x + ((i % 4) - 1.5) * 0.25, 0, -0.6 - (i % 3) * 0.4);
        if (p) rect(p.x, p.y, 4, 2, '#e8f8ff');
      }
      course(m, spec.distance);
      if (m.phase === 'play') windSign(s, portrait ? -3 : 0);
      // Power arrows and how far the boat leans.
      const base = h - bottom - (portrait ? 40 : 28);
      const mid = portrait ? w / 2 : 50, low = portrait ? 0 : 20; // in a corner on wide screens
      text('POWER', mid, base - 20 + low, '#fff', 1, 'center');
      for (let i = 0; i < spec.ARROWS; i++) {
        const x = mid + (i - 2) * 17, color = i < s.power ? '#f9d56e' : '#2b2b4a';
        poly([[x, base + low - 12], [x + 7, base + low - 4], [x - 7, base + low - 4]], color);
        rect(x - 3, base + low - 4, 6, 8, color);
      }
      const width = portrait ? 150 : 110, gx = Math.round((w - width) / 2), gy = h - bottom - 12;
      needle('LEAN', s.heel, gx, gy, width);
      for (const side of [0, width - 12]) rect(gx + side, gy + 2, 12, 3, '#d9283c');
      rect(gx + ((clamp(s.heel, -1, 1) + 1) / 2) * width - 1, gy - 1, 3, 9, '#f9d56e');
      if (Math.abs(s.heel) > 0.82 && s.down <= 0) banner(say('TILT BACK!', 'LEAN BACK!'), '#e8505b', 2, portrait ? 0 : 22);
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

    // The take-off or release angle, up to `max` degrees, with the best one in green.
    function angleDial(angle, best, max, show) {
      const { portrait, w, h, bottom } = stage();
      const r = portrait ? 44 : 40;
      const x = w - r - (portrait ? 18 : 14), y = h - bottom - (portrait ? 40 : 10);
      shade(x - 8, y - r - 16, r + 22, r + 22);
      text(`${Math.round(angle)} DEG`, x + r / 2, y - r - 12, '#f9d56e', 1, 'center');
      for (let a = 0; a <= max; a += 3) {
        const good = show && Math.abs(a - best) <= 7;
        const rad = (a * Math.PI) / 180;
        rect(x + Math.cos(rad) * r - 1, y - Math.sin(rad) * r - 1, good ? 4 : 2, good ? 4 : 2, good ? '#5be37d' : '#9ab');
      }
      const rad = (angle * Math.PI) / 180;
      line(x, y, x + Math.cos(rad) * (r - 5), y - Math.sin(rad) * (r - 5), 2, '#fff');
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
      const move = s.speed < 0.4 ? kinds.javelin(0, 0, 0, 8) : kinds.javelin(s.cycle, s.phase === 'armed' ? 1 : 0, 0, 8);
      move.props = []; // seen from behind it is drawn here, to show the angle
      const p = stand(look, move, 0, 0);
      const rad = ((s.phase === 'armed' ? s.angle : 8) * Math.PI) / 180;
      const hx = p.x + 14 * p.k, hy = p.y - 56 * p.k, reach = 38 * p.k;
      const dx = Math.cos(rad) * reach * 0.8, dy = Math.sin(rad) * reach * 1.25 + 3;
      line(hx - dx, hy + dy, hx + dx, hy - dy, 2, '#e8e8f0');
      rect(hx + dx - 2, hy - dy - 2, 4, 4, '#d9283c');
      angleDial(s.phase === 'armed' ? s.angle : 10, spec.BEST_THROW, 60, m.level.name !== 'hard');
      if (!s.done) {
        const str = `LINE IN ${Math.max(0, left).toFixed(1)} M`, y = stage().hud + (portrait ? 18 : -14);
        shade(stage().w / 2 - str.length * 2 - 5, y - 4, str.length * 4 + 10, 13);
        text(str, stage().w / 2, y, left < 4 ? '#ff8890' : '#fff', 1, 'center');
      }
      if (s.phase === 'armed') banner(say('RELEASE TO THROW!', 'RELEASE SPACE!'), '#f9d56e');
      else if (s.s > spec.LINE - spec.ARM_ZONE) banner(say('HOLD A FINGER!', 'HOLD SPACE!'), '#f9d56e');
    }

    function crossbar(x, y, knocked) {
      rect(x - 1, y, 3, 2000, '#ddd');
      if (knocked) line(x - 20, y + 18, x + 18, y + 30, 2, '#e8505b');
      else rect(x - 14, y - 2, 28, 3, '#f9d56e');
    }

    function highJump(m, look) {
      const s = m.state, spec = m.spec, { w, portrait } = stage();
      behind();
      const flight = s.phase === 'air' ? clamp(s.time / 1.5, 0, 1.15) : 0;
      const bar = spec.JUMP_AT + 0.6 - s.s;
      strip(-12, 12, '#cf5a3c', -4, bar + 0.4);
      for (let d = Math.ceil((s.s - 4) / 3) * 3; d < spec.JUMP_AT; d += 3) across(d - s.s, '#d97a60', 12, 0.1);
      across(spec.JUMP_AT - spec.JUMP_ZONE - s.s, '#f9d56e', 3, 0.2);
      across(spec.JUMP_AT - 0.6 - s.s, '#5be37d', 0.8, 0.3);
      const mat = () => {
        const z0 = bar + 0.5, z1 = bar + 4;
        space.poly([[-3.2, 0.5, z0], [3.2, 0.5, z0], [3.2, 0.5, z1], [-3.2, 0.5, z1]], '#4a7ad8');
        space.poly([[-3.2, 0, z0], [3.2, 0, z0], [3.2, 0.5, z0], [-3.2, 0.5, z0]], '#2b52a8');
      };
      const uprights = () => {
        const down = s.judged && s.clear < s.bar;
        const fall = down ? clamp((flight - 0.5) * 2.5) * (s.bar - 0.55) : 0;
        for (const x of [-2.2, 2.2]) {
          space.poly([[x - 0.07, 0, bar], [x + 0.07, 0, bar], [x + 0.07, 2.55, bar], [x - 0.07, 2.55, bar]], '#e8e8f0');
        }
        for (let i = 0; i < 10; i++) {
          const x = -2.2 + i * 0.44, y = s.bar - fall - (down ? fall * 0.06 * i : 0);
          space.poly([[x, y, bar], [x + 0.44, y, bar], [x + 0.44, y + 0.08, bar], [x, y + 0.08, bar]], i % 2 ? '#fff' : '#d9283c');
        }
      };
      mat();
      if (s.phase === 'air') {
        // Up over the bar and down onto the mat, turning the back to it.
        const z = flight < 0.5 ? flight * 2 * bar : bar + (flight - 0.5) * 3;
        const peak = s.jump.peak + 0.12;
        const middle = flight < 0.5 ? lerp(0.9, peak, Math.sin(Math.PI * flight))
          : Math.max(0.8, lerp(0.9, peak, Math.sin(Math.PI * Math.min(1, flight))));
        const jumper = () => stand(look, kinds.flop(clamp(flight * 2), Math.min(1, flight * 2) * 1.5), 0, z, middle - 0.9, false);
        if (z > bar) { jumper(); uprights(); } else { uprights(); jumper(); }
      } else {
        uprights();
        stand(look, s.speed < 0.4 ? kinds.run(0, 0) : kinds.run(s.cycle), 0, 0);
      }
      text(`BAR ${s.bar.toFixed(2)}`, w / 2, stage().hud + (portrait ? 14 : -16), '#f9d56e', 2, 'center');
      if (s.phase === 'run' || s.phase === 'armed') {
        angleDial(s.phase === 'armed' ? s.angle : 10, spec.BEST_JUMP, 90, m.level.name !== 'hard');
        if (s.phase === 'armed') banner(say('RELEASE TO JUMP!', 'RELEASE SPACE!'), '#f9d56e');
        else if (s.s > spec.JUMP_AT - spec.JUMP_ZONE) banner(say('HOLD A FINGER!', 'HOLD SPACE!'), '#f9d56e');
      }
    }

    function poleVault(m, look) {
      const s = m.state, spec = m.spec, { ground, scale, w, ppm } = stage();
      const flight = s.phase === 'air' ? clamp(s.time / 1.7, 0, 1.15) : 0;
      const metres = s.phase === 'air' ? spec.BOX + flight * 2.4 : s.s;
      const peak = s.phase === 'air' ? (s.clear || s.jump.peak + 0.22 * s.push) + 0.15 : 0;
      const body = s.phase === 'air' ? lerp(0.85, peak, Math.sin(Math.PI * clamp(flight))) : 0.85;
      // The camera follows the vaulter up.
      const lift = s.phase === 'air' ? Math.max(0, body * ppm - (ground - 80)) : 0;
      ctx.save();
      const camera = Math.min(metres, spec.BOX - 0.4);
      outdoors(ground - 34, camera * ppm * 0.35);
      ctx.translate(0, Math.round(lift));
      const at = (d) => w * 0.34 + (d - camera) * ppm;
      rect(0, ground - 34, w, 600, '#cf5a3c');
      rect(0, ground - 3, w, 1, '#f3e9dc');
      const box = at(spec.BOX), bar = box + 26, high = ground + 6 - s.bar * ppm;
      rect(box + 6, ground - 14, 100 * scale, 22, '#2b62c9');
      rect(box + 6, ground - 14, 100 * scale, 4, '#74acdf');
      crossbar(bar, high, s.judged && s.clear < s.bar);
      const x = at(metres), y = ground + 6 - (body - 0.85) * ppm;
      if (s.phase === 'run') {
        const move = s.speed < 0.4 ? kinds.run(0, 0) : kinds.run(s.cycle);
        line(x - 30 * scale, ground - 18 * scale, x + 44 * scale, ground - 50 * scale, 2, '#f4f4f4');
        person(look, move, x, ground + 6, scale);
        if (s.s > spec.BOX - 5) banner(say('HOLD A FINGER: PLANT!', 'HOLD SPACE: PLANT!'), '#f9d56e');
      } else if (s.phase === 'bend') {
        const hands = [x + 12 * scale, ground - 58 * scale - s.bend * 10];
        const knee = [(box + hands[0]) / 2 + s.bend * 26, (ground + hands[1]) / 2 + s.bend * 6];
        line(box, ground, ...knee, 2.5, '#f4f4f4');
        line(...knee, ...hands, 2.5, '#f4f4f4');
        person(look, kinds.plant(clamp(s.bend)), x, ground + 6 - s.bend * 12, scale);
      } else {
        if (flight < 0.5) line(box, ground, x, y - 20 * scale, 2.5, '#f4f4f4');
        else line(box, ground, box - 20, ground - 150, 2.5, '#f4f4f4');
        person(look, kinds.flop(s.push, Math.min(1, flight * 1.6) * (s.push ? 1.9 : 2.6)), x, Math.min(ground, y), scale);
      }
      ctx.restore();
      text(`BAR ${s.bar.toFixed(2)}`, w / 2, stage().hud, '#f9d56e', 2, 'center');
      if (s.phase === 'bend') {
        gauge(say('LIFT THE FINGER IN THE GREEN', 'RELEASE SPACE IN THE GREEN'), s.bend / 1.25, ...slot(0), [0.58, 0.74]);
      } else if (s.phase === 'air' && !s.push && flight < 0.5) banner(say('TILT OR TAP: CLEAR IT!', 'SPACE: CLEAR IT!'), '#f9d56e');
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
      const height = waiting ? 10 : Math.max(0, 10 + 5 * p - 15 * p * p);
      // Where the diver stays on screen: under the start banner, then higher up.
      const { horizon } = stage();
      const start = portrait ? horizon + 140 : ground - 10, falling = portrait ? horizon + 60 : horizon + 40;
      const anchor = waiting ? start : lerp(start, falling, clamp(s.total / 0.5));
      const camera = Math.max(0, height - (ground - anchor) / ppm);
      const surface = ground + camera * ppm;
      outdoors(surface - 6);
      water(surface, h + 10, s.total * 6);
      const board = surface - 10 * ppm, edge = w * (portrait ? 0.24 : 0.3);
      rect(8, board, 6, surface - board, '#9a9ab0');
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
        const since = (s.angle - s.turns * TAU) / (s.base + 1);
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

    function surfing(m, look) {
      const s = m.state, spec = m.spec, { w, h, portrait, horizon } = stage();
      const ppm = portrait ? 11 : 12, size = portrait ? 0.85 : 0.7;
      const left = w * 0.24, sea = portrait ? h * 0.66 : 134;
      const lift = Math.max(0, s.y - (portrait ? 5 : 3)); // the camera follows a big air up
      const sx = (x) => left + (x - s.x) * ppm;
      const sy = (y) => sea - (y - lift) * ppm;
      const at = (x) => spec.water(s.crests, x);
      rect(0, 0, w, h, '#f6b26b');
      rect(0, horizon - 40, w, 46, '#f9d59e');
      disc(w * 0.78, horizon - 52, portrait ? 18 : 13, '#fff2c0');
      rect(0, horizon + 6, w, h, '#e89a62');
      const points = [[0, h]];
      for (let x = -4; x <= w + 4; x += 4) points.push([x, sy(at(s.x + (x - left) / ppm).y)]);
      points.push([w, h]);
      poly(points, '#1f7fc4');
      for (let x = 0; x <= w; x += 4) {
        const y = sy(at(s.x + (x - left) / ppm).y);
        rect(x, y, 4, 3, '#e8f8ff');
        rect(x, y + 14 + wrap(x * 7 + Math.floor(s.x * ppm) * 3, 40), 3, 1, '#6fc0ee');
      }
      // The foam that chases.
      for (let i = 0; i < 34; i++) {
        const x = wrap(i * 13, 34) - 8 + Math.sin(s.time * 5 + i) * 3;
        disc(x, sy(at(s.x + (x - left) / ppm).y) - (i % 5) * 6 + 4, 3 + (i % 3), i % 4 ? '#fff' : '#cfeaff');
      }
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
        const dx = Math.cos(slope) * 22, dy = Math.sin(slope) * 22, py = sy(at(x).y) - 3;
        line(sx(x) - dx, py + dy, sx(x) + dx, py - dy, 3, off < 0.55 * s.ease ? '#3fff7f' : '#d9283c');
      }
      const x = sx(s.x), y = sy(s.y);
      if (s.down > 0) {
        for (let i = 0; i < 26; i++) disc(x + Math.cos(i * 2.4) * (i % 7) * 4, y - 6 + Math.sin(i * 1.7) * 14, 3, '#fff');
      } else {
        ctx.save();
        ctx.translate(Math.round(x), Math.round(y));
        ctx.rotate(-s.angle);
        rect(-24 * size, -3, 48 * size, 6, '#14101c');
        rect(-22 * size, -2, 44 * size, 4, '#f9d56e');
        person(look, kinds.surf(s.air ? 0.8 : 0.4), 0, -2, size, FRONT);
        ctx.restore();
      }
      const yy = stage().hud, cx = portrait ? w / 2 : w * 0.34; // clear of the instructions
      text(`${Math.round(s.points)} PTS`, cx, yy, '#10101c', 2, 'center');
      text(`DIST ${Math.round(s.x)}M - ${Math.max(0, Math.ceil(spec.WAVE - s.time))}S`, cx, yy + 14, '#10101c', 1, 'center');
      if (s.air && s.time > 4) banner('MATCH THE SLOPE!', '#fff', 1, portrait ? -40 : 14);
    }

    function beam(m, look) {
      const s = m.state, { w, h, ground, scale, horizon } = stage();
      indoors(ground - 20);
      rect(0, ground + 14, w, h, '#2b62c9');
      const deck = ground - 14;
      rect(20, deck, w - 40, 9, '#d9a86a');
      rect(20, deck + 7, w - 40, 2, '#a9743f');
      for (const x of [34, w - 40]) rect(x, deck + 9, 6, 36, '#9a9ab0');
      if (s.down > 0) {
        person(look, kinds.balance(Math.sign(s.lean || 1)), w / 2 + Math.sign(s.lean || 1) * 36, ground + 30, scale * 1.1, FRONT);
      } else {
        const k = s.doing ? Math.sin(Math.PI * clamp(s.doing.t / 0.8)) : 0;
        const move = kinds.balance(s.lean, s.doing && s.doing.dir, k);
        move.roll = s.lean * 0.45;
        person(look, move, w / 2, deck + 1, scale * 1.15, FRONT);
      }
      needle('BALANCE: KEEP IT IN THE MIDDLE', s.lean, ...slot(0), 0);
      if (s.cue) {
        const y = horizon - 4;
        shade(w / 2 - 24, y - 24, 48, 52);
        arrow(s.cue.dir, w / 2, y - 2, '#f9d56e');
        rect(w / 2 - 20, y + 22, 40 * clamp(s.cue.left / 1.8), 3, '#5be37d');
      }
      text(`MOVES ${s.hit}/${s.asked}`, w / 2, stage().hud, '#f9d56e', 2, 'center');
      text(`${Math.max(0, Math.ceil(m.spec.ROUTINE - s.time))}S`, w / 2, stage().hud + 13, '#fff', 1, 'center');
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
      const s = m.state, { w, h, ground, scale, horizon } = stage();
      indoors(horizon);
      rect(0, horizon + 4, w, h, '#4a3a33');
      const near = { y: ground, half: Math.min(w * 0.46, 120) };
      const far = { y: horizon + 26, half: near.half * 0.5 };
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
      let px = w / 2 + 30;
      if (b) {
        const depth = clamp(b.depth, -0.25, 1);
        const [x, y] = spot(b.x, depth);
        const hop = Math.abs(Math.sin(depth * Math.PI * 1.5 + 0.3)) * 22;
        rect(x - 3, y - 1, 6, 2, '#14663a');
        disc(x, y - 8 - hop, Math.max(2, Math.round(5 - depth * 2.5)), '#fff');
        px = w / 2 + clamp(b.dir < 0 ? b.x : 0, -1, 1) * near.half * 0.7 + 14;
      }
      const py = ground + 18 - (s.swing > 0 ? 18 : 0);
      line(px + 4, py + 6, px + 14, py + 24, 6, '#7a5a34');
      disc(px, py, 12, '#14101c'); disc(px, py, 11, '#d52b1e');
      duelScore(m, s);
      if (b && b.dir < 0 && b.depth < 0.2) banner(say('SWIPE NOW!', 'SPACE NOW!'), '#f9d56e', 2, 4);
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
        const str = mine ? say('TAP ONE OF THE 8 SPOTS', 'ARROWS - THEN SPACE')
          : s.dive ? 'READY...' : say('TAP WHERE TO DIVE', 'ARROWS - THEN SPACE');
        const x = portrait ? w / 2 : str.length * 2 + 10;
        const y = portrait ? h - bottom - 18 : h - 14;
        shade(x - str.length * 2 - 5, y - 4, str.length * 4 + 10, 13);
        text(str, x, y, '#f9d56e', 1, 'center');
      }
    }
    function fencing(m, look) {
      const s = m.state, { w, h, ground, scale } = stage();
      indoors(ground - 20);
      rect(0, ground + 4, w, h, '#4a3a33');
      rect(8, ground, w - 16, 9, '#9a9ab0');
      for (let x = 20; x < w - 16; x += 30) rect(x, ground, 1, 9, '#667');
      const size = scale * 1.1, gap = 31 * size;
      const mine = s.me.move === 'lunge' ? Math.sin(Math.PI * clamp(s.me.t / 0.6)) : 0;
      const attack = s.foe.move === 'attack' ? clamp(s.foe.t / 0.75) : 0;
      const theirs = attack > 0.55 ? (attack - 0.55) / 0.45 : 0;
      person(look, kinds.fence(mine, s.me.line), w / 2 - gap + mine * 12 * size, ground + 3, size);
      const foe = { ...lookOf(m.athletes[1], 1) };
      person(foe, kinds.fence(theirs, s.foe.line), w / 2 + gap - theirs * 12 * size, ground + 3, size, -SIDE);
      if (s.foe.move === 'attack' && s.pause <= 0) {
        const y = ground - (s.foe.line === 'high' ? 78 : 18) * size;
        shade(w / 2 + gap - 22, y - 5, 44, 15);
        text(s.foe.line.toUpperCase(), w / 2 + gap, y - 2, '#e8505b', 2, 'center');
      }
      duelScore(m, s);
      const [x, y, width] = slot(0);
      shade(x - 3, y - 9, width + 6, 20);
      text(`YOUR GUARD: ${s.me.line.toUpperCase()}`, x + width / 2, y - 2, '#74acdf', 1, 'center');
      if (s.riposte > 0 && s.me.move === 'guard') banner('LUNGE NOW!', '#5be37d', 2, 14);
    }

    const scenes = {
      sprint100, swimming, rowing, cycling, climbing, canoe, sailing, javelin, highJump, poleVault, diving,
      surfing, beam, trap, tableTennis, penalty, fencing,
    };

    return {
      draw(m, touch = true) {
        touching = touch;
        scenes[m.spec.id](m, lookOf(m.player, 0));
        const flash = m.state.flash;
        if (flash && m.phase === 'play') {
          const { w, horizon, portrait } = stage();
          // The high jump keeps the bar in sight: its words go on the track.
          const y = m.spec.id === 'highJump' ? (portrait ? horizon + 90 : 156) : portrait ? horizon + 12 : 66;
          text(flash.text, w / 2, y, flash.good ? '#5be37d' : '#e8505b', 2, 'center');
        }
      },
      range,
      stage,
      goal,
      spotAt,
    };
  }

  root.Scenes = { create };
})(this);
