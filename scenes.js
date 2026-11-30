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
    function sign(str, color, size = 2, dy = 0) {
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
    function button(x, y, wide, tall, lit, name, label = null) {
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
        // Your arms follow the taps: the tapped one pulls, the other comes back.
        const k = clamp(spec.fill(s));
        swimmer(look, x, z, (side) => {
          const name = side < 0 ? 'left' : 'right';
          if (!s.hold) return { pull: 0, over: false };
          return s.hold.side === name ? { pull: k, over: false } : { pull: k, over: k < 1 };
        }, s.breathing);
      });
      course(m, 100);
      const top = armButtons(s, spec);
      const width = portrait ? 150 : 110, gx = Math.round((w - width) / 2);
      if (m.phase === 'play') gauge('AIR', s.air, gx,
        portrait ? hud + 48 : hud + 14, width, null, s.air < 0.3 ? '#e8505b' : '#74acdf');
      if (!s.turned && s.s > 44) banner(say('SWIPE UP: TURN!', 'SPACE: TURN!'), '#f9d56e', 2, portrait ? 0 : 20);
      else if (s.resting) sign('BREATHING...', '#74acdf', 2, portrait ? 56 : 44);
      else if (s.air < 0.25) sign('STOP TO BREATHE!', '#ff6b75', portrait ? 1 : 2, portrait ? 56 : 44);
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
      const y = pads(s.last === 'left' ? 'right' : s.last === 'right' ? 'left' : null, 'PEDAL');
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
      const hit = holdSpots(s, s.next).find((c) => Math.hypot(px - c.x, py - c.y) < 22);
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
      const y = pads(s.last ? otherSide(s.last) : m.phase === 'play' ? 'left' : null, 'PADDLE');
      const width = portrait ? 150 : 110;
      gauge('SPEED', s.speed / 6, Math.round((w - width) / 2), portrait ? y - 14 : h - bottom - 12, width);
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
      const lean = s.helm * 0.22 + s.wind * 0.1; // into the turn and with the gust
      dinghy(look, s.x, 0, lean, '#74acdf', true);
      for (let i = 0; i < 8; i++) {
        const p = project(s.x + ((i % 4) - 1.5) * 0.25, 0, -0.6 - (i % 3) * 0.4);
        if (p) rect(p.x, p.y, 4, 2, '#e8f8ff');
      }
      course(m, spec.distance);
      if (m.phase === 'play') windSign(s, portrait ? -3 : 0);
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
        const str = `LINE IN ${Math.max(0, left).toFixed(1)} M`, y = stage().hud + (portrait ? 18 : -14);
        shade(stage().w / 2 - str.length * 2 - 5, y - 4, str.length * 4 + 10, 13);
        text(str, stage().w / 2, y, left < 4 ? '#ff8890' : '#fff', 1, 'center');
      }
      if (s.phase === 'angle') banner(say('TAP IN THE GREEN!', 'SPACE IN THE GREEN!'), '#f9d56e');
      else if (s.s > spec.LINE - spec.ARM_ZONE) banner(say('TAP: THROW ANGLE', 'SPACE: THROW ANGLE'), '#f9d56e');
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
        const down = s.judged && s.down;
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
        // A clean jump goes visibly over the bar; a touch carries the body into it.
        const peak = s.jump.peak < s.bar + spec.TOUCH ? Math.min(s.jump.peak, s.bar) : Math.max(s.jump.peak + 0.2, s.bar + 0.3);
        const middle = flight < 0.5 ? lerp(0.9, peak, Math.sin(Math.PI * flight))
          : Math.max(0.8, lerp(0.9, peak, Math.sin(Math.PI * Math.min(1, flight))));
        const jumper = () => stand(look, kinds.flop(clamp(flight * 2), Math.min(1, flight * 2) * 1.5), 0, z, middle - 0.9, false);
        if (z > bar) { jumper(); uprights(); } else { uprights(); jumper(); }
      } else {
        uprights();
        stand(look, s.speed < 0.4 ? kinds.run(0, 0) : kinds.run(s.cycle), 0, 0);
      }
      text(`BAR ${s.bar.toFixed(2)}`, w / 2, stage().hud + (portrait ? 14 : -16), '#f9d56e', 2, 'center');
      if (s.phase === 'angle') {
        angleDial(s.angle, spec.BEST_JUMP, 90, true);
        banner(say('TAP IN THE GREEN!', 'SPACE IN THE GREEN!'), '#f9d56e');
      } else if (s.phase === 'run' && s.s > spec.JUMP_AT - spec.JUMP_ZONE) {
        banner(say('SWIPE UP AT THE GREEN', 'SPACE AT THE GREEN'), '#f9d56e');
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
      const lift = Math.max(0, s.y - (portrait ? 9 : 5)); // the camera follows a big air up
      const sx = (x) => left + (x - s.x) * ppm;
      const sy = (y) => sea - (y - lift) * ppm;
      const at = (x) => spec.water(s.crests, x);
      rect(0, 0, w, h, '#f6b26b');
      rect(0, horizon - 40, w, 46, '#f9d59e');
      disc(w * 0.78, horizon - 52, portrait ? 18 : 13, '#fff2c0');
      rect(0, horizon + 6, w, h, '#e89a62');
      // A swell far behind, slower.
      const far = [[0, h]];
      for (let x = 0; x <= w + 6; x += 6) {
        const t = (x + s.x * ppm * 0.35) / 34;
        far.push([x, sea - 18 + Math.sin(t) * 9 + Math.sin(t * 2.3) * 4]);
      }
      far.push([w, h]);
      poly(far, '#5aa6d6');
      const points = [[0, h]];
      for (let x = -4; x <= w + 4; x += 4) points.push([x, sy(at(s.x + (x - left) / ppm).y)]);
      points.push([w, h]);
      poly(points, '#1f7fc4');
      for (let x = 0; x <= w; x += 4) {
        const y = sy(at(s.x + (x - left) / ppm).y);
        rect(x, y, 4, 3, '#e8f8ff');
        rect(x, y + 14 + wrap(x * 7 + Math.floor(s.x * ppm) * 3, 40), 3, 1, '#6fc0ee');
      }
      // Spray off the lips of the big waves.
      for (const c of s.crests) {
        const cx = sx(c.x);
        if (c.size < 2 || cx < -30 || cx > w + 30) continue;
        for (let i = 0; i < 16; i++) {
          const t = wrap(s.time * 1.7 + i / 16, 1);
          disc(cx + 4 + t * 26 + (i % 3) * 3, sy(c.h) - Math.sin(t * Math.PI) * (10 + (i % 4) * 4), 1 + (i % 3 === 0 ? 2 : 1), '#fff');
        }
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
      const s = m.state, { w, ground, scale, horizon, portrait, hud } = stage();
      indoors(ground - 20);
      rect(0, ground + 14, w, 400, '#2b62c9');
      const deck = ground - 14;
      rect(20, deck, w - 40, 9, '#d9a86a');
      rect(20, deck + 7, w - 40, 2, '#a9743f');
      for (const x of [34, w - 40]) rect(x, deck + 9, 6, 36, '#9a9ab0');
      const k = s.doing ? Math.sin(Math.PI * clamp(s.doing.t / 0.7)) : 0;
      const lean = s.wobble > 0 ? Math.sin(s.wobble * 22) * s.wobble : 0;
      const move = kinds.balance(lean, s.doing && s.doing.dir, k);
      move.roll = lean * 0.5;
      // She jumps with the element that goes up.
      const hop = s.doing && s.doing.dir === 'up' ? k * 18 : 0;
      person(look, move, w / 2, deck + 1 - hop, scale * 1.15, FRONT);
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
      const near = { y: portrait ? Math.round(h * 0.8) : ground, half: Math.min(w * 0.46, 120) };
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
        const str = mine ? say('TAP ONE OF THE 8 SPOTS', 'ARROWS - THEN SPACE')
          : s.dive ? 'READY...' : say('TAP WHERE TO DIVE', 'ARROWS - THEN SPACE');
        const x = portrait ? w / 2 : str.length * 2 + 10;
        const y = portrait ? h - bottom - 18 : h - 14;
        shade(x - str.length * 2 - 5, y - 4, str.length * 4 + 10, 13);
        text(str, x, y, '#f9d56e', 1, 'center');
      }
    }
    // Seen through your own eyes, like the boxing.
    // A sword from its grip to its tip, with the cross guard.
    function sword(hilt, tip, wide, color) {
      const dx = tip[0] - hilt[0], dy = tip[1] - hilt[1], long = Math.hypot(dx, dy) || 1;
      const ux = dx / long, uy = dy / long, guard = wide * 1.8;
      line(hilt[0] - ux * wide * 2, hilt[1] - uy * wide * 2, hilt[0], hilt[1], wide, '#6b3e1d');
      line(hilt[0], hilt[1], tip[0], tip[1], wide + 3, '#10101c');
      line(hilt[0], hilt[1], tip[0], tip[1], wide, color);
      line(hilt[0], hilt[1], tip[0] - ux * 3, tip[1] - uy * 3, Math.max(1, wide / 3), '#ffffff');
      line(hilt[0] + uy * guard, hilt[1] - ux * guard, hilt[0] - uy * guard, hilt[1] + ux * guard, wide * 0.8 + 2, '#10101c');
      line(hilt[0] + uy * guard, hilt[1] - ux * guard, hilt[0] - uy * guard, hilt[1] + ux * guard, wide * 0.8, '#f2c14e');
    }
    // The sword arm, from the shoulder to the hand, with the elbow hanging.
    function swordArm(who, shoulder, hand, wide) {
      const elbow = [(shoulder[0] + hand[0]) / 2, (shoulder[1] + hand[1]) / 2 + wide * 1.6];
      for (const [a, c, color, size] of [[shoulder, elbow, who.kit.shirt, wide * 1.2], [elbow, hand, who.skin, wide]]) {
        line(...a, ...c, size + 3, '#10101c');
        line(...a, ...c, size, color);
      }
      disc(hand[0], hand[1], Math.round(wide * 0.8), who.skin);
    }
    function spark([x, y], k) {
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7 + 0.3, from = 4 + k * 26, to = from + 14 * (1 - k) + (i % 3) * 4;
        line(x + Math.cos(a) * from, y + Math.sin(a) * from, x + Math.cos(a) * to, y + Math.sin(a) * to, 3, i % 2 ? '#fff' : '#f9d56e');
      }
      if (k < 0.5) disc(x, y, Math.round(10 * (1 - k)), '#fff');
    }

    const swing = []; // where the tip of your sword has just been

    function fencing(m, look, finger) {
      const s = m.state, spec = m.spec, { w, h, ground, scale, portrait, bottom } = stage();
      indoors(ground - 20);
      rect(0, ground - 6, w, h, '#4a3a33');
      for (const side of [-1, 1]) line(w / 2 + side * 26, ground - 6, w / 2 + side * w * 0.75, h, 3, '#9a9ab0');
      const f = drawBox(), at = ([x, y]) => [f.x + x * f.size, f.y + y * f.size];
      const mix = (a, c, k) => [lerp(a[0], c[0], k), lerp(a[1], c[1], k)];
      const coming = s.move === 'attack' ? clamp(s.t / spec.tell(s)) : 0;

      // ---- the rival, who holds his sword and swings it at you
      const foe = lookOf(m.athletes[1], 1);
      const hurt = s.move === 'open' || s.move === 'scored';
      const lunge = s.move === 'struck' ? 1 : coming * 0.6;
      const size = scale * (portrait ? 1.9 : 1.45) * (hurt ? 0.94 : 1 + lunge * 0.14);
      const reel = s.move === 'open' ? Math.sin(s.t * 22) * 4 * clamp(1 - s.t) : s.move === 'scored' ? 8 * clamp(s.t * 4) : 0;
      const fx = w * (portrait ? 0.6 : 0.56) + reel, fy = ground + (hurt ? -6 : lunge * 8) - (portrait ? 12 : 0);
      const pose = kinds.fence(lunge, 'high');
      pose.props = [];
      pose.arms[1].hidden = true;
      person(foe, pose, fx, fy, size, FRONT);
      const shoulder = [fx - 11 * size, fy - (45 - 6) * size];
      const reachOf = size * 17, long = f.size * 0.42;
      let hand = [shoulder[0] - reachOf * 0.5, shoulder[1] + reachOf * 0.6];
      let tip = [hand[0] + long * 0.35, hand[1] - long * 0.94];
      let wide = 4;
      if (s.move === 'attack' || s.move === 'struck') {
        // The end of his swing is the shown line: the grip at its nearer end.
        let [a, c] = [at(s.line.a), at(s.line.b)];
        if (Math.hypot(c[0] - shoulder[0], c[1] - shoulder[1]) < Math.hypot(a[0] - shoulder[0], a[1] - shoulder[1])) [a, c] = [c, a];
        const wound = [shoulder[0] - reachOf * 0.7, shoulder[1] - reachOf * 0.5];
        // Raised behind, opposite to where it will land.
        const away = [wound[0] - (c[0] - a[0]) * 0.35, wound[1] - Math.abs(c[1] - a[1]) * 0.2 - long * 0.8];
        if (s.move === 'struck') {
          const past = clamp(s.t * 5);
          hand = mix(a, [a[0] + 20, a[1] + 50], past);
          tip = mix(c, [c[0] + 30, c[1] + 70], past);
          wide = 9;
        } else if (coming < 0.35) {
          const k = coming / 0.35;
          hand = mix(hand, wound, k);
          tip = mix(tip, away, k);
          wide = 4 + k;
        } else {
          const k = ((coming - 0.35) / 0.65) ** 1.4;
          hand = mix(wound, a, k);
          tip = mix(away, c, k);
          wide = 5 + k * 5;
        }
        if (s.move === 'attack') { // where it is going to be
          ctx.globalAlpha = 0.3;
          line(...a, ...c, 9, '#ff8890');
          ctx.globalAlpha = 1;
        }
      } else if (hurt) { // knocked aside
        const k = clamp(s.t * 6);
        hand = [shoulder[0] - reachOf * (0.5 + 0.6 * k), shoulder[1] + reachOf * (0.6 - 0.5 * k)];
        tip = [hand[0] - long * 0.75 * k + long * 0.35 * (1 - k), hand[1] - long * 0.55];
      }
      swordArm(foe, shoulder, hand, 3.2 * size * (0.8 + wide / 22));
      sword(hand, tip, wide, s.move === 'attack' && coming > 0.72 ? '#ff8890' : '#d8dce8');

      if (s.move === 'attack') {
        // Across his sword is where yours has to go.
        const [ax, ay] = at(s.line.a), [bx, by] = at(s.line.b);
        const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
        const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = -dy / length, ny = dx / length;
        if (!s.tried) for (let k = -30; k <= 30; k += 6) if (Math.abs(k) > 8) rect(mx + nx * k - 2, my + ny * k - 2, 4, 4, '#f9d56e');
        rect(f.x, f.y + f.size + 3, f.size, 4, '#333');
        rect(f.x, f.y + f.size + 3, f.size * (1 - coming), 4, coming > 0.7 ? '#e8505b' : '#f9d56e');
      } else if (s.move === 'open') {
        const [ax, ay] = at(s.line.a), [bx, by] = at(s.line.b);
        const beat = Math.floor(s.t * 10) % 2;
        line(ax, ay, bx, by, 7 + beat * 2, '#10101c');
        line(ax, ay, bx, by, 4 + beat * 2, '#3fff7f');
        const left = 1 - s.t / spec.opening(s);
        rect(f.x, f.y + f.size + 3, f.size, 4, '#333');
        rect(f.x, f.y + f.size + 3, f.size * clamp(left), 4, '#3fff7f');
      }

      // ---- you, from behind the shoulder, the sword following your finger
      const mine = scale * (portrait ? 1.85 : 1.35);
      const x = w * (portrait ? 0.24 : 0.28), y = h - bottom + (portrait ? 16 : 22);
      const stance = kinds.fence(s.slash ? Math.sin(Math.PI * clamp(s.slash.t / 0.3)) * 0.6 : 0, 'high');
      stance.props = [];
      stance.arms[1].hidden = true;
      person(look, stance, x, y, mine, 0);
      const root = [x + 10 * mine, y - 39 * mine];
      const rest = [root[0] + (portrait ? 28 : 24), root[1] - 4];
      const blade = portrait ? 92 : 66;
      // The hand goes some of the way; the blade points at the target.
      const held = (target) => {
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
          const one = held(mix(at(s.slash.a), at(s.slash.b), k))[1];
          const two = held(mix(at(s.slash.a), at(s.slash.b), Math.min(through, k + 0.2)))[1];
          poly([root, one, two], k > through - 0.45 ? '#cfefff' : '#74acdf');
        }
        ctx.globalAlpha = 1;
        path([s.slash.a, mix(s.slash.a, s.slash.b, through)], 3, '#cfefff');
      } else if (finger) target = [finger.x, finger.y];
      const [grip, point] = held(target);
      if (finger && !s.slash) swing.push({ tip: point, at: s.time });
      while (swing.length && (s.time - swing[0].at > 0.18 || swing[0].at > s.time)) swing.shift();
      ctx.globalAlpha = 0.3;
      for (let i = 1; i < swing.length; i++) poly([grip, swing[i - 1].tip, swing[i].tip], '#cfefff');
      ctx.globalAlpha = 1;
      swordArm(look, root, grip, 6 * mine);
      sword(grip, point, 6, '#9fe4ff');

      if (s.move === 'open' && s.t < 0.3) spark(mix(at(s.line.a), at(s.line.b), 0.5), s.t / 0.3);
      if (s.move === 'scored' && s.t < 0.35) spark(mix(at(s.line.a), at(s.line.b), 0.5), s.t / 0.35);
      if (s.move === 'struck') {
        ctx.globalAlpha = 0.3 * clamp(1 - s.t);
        rect(0, 0, w, h, '#d9283c');
        ctx.globalAlpha = 1;
      }
      duelScore(m, s);
      if (m.phase !== 'play') return;
      const words = s.move === 'attack' && !s.tried ? 'BLOCK!' : s.move === 'open' ? 'CUT THE GREEN!' : null;
      if (!words) return;
      shade(Math.round(w / 2 - words.length * 4 - 4), f.y + f.size + 9, words.length * 8 + 8, 17);
      text(words, w / 2, f.y + f.size + 12, s.move === 'open' ? '#3fff7f' : '#f9d56e', 2, 'center');
    }

    const scenes = {
      sprint100, swimming, rowing, cycling, climbing, canoe, sailing, javelin, highJump, poleVault, diving,
      surfing, beam, trap, tableTennis, penalty, fencing,
    };

    return {
      draw(m, touch = true, finger = null) {
        touching = touch;
        scenes[m.spec.id](m, lookOf(m.player, 0), finger);
        const flash = m.state.flash;
        if (flash && m.phase === 'play') {
          const { w, horizon, portrait } = stage();
          // The high jump keeps the bar in sight: its words go on the track. Where the
          // middle of the screen is busy, they go right under the score.
          const { hud } = stage();
          const y = m.spec.id === 'highJump' ? (portrait ? horizon + 90 : 156)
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
      drawBox,
    };
  }

  root.Scenes = { create };
})(this);
