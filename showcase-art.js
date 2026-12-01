// The scenery and equipment of the setup-screen previews choreographed in showcase.js.
// Everything is placed in model units: x to the right of the screen, y up.
(function (root) {
  'use strict';

  const TAU = Math.PI * 2, INK = '#10101c';
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = (v, size) => ((v % size) + size) % size;

  // The part of each scene that has to fit: its width, its height above the ground,
  // what hangs below it and the point of the scene at the middle of the screen.
  const FRAMING = {
    fencing: { wide: 112, tall: 82, low: 8, centre: 26 },
    golf: { wide: 106, tall: 100, low: 10, centre: 0 },
    penalty: { wide: 116, tall: 80, low: 8, centre: 20 },
    tableTennis: { wide: 100, tall: 84, low: 14, centre: 0 },
    trap: { wide: 108, tall: 102, low: 6, centre: 30 },
    beam: { wide: 92, tall: 118, low: 30, centre: 0 },
    sailing: { wide: 126, tall: 118, low: 20, centre: 3 },
    surfing: { wide: 104, tall: 112, low: 22, centre: 0 },
    canoe: { wide: 118, tall: 72, low: 24, centre: 5 },
    rowing: { wide: 134, tall: 72, low: 28, centre: 0 },
    diving: { wide: 114, tall: 160, low: 24, centre: -4 },
    swimming: { wide: 100, tall: 70, low: 2, centre: 3 },
    cycling: { wide: 96, tall: 86, low: 6, centre: 4 },
    poleVault: { wide: 132, tall: 132, low: 10, centre: 0 },
    highJump: { wide: 120, tall: 108, low: 10, centre: 0 },
    basketball: { wide: 118, tall: 124, low: 10, centre: 18 },
    skate: { wide: 116, tall: 136, low: 14, centre: 0 },
  };

  const INDOORS = ['swimming', 'cycling', 'weightlifting', 'basketball', 'tableTennis', 'boxing', 'fencing', 'diving', 'beam'];

  function create({ view, avatar }) {
    const { ctx, rect, text } = view;

    // Draws the preview of event `id` inside `box`, leaving `below` pixels free at the
    // bottom. Returns the sound it calls for, if any.
    let lastShot = null;
    function draw(id, t, box, look, below = 0) {
      const f = Showcase.frame(id, t), room = FRAMING[id];
      const top = box.y + 11, high = box.h - 14 - below;
      const S = Math.min(2.2, high / (room.tall + room.low), (box.w - 4) / room.wide);
      const base = Math.round(top + (high - (room.tall + room.low) * S) / 2 + room.tall * S);
      const centre = room.centre + (f.camera || 0);
      const X = (x) => box.x + box.w / 2 + (x - centre) * S;
      const Y = (y) => base - y * S;
      const at = ([x, y]) => [X(x), Y(y)];

      // Behind the scene: a hall, or the sky over the city (the open sea for surfing).
      const level = Math.round(Math.max(box.y + 40, Math.min(box.y + box.h, base)));
      const far = INDOORS.includes(id) ? Backdrops.arena(box.w, level - box.y)
        : Backdrops.horizonStrip(box.w, level - box.y, { mood: id === 'surfing' ? 'sunset' : 'day', city: id !== 'surfing' });
      rect(box.x, box.y, box.w, box.h, INDOORS.includes(id) ? '#1a0e38' : '#58c860');
      ctx.drawImage(far, box.x, level - far.height);

      // ---------- Drawing, in model units ----------
      const trace = (points) => {
        ctx.beginPath();
        points.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...at(p)));
      };
      const poly = (points, color, edge = 0) => {
        trace(points);
        ctx.closePath();
        if (edge) {
          ctx.lineWidth = edge * S * 2;
          ctx.strokeStyle = INK;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }
        ctx.fillStyle = color;
        ctx.fill();
      };
      const line = (points, wide, color, edge = 0) => {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const [width, ink] of edge ? [[wide + edge * 2, INK], [wide, color]] : [[wide, color]]) {
          trace(points);
          ctx.lineWidth = Math.max(1, width * S);
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
        ctx.lineCap = 'butt';
      };
      const oval = (x, y, rx, ry, color, edge = 0, turn = 0) => {
        for (const [grow, ink] of edge ? [[edge, INK], [0, color]] : [[0, color]]) {
          ctx.beginPath();
          ctx.ellipse(X(x), Y(y), Math.max(0.5, (rx + grow) * S), Math.max(0.5, (ry + grow) * S), turn, 0, TAU);
          ctx.fillStyle = ink;
          ctx.fill();
        }
      };
      const ring = (x, y, rx, ry, wide, color) => {
        ctx.beginPath();
        ctx.ellipse(X(x), Y(y), rx * S, ry * S, 0, 0, TAU);
        ctx.lineWidth = Math.max(1, wide * S);
        ctx.strokeStyle = color;
        ctx.stroke();
      };
      // A band right across the box, from height y0 down to y1 (or the bottom).
      const band = (y0, color, y1 = null, alpha = 1) => {
        const from = Math.round(Y(y0)), to = y1 === null ? box.y + box.h : Math.round(Y(y1));
        ctx.globalAlpha = alpha;
        rect(box.x, from, box.w, Math.max(0, to - from), color);
        ctx.globalAlpha = 1;
      };
      const left = centre - box.w / 2 / S, right = centre + box.w / 2 / S;
      // Dashes drifting along a water line.
      const ripples = (y, speed, color = '#bfe6ff', every = 22, length = 7) => {
        for (let i = -1; i * every < right - left + every; i++) {
          const x = left + wrap(i * every + speed, right - left + every) - every / 2;
          line([[x, y], [x + length, y]], 0.9, color);
        }
      };
      const water = (surface, scroll, deep = '#1d5f96') => {
        band(surface, '#2b7fc9');
        band(surface - 10, deep);
        ripples(surface - 1, scroll);
        ripples(surface - 7, scroll * 1.4 + 9, '#7fc4ee', 30);
        ripples(surface - 16, scroll * 1.8 + 3, '#4a9bd6', 34, 10);
      };
      const athlete = (dx = f.x, dy = f.y, who = look) => avatar.draw(ctx, X(dx), Y(dy), S, who, { move: f.pose }, f.yaw);
      // Where a hand is, in the scene.
      const hand = (i) => {
        const [hx, hy, hz] = Showcase.handAt(f.pose, i);
        const x = hx * Math.cos(f.yaw) + hz * Math.sin(f.yaw);
        const roll = f.pose.roll || 0, c = Math.cos(roll), s = Math.sin(roll);
        const up = hy - 34;
        // The figure rolls around its middle, head towards the right.
        return [f.x + x * c + up * s, f.y + 34 - x * s + up * c];
      };
      const fist = (p, r = 2.6) => oval(p[0], p[1], r, r, look.skin, 0.6);
      const around = (point, turn, anchor) => {
        const c = Math.cos(turn), s = Math.sin(turn);
        const [x, y] = [point[0] - anchor[0], point[1] - anchor[1]];
        return [anchor[0] + x * c - y * s, anchor[1] + x * s + y * c];
      };
      const turned = (turn, x, y, paint) => {
        ctx.save();
        ctx.translate(X(x), Y(y));
        ctx.rotate(-turn);
        ctx.translate(-X(x), -Y(y));
        paint();
        ctx.restore();
      };
      const floor = (y, color, edge) => {
        band(y, color);
        band(y, edge, y - 1.2);
      };

      let cue = null;
      const scenes = {
        fencing() {
          floor(0, '#3a3548', '#b9c1d4');
          for (let x = -60; x < 90; x += 20) line([[x, -1], [x - 4, -9]], 0.8, '#565068');
          athlete();
          // The foil: pommel, grip, bell guard and a blade that thins to its button.
          const h = hand(1), a = f.tilt;
          const on = (along, off = 0) => [h[0] + Math.cos(a) * along - Math.sin(a) * off, h[1] + Math.sin(a) * along + Math.cos(a) * off];
          oval(...on(-6), 1.6, 1.6, '#f2c14e', 0.6);
          line([on(-5), on(0)], 2.2, '#4a5068', 0.7);
          const flex = f.hit === null ? 0 : Math.sin(f.hit * Math.PI) * 2.6;
          poly([on(2, 1.5), on(20, 1.1 + flex * 0.6), on(37, 0.55 + flex * 0.3), on(37, -0.45 + flex * 0.3), on(20, -0.5 + flex * 0.6), on(2, -1.1)], '#e4ebf7', 0.8);
          line([on(4, 0.2), on(20, 0.4 + flex * 0.6), on(34, 0.2 + flex * 0.3)], 0.5, '#ffffff');
          oval(...on(37.6, flex * 0.25), 1.7, 1.7, '#f2c14e', 0.6);
          oval(...on(2), 2.6, 6, '#8c95ab', 0.8, -a);
          oval(...on(2.8), 1.5, 4.2, '#d6deee', 0, -a);
          fist(h);
          if (f.hit !== null) {
            const tip = on(40, flex * 0.25);
            for (let i = 0; i < 7; i++) {
              const g = i * 0.9 + 0.3, from = 2 + f.hit * 5, to = 5 + f.hit * 10;
              line([[tip[0] + Math.cos(g) * from, tip[1] + Math.sin(g) * from], [tip[0] + Math.cos(g) * to, tip[1] + Math.sin(g) * to]], 1.2, i % 2 ? '#fff' : '#f9d56e');
            }
          }
        },

        golf() {
          floor(2, '#2f8a3c', '#6fd262');
          for (let x = -52; x < 56; x += 13) line([[x, -3], [x + 3, -3]], 1, '#4aa850');
          const grip = [(hand(0)[0] + hand(1)[0]) / 2, (hand(0)[1] + hand(1)[1]) / 2];
          const a = f.club, dir = [Math.sin(a), -Math.cos(a)]; // on the same side as the hands
          const LONG = 26;
          const end = [grip[0] + dir[0] * LONG, grip[1] + dir[1] * LONG];
          const club = () => {
            line([[grip[0] - dir[0] * 4, grip[1] - dir[1] * 4], [grip[0] + dir[0] * 7, grip[1] + dir[1] * 7]], 2.4, '#262a38', 0.6);
            line([[grip[0] + dir[0] * 7, grip[1] + dir[1] * 7], end], 1.1, '#e8ecf4', 0.6);
            // The head: a driver whose toe points the way the face is turned.
            const side = [-Math.cos(a), -Math.sin(a)];
            const p = (along, out) => [end[0] + dir[0] * along + side[0] * out, end[1] + dir[1] * along + side[1] * out];
            poly([p(-2.5, -1), p(-2, 5), p(0.5, 7.5), p(3, 5.5), p(2.5, -0.5), p(0, -1.8)], '#c8342f', 0.9);
            poly([p(-1.4, 0.4), p(-1, 4.6), p(0.2, 5.8), p(0.4, 0.6)], '#ee7a6e');
            line([p(2.6, 0), p(3, 5.2)], 1, '#d6deee');
          };
          // The ball on its tee, and then on its way.
          const bx = 3, by = 6;
          const teed = () => {
            if (!f.ready) return;
            poly([[bx - 1.8, by - 2.4], [bx + 1.8, by - 2.4], [bx + 0.5, 2], [bx - 0.5, 2]], '#d8b47a', 0.5);
            oval(bx, by, 2.8, 2.8, '#fff', 0.8);
          };
          const flight = () => {
            if (f.ready || f.flying >= 0.75) return;
            const k = f.flying;
            for (let i = 1; i < 6; i++) {
              const j = Math.max(0, k - i * 0.035);
              oval(bx + j * 150, by + j * 190 - j * j * 90, 1.4 - i * 0.18, 1.4 - i * 0.18, '#cfeadb');
            }
            oval(bx + k * 150, by + k * 190 - k * k * 90, 2.8, 2.8, '#fff', 0.8);
          };
          // Over his shoulders at the top and at the finish, the shaft passes behind him.
          const behind = Math.abs(a) > 3.2;
          if (behind) club();
          athlete();
          teed(); // in front of his feet
          if (!behind) club();
          flight();
          fist([grip[0] - dir[0] * 1.2, grip[1] - dir[1] * 1.2], 2.4);
          fist([grip[0] + dir[0] * 2, grip[1] + dir[1] * 2], 2.4);
          if (f.flying !== null && f.flying < 0.18) {
            for (let i = 0; i < 6; i++) oval(bx + Math.cos(i) * (3 + f.flying * 60), by + Math.abs(Math.sin(i * 2)) * f.flying * 40, 0.8, 0.8, '#a9743f');
          }
        },

        penalty() {
          floor(0, '#2f8a3c', '#6fd262');
          for (let x = -80; x < 130; x += 26) poly([[x, -1.2], [x + 13, -1.2], [x + 7, -14], [x - 6, -14]], '#379944');
          oval(19, -1.5, 6, 1.4, '#e8f4e8');
          athlete();
          for (const b of f.balls) {
            if (b.fast) for (let i = 1; i < 4; i++) oval(b.x - i * 7, b.y - i * 3, 4 - i, 4 - i, '#9fd0a8');
            else oval(b.x, 0, 5, 1.2, '#1f5a2c');
            oval(b.x, b.y, 5, 5, '#fff', 1);
            for (let i = 0; i < 3; i++) {
              const g = b.turn + (i * TAU) / 3;
              oval(b.x + Math.cos(g) * 3, b.y + Math.sin(g) * 3, 1.3, 1.3, INK);
            }
            oval(b.x, b.y, 1.5, 1.5, INK);
          }
        },

        tableTennis() {
          floor(0, '#3a2f35', '#5a4a52');
          athlete();
          const forehand = f.stroke === 'forehand';
          const h = hand(1);
          // The racket: a wooden handle and the rubber, turned as the wrist turns.
          const a = Math.PI / 2 - f.face * 0.9;
          const mid = [h[0] + Math.cos(a) * 9, h[1] + Math.sin(a) * 9];
          const racket = () => {
            line([h, [h[0] + Math.cos(a) * 4, h[1] + Math.sin(a) * 4]], 2.6, '#c9935a', 0.7);
            const rubber = forehand ? '#d52b1e' : '#2a2e38';
            oval(mid[0], mid[1], 5.6, 6.4, '#d8b47a', 0.9, Math.PI / 2 - a);
            oval(mid[0], mid[1], 4.5, 5.3, rubber, 0, Math.PI / 2 - a);
            oval(mid[0] - 1.5, mid[1] + 1.8, 1.1, 1.5, forehand ? '#ff7a6e' : '#555c70');
          };
          racket();
          fist(h);
          // The table between him and the viewer.
          poly([[-31, 25], [31, 25], [44, 9], [-44, 9]], '#1c7a46', 1);
          line([[-31, 25], [31, 25]], 0.9, '#f4f4f4');
          line([[-44, 9], [44, 9]], 1.2, '#f4f4f4');
          line([[-31, 25], [-44, 9]], 0.9, '#f4f4f4');
          line([[31, 25], [44, 9]], 0.9, '#f4f4f4');
          line([[0, 25], [0, 9]], 0.6, '#cfe8da');
          poly([[-41, 9], [41, 9], [41, 6], [-41, 6]], '#12532f', 0.5);
          for (const x of [-34, 34]) line([[x, 6], [x, -11]], 2.4, '#8a8aa6', 0.6);
          ctx.globalAlpha = 0.55; // the net, halfway
          poly([[-39, 22], [39, 22], [39, 17], [-39, 17]], '#cfd3dc');
          ctx.globalAlpha = 1;
          line([[-39, 22], [39, 22]], 1, '#fff');
          // The ball comes at him, bounces, and goes back from the racket.
          const meet = [mid[0], mid[1]];
          const side = forehand ? -1 : 1;
          const ball = (u) => {
            if (u < 0.5) { // coming
              const k = u / 0.5;
              if (k < 0.55) { const j = k / 0.55; return [lerp(side * 26, side * -4, j), lerp(46, 16, j) + Math.sin(j * Math.PI) * 10, lerp(4.6, 3, j)]; }
              const j = (k - 0.55) / 0.45;
              return [lerp(side * -4, meet[0], j), lerp(16, meet[1], j) + Math.sin(j * Math.PI) * 5, lerp(3, 2.5, j)];
            }
            const k = (u - 0.5) / 0.5; // going back at the viewer
            return [lerp(meet[0], side * -34, k), lerp(meet[1], 18, k) + Math.sin(k * Math.PI) * 24, lerp(2.5, 5.2, k)];
          };
          for (let i = 3; i >= 1; i--) {
            const u = f.u - i * 0.035;
            if (u > 0 && (u < 0.5) === (f.u < 0.5)) { const [x, y, r] = ball(u); ctx.globalAlpha = 0.45 - i * 0.1; oval(x, y, r * 0.8, r * 0.8, '#fff'); ctx.globalAlpha = 1; }
          }
          const [x, y, r] = ball(f.u);
          oval(x, y, r, r, '#fff', 0.8);
          if (f.u > 0.48 && f.u < 0.58) for (let i = 0; i < 6; i++) line([[meet[0] + Math.cos(i * 1.05) * 6, meet[1] + Math.sin(i * 1.05) * 6], [meet[0] + Math.cos(i * 1.05) * 10, meet[1] + Math.sin(i * 1.05) * 10]], 1, '#f9d56e');
        },

        trap() {
          floor(0, '#2f6a38', '#5fae52');
          athlete();
          const s = f.shoulder;
          const base = [s.z + f.x, s.y];
          // A point `along` the gun and `off` above its line.
          const on = (along, off = 0) => {
            const a = along - f.back;
            return [base[0] + Math.cos(f.aim) * a - Math.sin(f.aim) * off, base[1] + Math.sin(f.aim) * a + Math.cos(f.aim) * off];
          };
          const part = (points, color, edge = 0.8) => poly(points.map((p) => on(...p)), color, edge);
          // Stock, receiver, the two barrels, the fore-end, trigger and bead.
          part([[-5, 1.5], [4, 1.8], [11, 1.8], [12, -1.5], [7, -2.5], [4, -3.8], [-4, -6.5], [-6, -5]], '#8a5428');
          part([[-5, 0.6], [3, 1], [3, -1], [-4.5, -4]], '#a96c36', 0);
          part([[-6.4, 1], [-5, 1.5], [-6, -5], [-7.4, -4.6]], '#2a2e38');
          part([[11, 2.4], [20, 2.4], [20, -2.2], [11, -2.2]], '#aab2c4');
          part([[12, 1.4], [19, 1.4], [19, 0.4], [12, 0.4]], '#e4e9f4', 0);
          part([[20, 2.2], [46, 1.9], [46, 0.1], [20, 0.1]], '#4a5266');
          part([[20, -0.2], [46, -0.2], [46, -1.8], [20, -2]], '#373e50');
          line([on(21, 1.5), on(45, 1.3)], 0.5, '#9aa4bc');
          part([[21, -1.8], [34, -1.8], [32, -4.2], [22, -4.4]], '#8a5428');
          line([on(12, -2.4), on(12.5, -4.8), on(16, -4.6), on(16.5, -2.4)], 0.8, '#2a2e38');
          line([on(14, -2.4), on(13.4, -3.8)], 0.7, '#2a2e38');
          oval(...on(45, 2.8), 0.8, 0.8, '#f9d56e');
          fist(hand(1), 2.5);
          fist(hand(0), 2.5);
          if (f.clay) {
            for (let i = 1; i < 4; i++) oval(f.clay.x - i * 2.5, f.clay.y - i * 3, 2.2 - i * 0.5, 0.8, '#8a5a3a');
            oval(f.clay.x, f.clay.y, 5, 2, '#f39c4a', 0.8);
            oval(f.clay.x, f.clay.y + 0.7, 2.6, 0.9, '#ffc98a');
          }
          if (f.burst) {
            const k = f.burst.t;
            for (let i = 0; i < 14; i++) {
              const g = i * 2.4, v = 14 + (i % 4) * 9;
              oval(f.burst.x + Math.cos(g) * v * k, f.burst.y + Math.sin(g) * v * k - 30 * k * k, 1.6 - k, 1.1 - k * 0.8, i % 3 ? '#f39c4a' : '#a95a2a');
            }
          }
          if (f.smoke !== null) {
            for (let i = 0; i < 4; i++) {
              ctx.globalAlpha = clamp(0.6 - f.smoke * 0.7);
              const p = on(48 + i * 2 + f.smoke * 10, i - 1 + f.smoke * 8);
              oval(p[0], p[1], 2 + f.smoke * 6, 2 + f.smoke * 5, '#c9c9d6');
              ctx.globalAlpha = 1;
            }
          }
          if (f.flash !== null) { // the blast at the muzzle
            const size = 1 - f.flash * 0.6;
            const star = (out, into, color) => poly(Array.from({ length: 14 }, (_, i) => {
              const g = (i / 14) * TAU, r = (i % 2 ? into : out * (i % 4 ? 0.7 : 1)) * size;
              return on(51 + Math.cos(g) * r * 1.25, Math.sin(g) * r * 0.8);
            }), color);
            star(17, 7, '#e8505b');
            star(13, 6, '#f39c4a');
            star(9, 4.5, '#f9d56e');
            oval(...on(50), 4 * size, 4 * size, '#fff');
          }
          // The sound goes off once with each flash.
          if (f.flash !== null && f.shot !== lastShot) {
            lastShot = f.shot;
            cue = 'shot';
          }
        },

        beam() {
          floor(-26, '#2b62c9', '#74acdf');
          for (const x of [-34, 34]) {
            line([[x, -7], [x, -26]], 4, '#9a9ab0', 0.8);
            line([[x - 7, -26], [x + 7, -26]], 3, '#7a7a94', 0.8);
          }
          poly([[-48, 0.5], [48, 0.5], [48, -7], [-48, -7]], '#d9a86a', 1);
          line([[-47, -5.4], [47, -5.4]], 1.6, '#a9743f');
          line([[-47, -0.6], [47, -0.6]], 0.8, '#f0cd98');
          athlete();
          if (f.name) text(f.name, X(0), Y(-17), '#fff', 1, 'center');
        },

        sailing() {
          const sea = 0;
          // The boat and its sailor ride and heel together.
          turned(f.heel, 0, sea + f.bob, () => {
            const y = (v) => v + f.bob;
            line([[10, y(8)], [10, y(112)]], 2.2, '#a9743f', 0.8);
            const b = f.belly * 7;
            poly([[8.5, y(108)], [8.5, y(66)], [-36, y(66)], [-30 - b * 0.4, y(76)], [-15 - b, y(90)]], '#d9283c', 0.9);
            poly([[8.5, y(92)], [8.5, y(80)], [-25 - b * 0.7, y(80)], [-19 - b * 0.8, y(85)]], '#f4f4f4');
            line([[11, y(66)], [-38, y(66)]], 1.8, '#8a5a2a', 0.6);
            poly([[12, y(100)], [24 + b, y(66)], [46, y(17)], [17, y(26)]], '#f4f4f4', 0.9);
            line([[13, y(96)], [27 + b * 0.7, y(56)], [36, y(27)]], 0.8, '#cfd3dc');
            poly([[10, y(112)], [-3, y(108 + Math.sin(f.bob * 3) * 1.5)], [10, y(104)]], '#f9d56e', 0.6);
            line([[10, y(110)], [48, y(15)]], 0.4, '#9ab');
            athlete(f.x, y(0));
            line([[-34, y(66)], [f.x + hand(0)[0] - f.x, hand(0)[1] + f.bob]], 0.6, '#e8d9b0');
            line([[hand(1)[0], hand(1)[1] + f.bob], [-45, y(13)], [-50, y(1)]], 1.6, '#8a5a2a', 0.6);
            // The hull, in front of his shins.
            poly([[-47, y(15)], [38, y(15)], [58, y(18)], [44, y(3)], [30, y(-3)], [-36, y(-3)], [-46, y(3)]], '#f4f4f4', 1.1);
            poly([[-45.5, y(7)], [47, y(7)], [43, y(3)], [-44, y(3)]], '#2b62c9');
            line([[-45, y(13.5)], [40, y(13.5)]], 1, '#c9935a');
          });
          water(sea + 2, -t * 26);
          for (let i = 0; i < 12; i++) { // bow wave and wake
            const k = wrap(t * 1.8 + i / 12, 1);
            oval(52 - k * 20, 2 + Math.sin(k * Math.PI) * 5, 2.2 - k, 1.6 - k * 0.8, '#fff');
            oval(-48 - k * 26, 1 + Math.sin(i * 3) * 1.2, 2.5 - k * 2, 1, '#e8f6ff');
          }
        },

        surfing() {
          const roll = f.speed * 34;
          // The wave behind: a wall of water with a curling lip that rolls along.
          const crest = (x) => 50 + Math.sin((x + roll) / 30) * 9 + clamp((-x - 6) / 40) * 26;
          const xs = Array.from({ length: 41 }, (_, i) => left + (i * (right - left)) / 40);
          poly([[left, -40], ...xs.map((x) => [x, crest(x)]), [right, -40]], '#1f6fb0');
          poly([[left, -40], ...xs.map((x) => [x, crest(x) * 0.62 - 3]), [right, -40]], '#2b8fd0');
          poly([[left, -40], ...xs.map((x) => [x, crest(x) * 0.3 - 4]), [right, -40]], '#45b6dc');
          line(xs.map((x) => [x, crest(x)]), 2.6, '#dff6ff');
          for (let i = 0; i < 26; i++) {
            const x = left + wrap(i * 37 + roll * 1.3, right - left);
            oval(x, crest(x) + Math.sin(i * 5 + t * 9) * 2.5, 2.6 + (i % 3), 2 + (i % 2), i % 4 ? '#fff' : '#bfe8f8');
            line([[x, crest(x) * (0.35 + (i % 5) * 0.11)], [x + 9, crest(x) * (0.35 + (i % 5) * 0.11) + 3]], 0.8, '#9fdcf0');
          }
          // The board under his feet, tilting with him.
          turned(f.tilt, f.x, f.y + 4, () => {
            const p = (x, y) => [f.x + x, f.y + y];
            poly([p(-34, 2), p(-27, 4.4), p(8, 4.8), p(27, 4.2), p(40, 8), p(31, -0.5), p(8, -4), p(-26, -3.4), p(-33, -1)], '#f9d56e', 1.3);
            line([p(-28, -0.2), p(28, 0.8)], 2.2, '#e8505b');
            line([p(-29, 2.8), p(24, 3.2)], 0.9, '#fff6d0');
            poly([p(-27, -3), p(-18, -3.4), p(-30, -11)], '#2a2e38', 0.8);
            athlete(f.x, f.y + 2);
          });
          // White water under the board, and spray off the tail.
          if (f.high < 8) for (let i = 0; i < 20; i++) {
            const k = wrap(t * 2.4 + i / 20, 1);
            oval(f.x - 26 - k * 40, f.y - 1 + Math.sin(k * Math.PI) * (4 + (i % 5) * 3), 3 - k * 2.4, 2.4 - k * 1.8, '#fff');
          }
          for (let i = -1; i < 9; i++) {
            const x = left + wrap(i * 21 - roll * 2, right - left + 20) - 10;
            oval(x, -9 - (i % 3) * 4, 8, 2.2, '#bfe8f8');
          }
          band(-7 - Math.sin(t * 5), '#2b8fd0', null, f.high > 8 ? 0.55 : 0.2);
        },

        canoe() {
          const bob = f.bob;
          const surface = 5;
          // A gate drifting past behind him.
          const gate = left + wrap(-t * 34 + 40, right - left + 60) - 30;
          line([[gate - 9, 72], [gate + 15, 72]], 0.7, '#555c70');
          for (const [dx, scale] of [[-6, 1], [12, 0.8]]) {
            for (let i = 0; i < 6; i++) line([[gate + dx, 32 + i * 5 * scale], [gate + dx, 32 + (i + 1) * 5 * scale]], 2.4, i % 2 ? '#fff' : '#2fae52');
            line([[gate + dx, 32 + 30 * scale], [gate + dx, 72]], 0.5, '#555c70');
          }
          water(surface + 8, -t * 44);
          // x to the right of the screen is forwards, so a paddle point is (z, y).
          const [a, b] = f.blades.map((p) => [p[2], p[1] + bob * 0.5]);
          const mid = [f.hub[2], f.hub[1] + bob * 0.5];
          const half = (end, colour, shade) => {
            const dx = end[0] - mid[0], dy = end[1] - mid[1], long = Math.hypot(dx, dy) || 1;
            const u = [dx / long, dy / long];
            const p = (along, off) => [end[0] + u[0] * along - u[1] * off, end[1] + u[1] * along + u[0] * off];
            line([mid, p(-1, 0)], 1.7, '#d8dce8', 0.7);
            // A spoon blade.
            poly([p(-3, 1.2), p(1, 4), p(8, 4.8), p(12, 3), p(13, 0), p(11, -3.2), p(5, -4.2), p(0, -3), p(-3, -1.2)], colour, 1);
            poly([p(0, 0.6), p(5, 2.6), p(10, 1.6), p(10, 0.4), p(3, -0.2)], shade);
            line([p(-3, 0), p(10, 0)], 0.7, '#fff');
          };
          half(a, '#b01e2e', '#d9505c'); // the far one
          athlete(0, bob * 0.5);
          // Hull and deck, over his legs.
          const y = (v) => v + bob * 0.5;
          poly([[-47, y(15)], [-30, y(17)], [-9, y(17)], [-6, y(14)], [9, y(14)], [13, y(18)], [30, y(16)], [57, y(11)], [40, y(3)], [14, y(0)], [-24, y(0)], [-40, y(4)]], '#f9d71c', 1.2);
          poly([[-44, y(8)], [50, y(8)], [38, y(3.5)], [-37, y(4.5)]], '#e8a01c');
          line([[-42, y(13.6)], [-10, y(15.4)]], 0.9, '#fff3a0');
          line([[14, y(16.2)], [48, y(11.8)]], 0.9, '#fff3a0');
          text('10', X(30), Y(y(12)), INK, 1, 'center');
          half(b, '#e8505b', '#ff9aa2'); // the near one
          line([a.map((v, i) => lerp(mid[i], v, 0.42)), b.map((v, i) => lerp(mid[i], v, 0.42))], 1.7, '#d8dce8', 0.7);
          fist(hand(0), 2.6);
          fist(hand(1), 2.6);
          band(surface, '#2b7fc9', null, 0.62);
          ripples(surface, -t * 44, '#e8f6ff', 17, 8);
          ripples(surface - 9, -t * 62, '#7fc4ee', 27, 9);
          for (const end of [a, b]) {
            if (end[1] > surface + 4) continue;
            for (let i = 0; i < 9; i++) oval(end[0] + Math.cos(i * 2.1 + t * 20) * (3 + (i % 3) * 3), surface + Math.abs(Math.sin(i * 1.7 + t * 14)) * 6, 1.4, 1.4, '#fff');
          }
          for (let i = 0; i < 8; i++) { const k = wrap(t * 1.5 + i / 8, 1); oval(52 - k * 26, surface + Math.sin(k * Math.PI) * 3, 2 - k, 1.4 - k, '#fff'); }
        },

        rowing() {
          const surface = 4, drift = t * 34; // she faces the stern: the water runs on to the right
          const lane = left + wrap(t * 30, 70);
          for (let x = lane - 70; x < right + 10; x += 70) { oval(x, 22, 3.4, 3.4, '#e8505b', 0.7); line([[x - 8, 22], [x + 8, 22]], 0.5, '#9fd0f4'); }
          water(surface + 12, drift);
          const rig = [f.rig.z, f.rig.y], grip = [f.handle.z, f.handle.y];
          const tip = [f.blade.z, f.blade.y];
          const oar = (lift, colour, inside, outside) => {
            const g = [grip[0], grip[1] + lift], r = [rig[0], rig[1] + lift], e = [tip[0], tip[1] + lift];
            line([g, r], 1.8, inside, 0.7);
            line([r, e], 1.6, outside, 0.7);
            const dx = e[0] - r[0], dy = e[1] - r[1], long = Math.hypot(dx, dy) || 1, u = [dx / long, dy / long];
            const p = (along, off) => [e[0] + u[0] * along - u[1] * off, e[1] + u[1] * along + u[0] * off];
            // A hatchet blade: flat when it goes back through the air.
            const w = lerp(2, 5.6, f.wet);
            poly([p(-4, 0.8), p(1, w * 0.8), p(10, w), p(11, -w * 0.9), p(2, -w * 0.7), p(-4, -0.8)], colour, 1);
            poly([p(3, w * 0.45), p(9, w * 0.6), p(9, -w * 0.1), p(3, -w * 0.1)], '#fff');
          };
          oar(9, '#8c2f35', '#8a8aa6', '#a8acbc'); // the far one, up and away
          // Seat and rail.
          line([[-18, 9.5], [14, 9.5]], 1.2, '#8a8aa6');
          poly([[f.x - 7, 12], [f.x + 4, 12], [f.x + 3, 9], [f.x - 6, 9]], '#2a2e38', 0.6);
          athlete(f.x, 0);
          // A long, narrow shell with pointed ends.
          poly([[-66, 11], [-30, 11.5], [34, 11], [66, 9], [44, 3], [10, 1], [-30, 1.5], [-52, 4]], '#e8e8f0', 1.2);
          poly([[-60, 8], [58, 8], [45, 4.5], [-50, 5]], '#e8505b');
          line([[-62, 10.2], [32, 10.2]], 0.8, '#fff');
          line([[f.rig.z - 7, 10], [rig[0], rig[1]], [f.rig.z + 8, 10]], 1.2, '#c9c9d6', 0.5);
          band(surface, '#2b7fc9', null, 0.66);
          ripples(surface, drift, '#e8f6ff', 19, 8);
          oar(0, '#f9d56e', '#c9935a', '#f4f4f4');
          oval(rig[0], rig[1], 1.6, 1.6, '#2a2e38', 0.5);
          fist(hand(1), 2.6);
          if (f.wet > 0.5) { // the tip of the blade is under
            ctx.globalAlpha = 0.6;
            oval(tip[0] + (tip[0] - rig[0]) * 0.12, tip[1] - 3, 9, 4, '#2b7fc9');
            ctx.globalAlpha = 1;
          }
          ripples(surface - 10, drift * 1.4, '#7fc4ee', 29, 9);
          if (f.wet > 0.2) for (let i = 0; i < 10; i++) oval(tip[0] + Math.cos(i * 2 + t * 17) * (3 + (i % 3) * 3), surface + Math.abs(Math.sin(i * 1.9 + t * 11)) * 5 * f.wet, 1.3, 1.3, '#fff');
          for (let i = 1; i < 4; i++) ring(tip[0] + 14 + i * 12, surface - 6, 4 + i, 1.4, 0.6, '#bfe6ff');
        },

        diving() {
          const surface = f.surface, deck = surface + 5;
          // The hall behind, with its tiles.
          for (let y = deck + 14; y < 190; y += 16) line([[left, y], [right, y]], 0.4, '#25254a');
          for (let x = -70; x < 70; x += 16) line([[x, deck], [x, 190]], 0.4, '#25254a');
          // The tower and its platform.
          for (const x of [-52, -42]) line([[x, deck], [x, f.platform - 3]], 2.4, '#9a9ab0', 0.8);
          for (let y = deck + 6; y < f.platform - 6; y += 12) line([[-52, y], [-42, y + 8]], 1, '#7a7a94');
          poly([[-58, f.platform], [-15, f.platform], [-15, f.platform - 4], [-58, f.platform - 4]], '#c9c9d6', 1);
          line([[-34, f.platform - 0.8], [-16, f.platform - 0.8]], 1.4, '#2b62c9');
          // The pool: the water seen through its side, between two tiled walls.
          const bottom = surface - 36, from = -34, to = 52;
          poly([[from, surface], [to, surface], [to, bottom], [from, bottom]], '#2b8fd0');
          poly([[from, surface - 18], [to, surface - 18], [to, bottom], [from, bottom]], '#1f6fb0');
          for (let x = from + 8; x < to; x += 12) line([[x, bottom + 1], [x, bottom + 7]], 0.6, '#4a9bd6');
          line([[from, bottom + 7], [to, bottom + 7]], 0.6, '#4a9bd6');
          line([[from + 4, bottom + 2.5], [to - 4, bottom + 2.5]], 2, '#12466e'); // the lane line
          if (f.shown > 0.01) {
            ctx.globalAlpha = f.shown;
            athlete(f.x, f.y);
            ctx.globalAlpha = 1;
          }
          // The water in front of whatever is under it.
          ctx.globalAlpha = 0.55;
          poly([[from, surface], [to, surface], [to, bottom], [from, bottom]], '#2b8fd0');
          ctx.globalAlpha = 1;
          for (let i = 0; i < 9; i++) {
            const x = from + 3 + wrap(i * 23 + t * 9, to - from - 12);
            line([[x, surface - 3 - (i % 3) * 7], [x + 6, surface - 3 - (i % 3) * 7]], 0.8, '#9fdcf0');
          }
          const swell = Array.from({ length: 30 }, (_, i) => [from + (i * (to - from)) / 29, surface + Math.sin(i * 1.1 + t * 4) * 0.8]);
          line(swell, 1.6, '#e8f8ff');
          // Walls and the deck around the pool.
          for (const [x0, x1] of [[left, from], [to, right]]) {
            poly([[x0, deck], [x1, deck], [x1, bottom - 5], [x0, bottom - 5]], '#d8d8e4');
            for (let y = deck - 7; y > bottom - 5; y -= 7) line([[x0, y], [x1, y]], 0.5, '#a8a8c0');
            for (let x = x0 + 7; x < x1; x += 9) line([[x, deck], [x, bottom - 5]], 0.5, '#a8a8c0');
          }
          for (const x of [from, to]) poly([[x - 3, deck + 1.5], [x + 3, deck + 1.5], [x + 3, surface - 1], [x - 3, surface - 1]], '#f4f4f4', 0.8);
          poly([[from, bottom], [to, bottom], [to, bottom - 5], [from, bottom - 5]], '#d8d8e4');
          line([[to - 8, deck + 12], [to - 8, surface - 14]], 1.2, '#cfd3dc', 0.5);
          line([[to - 1, deck + 12], [to - 1, deck]], 1.2, '#cfd3dc', 0.5);
          for (let y = surface - 12; y < surface; y += 5) line([[to - 8, y], [to - 3, y]], 0.9, '#cfd3dc');
          if (f.splash) {
            const k = f.splash.t, x = f.splash.x;
            if (k < 0.6) {
              for (let i = 0; i < 22; i++) {
                const side = (i % 2 ? 1 : -1) * (3 + (i % 6) * 3.2), up = 46 + (i % 5) * 14;
                oval(x + side * k * 1.7, surface + Math.max(0, up * k - 105 * k * k), 2.6 - k * 3, 2.6 - k * 3, i % 3 ? '#fff' : '#bfe8f8');
              }
              const tall = Math.sin(clamp(k / 0.5) * Math.PI) * 19;
              poly([[x - 7, surface], [x - 2, surface + tall], [x, surface + tall * 0.45], [x + 3, surface + tall * 0.8], [x + 7, surface]], '#dff6ff');
              for (let i = 0; i < 12; i++) ring(x + Math.sin(i * 2.7) * 7, surface - 4 - i * 2.2 * clamp(k * 2.5), 1.2, 1.2, 0.5, '#dff6ff');
            }
            for (const late of [0, 0.25]) {
              const r = (k - late) * 30;
              if (r > 2 && r < 27) ring(x, surface, r, r * 0.16, 0.9, '#e8f8ff');
            }
          }
        },

        swimming() {
          const surface = 34;
          const scroll = -t * 34;
          // The rope of the far lane.
          const rope = (y, r, speed) => {
            line([[left, y], [right, y]], 0.5, '#9ab');
            for (let i = -1; i * 9 < right - left + 18; i++) {
              const x = left + wrap(i * 9 + speed, right - left + 18) - 9;
              oval(x, y, r, r, Math.floor(wrap(i, 8) / 4) ? '#f4f4f4' : '#e8505b', 0.6);
            }
          };
          band(surface + 19, '#2b8fd0');
          rope(surface + 19, 2.4, scroll * 0.7);
          band(surface, '#2b8fd0');
          ripples(surface + 6, scroll * 0.8, '#7fc4ee', 25);
          // Bare back and feet, and a cap in the team color.
          athlete(f.x, f.y, {
            ...look, headband: false, hair: look.kit.shirt, number: '', country: '',
            kit: { ...look.kit, shirt: look.skin, stripe: look.skin, shoe: look.skin },
          });
          band(surface - 1, '#1f78bc', null, 0.48); // what is under the surface
          band(surface - 18, '#1d5f96', null, 0.55);
          const swell = Array.from({ length: 34 }, (_, i) => { const x = left + (i * (right - left)) / 33; return [x, surface + Math.sin((x - scroll) / 5) * 1.1]; });
          line(swell, 1.4, '#e8f8ff');
          for (let i = 0; i < 16; i++) { // the kick
            const k = wrap(t * 2.2 + i / 16, 1);
            oval(-30 - k * 24, surface + Math.sin(k * Math.PI) * (3 + (i % 4) * 2.5) - 1, 2.6 - k * 2, 2.2 - k * 1.7, '#fff');
          }
          for (let i = 0; i < 2; i++) { // where each hand goes in
            const h = hand(i);
            if (Math.abs(h[1] - surface) < 7) for (let j = 0; j < 8; j++) oval(h[0] + Math.cos(j * 2.3) * (2 + (j % 3) * 2), surface + Math.abs(Math.sin(j + t * 13)) * 6, 1.3, 1.3, '#fff');
          }
          for (let i = 0; i < 9; i++) {
            const x = left + wrap(i * 31 + scroll * 1.5, right - left);
            ring(x, surface - 9 - wrap(i * 7 - t * 12, 20), 1.1, 1.1, 0.5, '#cfeeff');
          }
          rope(surface - 33, 3.4, scroll * 1.3);
        },

        cycling() {
          floor(0, '#a9743f', '#d9a86a');
          for (let i = -1; i * 26 < right - left + 26; i++) {
            const x = left + wrap(i * 26 - t * 150, right - left + 52) - 26;
            line([[x, -2.5], [x - 5, -14]], 0.8, '#8a5a2e');
            line([[x + 9, 62], [x + 24, 62]], 0.7, '#3b3b66');
          }
          line([[left, 40], [right, 40]], 3, '#2b62c9');
          line([[left, 36], [right, 36]], 1.4, '#e8505b');
          const R = 14, rear = [-22, R], front = [31, R], crank = [f.crank.z, f.crank.y];
          const seat = [-5, 25.5], head = [24, 30], bar = [29, 34];
          for (const [x, y] of [rear, front]) {
            ring(x, y, R, R, 3.6, INK);
            ring(x, y, R - 2.2, R - 2.2, 1.2, '#cfd3dc');
            for (let i = 0; i < 6; i++) {
              const g = f.wheel + (i * Math.PI) / 3;
              line([[x, y], [x + Math.cos(g) * (R - 2.6), y + Math.sin(g) * (R - 2.6)]], 0.5, '#8a8aa6');
            }
            oval(x, y, 2, 2, '#cfd3dc', 0.7);
          }
          const pedal = (i) => {
            const g = f.angle + (i ? 0 : Math.PI);
            return [crank[0] + Math.cos(g) * f.crank.r, crank[1] + Math.sin(g) * f.crank.r - 1];
          };
          const arm = (i, color) => {
            const p = pedal(i);
            line([crank, p], 1.6, color, 0.6);
            line([[p[0] - 3, p[1]], [p[0] + 3.5, p[1]]], 1.8, '#2a2e38', 0.5);
          };
          arm(0, '#8a8aa6'); // the far one
          const tube = (a, b, wide = 2.6) => line([a, b], wide, '#e8505b', 0.8);
          tube(rear, crank, 2);
          tube(rear, seat, 2);
          tube(crank, seat);
          tube(seat, head);
          tube(crank, head);
          tube(head, front, 2.2);
          line([seat, [seat[0] - 1, seat[1] + 2.5]], 1.8, '#cfd3dc', 0.6);
          poly([[seat[0] - 8, seat[1] + 3.5], [seat[0] + 5, seat[1] + 3.5], [seat[0] + 1, seat[1] + 1], [seat[0] - 7, seat[1] + 1.6]], '#2a2e38', 0.8);
          line([head, [bar[0] - 2, bar[1] - 1], [bar[0] + 3, bar[1]], [bar[0] + 5, bar[1] - 4], [bar[0] + 2, bar[1] - 7]], 1.8, '#2a2e38', 0.6);
          athlete(0, 0);
          oval(crank[0], crank[1], 4.2, 4.2, '#cfd3dc', 0.8);
          oval(crank[0], crank[1], 1.8, 1.8, '#4a5268');
          arm(1, '#cfd3dc');
          fist(hand(1), 2.5);
        },

        poleVault() {
          track();
          // The bar on its stands and the mat behind them.
          const bar = 18, high = 72;
          mat(24, 82, 14);
          for (const [x, y] of [[bar - 3, high], [bar + 4, high + 4]]) line([[x, 0], [x, y + 5]], 1.8, '#d8dce8', 0.7);
          poly([[-7, 0], [3, 0], [3, -3], [-3, -3]], '#4a5268', 0.6); // the box
          const grip = hand(1);
          let tip, end, bow = [0, 0];
          if (f.stage === 'run') {
            // Carried: held near its end, the rest ahead, coming down towards the box.
            const rear = hand(1), fore = hand(0);
            const carried = Math.atan2(fore[1] - rear[1], fore[0] - rear[0]);
            const high0 = lerp(0.62, 0.05, clamp((f.u - 0.2) / 1.1));
            const toBox = Math.atan2(0 - fore[1], 0 - fore[0]);
            const g = lerp(Math.max(carried, high0), toBox, f.ready * f.ready);
            end = rear;
            tip = [rear[0] + Math.cos(g) * f.length, Math.max(0, rear[1] + Math.sin(g) * f.length)];
            tip = [lerp(tip[0], 0, f.ready ** 3), lerp(tip[1], 0, f.ready ** 3)];
          } else if (f.stage === 'bend') {
            tip = [0, 0];
            end = grip;
            const dx = end[0], dy = end[1], long = Math.hypot(dx, dy) || 1;
            bow = [(dy / long) * f.bend * 24, (-dx / long) * f.bend * 24];
          } else {
            // Let go, it straightens and falls back the way he came.
            const g = lerp(1.35, Math.PI - 0.04, f.fall * f.fall);
            tip = [0, 0];
            end = [Math.cos(g) * f.length, Math.sin(g) * f.length];
          }
          const pole = () => {
            const mid = [(tip[0] + end[0]) / 2 + bow[0], (tip[1] + end[1]) / 2 + bow[1]];
            const curve = Array.from({ length: 15 }, (_, i) => {
              const k = i / 14, a = (1 - k) ** 2, b = 2 * k * (1 - k), c = k * k;
              return [a * tip[0] + b * mid[0] + c * end[0], a * tip[1] + b * mid[1] + c * end[1]];
            });
            line(curve, 1.9, '#f9d56e', 0.8);
            line(curve.slice(11), 2.1, '#2a2e38');
          };
          if (f.stage === 'away') pole();
          athlete();
          if (f.stage !== 'away') {
            pole();
            fist(hand(1), 2.4);
            fist(hand(0), 2.4);
          }
          line([[bar - 3, high], [bar + 4, high + 4]], 1.8, '#e8505b', 0.7);
        },

        highJump() {
          track();
          mat(8, 74, 15);
          const near = [-3, 54], far = [7, 61];
          const shake = f.shake ? Math.sin(t * 40) * 0.5 : 0;
          line([[far[0], 12], [far[0], far[1] + 5]], 1.8, '#a8acbc', 0.7);
          athlete();
          line([[near[0], 0], [near[0], near[1] + 5]], 2, '#e8ecf4', 0.7);
          line([[near[0], near[1] + shake], [far[0], far[1] + shake]], 2, '#f9d56e', 0.7);
          for (const k of [0.25, 0.6]) line([[lerp(near[0], far[0], k), lerp(near[1], far[1], k) + shake], [lerp(near[0], far[0], k + 0.12), lerp(near[1], far[1], k + 0.12) + shake]], 2, '#e8505b');
        },
      };

      // Track and landing mat of the two jumps.
      function track() {
        floor(0, '#bd4d33', '#f3e9dc');
        for (let x = Math.floor(left / 24) * 24; x < right + 24; x += 24) line([[x, -3], [x - 4, -9]], 0.9, '#d97058');
      }
      function mat(from, to, high) {
        poly([[from, high], [to, high], [to, 0], [from, 0]], '#2b62c9', 1);
        poly([[from + 1, high - 1], [to - 1, high - 1], [to - 1, high - 4], [from + 1, high - 4]], '#74acdf');
        for (let x = from + 14; x < to; x += 15) line([[x, high - 5], [x, 1]], 0.8, '#1f4a9a');
      }

      // ---------- The newest scenes ----------
      Object.assign(scenes, {
        basketball() {
          floor(0, '#9c6334', '#e0a862');
          for (let x = -60; x < 110; x += 18) line([[x, -1], [x - 4, -10]], 0.8, '#83502a');
          const { x: rx, y: ry } = f.rim;
          // Pole, board seen edge-on and the rim sticking out of it.
          line([[rx + 22, 0], [rx + 22, ry + 6]], 3, '#8890a0', 0.8);
          line([[rx + 22, ry + 4], [rx + 14, ry + 6]], 2.4, '#8890a0', 0.6);
          poly([[rx + 11, ry - 5], [rx + 15, ry - 5], [rx + 15, ry + 26], [rx + 11, ry + 26]], '#e8eef6', 1);
          ring(rx, ry, 10, 3, 1.4, '#8a2f10');
          const ball = () => {
            const b = f.ball;
            oval(b.x, b.y, 5, 5, '#e8772e', 0.9);
            turned(b.turn, b.x, b.y, () => {
              line([[b.x - 4.6, b.y], [b.x + 4.6, b.y]], 0.7, '#7a3412');
              line([[b.x, b.y - 4.6], [b.x, b.y + 4.6]], 0.7, '#7a3412');
            });
            oval(b.x - 1.8, b.y + 1.8, 1.1, 1.1, '#ffb070');
          };
          if (f.behind) ball();
          const swing = f.net === null ? 0 : Math.sin(f.net * 20) * 3.5 * (1 - f.net);
          const drop = f.net === null ? 0 : Math.sin(f.net * Math.PI) * 4;
          for (let i = -2; i <= 2; i++) {
            line([[rx + i * 4.6, ry - 1], [rx + i * 2.4 + swing, ry - 14 - drop]], 0.6, '#fff');
            if (i < 2) line([[rx + i * 4.6, ry - 1], [rx + (i + 1) * 2.4 + swing, ry - 14 - drop]], 0.5, '#c9d1dc');
          }
          // The near half of the rim goes over the ball.
          ctx.beginPath();
          ctx.ellipse(X(rx), Y(ry), 10 * S, 3 * S, 0, 0, Math.PI);
          ctx.lineWidth = Math.max(1, 2 * S);
          ctx.strokeStyle = '#f0561c';
          ctx.stroke();
          line([[rx + 9, ry], [rx + 12, ry]], 2, '#f0561c');
          athlete();
          if (!f.behind) ball();
        },

        skate() {
          const { edge, deep } = Showcase.PIPE;
          const surface = [];
          for (let i = -26; i <= 26; i++) surface.push([(i / 26) * edge, Showcase.pipeHeight((i / 26) * edge)]);
          floor(-8, '#4a4560', '#6a6488');
          poly([[left, deep], ...surface, [right, deep], [right, -8], [left, -8]], '#8a5a34', 1);
          for (let x = -112; x <= 112; x += 16) {
            const top = Math.abs(x) > edge ? deep : Showcase.pipeHeight(x);
            line([[x, top - 3], [x, -8]], 1.4, '#6e4426');
          }
          line([[left, deep], ...surface, [right, deep]], 1.8, '#e8c58f');
          for (const s of [-1, 1]) oval(s * edge, deep, 2, 2, '#e4ebf7', 0.7);
          // Board and skater tip together, around the wheels.
          turned(f.tilt, f.x, f.y, () => {
            const y = f.y + 5.5, long = 17 * f.long;
            for (const s of [-1, 1]) {
              oval(f.x + s * long * 0.65, f.y + 2.4, 2.4, 2.4, '#10101c');
              oval(f.x + s * long * 0.65, f.y + 2.4, 1.4, 1.4, '#f4f4f4');
            }
            line([[f.x - long - 4 * f.long, y + 2.6], [f.x - long, y], [f.x + long, y], [f.x + long + 4 * f.long, y + 2.6]], 2.4, '#d9283c', 0.7);
            athlete(f.x, f.y + 6);
          });
        },
      });

      scenes[id]();
      if (f.dim) { // back to the start of the run
        ctx.globalAlpha = clamp(f.dim);
        rect(box.x, box.y, box.w, box.h, '#0d0d1f');
        ctx.globalAlpha = 1;
      }
      return cue;
    }

    return { draw };
  }

  root.ShowcaseArt = { create, FRAMING };
})(this);
