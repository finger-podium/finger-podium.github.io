// What golf looks like: the hole seen from behind the ball, the flight of a shot, the
// green seen from above and the end of the hole. The rules live in rules-golf.js.
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const WIDE = 0.75;   // sideways metres are drawn narrower, to keep the hole in sight
  const DEEP = 66;     // drawing units from the tee to the pin

  // helpers: line, disc, poly and shade of scenes.js.
  function create({ view, avatar, helpers }) {
    const { ctx, rect, text } = view;
    const { line, disc, poly, shade } = helpers;
    const space = Scene3d.create(view);
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;

    function ring(cx, cy, rx, ry, color, gap = 0) {
      const n = Math.max(12, Math.ceil(rx * 6));
      for (let i = 0; i < n; i++) {
        if (gap && i % gap > gap / 2) continue;
        const a = (i / n) * TAU;
        rect(cx + Math.cos(a) * rx - 0.5, cy + Math.sin(a) * ry - 0.5, 1.5, 1.5, color);
      }
    }
    function oval(cx, cy, rx, ry, color) {
      for (let y = Math.round(-ry); y < ry; y++) {
        const half = rx * Math.sqrt(Math.max(0, 1 - ((y + 0.5) / ry) ** 2));
        rect(cx - half, cy + y, half * 2, 1, color);
      }
    }
    function flag(x, y, s) {
      rect(x, y - 26 * s, Math.max(1, s), 26 * s, '#f4f4f4');
      poly([[x + s, y - 26 * s], [x + 13 * s, y - 22 * s], [x + s, y - 17 * s]], '#e8404b');
    }
    function tree(x, y, s) {
      rect(x - s, y - 5 * s, 2 * s, 5 * s, '#5a3d22');
      oval(x, y - 9 * s, 6 * s, 6 * s, '#1f5a34');
      oval(x - 2 * s, y - 11 * s, 3.5 * s, 3.5 * s, '#2c7a44');
    }
    function ball(x, y, r) {
      disc(x, y, r + 1, '#14101c');
      disc(x, y, r, '#fff');
      if (r > 3) disc(x - 2, y - 2, 1.5, '#cfd8e0');
    }
    const around = (cx, cz, rx, rz, n = 24) => Array.from({ length: n }, (_, i) => ({
      x: cx + Math.cos((i / n) * TAU) * rx, z: cz + Math.sin((i / n) * TAU) * rz,
    }));
    // The pond with its corners cut; `cut` shrinks it for the shine.
    function pond(w, cut) {
      const x0 = w.near + cut, x1 = w.far - cut, z0 = w.from + cut, z1 = w.to - cut, c = 6;
      return [[x0 + c, z0], [x1 - c, z0], [x1, z0 + c], [x1, z1 - c], [x1 - c, z1], [x0 + c, z1], [x0, z1 - c], [x0, z0 + c]]
        .map(([x, z]) => ({ x: x * w.side, z }));
    }

    // The hole seen from behind a shot. Returns how to place a point of the world on screen.
    function course(s, camH = 4.2, camZ = -3.5) {
      const { from, f, r } = s.line, pin = s.pin, k = DEEP / pin.z;
      const local = (p) => {
        const x = p.x - from.x, z = p.z - from.z;
        return { x: (x * r.x + z * r.z) * WIDE, z: (x * f.x + z * f.z) * k };
      };
      const { portrait } = view.layout;
      Object.assign(space.camera, { x: 0, h: camH, z: camZ, focal: portrait ? 165 : 120 });
      space.backdrop();
      const ground = (points, color) => space.poly(points.map(local).map((p) => [p.x, 0, p.z]), color);
      const long = pin.z;
      const shape = (list) => list.map(([x, z]) => ({ x, z: z * long }));
      ground(shape([[-5, 0], [5, 0], [12, 0.42], [7, 0.8], [-8, 0.77], [-13, 0.4]]), '#57bd55');
      ground(shape([[-4, 0.13], [4, 0.13], [9, 0.4], [4, 0.52], [-7, 0.46], [-9, 0.3]]), '#62c95e');
      ground(pond(s.pond, 0), '#1182b4');
      ground(pond(s.pond, 4), '#1aa8c0');
      const green = s.spec.GREEN;
      ground(around(pin.x, pin.z, green, green), '#4fae4c');
      ground(around(pin.x, pin.z, green * 0.75, green * 0.75), '#7fdc6c');
      for (const b of s.bunkers) ground(around(b.x, b.z, b.r, b.r, 14), '#e8d28a');
      const trees = [];
      for (let i = 0; i < 15; i++) {
        for (const side of [-1, 1]) {
          const aside = 25 + ((i * 9) % 8) + (side === s.pond.side && i > 4 ? 18 : 0);
          trees.push(local({ x: side * aside, z: (0.12 + i * 0.085) * long }));
        }
      }
      trees.sort((a, b) => b.z - a.z).forEach((t) => {
        const p = space.project(t.x, 0, t.z);
        if (p && p.d > 9) tree(p.x, p.y, Math.max(0.5, p.s * 0.28));
      });
      const place = (p, h = 0) => {
        const q = local(p);
        return space.project(q.x, h, q.z);
      };
      return { local, place };
    }

    function pinFlag(s, place) {
      const p = place(s.pin);
      if (!p) return;
      oval(p.x, p.y, 2.5, 1, '#14101c');
      flag(p.x, p.y, clamp(p.s * 0.4, 0.8, 1.9));
    }

    // Golfer seen from the side, hands together on the club. k: 0 address, 1 top of the swing.
    function golfer(look, x, y, scale, k) {
      const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
      const hands = mix([0, 30, 13], [6, 54, -13]);
      const head = mix([-1, 3, 27], [0, 78, -31]);
      const move = {
        lift: -3, sway: 0, lean: 6 - 4 * k, spin: 0, roll: 0, gloves: false,
        legs: [-1, 1].map((side) => ({ knee: [side * 7, 11, 3], foot: [side * 9, 2, 0] })),
        arms: [
          { elbow: mix([-10, 39, 8], [0, 48, 6]), hand: [hands[0] - 1, hands[1], hands[2]] },
          { elbow: mix([10, 39, 8], [17, 45, -4]), hand: [hands[0] + 1, hands[1], hands[2]] },
        ],
        props: [{ type: 'stick', from: hands, to: head, color: '#e8e8f0', width: 1.2 }],
      };
      avatar.draw(ctx, x, y, scale, look, { move }, Math.PI / 2);
    }

    // Instructions on a dark plate; the last line is the one that hits.
    function hint(lines, y) {
      const words = lines.map((l) => I18n.t(l));
      const w = Math.max(...words.map((l) => l.length)) * 4 + 12;
      shade(view.W / 2 - w / 2, y - 5, w, words.length * 12 + 5);
      words.forEach((l, i) => text(l, view.W / 2, y + i * 12, i === words.length - 1 ? '#5be37d' : '#fff', 1, 'center'));
    }
    function box(x, y, big, small) {
      shade(x, y, 66, 28);
      text(big, x + 33, y + 4, '#f9d56e', 2, 'center');
      text(small, x + 33, y + 18, '#fff', 1, 'center');
    }

    function tee(m, look, stage, say) {
      const s = m.state, spec = m.spec, { w, h, hud, portrait } = stage;
      const { place } = course(s);
      pinFlag(s, place);
      const size = portrait ? 1 : 0.7;
      const feet = portrait ? h - 86 : h - 62;
      // Wide screens stand him further left, to keep the flag in sight.
      const spot = [w / 2 + (portrait ? 16 : -8), portrait ? Math.round(h * 0.775) : h - 66];
      const pull = s.pull;
      if (pull) {
        const to = place(spec.target(s, pull.power, pull.aim));
        if (to) {
          for (let i = 1; i < 17; i++) {
            const t = i / 17;
            rect(lerp(spot[0], to.x, t) - 1, lerp(spot[1], to.y, t) - Math.sin(t * Math.PI) * 96 * pull.power * size - 1, 2, 2, '#fff');
          }
          const r = clamp(to.s * 4, 6, 18);
          ring(to.x, to.y, r, r * 0.4, '#f9d56e');
          ring(to.x, to.y, r * 0.45, r * 0.18, '#f9d56e');
        }
      }
      oval(w / 2 - (portrait ? 18 : 36), feet, 24 * (portrait ? 1 : 0.75), 5 * size, '#2f7f37');
      golfer(look, w / 2 - (portrait ? 18 : 36), feet, portrait ? 1.4 : 1, pull ? 0.1 + 0.8 * pull.power : 0.05);
      // The ball, pulled back from its spot inside the power circle.
      const reach = 54 * size;
      const at = pull ? [spot[0] + clamp(pull.dx, -60, 60) * 0.35, spot[1] + pull.power * reach] : spot;
      if (pull) {
        ring(spot[0], spot[1] + reach, 15 * size, 15 * size, '#4fc3f7');
        ring(spot[0], spot[1] + reach, 9 * size, 9 * size, '#4fc3f7', 6);
        for (let t = 0.12; t < 0.85; t += 0.1) rect(lerp(spot[0], at[0], t) - 1, lerp(spot[1], at[1], t), 2, 3, '#fff');
        ring(spot[0], spot[1], 4, 4, '#fff', 4);
      } else {
        const bounce = Math.floor(s.time * 3) % 3;
        for (let i = 0; i < 3; i++) {
          const y = spot[1] + 11 + i * 8 + bounce;
          ctx.globalAlpha = 1 - i * 0.28;
          line(spot[0] - 5, y, spot[0], y + 4, 2, '#fff');
          line(spot[0], y + 4, spot[0] + 5, y, 2, '#fff');
        }
        ctx.globalAlpha = 1;
      }
      oval(spot[0], spot[1] + 4, 4, 1.5, '#1f5a34');
      ball(at[0], at[1], 4);
      if (pull) {
        // The accuracy arrow swinging over its bar.
        const x = Math.round(w / 2) - 45, y = h - 12, zone = spec.zone(s);
        rect(x - 1, y - 1, 92, 7, '#14101c');
        rect(x, y, 90, 5, '#8c2f35');
        rect(x + 45 - 45 * Math.min(1, zone * 2.2), y, 90 * Math.min(1, zone * 2.2), 5, '#c9a227');
        rect(x + 45 - 45 * zone, y, 90 * zone, 5, '#3fb858');
        const a = x + 45 + 45 * spec.arrow(s);
        poly([[a, y - 2], [a - 4, y - 10], [a + 4, y - 10]], '#fff');
        text(`POWER ${Math.round(pull.power * 100)}%`, w - 4, y - 20, '#f9d56e', 1, 'right');
      }
      const top = hud + (portrait ? 16 : 2);
      box(portrait ? 46 : 52, top, `PAR ${spec.PAR}`, `${Math.round(s.line.far)} M TO PIN`);
      // The wind and where it blows.
      const x = w - 66;
      shade(x, top, 62, 36);
      text('WIND', x + 31, top + 4, '#bdb6e0', 1, 'center');
      const dir = Math.sign(s.wind) || 1, long = 6 + Math.abs(s.wind) * 3;
      line(x + 31 - (dir * long) / 2, top + 17, x + 31 + (dir * long) / 2, top + 17, 3, '#f9d56e');
      const tip = x + 31 + dir * (long / 2 + 6);
      poly([[tip, top + 17], [tip - dir * 8, top + 12], [tip - dir * 8, top + 22]], '#f9d56e');
      text(`${Math.abs(s.wind).toFixed(1)} M/S`, x + 31, top + 26, '#fff', 1, 'center');
      if (!pull && m.phase === 'play') {
        hint([say('DRAG THE BALL BACK', 'DRAG THE BALL BACK WITH THE MOUSE'), 'LET GO WITH THE ARROW IN THE GREEN'],
          portrait ? Math.round(h * 0.45) : h - 24);
      }
    }

    function flight(m, stage) {
      const s = m.state, { w, hud, portrait } = stage, shot = s.flight;
      const flying = s.phase === 'flight';
      const u = flying ? clamp(shot.t / shot.time) : 1;
      const k = DEEP / s.pin.z;
      const carry = (shot.to.x - shot.from.x) * s.line.f.x + (shot.to.z - shot.from.z) * s.line.f.z;
      const ease = u * u * (3 - 2 * u);
      const camZ = lerp(-3.5, Math.max(-3.5, carry * k - 24), ease);
      const { place } = course(s, lerp(4.2, 7.5, ease), camZ);
      pinFlag(s, place);
      const at = (t) => ({
        ground: { x: lerp(shot.from.x, shot.to.x, t), z: lerp(shot.from.z, shot.to.z, t) },
        high: Math.sin(Math.PI * t) * shot.apex * 0.3,
      });
      const onScreen = (t) => {
        const p = at(t), q = place(p.ground, p.high);
        return q && { x: q.x, y: Math.max(hud + 30, q.y), s: q.s };
      };
      const land = place(shot.to);
      if (land && flying) ring(land.x, land.y, clamp(land.s * 3, 5, 14), clamp(land.s * 1.2, 2, 6), '#f9d56e');
      if (flying) {
        const under = place(at(u).ground);
        if (under) {
          ctx.globalAlpha = 0.5;
          oval(under.x, under.y, clamp(under.s * 1.5, 2, 8), clamp(under.s * 0.6, 1, 3), '#10301c');
          ctx.globalAlpha = 1;
        }
        for (let i = 14; i > 0; i--) {
          const t = u - i * 0.018;
          const p = t > 0 && onScreen(t);
          if (!p) continue;
          ctx.globalAlpha = 1 - i / 16;
          const size = Math.max(1, 4 - i / 4);
          rect(p.x - size / 2, p.y - size / 2, size, size, '#fff');
        }
        ctx.globalAlpha = 1;
      }
      const p = onScreen(u);
      const wet = !flying && m.spec.ground(s, shot.to) === 'water';
      if (p && !wet) ball(p.x, p.y, Math.round(clamp(p.s * 0.5, 2, 6)));
      else if (p) for (const r of [4, 8]) ring(p.x, p.y, r, r * 0.4, '#dff6ff', 4);
      const gone = Math.round(u * m.spec.distance(shot.from, shot.to));
      const y = hud + (portrait ? 18 : 8);
      const x = portrait ? w / 2 : 52; // wide screens keep the flag in sight
      shade(x - 40, y - 4, 80, 25);
      text(`${gone} M`, x, y, '#fff', 3, 'center');
    }

    function green(m, look, stage, say, finger) {
      const s = m.state, spec = m.spec, { w, h, hud, portrait } = stage;
      const { from, f, r, far } = s.line;
      const sc = spec.scale(far) * (portrait ? 1 : 0.5);
      const bx = w / 2, by = Math.round(h * 0.68);
      const place = (p) => {
        const x = p.x - from.x, z = p.z - from.z;
        return [bx + (x * r.x + z * r.z) * sc, by - (x * f.x + z * f.z) * sc];
      };
      rect(0, 0, w, h, '#2f7f37');
      for (let y = 0; y < h; y += 16) rect(0, y, w, 8, '#358a3c');
      const [px, py] = place(s.pin);
      const round = spec.GREEN * sc;
      oval(px, py, round + 7, round + 7, '#57bd55');
      oval(px, py, round, round, '#6fd262');
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, round, 0, TAU);
      ctx.clip();
      for (let y = Math.floor((py - round) / 14) * 14; y < Math.min(h, py + round); y += 14) {
        rect(0, y, w, 7, '#78da6a');
      }
      // Slope: arrow heads pointing downhill, stronger on steeper greens.
      const down = [s.slope.x * r.x + s.slope.z * r.z, -(s.slope.x * f.x + s.slope.z * f.z)];
      const steep = Math.hypot(...down) || 1, dx = down[0] / steep, dy = down[1] / steep;
      const drift = (s.time * steep * 30) % 6;
      for (let j = 0; j * 30 < h; j++) {
        for (let i = 0; i * 34 < w; i++) {
          const x = 16 + i * 34 + (j % 2) * 8 + dx * drift, y = 24 + j * 30 + dy * drift;
          ctx.globalAlpha = clamp(0.25 + steep * 1.6 + ((i + j) % 3) * 0.08);
          line(x + dx * 3, y + dy * 3, x - dx * 2 - dy * 4, y - dy * 2 + dx * 4, 1.5, '#eafff0');
          line(x + dx * 3, y + dy * 3, x - dx * 2 + dy * 4, y - dy * 2 - dx * 4, 1.5, '#eafff0');
        }
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      ctx.globalAlpha = 1;
      for (const b of s.bunkers) oval(...place(b), b.r * sc, b.r * sc, '#e8d28a');
      poly(pond(s.pond, 0).map(place), '#1182b4');
      oval(px, py, 6, 4.5, '#14101c');
      flag(px, py, 1.5);
      const angle = s.angle + s.lean;
      const aiming = s.phase === 'aim';
      if (aiming) {
        // The line chosen, and the start of the way the slope will bend it.
        const long = Math.min(far * sc, by - hud - 46);
        const end = [bx + Math.sin(angle) * long, by - Math.cos(angle) * long];
        for (let i = 1; i < 15; i++) rect(lerp(bx, end[0], i / 15) - 1, lerp(by, end[1], i / 15) - 1, 2, 2, i % 2 ? '#fff' : '#bfeec4');
        ring(end[0], end[1], 5, 4, '#fff');
        const path = spec.preview(s, angle);
        path.forEach((p, i) => {
          if (i % 2) return;
          ctx.globalAlpha = 0.95 - (i / path.length) * 0.75;
          const [x, y] = place(p);
          rect(x - 1, y - 1, 2, 2, '#f9d56e');
        });
        ctx.globalAlpha = 1;
      }
      golfer(look, bx - (portrait ? 23 : 17), by + 3, portrait ? 0.85 : 0.62, aiming ? 0.08 + (finger ? clamp((finger.y - finger.y0) / 80, -0.05, 0.2) : 0) : -0.04);
      if (s.phase !== 'holed') ball(...place(s.ball), 3);
      const top = hud + (portrait ? 16 : 2);
      const left = Math.hypot(s.ball.x - s.pin.x, s.ball.z - s.pin.z);
      const along = s.slope.x * f.x + s.slope.z * f.z; // positive: helps the ball to the hole
      const percent = Math.round(Math.abs(along) * 10);
      if (s.phase !== 'holed') box(portrait ? 46 : 52, top, `${left.toFixed(1)} M`, percent ? `${along > 0 ? 'DOWNHILL' : 'UPHILL'} ${percent}%` : 'FLAT');
      if (!aiming || m.phase !== 'play') return;
      // Swipe hint beside the ball.
      for (let i = 0; i < 3; i++) {
        const y = by + 22 - i * 10;
        ctx.globalAlpha = Math.floor(s.time * 4) % 3 === i ? 1 : 0.4;
        line(bx + 36, y, bx + 42, y - 6, 2.5, '#fff');
        line(bx + 42, y - 6, bx + 48, y, 2.5, '#fff');
      }
      ctx.globalAlpha = 1;
      // The phone, tilted as much as the aim (or the arrows of a computer).
      const x = w - 60, way = Math.abs(angle) < 0.015 ? null : angle < 0 ? 'LEFT' : 'RIGHT';
      shade(x, top, 56, 46);
      ctx.save();
      ctx.translate(x + 28, top + 18);
      ctx.rotate(angle);
      rect(-9, -15, 18, 30, '#14101c');
      rect(-8, -14, 16, 28, '#e8e8f0');
      rect(-6, -11, 12, 21, '#2b4a78');
      ctx.restore();
      if (way) text(way, x + 28, top + 37, '#f9d56e', 1, 'center');
      const lines = s.sensor ? ['TILT THE PHONE: AIM', 'SWIPE UP: HIT']
        : say(['SWIPE UP WHERE YOU AIM', 'LONGER SWIPE: HARDER PUTT'], ['ARROWS: AIM', 'DRAG UP WITH THE MOUSE: HIT']);
      hint(lines, h - (portrait ? 28 : 24));
    }

    // The hole is over: the golfer by the green.
    function finish(m, look, stage) {
      const s = m.state, { w, h, portrait } = stage;
      const back = { from: { x: 0, z: s.pin.z - 28 }, f: { x: 0, z: 1 }, r: { x: 1, z: 0 } };
      const { place } = course({ ...s, line: back }, 4.5, -3.5);
      pinFlag(s, place);
      const happy = s.mark !== null && Math.floor(s.mark / 1000) <= m.spec.PAR;
      const feet = h - (portrait ? 12 : 8);
      if (happy) {
        const colors = ['#e8505b', '#5be37d', '#4fc3f7', '#f9d56e', '#fff'];
        for (let i = 0; i < 24; i++) rect((i * 41) % w, ((i * 29 + s.time * 30 + m.time * 40) % (h * 0.8)), 3, 3, colors[i % 5]);
      }
      const arms = happy ? [-1, 1].map((side) => ({ elbow: [side * 17, 55, 3], hand: [side * 16, 70, 4] }))
        : [-1, 1].map((side) => ({ elbow: [side * 12, 36, 2], hand: [side * 12, 24, 4] }));
      avatar.draw(ctx, w / 2, feet, portrait ? 1.2 : 1, look, {
        move: {
          lift: 0, sway: 0, lean: 0, spin: 0, roll: 0, gloves: false,
          legs: [-1, 1].map((side) => ({ knee: [side * 6, 12, 0], foot: [side * 7, 2, 0] })), arms, props: [],
        },
      }, Math.PI);
    }

    // say(finger, key): the words for the device in use.
    return function golf(m, look, finger, stage, say) {
      const s = m.state;
      s.spec = m.spec;
      if (m.phase === 'done') finish(m, look, stage);
      else if (s.roll || s.phase === 'aim') green(m, look, stage, say, finger);
      else if (s.flight) flight(m, stage);
      else tee(m, look, stage, say);
    };
  }

  root.GolfArt = { create };
})(this);
