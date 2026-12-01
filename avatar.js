// The athlete: a jointed figure painted in pixel art, cel shaded and outlined like the
// event cards. It can be viewed from any angle around the vertical axis.
(function (root) {
  'use strict';

  const FEET_X = 66, FEET_Y = 104;         // where the feet are, in model units
  const INK = '#180a28';

  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, k) => {
    const to = rgb(b);
    return '#' + rgb(a).map((v, i) => Math.round(v + (to[i] - v) * k).toString(16).padStart(2, '0')).join('');
  };
  const shadeOf = (c) => mix(c, '#2a1250', 0.38);
  const lightOf = (c) => mix(c, '#fff6d8', 0.38);
  const packed = new Map();
  const pack = (hex) => { // little-endian ABGR
    let v = packed.get(hex);
    if (v === undefined) {
      const [r, g, b] = rgb(hex);
      packed.set(hex, v = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0);
    }
    return v;
  };
  const darken = (v) => { // a seam: most of the way to the ink
    const r = (v & 255) * 0.45 + 24 * 0.55, g = ((v >> 8) & 255) * 0.45 + 10 * 0.55, b = ((v >> 16) & 255) * 0.45 + 40 * 0.55;
    return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  };

  // The cuff colour that stands out under a glove.
  function cuffColor(kit, glove) {
    return kit.shirt !== glove ? kit.shirt : '#f4f4f4';
  }

  // What is written on the back: the last word of the name, or the country.
  function surname(look) {
    const words = String(look.name || '').trim().split(/\s+/);
    return (words[words.length - 1] || look.country || '').toUpperCase().slice(0, 9);
  }

  // ---------- Skeletons ----------
  // Joints: x to the athlete's right, y up, z forward, in model units.

  // On the blocks: a foot on each block, hips up, the back sloping down to the
  // shoulders and the hands spread on the line.
  function crouched() {
    return {
      hip: [0, 21, -5], neck: [0, 33, 9], head: [0, 40, 13.5], face: 'strain',
      legs: [
        { hip: [-5, 21, -5], knee: [-6, 8, -6], foot: [-6, 3.5, -14] },
        { hip: [5, 21, -5], knee: [6.5, 12, 4], foot: [6, 2, -2] },
      ],
      arms: [-1, 1].map((s) => ({ shoulder: [s * 10.5, 31, 9], elbow: [s * 12.5, 17, 12], hand: [s * 13.5, 2.5, 14] })),
      props: [],
    };
  }

  // Standing, running or in the air.
  function moving(look, pose) {
    const run = pose.speed > 0.4, air = pose.air;
    const phase = run ? Math.sin(pose.cycle * Math.PI) : 0;
    const bob = run && !air ? Math.abs(Math.cos(pose.cycle * Math.PI)) * 2 : 0;
    const legs = [], arms = [], props = [];
    for (const side of [-1, 1]) {
      let lift = Math.max(0, phase * side), reach = -phase * side * 3;
      if (air) { lift = side < 0 ? 1 : 0.55; reach = side * 6; }
      const x = side * 5;
      legs.push({
        hip: [x, 24 + bob, 0], knee: [x * 1.1, 13 + lift * 6 + bob, reach * 0.7 + 0.5],
        foot: [x * 1.15, 2 + lift * 13 + bob, reach * 1.5 - lift * 5],
      });
      const shoulder = [side * 10.5, 45 + bob, 0];
      if (pose.hold) { // the shot putter's guard
        if (side > 0) { // elbow out, hand above the shoulder with the shot on it
          arms.push({ shoulder, elbow: [16, 46, 0], hand: [14.5, 56, 0] });
          props.push({ type: 'shot', at: [14.5, 63 + bob, 0] });
        } else arms.push({ shoulder, elbow: [-14, 45.5, 0], hand: [-20, 45.5, 1] }); // out for balance
        continue;
      }
      const swing = air ? 6 : -phase * side * -5;
      const raise = air ? 6 : Math.abs(swing) * 0.4;
      arms.push({
        shoulder, elbow: [side * 12.5, 36 + raise * 0.5 + bob, swing * 0.6 - 1],
        hand: [side * 13, 30 + raise * 1.2 + bob, swing * 1.3 + 1],
      });
    }
    return {
      hip: [0, 25 + bob, 0], neck: [0, 46 + bob, run ? 1.5 : 0], head: [0, 56 + bob, run ? 2.5 : 0.5],
      face: look.face, legs, arms, props,
    };
  }

  // The athlete performing a move (see moves.js).
  function performing(look, move) {
    const dx = move.sway, dy = move.lift, dz = move.lean;
    const arms = [-1, 1].map((side, i) => {
      const arm = move.arms[i];
      if (arm.hidden) return null; // drawn by the screen, as it comes at the camera
      return {
        shoulder: [side * 10.5 + dx * 0.75, 45.5 + dy, dz * 0.75],
        elbow: [arm.elbow[0] + dx * 0.4, arm.elbow[1] + dy, arm.elbow[2] + dz * 0.5],
        hand: [arm.hand[0] + dx * 0.4, arm.hand[1] + dy, arm.hand[2] + dz * 0.5],
      };
    });
    return {
      hip: [dx * 0.3, 25 + dy, dz * 0.3], neck: [dx * 0.75, 46 + dy, dz * 0.75],
      head: [dx + (move.nod || 0), 56 + dy + (move.dip || 0) - 1.5 * (move.bow || 0), dz + 0.5 + 1.2 * (move.bow || 0)], face: look.face, bow: move.bow || 0,
      legs: [-1, 1].map((side, i) => ({
        hip: [side * 5 + dx * 0.3, 24 + dy, dz * 0.3], knee: move.legs[i].knee, foot: move.legs[i].foot,
      })),
      arms, props: move.props, lift: dy,
      glove: move.gloves ? move.glove || '#d52b1e' : null,
    };
  }

  const skeleton = (look, pose) =>
    (pose.move ? performing(look, pose.move) : pose.crouch ? crouched() : moving(look, pose));

  // ---------- Shapes, in sprite pixels ----------
  // Each is a list of numbers (so that it can be compared) turned into a test of a point
  // when painted.
  const SHAPES = {
    capsule: ([ax, ay, bx, by, ra, rb]) => {
      const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
      return (x, y) => {
        let t = ((x - ax) * dx + (y - ay) * dy) / l;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const u = x - ax - dx * t, v = y - ay - dy * t, r = ra + (rb - ra) * t;
        return u * u + v * v <= r * r;
      };
    },
    oval: ([cx, cy, rx, ry]) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
    poly: (p) => (x, y) => {
      let inside = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
      }
      return inside;
    },
  };
  function bounds([kind, p]) {
    if (kind === 'oval') return [p[0] - p[2], p[1] - p[3], p[0] + p[2], p[1] + p[3]];
    if (kind === 'capsule') {
      const r = Math.max(p[4], p[5]);
      return [Math.min(p[0], p[2]) - r, Math.min(p[1], p[3]) - r, Math.max(p[0], p[2]) + r, Math.max(p[1], p[3]) + r];
    }
    const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  // A pixel buffer of W x H with the painting primitives.
  function board(W, H) {
    const px = new Uint32Array(W * H);
    function dot(x, y, w, h, color) {
      const v = pack(color);
      for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) {
        for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) px[j * W + i] = v;
      }
    }
    // A solid made of `shapes`, with light from the top left and a seam where it covers
    // another. `colorAt(x, y)` may paint it in several colors.
    function solid(shapes, color, { shade = true, edge = true, colorAt = null } = {}) {
      const boxes = shapes.map(bounds);
      const left = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b[0]))) - 1);
      const top = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b[1]))) - 1);
      const right = Math.min(W, Math.ceil(Math.max(...boxes.map((b) => b[2]))) + 1);
      const bottom = Math.min(H, Math.ceil(Math.max(...boxes.map((b) => b[3]))) + 1);
      const wide = right - left, high = bottom - top;
      if (wide <= 0 || high <= 0) return;
      const hit = new Uint8Array(wide * high);
      shapes.forEach(([kind, p], n) => {
        const test = SHAPES[kind](p), b = boxes[n];
        const x0 = Math.max(0, Math.floor(b[0]) - left), x1 = Math.min(wide, Math.ceil(b[2]) - left + 1);
        const y0 = Math.max(0, Math.floor(b[1]) - top), y1 = Math.min(high, Math.ceil(b[3]) - top + 1);
        for (let y = y0; y < y1; y++) for (let x = x0, i = y * wide + x0; x < x1; x++, i++) {
          if (!hit[i] && test(left + x + 0.5, top + y + 0.5)) hit[i] = 1;
        }
      });
      const on = (x, y) => x >= 0 && y >= 0 && x < wide && y < high && hit[y * wide + x] === 1;
      // Small figures keep their color: rims would swallow them.
      const rims = shade && Math.min(wide, high) > 4;
      const plain = pack(color), dark = pack(shadeOf(color)), pale = pack(lightOf(color));
      for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
        const i = (top + y) * W + left + x;
        if (on(x, y)) {
          const rim = !rims ? 0 : !on(x + 1, y) || !on(x, y + 1) || (wide > 9 && !on(x + 2, y)) ? 1 : !on(x - 1, y - 1) ? 2 : 0;
          if (colorAt) {
            const c = colorAt(left + x + 0.5, top + y + 0.5) || color;
            px[i] = pack(rim === 1 ? shadeOf(c) : rim === 2 ? lightOf(c) : c);
          } else px[i] = rim === 1 ? dark : rim === 2 ? pale : plain;
        } else if (edge && px[i] && (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1))) px[i] = darken(px[i]);
      }
    }
    function outline() {
      const was = px.slice(), ink = pack(INK);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!was[i] && ((x && was[i - 1]) || (x < W - 1 && was[i + 1]) || (y && was[i - W]) || (y < H - 1 && was[i + W]))) px[i] = ink;
      }
    }
    // The buffer as a picture, in the corner of `c` or in a canvas of its own.
    function canvas(c) {
      if (!c) { c = document.createElement('canvas'); c.width = W; c.height = H; }
      else if (c.width < W || c.height < H) { c.width = Math.max(c.width, W); c.height = Math.max(c.height, H); }
      const g = c.getContext('2d'), image = g.createImageData(W, H);
      new Uint32Array(image.data.buffer).set(px);
      g.putImageData(image, 0, 0);
      return c;
    }
    return { W, H, dot, solid, outline, canvas };
  }

  // ---------- The figure ----------

  // The parts of the athlete seen from `yaw` (0 shows the back, PI the front), at `k`
  // sprite pixels per model unit: {depth, shapes, color, options} or {depth, after}.
  function figure(Countries, Font, look, bones, yaw, k) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const { kit } = look;
    const at = ([x, y, z]) => [(FEET_X + x * cos + z * sin) * k, (FEET_Y - y) * k];
    const deep = (...points) => points.reduce((sum, p) => sum - p[0] * sin + p[2] * cos, 0) / points.length;
    const r = (units) => Math.max(0.65, units * k);
    const capsule = (a, b, ra, rb = ra) => ['capsule', [...at(a), ...at(b), r(ra), r(rb)]];
    const oval = (p, rx, ry = rx) => ['oval', [...at(p), r(rx), r(ry)]];
    const parts = [];
    const add = (depth, shapes, color, options) => parts.push({ depth, shapes, color, options });
    const between = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);

    const { hip, neck } = bones;
    const head = between(neck, bones.head, 0.9); // set close on the shoulders
    const [nu, nv] = at(neck), [hu, hv] = at(hip);
    // Half widths, wider seen head on than from the side.
    const half = (front, side) => (Math.abs(front * cos) + Math.abs(side * sin)) * k;
    const chest = half(9.1, 5), ribs = half(7.6, 4.9), waist = half(6.3, 4.2), seat = half(7.2, 4.9);
    const trunk = deep(neck, hip);
    const down = (f, w) => [[nu + (hu - nu) * f - w, nv + (hv - nv) * f], [nu + (hu - nu) * f + w, nv + (hv - nv) * f]];

    // Legs: thigh, calf and ankle as one piece, and the shoe under it.
    const legs = bones.legs.map((leg) => {
      const joint = [leg.hip[0] * 0.84, leg.hip[1], leg.hip[2]];
      const calf = between(leg.knee, leg.foot, 0.34);
      return { ...leg, joint, calf, depth: deep(leg.knee, leg.foot) + 0.5 };
    });
    for (const { joint, knee, calf, foot, depth } of legs) {
      add(depth, [capsule(joint, knee, 4.4, 2.8), capsule(knee, calf, 2.8, 3.1), capsule(calf, foot, 3.1, 1.7)], look.skin);
      const [x, y, z] = foot;
      add(depth - 0.02, [capsule([x, y - 0.1, z - 0.8], [x, y - 0.5, z + 3.8], 2.6, 2.1)], kit.shoe);
    }
    // The shorts are one garment: seat and thighs, without seams between them unless
    // one leg passes behind the other.
    const thigh = (leg) => capsule(leg.joint, between(leg.joint, leg.knee, 0.56), 4.9, 3.9);
    const hips = ['poly', [...down(0.78, waist).flat(), hu + seat, hv + 0.8 * k, hu + seat * 0.6, hv + 2.6 * k,
      hu - seat * 0.6, hv + 2.6 * k, hu - seat, hv + 0.8 * k]];
    const apart = legs[0].depth - legs[1].depth;
    const far = Math.abs(apart) > 3.5 ? legs[apart > 0 ? 0 : 1] : null;
    if (far) add(far.depth - 0.01, [thigh(far)], kit.short);
    add(Math.min(trunk, ...legs.filter((l) => l !== far).map((l) => l.depth)) - 0.03,
      [hips, ...legs.filter((l) => l !== far).map(thigh)], kit.short);

    // Arms hang from just inside the shoulders. One that stays beside the trunk goes
    // behind it, and its sleeve is cut in one piece with the shirt.
    const arms = bones.arms.map((arm) => {
      if (!arm) return null;
      const shoulder = [arm.shoulder[0] * 0.8, arm.shoulder[1] - 1.3, arm.shoulder[2]];
      const front = Math.min(deep(arm.elbow), deep(arm.hand)) < trunk - 3.2;
      return { ...arm, shoulder, front, sleeve: capsule(shoulder, between(shoulder, arm.elbow, 0.5), 3, 2.75) };
    });
    // The shirt: neck slope, round shoulders and a body that narrows to the waist.
    add(trunk, [
      ['poly', [nu - 2.6 * k, nv - 1.2 * k, nu + 2.6 * k, nv - 1.2 * k, nu + chest, nv + 2.6 * k,
        ...down(0.42, ribs)[1], ...down(0.8, waist)[1], ...down(0.8, waist)[0], ...down(0.42, ribs)[0], nu - chest, nv + 2.6 * k]],
      ['capsule', [nu - Math.max(0, chest - 2.8 * k), nv + 3.2 * k, nu + Math.max(0, chest - 2.8 * k), nv + 3.2 * k, r(3), r(3)]],
      ...arms.filter((a) => a && !a.front).map((a) => a.sleeve),
    ], kit.shirt);
    // The stripe runs down the middle of the back and of the chest.
    const toward = cos > 0 ? -5 : 5, shift = toward * sin * k;
    const stripe = 2.8 * Math.abs(cos) * k;
    if (kit.stripe && kit.stripe !== kit.shirt && stripe > 0.7) {
      add(trunk - 0.01, [['poly', [nu + shift - stripe, nv + 0.4 * k, nu + shift + stripe, nv + 0.4 * k,
        hu + shift + stripe, hv - 5.4 * k, hu + shift - stripe, hv - 5.4 * k]]], kit.stripe, { edge: false, shade: false });
    }

    // Number behind, flag in front.
    const middle = (f) => [nu + (hu - nu) * f + shift, nv + (hv - nv) * f];
    if (cos > 0.5) {
      const number = String(look.number || ''), size = Math.max(1, Math.floor(k * 0.9));
      const wide = (number.length * 4 - 1) * size;
      const [u, v] = middle(0.56);
      if (wide <= chest * 2 && hv - nv > 9) {
        parts.push({
          depth: trunk - 0.03, key: [Math.round(u), Math.round(v), size, number],
          after(b) {
            const x0 = Math.round(u - wide / 2), y0 = Math.round(v - 2.5 * size);
            b.dot(x0 - 1, y0 - 1, wide + 2, 5 * size + 2, kit.shirt);
            [...number].forEach((ch, i) => [...(Font.GLYPHS[ch] || '')].forEach((on, p) => {
              if (on === '1') b.dot(x0 + (i * 4 + (p % 3)) * size, y0 + Math.floor(p / 3) * size, size, size, kit.ink);
            }));
          },
        });
      }
    } else if (cos < -0.5 && look.country) {
      const w = Math.round(6.5 * k * -cos), h = Math.round(4.4 * k);
      const [u, v] = middle(0.34);
      if (w >= 3 && h >= 2) {
        parts.push({
          depth: trunk - 0.03, key: [Math.round(u), Math.round(v), w, h],
          after(b) {
            const x0 = Math.round(u - w / 2), y0 = Math.round(v - h / 2);
            Countries.byId(look.country).flag((x, y, fw, fh, color) => b.dot(
              x0 + Math.floor((x * w) / 24), y0 + Math.floor((y * h) / 16),
              Math.max(1, Math.round((fw * w) / 24)), Math.max(1, Math.round((fh * h) / 16)), color));
          },
        });
      }
    }

    // Arms: shoulder to elbow, a forearm that swells and thins, and the hand.
    arms.forEach((arm, i) => {
      if (!arm) return;
      const { shoulder, elbow, hand, front } = arm;
      const depth = front ? deep(elbow, hand) - 0.6 : Math.max(trunk + 0.2, deep(elbow, hand));
      const muscle = between(elbow, hand, 0.3);
      add(depth, [capsule(shoulder, elbow, 3, 2.2), capsule(elbow, muscle, 2.2, 2.55), capsule(muscle, hand, 2.55, 1.5),
        oval(between(elbow, hand, 1.06), 2.15)], look.skin);
      if (front) add(depth - 0.01, [arm.sleeve], kit.shirt, { edge: false });
      if (!bones.glove) return;
      add(depth - 0.02, [capsule(between(hand, elbow, 0.5), hand, 3, 3.2)], cuffColor(kit, bones.glove));
      add(depth - 0.03, [oval(hand, 5.4, 5)], bones.glove);
      const inward = -Math.sign(hand[0] || (i ? 1 : -1));
      add(depth - 0.04, [oval([hand[0] + inward * 3.6, hand[1] - 1.5, hand[2] + 1.5], 2.6, 3)], bones.glove);
    });

    // Head: hair on the crown and the back, a headband, and the face where it looks.
    const radius = 6.3;
    const [cu, cv] = at(head), R = r(radius);
    const headDepth = deep(head) - 1;
    add(headDepth + 0.1, [capsule([neck[0], neck[1] - 0.5, neck[2]], head, 3.1, 2.7)], look.skin, { edge: false });
    const colorAt = (x, y) => {
      const nx = (x - cu) / R, up = (cv - y) / R;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - up * up)); // towards the viewer
      const mz = nx * sin - nz * cos; // how far forward on the head
      const bow = bones.bow || 0; // the head bowed: the crown comes round to the front
      if (look.headband && up > 0.3 - 0.25 * bow && up <= 0.56 - 0.25 * bow) return '#ffffff';
      if (up > 0.52 - 0.65 * bow || (mz < -0.15 && up > -0.45) || (mz < 0.35 - 0.5 * bow && up > 0.2 - 0.6 * bow)) return look.hair;
      return null;
    };
    // A skull and a jaw, with the nose showing in profile: no ears sticking out.
    const jaw = at([head[0], head[1] - 2.3, head[2] + 0.9]);
    const skull = [['oval', [cu, cv - 0.4 * k, R * 0.97, R]], ['oval', [jaw[0], jaw[1], r(4.7), r(4.3)]]];
    if (Math.abs(sin) > 0.55) skull.push(oval([head[0], head[1] - 1.6, head[2] + radius - 0.4], 1.25, 1.2));
    add(headDepth, skull, look.skin, { colorAt });
    const mood = bones.face;
    const features = [];
    const feature = (x, y, w, h, color) => {
      const z = Math.sqrt(Math.max(0, radius * radius - x * x - y * y));
      if (-x * sin + z * cos > -1.5) return; // turned away
      const [u, v] = at([head[0] + x, head[1] + y, head[2] - 0.5 + z]);
      features.push([Math.floor(u - (w * k) / 2 + 0.5), Math.floor(v - (h * k) / 2 + 0.5),
        Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), color]);
    };
    const bowed = bones.bow || 0;
    if (bowed >= 0.6) for (const x of [-2.5, 2.5]) feature(x, -2.6, 1.8, 0.8, INK); // lids, looking down
    for (const x of bowed >= 0.6 ? [] : [-2.5, 2.5]) {
      if (mood !== 'dazed') feature(x, -0.2, 1.4, 2, INK);
      else for (const [du, dv] of [[-0.9, -0.9], [0.9, -0.9], [0, 0], [-0.9, 0.9], [0.9, 0.9]]) feature(x + du, -0.2 + dv, 0.9, 0.9, INK);
    }
    if (bowed >= 0.6) { /* the face is hidden by the bow */ } else if (mood === 'strain' || mood === 'happy') {
      feature(0, -3.4, 4, 2, INK);
      feature(0, mood === 'happy' ? -3 : -3.4, 3.2, 0.8, '#ffffff');
    } else if (mood === 'oh' || mood === 'dazed') feature(0, -3.6, 2.4, 2.4, INK);
    else feature(0, -3.4, 2.6, 0.9, '#8a3f3a');
    if (features.length) {
      parts.push({ depth: headDepth - 0.01, key: features, after: (b) => features.forEach((f) => b.dot(...f)) });
    }

    // What the athlete holds or meets.
    const stick = (points, width, color, depth = deep(...points) - 1, plain = false) => {
      const shapes = points.slice(1).map((p, i) => capsule(points[i], p, width / 2));
      add(depth, shapes, color, { shade: false, edge: !plain });
    };
    const ball = (p, size, color, depth = deep(p) - 3) => {
      add(depth, [oval(p, size / 2)], color);
      add(depth - 0.01, [oval([p[0] - size * 0.16, p[1] + size * 0.16, p[2]], size * 0.14)], lightOf(lightOf(color)), { edge: false, shade: false });
    };
    const dy = bones.lift || 0;
    for (const p of bones.props) {
      if (p.type === 'shot') ball(p.at, 9, '#8890a0');
      if (p.type === 'ball') ball(p.at, p.size, p.color, deep(p.at) - 4);
      if (p.type === 'paddle') ball(p.at, 10, '#d52b1e', deep(p.at) - 3);
      if (p.type === 'stick') stick([p.from, p.to], p.width, p.color);
      if (p.type === 'arrow') stick([p.from, p.to], 1.4, '#d8b47a');
      if (p.type === 'hurdle') {
        for (const x of [-15, 15]) stick([[x, 1, p.z], [x, 19, p.z]], 2, '#f4f4f4');
        for (let x = -15; x < 15; x += 6) {
          stick([[x, 19, p.z], [x + 6, 19, p.z]], 4, ((x + 15) / 6) % 2 ? '#e8505b' : '#f4f4f4', deep([x + 3, 19, p.z]) - 1.5, true);
        }
      }
      if (p.type === 'sand') for (let n = 0; n < 14; n++) {
        const a = n * 2.4, d = 6 + p.t * (10 + (n % 4) * 3);
        const grain = [Math.cos(a) * d, Math.max(0, Math.sin(p.t * Math.PI) * (5 + (n % 5) * 2)), 18 + Math.sin(a) * d * 0.6];
        add(deep(grain) - 1, [oval(grain, 1.3)], '#ffe0a0', { shade: false, edge: false });
      }
      if (p.type === 'bow') {
        const [x, y, z] = [p.grip[0], p.grip[1] + dy, p.grip[2] + 1];
        const high = [[x, y, z], [x, y + 9, z], [x, y + 17, z - 5]], low = [[x, y, z], [x, y - 9, z], [x, y - 17, z - 5]];
        stick(high, 2.2, '#e8403a'); stick(low, 2.2, '#e8403a');
        const nock = p.nock ? [p.nock[0], p.nock[1] + dy, p.nock[2]] : [x, y, z - 5];
        stick([high[2], nock, low[2]], 0.5, '#e8ecf4', deep(nock) - 2, true);
        if (p.nock) stick([nock, [x, y + 0.5, z + 7]], 1.2, '#d8b47a', deep(nock) - 4);
      }
      if (p.type === 'barbell') {
        // `tilt` raises the end on the athlete's right, `sag` bends both ends down.
        const { at: [x, y, z], half = 27, tilt = 0, sag = 0 } = p;
        const height = (from) => y + (tilt * from) / half - sag * (from / half) ** 2;
        const end = half - 7; // the inner plates
        const bar = Array.from({ length: 9 }, (_, i) => -end + (i * end) / 4)
          .map((from) => [x + from, height(from), z]);
        stick(bar, 1.8, '#cfd3dc', deep([x, y, z]) - 2);
        for (const side of [-1, 1]) {
          [[7, 10, '#e8403a'], [3.5, 8, '#2f6fd0'], [0.5, 5.5, '#ffd23f']].forEach(([from, size, color]) => {
            const off = side * (half - from);
            const centre = [x + off, height(off), z];
            const wide = size * Math.abs(sin) + 1.6 * Math.abs(cos);
            add(deep(centre) - 2.6, [oval(centre, wide, size)], color);
          });
        }
      }
    }
    return { parts: parts.sort((a, b) => b.depth - a.depth), back: { cos, nu, nv, hv, shift, chest, trunk } };
  }

  // Pictures kept: so many, and so many pixels in all.
  const SPRITES = 900, PIXELS = 5e6;
  const TURNS = 64; // directions an athlete is drawn from

  // A skeleton rounded to steps of `step` model units (small values, like how far a
  // movement has got, more finely): what makes two pictures the same.
  function rounded(value, step) {
    if (typeof value === 'number') {
      const by = Math.abs(value) < 2 ? 0.25 : step;
      return Math.round(value / by) * by;
    }
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((v) => rounded(v, step));
    const out = {};
    for (const key in value) out[key] = rounded(value[key], step);
    return out;
  }

  function createAvatar(Countries, Font) {
    const sprites = new Map();
    let pixels = 0;

    // The picture under `key`, painted by make() the first time.
    function kept(key, make) {
      let made = sprites.get(key);
      if (made) sprites.delete(key); // the most used stay at the end
      else {
        made = make();
        pixels += made.picture.width * made.picture.height;
      }
      sprites.set(key, made);
      while (sprites.size > SPRITES || (pixels > PIXELS && sprites.size > 1)) {
        const [old, { picture }] = sprites.entries().next().value;
        sprites.delete(old);
        pixels -= picture.width * picture.height;
      }
      return made;
    }

    // Paints `parts` (see figure) on a board just large enough: {picture, left, top}.
    function painted(parts) {
      const boxes = parts.flatMap((p) => (p.shapes || []).map(bounds));
      const left = Math.floor(Math.min(...boxes.map((b) => b[0]))) - 2;
      const top = Math.floor(Math.min(...boxes.map((b) => b[1]))) - 2;
      const b = board(Math.ceil(Math.max(...boxes.map((q) => q[2]))) + 2 - left,
        Math.ceil(Math.max(...boxes.map((q) => q[3]))) + 2 - top);
      const moved = ([kind, p]) => [kind, p.map((v, i) => {
        if ((kind === 'oval' && i > 1) || (kind === 'capsule' && i > 3)) return v;
        return v - (i % 2 ? top : left);
      })];
      for (const part of parts) {
        if (!part.shapes) {
          part.after({ dot: (x, y, w, h, c) => b.dot(x - left, y - top, w, h, c) });
          continue;
        }
        const colorAt = part.options && part.options.colorAt;
        b.solid(part.shapes.map(moved), part.color, colorAt
          ? { ...part.options, colorAt: (x, y) => colorAt(x + left, y + top) } : part.options);
      }
      b.outline();
      return { picture: b.canvas(), left, top };
    }

    // A picture of the figure and where its corner goes, relative to the feet.
    function sprite(look, bones, yaw, k) {
      const turn = Math.round((yaw / (Math.PI * 2)) * TURNS);
      const seen = ((turn % TURNS) + TURNS) % TURNS;
      // Big figures move in coarser steps: fewer pictures to paint.
      const posed = rounded(bones, k > 1.5 ? 1.5 : 1);
      const key = `${look.skin}${look.hair}${look.kit.shirt}${look.kit.short}${look.kit.shoe}${look.country}${look.number}${!!look.headband} ${k} ${seen} ${JSON.stringify(posed)}`;
      return kept(key, () => {
        const { parts, back } = figure(Countries, Font, look, posed, (seen / TURNS) * Math.PI * 2, k);
        const { picture, left, top } = painted(parts);
        return { picture, back, x: left - FEET_X * k, y: top - FEET_Y * k };
      });
    }

    // The surname across the shoulders, in pixels as fine as the screen allows.
    function letter(ctx, x0, y0, look, bones, back, k) {
      if (back.cos <= 0.75 || back.hv - back.nv < 13 * k) return;
      // Hands in front of the back hide it.
      const name = surname(look);
      const fine = ctx.getTransform ? Math.abs(ctx.getTransform().a) || 1 : 1;
      const cells = name.length * 4 - 1;
      const room = back.chest * 2 + 1;
      const size = Math.min(Math.max(1, Math.round(fine * k * 0.7)), Math.floor((room / cells) * fine)) / fine;
      if (!name || size <= 0) return;
      const left = x0 + back.nu + back.shift - (cells * size) / 2, top = y0 + back.nv + 3 * k;
      ctx.fillStyle = look.kit.shirt;
      ctx.fillRect(left - size, top - size, (cells + 2) * size, 7 * size);
      ctx.fillStyle = look.kit.ink;
      [...name].forEach((ch, i) => {
        const dots = [...(Font.MARKS && Font.MARKS[ch] || [])];
        [...(Font.GLYPHS[ch] || '')].forEach((on, p) => { if (on === '1') dots.push([p % 3, Math.floor(p / 3)]); });
        for (const [col, row] of dots) ctx.fillRect(left + (i * 4 + col) * size, top + row * size, size, size);
      });
    }

    // look: {kit, skin, hair, name, number, country, headband, face}
    // pose: {speed, cycle, air, hold, crouch} or {move}; yaw 0 shows the back, PI the front.
    // Paints the athlete with the feet at (x, y). A move may `roll` the figure around its
    // middle: head towards the right of an athlete seen from the side.
    function draw(ctx, x, y, scale, look, pose, yaw = 0) {
      const steps = scale > 1.5 ? 10 : 20;
      const k = Math.max(0.1, Math.round(scale * steps) / steps);
      // A stride has twenty drawings, so that the pictures of a race come round again.
      if (pose.cycle !== undefined) pose = { ...pose, cycle: Math.round(pose.cycle * 10) / 10 };
      const bones = skeleton(look, pose);
      if (pose.move) yaw += pose.move.spin;
      const made = sprite(look, bones, yaw, k);
      const roll = (pose.move && pose.move.roll) || 0;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (roll) {
        const middle = y - 34 * scale;
        ctx.translate(x, middle);
        ctx.rotate(roll);
        ctx.translate(-x, -middle);
      }
      const left = Math.round(x + made.x), top = Math.round(y + made.y);
      ctx.drawImage(made.picture, left, top);
      // The corner of the picture is at (nu, nv) = (left - made.x, top - made.y) from the feet.
      letter(ctx, left - made.x - FEET_X * k, top - made.y - FEET_Y * k, look, bones, made.back, k);
      ctx.restore();
    }

    // The same limbs painted straight on a context, for the ones that come close to
    // the camera. Coordinates are the context's; widths and points snap to a grid so
    // that a repeated movement finds its pictures already painted.
    function parts(ctx) {
      return {
        chain(points, widths, colors) {
          // The thicker the limb, the coarser the grid: the difference doesn't show.
          const step = Math.max(2, Math.round(Math.max(...widths) / 6));
          const snap = (v) => Math.round(v / step) * step;
          const [x0, y0] = points[0].map(Math.round);
          const from = points.map(([x, y]) => [snap(x - x0), snap(y - y0)]);
          const wide = widths.map((w) => Math.max(1, Math.round(w / 2) * 2));
          const made = kept(`chain ${from} ${wide} ${colors}`, () => painted(from.slice(1).map((p, i) => ({
            shapes: [['capsule', [...from[i], ...p, wide[i] / 2, wide[i] / 2]]], color: colors[i],
          }))));
          ctx.drawImage(made.picture, x0 + made.left, y0 + made.top);
        },
        // A boxing glove of radius r with its thumb on the side `inner`.
        glove(x, y, r, color, inner) {
          const size = Math.max(3, Math.round(r));
          const made = kept(`glove ${size} ${color} ${Math.sign(inner)}`, () => {
            const side = Math.sign(inner) || 1;
            return painted([
              { shapes: [['capsule', [-size * 0.12, 0, size * 0.12, 0, size * 0.93, size * 0.93]]], color },
              { shapes: [['capsule', [side * size * 0.7, -size * 0.05, side * size * 0.6, size * 0.45, size * 0.34, size * 0.34]]], color },
            ]);
          });
          ctx.drawImage(made.picture, Math.round(x) + made.left, Math.round(y) + made.top);
        },
        // A picture of any parts (see figure), painted once under `key`, with its
        // origin at (x, y).
        piece(key, x, y, make) {
          const made = kept(`piece ${key}`, () => painted(make()));
          ctx.drawImage(made.picture, Math.round(x) + made.left, Math.round(y) + made.top);
        },
      };
    }

    return { draw, parts };
  }

  const LOOKS = [ // skin and hair per lane
    { skin: '#e0a070', hair: '#111111' }, { skin: '#c98a5c', hair: '#6b3e1d' },
    { skin: '#e0a070', hair: '#3a2418' }, { skin: '#f0c090', hair: '#222222' },
    { skin: '#8d5a3b', hair: '#0d0a08' }, { skin: '#d99a6c', hair: '#c9a227' },
  ];

  function lookFor(runner, Countries) {
    return {
      ...LOOKS[runner.lane],
      kit: Countries.byId(runner.country).kit,
      name: runner.name === 'YOU' ? '' : runner.name,
      number: String(runner.isPlayer ? 10 : runner.lane + 1),
      country: runner.country,
      headband: runner.isPlayer,
    };
  }

  root.Avatar = { createAvatar, lookFor, cuffColor, surname, skeleton, mix };
})(this);
