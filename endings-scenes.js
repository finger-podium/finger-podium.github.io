// The animated scenes of the endings: three little shorts per ending, each with a gag
// that comes from the way the game was played. Pure drawing: the screen module
// (endings-ui.js) gives the stage and the clock. TEMPORARY with ?ending, like ?debug.
(function (root) {
  'use strict';

  const INK = '#180a28', GOLD = '#ffd23f';
  const clamp = (k) => Math.min(1, Math.max(0, k));
  const smooth = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
  // 0 before `a`, 1 after `b`, eased in between.
  const ease = (t, a, b) => smooth((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const RIGHT = Math.PI / 2, LEFT = -Math.PI / 2, FRONT = Math.PI;

  function create({ view, avatar, look, tr, fill, facts }) {
    const { ctx, rect, text } = view;
    const K = () => root.Poses.kinds;
    const SKIN = ['#e0a070', '#c88a5a', '#8a5a3a', '#f0c8a0'];
    const HAIR = ['#3a2418', '#111', '#8a5a2a', '#d8b060'];
    const KITS = ['BRA', 'JPN', 'ITA', 'FRA', 'KEN', 'GER'];

    const who = (i, extra = {}) => ({
      ...look(), skin: SKIN[i % 4], hair: HAIR[(i + 1) % 4], kit: root.Countries.byId(KITS[i % 6]).kit,
      name: '', number: '', headband: false, ...extra,
    });
    const suit = (shirt = '#2a2a3a', hair = '#222') => ({
      ...look(), hair, name: '', number: '', headband: false,
      kit: { shirt, stripe: shirt, short: '#1a1a28', shoe: '#111', ink: '#10182c' },
    });
    const coat = () => ({
      ...look(), hair: '#5a4a3a', name: '', number: '', headband: false,
      kit: { shirt: '#f4f4f4', stripe: '#cfd6e0', short: '#aab4c4', shoe: '#555', ink: '#10182c' },
    });
    const statueLook = () => {
      const base = look();
      const kit = Object.fromEntries(Object.entries(base.kit).map(([k, v]) => [k, typeof v === 'string' ? '#9aa0aa' : v]));
      return { ...base, kit, skin: '#9aa0aa', hair: '#767c88', name: '', number: '' };
    };
    const older = (k) => {
      const from = look().hair;
      return { ...look(), hair: mix(from, '#eeeeee', k) };
    };
    const mix = (a, b, f) => {
      const p = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
      const m = (i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * clamp(f));
      return `rgb(${m(0)},${m(1)},${m(2)})`;
    };

    // ---------- Poses ----------
    const stand = () => ({ speed: 0 });
    const walk = (t, speed = 1.6) => ({ move: K().run(t * speed, 0.7) });
    const sprint = (t) => ({ move: K().run(t * 3.2, 1.2) });
    const wave = (t) => ({ move: K().balance(Math.sin(t * 9) * 0.5) });
    const cheer = () => ({ move: K().balance(0) });
    const fallen = (k) => ({ move: K().flop(0, k * 1.5) });
    const sit = (t = 0) => ({ move: K().lotus(Math.sin(t * 2) * 0.8) });
    const lift = (squat, up) => ({ move: K().press(squat, up) });

    // One actor, feet on the floor at dx from the centre.
    function actor(g, dx, pose, o = {}) {
      const s = o.s || g.S * 0.6;
      let y = g.floor + 4 - (o.up || 0);
      const lying = pose.move && pose.move.roll ? Math.abs(pose.move.roll) / 1.5 : 0;
      y += 30 * s * lying;
      avatar.draw(ctx, Math.round(g.cx + dx), Math.round(y), s, o.who || look(), pose, o.yaw === undefined ? FRONT : o.yaw);
      return { x: g.cx + dx, top: g.floor - 62 * s - (o.up || 0), s };
    }
    // A speech bubble whose tail points down to (x, y).
    function say(g, x, y, str, o = {}) {
      const phrase = o.raw ? str : tr(str);
      const lines = [];
      let line = '';
      for (const word of phrase.split(' ')) {
        if ((line + ' ' + word).trim().length * 4 > (o.w || 84)) { lines.push(line); line = word; } else line = (line + ' ' + word).trim();
      }
      lines.push(line);
      const w = Math.max(...lines.map((l) => l.length * 4)) + 8, h = lines.length * 8 + 6;
      const bx = Math.round(Math.min(g.x + g.w - w - 2, Math.max(g.x + 2, x - w / 2))), by = Math.max(g.y + 1, Math.round(y - h - 6));
      rect(bx - 1, by - 1, w + 2, h + 2, INK); rect(bx, by, w, h, o.fill || '#fff');
      rect(Math.round(x) - 1, by + h, 5, 3, INK); rect(Math.round(x), by + h, 3, 2, o.fill || '#fff');
      lines.forEach((l, i) => text(l, bx + 4, by + 4 + i * 8, o.color || '#1a1030', 1));
    }
    const shows = (t, a, b = 1e9) => t >= a && t < b;
    const confetti = (g, t, n = 40, from = 0) => {
      for (let i = 0; i < n; i++) {
        const k = (t - from) * 0.5 + hash(i) * 2;
        if (t < from) return;
        const x = g.x + hash(i + 9) * g.w + Math.sin(k * 6 + i) * 6, y = g.y + ((k % 2) / 2) * g.h;
        rect(Math.round(x), Math.round(y), 2, 2, ['#ffd23f', '#e8505b', '#5be37d', '#7ad0ff', '#fff'][i % 5]);
      }
    };
    const flashes = (g, t, n = 10) => {
      for (let i = 0; i < n; i++) {
        if (Math.floor(t * 6 + i * 3) % 6) continue;
        const x = g.x + hash(i) * (g.w - 8) + 4, y = g.floor - 18 - hash(i + 3) * 60;
        rect(x - 2, y, 5, 1, '#fff'); rect(x, y - 2, 1, 5, '#fff');
      }
    };
    const plate = (x, y, w, h, tone = '#6a6a7a') => { rect(x - 1, y - 1, w + 2, h + 2, INK); rect(x, y, w, h, tone); rect(x, y, w, 1, '#ffffff55'); };
    const board = (x, y, w, lines, tone = GOLD) => {
      const need = Math.max(...lines.map((l) => l.length * 4)) + 8;
      if (need > w) { x -= Math.round((need - w) / 2); w = need; }
      const h = lines.length * 9 + 5;
      rect(x - 1, y - 1, w + 2, h + 2, INK); rect(x, y, w, h, '#241750'); rect(x, y, w, 2, tone);
      lines.forEach((l, i) => text(l, x + w / 2, y + 5 + i * 9, i ? '#fff' : tone, 1, 'center'));
    };
    const medal = (x, y, r = 2, tone = GOLD) => { rect(x - r, y - r, r * 2 + 1, r * 2 + 1, tone); rect(x - r, y - r, r * 2 + 1, 1, '#fff8c0'); };
    const stars = (x, y, t) => { for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1; rect(Math.round(x + Math.cos(a) * 9), Math.round(y + Math.sin(a) * 3), 2, 2, GOLD); } };
    const pigeon = (x, y, flap) => {
      rect(x, y, 8, 4, '#9aa0b0'); rect(x + 6, y - 3, 4, 4, '#8a90a0'); rect(x + 10, y - 2, 2, 1, '#f9a03a'); rect(x + 8, y - 2, 1, 1, '#111');
      rect(x + 1, y + (flap ? -3 : 3), 5, 2, '#7a8090'); rect(x + 2, y + 4, 1, 3, '#f9a03a'); rect(x + 5, y + 4, 1, 3, '#f9a03a');
    };
    const cone = (x, y) => { rect(x - 3, y - 8, 6, 8, '#ff8a3a'); rect(x - 2, y - 5, 4, 1, '#fff'); rect(x - 5, y - 1, 10, 2, '#cc5a1a'); };
    const hurdle = (x, y, down = 0) => {
      if (down) { rect(x - 8, y - 2, 16, 2, '#f4f4f4'); rect(x - 8, y - 2, 16, 1, '#e8505b'); return; }
      rect(x - 8, y - 12, 16, 3, '#f4f4f4'); rect(x - 8, y - 12, 16, 1, '#e8505b'); rect(x - 7, y - 10, 1, 10, '#aab'); rect(x + 6, y - 10, 1, 10, '#aab');
    };

    const names = () => (facts().name || 'YOU');
    const sweat = (x, y, t) => { for (let i = 0; i < 2; i++) rect(Math.round(x + (i ? 9 : -9)), Math.round(y + ((t * 20 + i * 6) % 10)), 1, 2, '#7ad0ff'); };

    // ---------- The scenes: each {bg, text, dur, draw(g, t)} ----------
    const scenes = {};

    // THE ROBOT -------------------------------------------------------------
    scenes.robot = [
      {
        bg: 'stadium', text: 'NEARLY EVERY GOLD ON THE FIRST TRY.',
        draw(g, t) {
          flashes(g, t, 14);
          actor(g, 0, wave(t), { s: g.S * 0.75 });
          for (const [dx, i] of [[-62, 0], [60, 1]]) {
            const a = actor(g, dx + (i ? 18 : -18) * (1 - ease(t, 0, 1.2)), stand(), { who: suit(i ? '#7a3a3a' : '#3a5a7a'), yaw: i ? LEFT : RIGHT, s: g.S * 0.5 });
            rect(a.x - 4 + (i ? -8 : 8), a.top + 22, 7, 5, '#222'); if (Math.floor(t * 5) % 3 === i) rect(a.x - 5 + (i ? -8 : 8), a.top + 20, 3, 3, '#fff');
          }
          if (shows(t, 1.4, 4)) say(g, g.cx - 50, g.floor - 62 * g.S * 0.5 - 6, 'FIRST TRY AGAIN?!');
          if (shows(t, 3.6)) say(g, g.cx + 6, g.floor - 62 * g.S * 0.75 + 6, 'BEEP.', { w: 30 });
        },
      },
      {
        bg: 'lab', text: 'THE FEDERATION WANTS TO OPEN YOU UP TO LOOK INSIDE.',
        draw(g, t) {
          rect(g.cx - 42, g.floor - 108, 4, 108, '#5a6a80'); rect(g.cx + 38, g.floor - 108, 4, 108, '#5a6a80'); rect(g.cx - 42, g.floor - 112, 84, 5, '#7a8aa0');
          const beam = g.floor - 104 + Math.round(((Math.sin(t * 3) + 1) / 2) * 100);
          rect(g.cx - 38, beam, 76, 2, '#9affd8'); rect(g.cx - 38, beam - 8, 76, 8, '#4cf0a822');
          actor(g, 0, stand(), { s: g.S * 0.75 });
          const sc = actor(g, -(g.w / 2 - 28), t < 3 ? walk(t) : stand(), { who: coat(), yaw: RIGHT, s: g.S * 0.55 });
          board(g.cx + g.w / 2 - 54, g.floor - 70, 48, [tr(Math.floor(t * 2) % 3 === 2 ? '???' : t < 3 ? 'SCANNING' : 'ROBOT?')], '#4cf0a8');
          if (shows(t, 3.2)) { say(g, sc.x + 6, sc.top, 'NO CIRCUITS?!', { w: 60 }); for (let i = 0; i < 4; i++) rect(Math.round(sc.x - 2 + i * 3), Math.round(sc.top - 4 - ((t * 14 + i * 5) % 12)), 2, 2, '#999'); }
        },
      },
      {
        bg: 'lab', text: 'NO CIRCUITS FOUND. YOU ARE JUST THAT GOOD.',
        draw(g, t) {
          const beat = Math.floor(t * 3) % 4;
          const lean = [0.5, 0, -0.5, 0][beat];
          actor(g, 0, { move: K().balance(lean) }, { s: g.S * 0.75 });
          if (shows(t, 0.4)) say(g, g.cx + 30, g.floor - 62 * g.S * 0.75 + 4, beat % 2 ? 'BOOP' : 'BEEP', { w: 30 });
          const sc = actor(g, -(g.w / 2 - 30), t < 3 ? stand() : cheer(), { who: coat(), yaw: RIGHT, s: g.S * 0.55 });
          if (shows(t, 2.2, 5.5)) say(g, sc.x + 6, sc.top, 'JUST THAT GOOD', { w: 60 });
          if (t > 3) { rect(Math.round(g.cx + g.w / 2 - 28), g.floor - 14 - Math.abs(Math.round(Math.sin(t * 5) * 3)), 8, 3, '#ccc'); }
        },
      },
    ];

    scenes.robot.push({
      bg: 'press', text: 'EVEN THE BARISTA IS NOT SURE.',
      draw(g, t) {
        rect(g.cx - 70, g.floor - 22, 140, 4, '#8a5a30'); rect(g.cx - 66, g.floor - 18, 132, 18, '#5a3a1a');
        const bar = actor(g, 34, stand(), { who: suit('#2a7a6a', '#8a5a2a'), yaw: LEFT, s: g.S * 0.6 });
        const h = actor(g, -34, t > 3.4 ? cheer() : stand(), { yaw: RIGHT, s: g.S * 0.6 });
        const can = t < 3 ? ease(t, 1, 2) : 1 - ease(t, 3, 3.4);
        rect(Math.round(g.cx + 10 - can * 28), g.floor - 30, 7, 8, '#c8c8d0'); rect(Math.round(g.cx + 17 - can * 28), g.floor - 28, 5, 2, '#c8c8d0');
        if (shows(t, 1.2, 3)) say(g, bar.x - 4, bar.top, 'OIL, AS ALWAYS?', { w: 60 });
        if (shows(t, 3.2)) say(g, h.x + 4, h.top, 'JUST WATER, PLEASE.', { w: 64 });
      },
    });

    // THE SCANDAL -----------------------------------------------------------
    // Four panels: the knock, the positive test, the medals taken back, the chocolate one.
    const chest = (cx, top, s) => ({ x: cx, y: Math.round(top + 62 * s * 0.5) });
    // One gold medal, round, outlined, with a bright rim, a shaded side and a relief in the middle.
    const coin = (x, y) => {
      x = Math.round(x); y = Math.round(y);
      for (let dy = -4; dy <= 4; dy++) { const w = Math.floor(Math.sqrt(4.4 * 4.4 - dy * dy)); rect(x - w, y + dy, w * 2 + 1, 1, INK); }
      for (let dy = -3; dy <= 3; dy++) { const w = Math.floor(Math.sqrt(3.4 * 3.4 - dy * dy)); rect(x - w, y + dy, w * 2 + 1, 1, '#ffd23f'); }
      rect(x - 2, y - 3, 3, 1, '#fff6c0'); rect(x - 3, y - 2, 1, 2, '#fff6c0');
      rect(x + 1, y + 3, 2, 1, '#b8841a'); rect(x + 3, y + 1, 1, 2, '#b8841a');
      rect(x - 1, y - 1, 3, 3, '#e8a818'); rect(x, y, 1, 1, '#fff6c0');
    };
    // A black ribbon and a cluster of big gold medals on the chest, n of them.
    const medals = (c, n, t = 0, k = 1, ribbon = 13) => {
      ctx.save(); ctx.translate(c.x, c.y); ctx.scale(k, k);
      rect(-6, -ribbon, 2, ribbon, '#111'); rect(5, -ribbon, 2, ribbon, '#111');
      for (let i = 0; i < n; i++) {
        const row = i < 3 ? 0 : 1, col = row ? i - 3 : i, per = row ? n - 3 : Math.min(n, 3);
        coin((col - (per - 1) / 2) * 7, row * 7 + Math.sin(t * 5 + i) * 0.6);
      }
      ctx.restore();
    };
    scenes.scandal = [
      {
        bg: 'gym', text: 'A KNOCK ON THE LOCKER ROOM DOOR.',
        draw(g, t) {
          const lw = Math.floor((g.w - 50) / 5);
          for (let i = 0; i < 5; i++) {
            const x = g.x + 4 + i * lw;
            rect(x, g.floor - 54, lw - 3, 54, '#4a5a80'); rect(x, g.floor - 54, lw - 3, 2, '#7a8ab0');
            rect(x + 3, g.floor - 44, lw - 9, 2, '#2a3454'); rect(x + 3, g.floor - 40, lw - 9, 2, '#2a3454'); rect(x + lw - 8, g.floor - 28, 2, 4, '#c8c8d0');
          }
          const dx = g.x + g.w - 34, open = t > 1.3;
          rect(dx - 1, g.floor - 58, 28, 58, INK); rect(dx, g.floor - 57, 26, 57, open ? '#1a1030' : '#8a5a30');
          if (!open) { rect(dx + 19, g.floor - 28, 3, 3, '#f9d56e'); if (Math.floor(t * 8) % 2 && t > 0.2) { rect(dx - 5, g.floor - 40, 2, 5, '#fff'); rect(dx - 9, g.floor - 36, 2, 4, '#fff'); } }
          const hero = actor(g, -26, stand(), { s: g.S * 0.8 });
          const c = chest(hero.x, hero.top, g.S * 0.8);
          medals(c, 5, t);
          if (shows(t, 0.3, 1.3)) say(g, dx + 6, g.floor - 62, 'KNOCK KNOCK', { w: 50 });
          if (open) {
            const dr = actor(g, lerp(g.w / 2 - 22, 14, ease(t, 1.3, 2.4)), t < 2.4 ? walk(t) : stand(), { who: coat(), yaw: LEFT, s: g.S * 0.65 });
            rect(Math.round(dr.x - 10), Math.round(dr.top + 24), 5, 7, '#f4f4f4'); rect(Math.round(dr.x - 10), Math.round(dr.top + 26), 5, 3, '#f9d56e');
            if (shows(t, 2.5)) say(g, dr.x, dr.top, 'DOPING CONTROL.', { w: 60 });
            if (t > 2.8) sweat(hero.x, hero.top + 18, t);
          }
        },
      },
      {
        bg: 'stadium', text: 'THEN THE TEST COMES BACK POSITIVE.',
        draw(g, t) {
          flashes(g, t, 12);
          plate(g.cx - 28, g.floor - 20, 56, 20, '#d8b640');
          const raise = ease(t, 0.2, 0.9), arm = (sd) => ({
            elbow: [sd * lerp(13.5, 19, raise), lerp(37, 54, raise), 0], hand: [sd * lerp(14, 23, raise), lerp(30, 71, raise), 0],
          });
          const hero = actor(g, 0, { move: root.Poses.make({ arms: [arm(-1), arm(1)] }) }, { s: g.S * 0.7, up: 20 });
          const c = chest(hero.x, hero.top, g.S * 0.7);
          medals(c, 5, t);
          const dr = actor(g, lerp(g.w / 2 + 10, 52, ease(t, 1.2, 2.4)), t > 1.2 && t < 2.4 ? walk(t) : stand(), { who: coat(), yaw: LEFT, s: g.S * 0.55 });
          if (t < 1.2) return;
          if (shows(t, 2.4, 3.6)) say(g, dr.x, dr.top, 'WE NEED TO TALK.', { w: 60 });
          if (t > 3.3) {
            const slam = ease(t, 3.3, 3.5), sh = t < 3.7 ? Math.round(Math.sin(t * 60) * 2) : 0;
            const sz = g.w < 200 ? 1 : 2, w = sz * 34 + 10, hh = sz * 8 + 8, x = g.x + 4 + sh, y = g.floor - hh - 6 + Math.round(lerp(-50, 0, slam));
            rect(x - 2, y - 2, w + 4, hh + 4, '#7a0a14'); rect(x, y, w, hh, '#e8303c');
            text(tr('POSITIVE'), x + w / 2, y + 4, '#fff', sz, 'center');
            sweat(hero.x, hero.top + 18, t);
          }
        },
      },
      {
        bg: 'night', text: 'THE OFFICIAL TAKES EVERY MEDAL BACK.',
        draw(g, t) {
          plate(g.cx - 40, g.floor - 20, 56, 20, '#6a6a7a');
          const hero = actor(g, -12, stand(), { s: g.S * 0.7, up: 20 });
          const c = chest(hero.x, hero.top, g.S * 0.7);
          const off = actor(g, 46, stand(), { who: suit(), yaw: LEFT, s: g.S * 0.62 });
          const left = [0, 1, 2, 3, 4].filter((i) => t < 0.4 + i * 0.4).length;
          medals(c, left, t);
          for (let i = 0; i < 5; i++) {
            const start = 0.4 + i * 0.4, k = ease(t, start, start + 0.8);
            if (t >= start && k < 1) { const mx = c.x + ((i < 3 ? i - 1 : i - 3.5)) * 7; coin(lerp(mx, off.x - 4, k), lerp(c.y + (i < 3 ? 0 : 7), off.top + 24, k) - Math.sin(k * Math.PI) * 14); }
          }
          const bag = Math.min(5, Math.max(0, Math.floor((t - 0.8) / 0.4)));
          rect(Math.round(off.x - 12), Math.round(off.top + 28), 9, 7, '#7a5a2a'); rect(Math.round(off.x - 12), Math.round(off.top + 28), 9, 1, '#f9d56e');
          text(String(bag), Math.round(off.x - 8), Math.round(off.top + 36), '#fff', 1, 'center');
          if (shows(t, 3.2)) { const jx = Math.round(Math.sin(t * 40) * 1); say(g, hero.x - 34 + jx, hero.top + 8, 'NOOOO!', { w: 36 }); }
        },
      },
      {
        bg: 'dawn', text: 'YOUR NEW PRIZE: A CHOCOLATE MEDAL.',
        draw(g, t) {
          rect(g.cx - 40, g.floor - 16, 80, 4, '#8a5a30'); rect(g.cx - 36, g.floor - 12, 4, 12, '#5a3a1a'); rect(g.cx + 32, g.floor - 12, 4, 12, '#5a3a1a');
          // The head goes down to bite at 3 s, then comes up smiling.
          // The medal is held up in one hand: beside the face, to the mouth for the bite, then back.
          const toMouth = ease(t, 2.6, 3.1) * (1 - ease(t, 3.4, 3.9)), happy = t > 3.3, sc = g.S * 0.8;
          const hand = [lerp(-11, -3, toMouth), lerp(50, 51, toMouth), lerp(8, 11, toMouth)], elbow = [-13, lerp(40, 44, toMouth), 4];
          const pose = { move: root.Poses.make({ arms: [{ elbow, hand }, { elbow: [-10, 33, 0], hand: [-10, 22, 0] }] }) };
          const hero = actor(g, 0, pose, { s: sc, up: 16, who: happy ? { ...look(), face: 'happy' } : look() });
          const c = { x: Math.round(hero.x - hand[0] * sc + 1), y: Math.round(g.floor + 4 - 16 - hand[1] * sc - 2) };
          // A big chocolate medal: dark disc, squares, a gold foil edge, and a bite out of it.
          const R = 6;
          for (let dy = -R; dy <= R; dy++) { const w = Math.floor(Math.sqrt(R * R - dy * dy)); rect(c.x - w, c.y + dy, w * 2 + 1, 1, INK); }
          for (let dy = -R + 1; dy < R; dy++) { const w = Math.floor(Math.sqrt((R - 1) * (R - 1) - dy * dy)); rect(c.x - w, c.y + dy, w * 2 + 1, 1, '#6a3a1a'); }
          rect(c.x - 3, c.y - 3, 2, 2, '#8a4a22'); rect(c.x, c.y - 3, 2, 2, '#7a4220'); rect(c.x - 3, c.y, 2, 2, '#7a4220'); rect(c.x, c.y, 2, 2, '#8a4a22');
          rect(c.x - 4, c.y - 4, 6, 1, '#9a5a2a'); rect(c.x + 2, c.y + 3, 3, 2, '#d8b640');
          if (t > 3.0) for (const [dx, dy, r] of [[R - 1, -R + 2, 2], [R - 2, -R, 1], [R, -R + 5, 1]]) {
            for (let yy = -r; yy <= r; yy++) { const w = Math.floor(Math.sqrt(r * r - yy * yy)); rect(c.x + dx - w, c.y + dy + yy, w * 2 + 1, 1, '#2a1830'); }
          }
          if (shows(t, 1, 2.8)) say(g, hero.x + 56, hero.top + 10, 'AT LEAST IT IS TASTY.', { w: 76 });
          if (shows(t, 3.6)) say(g, hero.x + 34, hero.top + 10, 'YUM.', { w: 20 });
          for (let i = 0; i < 18; i++) {
            const k = (t * 0.35 + hash(i)) % 1;
            rect(Math.round(g.x + hash(i + 3) * g.w), Math.round(g.y + k * g.h), 2, 2, ['#8a8aa0', '#6a6a88'][i % 2]);
          }
        },
      },
    ];

    // THE REDEMPTION --------------------------------------------------------
    // Two panels: alone with the dull medal, then giving every doped medal back.
    const dull = (x, y) => {
      x = Math.round(x); y = Math.round(y);
      for (let dy = -4; dy <= 4; dy++) { const w = Math.floor(Math.sqrt(4.4 * 4.4 - dy * dy)); rect(x - w, y + dy, w * 2 + 1, 1, INK); }
      for (let dy = -3; dy <= 3; dy++) { const w = Math.floor(Math.sqrt(3.4 * 3.4 - dy * dy)); rect(x - w, y + dy, w * 2 + 1, 1, '#9a8644'); }
      rect(x - 2, y - 3, 3, 1, '#c0ae74'); rect(x + 1, y + 3, 2, 1, '#5e4e22'); rect(x - 1, y - 1, 3, 3, '#7e6c32');
    };
    // The head lifts for a moment, looks up and then bows again, every few seconds.
    const headBow = (t) => {
      const k = t % 5, up = k < 1.2 ? 0 : k < 2 ? ease(k, 1.2, 2) : k < 3 ? 1 : k < 3.8 ? 1 - ease(k, 3, 3.8) : 0;
      return 0.85 - 0.85 * up;
    };
    scenes.redemption = [
      {
        bg: 'night', text: 'YOU WON, BUT BY CHEATING. DOES THAT HAVE ANY MERIT?',
        draw(g, t) {
          // A close shot, from the waist up, in front of the door of a grey concrete building
          // at night, in the rain.
          const wall = '#565a68', seam = '#474b58';
          rect(g.x, g.y, g.w, g.h, wall);
          for (let y = g.y + 10; y < g.y + g.h; y += 14) rect(g.x, y, g.w, 1, seam);
          for (let r = 0, y = g.y + 10; y < g.y + g.h; y += 14, r++) for (let x = g.x + (r % 2) * 12; x < g.x + g.w; x += 24) rect(x, y, 1, 14, seam);
          const dw = Math.min(46, Math.round(g.w * 0.3)), dx = g.x + g.w - dw - 10, dh = g.h - 12, dt = g.y + g.h - dh;
          rect(dx - 3, dt - 3, dw + 6, dh + 3, '#2e303a'); rect(dx, dt, dw, dh, '#383b48');
          rect(dx + 4, dt + 6, dw - 8, 22, '#1c1e28'); rect(dx + dw / 2 - 1, dt + 6, 2, 22, '#383b48'); rect(dx + 5, dt + 40, 3, 8, '#c8c8d0');
          rect(dx + dw / 2 - 12, dt - 9, 24, 4, '#2e303a'); rect(dx + dw / 2 - 8, dt - 5, 16, 2, '#f9d56e');
          for (let i = 0; i < 24; i++) rect(dx + dw / 2 - 12 + (i % 6) * 4, dt - 3 + Math.floor(i / 6) * 6, 3, 1, 'rgba(249,213,110,0.10)');
          // The athlete, hands on the hips and the eyes on the floor, with the gold medals around the neck.
          const sc = Math.min(3.4, (g.h - 12) / 34), sigh = Math.sin(t * 1.6) > 0.7 ? 1 : 0;
          const akimbo = root.Poses.make({ arms: [-1, 1].map((sd) => ({ elbow: [sd * 17, 34, -2], hand: [sd * 9, 27, 3] })) });
          const hero = actor(g, -Math.round(g.w * 0.17), { move: { ...akimbo, bow: headBow(t), dip: -2 } }, { s: sc, up: -28 * sc });
          const feet = g.floor + 4 + 28 * sc;
          medals({ x: Math.round(hero.x), y: Math.round(feet - 38 * sc) }, 5, t, 2, Math.round(2.4 * sc));
          for (let i = 0; i < 40; i++) { const x = g.x + hash(i) * g.w, y = g.y + (((t * 70) + hash(i + 5) * g.h) % g.h); rect(Math.round(x), Math.round(y), 1, 3, '#a0b4e8'); }
          if (shows(t, 1.2)) say(g, hero.x + 34, g.y + 30, 'I DO NOT DESERVE ANY RECOGNITION.', { w: 84 });
        },
      },
      {
        bg: 'press', text: 'YOU RETURN THE {} MEDALS YOU GOT BY CHEATING.',
        draw(g, t) {
          // A counter with a sign for the returned medals, and an official behind it.
          const cx = g.x + g.w - 78, lx = cx + 20, ly = g.floor - 36;
          const off = actor(g, cx + 62 - g.cx, stand(), { who: suit(), yaw: LEFT, s: g.S * 0.6 });
          rect(cx - 2, g.floor - 24, 80, 24, INK); rect(cx, g.floor - 22, 76, 22, '#6a4a2a'); rect(cx, g.floor - 22, 76, 2, '#9a7a4a');
          rect(cx + 4, g.floor - 36, 42, 12, INK); rect(cx + 5, g.floor - 35, 40, 10, '#c8c8d0'); text(tr('RETURNED'), cx + 25, g.floor - 33, INK, 1, 'center');
          const stop = cx - 14 - g.cx;
          const hero = actor(g, lerp(-g.w / 2 + 16, stop, ease(t, 0, 1.4)), t < 1.4 ? walk(t) : stand(), { yaw: RIGHT, s: g.S * 0.75 });
          const n = 5;
          for (let i = 0; i < n; i++) {
            const start = 1.6 + i * 0.45, k = ease(t, start, start + 0.7);
            if (t >= start && k < 1) coin(lerp(hero.x + 8, cx + 25, k), lerp(hero.top + 30, ly - 6, k) - Math.sin(k * Math.PI) * 18);
          }
          if (shows(t, 1.5, 3.4)) say(g, hero.x + 4, hero.top + 2, 'I AM SORRY.', { w: 48 });
          if (shows(t, 3.6)) say(g, off.x + 4, off.top, 'THANK YOU.', { w: 44 });
        },
      },
    ];

    // THE EXPERT ------------------------------------------------------------
    // Four panels: the hard sign, the record, the class, the statue.
    const crossed = (extra = {}) => root.Poses.make({ ...extra, arms: [{ elbow: [-9, 36, 8], hand: [8, 39, 11] }, { elbow: [9, 36, 8], hand: [-8, 39, 11] }] });
    const skull = (x, y) => {
      rect(x - 4, y - 5, 9, 7, '#f4f4f4'); rect(x - 3, y + 2, 7, 3, '#f4f4f4'); rect(x - 3, y - 3, 2, 3, INK); rect(x + 1, y - 3, 2, 3, INK);
      rect(x, y, 1, 1, INK); rect(x - 2, y + 3, 1, 2, INK); rect(x, y + 3, 1, 2, INK); rect(x + 2, y + 3, 1, 2, INK);
    };
    scenes.immortal = [
      {
        bg: 'night', text: 'YOU WON 26 EVENTS ON HARD. A HISTORIC FEAT.',
        draw(g, t) {
          flashes(g, t, 8);
          // The sign: HARD, with skulls and a little flicker.
          const w = Math.min(g.w - 16, 112), x = g.cx - w / 2, y = g.y + 4, hh = Math.max(22, Math.min(30, Math.round(g.h * 0.3)));
          rect(x - 2, y - 2, w + 4, hh + 4, '#4a0a14'); rect(x, y, w, hh, Math.floor(t * 6) % 9 ? '#d02a38' : '#e8505b');
          skull(x + 12, y + hh / 2); skull(x + w - 13, y + hh / 2);
          text(tr('HARD'), g.cx, y + Math.round(hh / 2) - 7, '#fff', 2, 'center');
          const hero = actor(g, 0, { move: crossed() }, { s: g.S * 0.7, who: { ...look(), face: 'happy' } });
          for (const [dx, i] of [[-g.w * 0.32, 1], [g.w * 0.32, 2]]) {
            const j = Math.round(Math.sin(t * 40 + i) * 1);
            const r = actor(g, dx + j, { move: root.Poses.make({ lean: 3, arms: [{ elbow: [-8, 34, 6], hand: [-3, 40, 10] }, { elbow: [8, 34, 6], hand: [3, 40, 10] }] }) }, { who: { ...who(i), face: 'oh' }, s: g.S * 0.5 });
            sweat(r.x, r.top + 14, t + i);
            if (i === 1 && shows(t, 0.8)) say(g, r.x + 2, r.top, 'HOW DID HE DO IT?', { w: 56 });
            if (i === 2 && shows(t, 1.8)) say(g, r.x - 2, r.top, 'HE IS FROM ANOTHER PLANET.', { w: 56 });
          }
        },
      },
      {
        bg: 'dawn', text: 'THE PEOPLE TAKE TO THE STREETS TO CONGRATULATE YOU.',
        draw(g, t) {
          // Bunting across the street, confetti, and a crowd jumping around the athlete.
          const cols = ['#e8505b', '#ffd23f', '#5be37d', '#7ad0ff', '#fff'];
          rect(g.x, g.y + 6, g.w, 1, '#c8c8d0');
          for (let x = g.x + 4, i = 0; x < g.x + g.w - 6; x += 9, i++) { const sag = Math.round(Math.sin((x - g.x) / g.w * Math.PI) * 3); rect(x, g.y + 7 + sag, 5, 3, cols[i % 5]); rect(x + 1, g.y + 10 + sag, 3, 1, cols[i % 5]); }
          confetti(g, t, 46);
          // A crowd in everyday clothes, two rows deep, all with their arms up.
          const shirts = ['#e8505b', '#4a7ad0', '#5bb878', '#f0c040', '#9a5ac8', '#f4f4f4', '#e8803a', '#3a3a50'];
          const civ = (i) => ({ ...look(), skin: SKIN[i % 4], hair: HAIR[(i + 2) % 4], name: '', number: '', headband: false, face: i % 3 ? 'happy' : undefined,
            kit: { shirt: shirts[i % 8], stripe: shirts[i % 8], short: i % 2 ? '#34507a' : '#3a3a48', shoe: '#222', ink: '#10182c' } });
          const armsUp = root.Poses.make({ arms: [{ elbow: [-16, 53, 0], hand: [-19, 63, 0] }, { elbow: [16, 53, 0], hand: [19, 63, 0] }] });
          const row = (n, sc, base, upBase) => { for (let i = 0; i < n; i++) {
            const dx = (i - (n - 1) / 2) * (g.w / n) * 0.98 + Math.sin(i * 7.3) * 4;
            actor(g, dx, { move: armsUp }, { who: civ(i * 3 + n), s: g.S * sc, up: upBase + Math.abs(Math.sin(t * 5 + i * 1.7)) * 5 });
          } };
          row(9, 0.42, 0, 10);
          row(7, 0.5, 0, 0);
          actor(g, 0, { move: armsUp }, { s: g.S * 0.7, who: { ...look(), face: 'happy' }, up: Math.abs(Math.sin(t * 4)) * 5 });
        },
      },
      {
        bg: 'gym', text: 'EVERYONE WANTS TO LEARN FROM YOU.',
        draw(g, t) {
          // A blackboard, the athlete right next to it with a pointer touching it, and a few students.
          const bx = g.x + 6, bw = Math.round(g.w * 0.5), by = g.y + 4, bh = Math.round(g.h * 0.56);
          rect(bx - 2, by - 2, bw + 4, bh + 4, '#5a3a1a'); rect(bx, by, bw, bh, '#1c4a34');
          text(tr('PRACTICE'), bx + bw / 2, by + 4, '#f4f4f4', 1, 'center');
          rect(bx + 8, by + 16, 1, bh - 24, '#f4f4f4'); rect(bx + 8, by + bh - 8, bw - 18, 1, '#f4f4f4');
          for (let i = 0; i < 5; i++) rect(bx + 14 + i * Math.floor((bw - 34) / 5), by + bh - 12 - i * Math.floor((bh - 26) / 5), 4, 1, '#ffd23f'); // a rising line
          const sc = g.S * 0.8, tipX = bx + bw - 6, tipY = by + Math.round(bh * 0.5);
          const hx = tipX + 26 * sc + 6, dxh = hx - g.cx;
          const hero = actor(g, dxh, { move: root.Poses.make({ arms: [{ elbow: [-10, 33, 0], hand: [-10, 22, 0] }, { elbow: [17, 47.5, 2], hand: [26, 50 + Math.sin(t * 3) * 0.6, 2] }] }) }, { s: sc, who: { ...look(), face: 'happy' } });
          const hx0 = hero.x - 26 * sc, hy0 = g.floor + 4 - 49 * sc - 3;
          for (let i = 0; i < 28; i++) rect(Math.round(lerp(hx0, tipX, i / 27)), Math.round(lerp(hy0, tipY, i / 27)), 1, 1, '#d8b47a');
          rect(tipX - 1, tipY - 1, 3, 3, '#f4f4f4');
          for (const [dx, i] of [[-g.w / 2 + 16, 1], [-g.w / 2 + 40, 2], [-g.w / 2 + 64, 3]]) {
            const hand = i === 2 && Math.floor(t * 1.5) % 2;
            actor(g, dx, { move: root.Poses.make({ arms: [{ elbow: [-12, 34, 6], hand: [-6, 40, 11] }, hand ? { elbow: [13, 54, 0], hand: [15, 70, 0] } : { elbow: [12, 33, 7], hand: [6, 36, 11 + Math.sin(t * 8 + i)] }] }) }, { who: who(i + 1), s: g.S * 0.42 });
          }
          if (shows(t, 1.2, 3.2)) say(g, g.cx - g.w / 2 + 40, g.floor - 62 * g.S * 0.42 - 2, 'HOW?!', { w: 28 });
          if (shows(t, 3.4)) say(g, hero.x + 4, hero.top + 2, 'PRACTICE.', { w: 40 });
        },
      },
      {
        bg: 'dawn', text: 'THE STADIUM IS RENAMED {} STADIUM AND A STATUE IS ERECTED IN YOUR HONOR.',
        draw(g, t) {
          // The stadium sign at the top, the statue on its pedestal, the athlete and a kid below.
          board(g.x + 4, g.y + 3, 80, [fill('STADIUM {}', names())], '#ffd23f');
          const ps = Math.min(g.S * 0.9, (g.h - 22) / 62);
          const sx = g.w * 0.16;
          plate(g.cx + sx - 20, g.floor - 20, 40, 20, '#8a8e9c');
          const st = actor(g, sx, stand(), { s: ps, who: statueLook(), up: 24 });
          // The statue wears a gold medal on the chest.
          const mx = Math.round(st.x), my = Math.round(st.top + ps * 27);
          for (let i = 0; i < 5; i++) { rect(mx - 4 + i, my - 6 + i, 2, 1, '#111'); rect(mx + 3 - i, my - 6 + i, 2, 1, '#111'); }
          for (let dy = -3; dy <= 3; dy++) { const w = Math.floor(Math.sqrt(3.6 * 3.6 - dy * dy)); rect(mx - w, my + dy, w * 2 + 1, 1, INK); }
          for (let dy = -2; dy <= 2; dy++) { const w = Math.floor(Math.sqrt(2.6 * 2.6 - dy * dy)); rect(mx - w, my + dy, w * 2 + 1, 1, '#ffd23f'); }
          text(names(), g.cx + sx, g.floor - 9, INK, 1, 'center');
          const up = root.Poses.make({ arms: [{ elbow: [-16, 53, 0], hand: [-19, 63, 0] }, { elbow: [16, 53, 0], hand: [19, 63, 0] }] });
          actor(g, -g.w * 0.3, { move: up }, { s: Math.min(ps * 0.8, (g.h - 40) / 62), who: { ...look(), face: 'happy' } });
          const kid = actor(g, g.w * 0.42, stand(), { who: who(2), s: ps * 0.5 });
          if (shows(t, 2)) say(g, kid.x, kid.top, 'HERO', { w: 24 });
        },
      },
    ];

    // NEVER GIVE UP ---------------------------------------------------------
    scenes.persistent = [
      {
        bg: 'gym', text: 'THE {} TOOK {} TRIES.',
        draw(g, t) {
          const total = Math.max(1, (facts().hardest && facts().hardest.tries) || 20);
          const T = 1.1, n = Math.min(total, 1 + Math.floor(t / T + Math.pow(t / 6, 2) * 6)), u = (t % T) / T;
          hurdle(g.cx + 18, g.floor + 4, 0);
          if (u < 0.55) actor(g, lerp(-60, 8, u / 0.55), sprint(t), { yaw: RIGHT, s: g.S * 0.62 });
          else if (u < 0.95) actor(g, 14 + (u - 0.55) * 16, fallen(ease(u, 0.55, 0.7)), { s: g.S * 0.62 });
          else actor(g, 20, stand(), { yaw: RIGHT, s: g.S * 0.62 });
          if (u > 0.6 && u < 0.9) stars(g.cx + 22, g.floor - 24, t);
          text(fill('TRY {}', n), g.cx, g.y + 8, '#fff', 2, 'center');
          for (let i = 0; i < Math.min(n, 14); i++) { rect(g.x + 6 + i * 5, g.y + 30, 4, 2, '#f4c8a0'); rect(g.x + 7 + i * 5, g.y + 29, 2, 4, '#f4c8a0'); }
        },
      },
      {
        bg: 'dawn', text: 'YOU NEVER QUIT. NOT ONCE.',
        draw(g, t) {
          hurdle(g.cx + 4, g.floor + 4, 0);
          const jump = ease(t, 1.6, 2.6);
          const air = jump > 0 && jump < 1;
          if (t < 1.6) actor(g, lerp(-70, -24, ease(t, 0, 1.6)), sprint(t), { yaw: RIGHT, s: g.S * 0.62 });
          else if (t < 2.6) actor(g, lerp(-24, 36, jump), { speed: 1, air: true, cycle: 0 }, { yaw: RIGHT, s: g.S * 0.62, up: Math.sin(jump * Math.PI) * 26 });
          else if (t < 3.6) actor(g, 36, fallen(ease(t, 2.6, 3.1)), { s: g.S * 0.62 });
          else actor(g, 36, cheer(), { s: g.S * 0.62, yaw: FRONT });
          void air;
          if (t > 2.6) confetti(g, t - 2.6, 40);
          if (shows(t, 2.6, 3.6)) say(g, g.cx + 36, g.floor - 36, 'FINALLY!', { w: 40 });
          if (t > 3.8) { const k = ease(t, 3.8, 4.4); medal(g.cx + 36, Math.round(lerp(g.y, g.floor - 40, k)), 4); if (t > 4.4) stars(g.cx + 36, g.floor - 46, t); }
        },
      },
      {
        bg: 'gym', text: 'NOW YOU COACH THE KIDS WHO LOVE IT.',
        draw(g, t) {
          const c = actor(g, -(g.w / 2 - 30), stand(), { yaw: RIGHT, s: g.S * 0.62 });
          for (let i = 0; i < 3; i++) {
            const T = 1.6, u = ((t + i * 0.35) % T) / T, x0 = -20 + i * 36;
            hurdle(g.cx + x0 + 14, g.floor + 4, 0);
            if (u < 0.5) actor(g, x0 - 8 + u * 12, stand(), { who: who(i + 1), s: g.S * 0.38, yaw: RIGHT });
            else if (u < 0.9) actor(g, x0 + 8, fallen(ease(u, 0.5, 0.6)), { who: who(i + 1), s: g.S * 0.38 });
            else actor(g, x0 + 8, stand(), { who: who(i + 1), s: g.S * 0.38, yaw: RIGHT });
          }
          if (Math.floor(t * 1.2) % 2 === 0) say(g, c.x + 4, c.top, 'AGAIN!', { w: 30 }); else say(g, g.cx + 20, g.floor - 40, 'AGAIN?!', { w: 36 });
        },
      },
    ];

    // THE PRODIGY -----------------------------------------------------------
    scenes.prodigy = [
      {
        bg: 'stadium', text: '{} DAYS. THAT IS ALL IT TOOK.',
        draw(g, t) {
          for (let i = 0; i < 10; i++) { const x = g.x + g.w - ((t * 140 + hash(i) * g.w) % g.w), y = g.y + 10 + hash(i + 2) * (g.floor - g.y - 40); rect(Math.round(x), Math.round(y), 22, 1, '#ffffff88'); }
          actor(g, 0, sprint(t), { yaw: RIGHT, s: g.S * 0.85 });
          const days = facts().days || 1, shown = Math.max(1, Math.round(lerp(0, days, ease(t, 0.3, 4.5))));
          board(g.x + 6, g.y + 6, 46, [fill('{} DAYS', shown)], '#7ad0ff');
          const m = Math.round(26 * ease(t, 0.3, 4.5));
          board(g.x + g.w - 52, g.y + 6, 46, [m + '/26'], GOLD);
          for (let i = 0; i < 4; i++) rect(Math.round(g.x + ((t * 90 + i * 70) % g.w)), g.floor - 6 - i * 3, 12, 2, '#fff8');
        },
      },
      {
        bg: 'night', text: 'BRANDS FIGHT OVER YOUR FACE.',
        draw(g, t) {
          const pull = Math.sin(t * 2.4) * 22 * (1 - ease(t, 4.4, 5.2));
          const L = actor(g, -66 + pull * 0.5, t > 4.4 ? stand() : { move: K().balance(0.4) }, { who: suit('#2a8a4a', '#d8b060'), yaw: RIGHT, s: g.S * 0.5 });
          const R = actor(g, 66 + pull * 0.5, t > 4.4 ? stand() : { move: K().balance(-0.4) }, { who: suit('#8a2a3a', '#222'), yaw: LEFT, s: g.S * 0.5 });
          actor(g, pull, { move: K().balance(pull / 22) }, { s: g.S * 0.62 });
          board(L.x - 24, L.top - 18, 48, [tr('SPORTSWEAR')], '#5be37d'); board(R.x - 24, R.top - 18, 48, [tr('ENERGY DRINK')], '#ff8a94');
          if (shows(t, 1, 3)) say(g, L.x + 4, L.top - 20, 'MY SNEAKERS!', { w: 52 });
          if (shows(t, 2.4, 4.2)) say(g, R.x - 6, R.top - 20, 'NO, MY DRINK!', { w: 52 });
          if (shows(t, 4.8)) { say(g, g.cx, g.floor - 62 * g.S * 0.62 + 4, 'EVERYONE LOVES ME. WEIRD.', { w: 74 }); }
        },
      },
      {
        bg: 'stadium', text: 'FAMOUS BEFORE YOU CAN UNPACK.',
        draw(g, t) {
          const hx = lerp(-g.w / 2 - 10, -14, ease(t, 0, 1.6));
          rect(Math.round(g.cx + hx + 16), g.floor - 10, 14, 10, '#8a5a2a'); rect(Math.round(g.cx + hx + 16), g.floor - 10, 14, 2, '#5a3a1a');
          const mob = ease(t, 1.8, 3);
          for (let i = 0; i < 7; i++) {
            const x = lerp(g.w / 2 + 20 + i * 12, -4 + (i - 3) * 8 + Math.sin(t * 9 + i) * 2, mob);
            actor(g, x, t > 3 ? cheer() : walk(t + i * 0.2, 3), { who: who(i), s: g.S * 0.4, yaw: LEFT });
          }
          if (t < 3) actor(g, hx, walk(t), { yaw: RIGHT, s: g.S * 0.62 });
          if (t > 3) { for (let i = 0; i < 12; i++) { const k = ease(t, 3, 4.2), a = i * 0.9; rect(Math.round(g.cx + Math.cos(a) * 40 * k), Math.round(g.floor - 20 - Math.sin(a) * 30 * k + 20 * k * k), 4, 3, ['#e8505b', '#7ad0ff', '#fff', '#ffd23f'][i % 4]); } }
          if (shows(t, 3.2, 5.8)) say(g, g.cx, g.floor - 62 * g.S * 0.4, 'AUTOGRAPH?!', { w: 50 });
        },
      },
    ];

    // THE VETERAN -----------------------------------------------------------
    scenes.veteran = [
      {
        bg: 'night', text: 'IT TOOK {} DAYS. YOU NEVER HURRIED.',
        draw(g, t) {
          const days = facts().days || 1;
          const flip = (t * 5) % 1, page = Math.round(lerp(1, days, ease(t, 0, 5)));
          rect(g.x + 8, g.y + 8, 42, 46, INK); rect(g.x + 9, g.y + 9, 40, 44, '#f4ecd0'); rect(g.x + 9, g.y + 9, 40, 10, '#e8505b');
          text(String(page), g.x + 29, g.y + 26, '#2a2418', 2, 'center'); text(tr('DAYS'), g.x + 29, g.y + 42, '#2a2418', 1, 'center');
          rect(g.x + 9, g.y + 9 + Math.round(flip * 40), 40, 2, '#00000022');
          const k = ease(t, 0, 5.5);
          actor(g, 0, { move: K().balance(Math.sin(t * 1.2) * 0.2) }, { who: older(k), s: g.S * 0.85 });
          rect(g.x + g.w - 30, g.y, 1, 30 + Math.round(ease(t, 1, 3) * 14), '#ccc'); rect(g.x + g.w - 32, g.y + 30 + Math.round(ease(t, 1, 3) * 14), 5, 4, '#222');
          if (shows(t, 3.5)) say(g, g.cx, g.floor - 62 * g.S * 0.85 + 8, 'MY KNEES...', { w: 50 });
        },
      },
      {
        bg: 'dawn', text: 'THE STADIUM WATCHED YOU GROW OLD.',
        draw(g, t) {
          const x = lerp(-g.w / 2 + 20, g.w / 2 - 40, t / 6.5);
          const h = actor(g, x, { move: K().run(t * 0.55, 0.35) }, { who: older(1), yaw: RIGHT, s: g.S * 0.62 });
          rect(Math.round(h.x + 12), g.floor - 22, 2, 26, '#8a5a30');
          for (let i = 0; i < 4; i++) { const px = ((t * (70 + i * 14) + i * 60) % (g.w + 60)) - g.w / 2 - 30; if (t > i * 1.1) actor(g, px, sprint(t + i), { who: who(i), yaw: RIGHT, s: g.S * 0.34 }); }
          const tx = ((t - 2) * 26) - g.w / 2; if (t > 2) { rect(Math.round(g.cx + tx), g.floor - 4, 12, 5, '#5a8a3a'); rect(Math.round(g.cx + tx + 10), g.floor - 6, 4, 4, '#7aaa5a'); rect(Math.round(g.cx + tx + 2), g.floor, 2, 3, '#4a6a2a'); }
          if (shows(t, 3.2, 5.4)) say(g, h.x + 4, h.top, 'WAIT FOR ME', { w: 50 });
        },
      },
      {
        bg: 'stadium', text: 'YOU RETIRE. THE LIGHTS STAY ON FOR YOU.',
        draw(g, t) {
          const off = (ix) => t > 1.2 + ix * 0.8;
          ctx.save(); ctx.beginPath(); ctx.rect(g.x, g.y, g.w, g.h); ctx.clip();
          rect(g.x, g.y, g.w, g.h, `rgba(10,6,30,${0.15 + 0.5 * (off(0) ? 1 : 0) * 0.5 + 0.28 * (off(1) ? 1 : 0)})`);
          ctx.restore();
          for (const [i, x] of [[0, -g.w / 2 + 24], [1, g.w / 2 - 28]]) { rect(g.cx + x, g.floor - 84, 2, 84, '#3a2a68'); rect(g.cx + x - 6, g.floor - 90, 14, 8, off(i) ? '#3a3a58' : '#fff6c0'); }
          const spot = ease(t, 2.4, 3);
          if (spot > 0) { rect(g.cx - 26, g.floor - 100, 52, 100, `rgba(255,246,192,${0.1 * spot})`); rect(g.cx - 14, g.floor - 100, 28, 100, `rgba(255,246,192,${0.12 * spot})`); }
          const leave = ease(t, 4.2, 6.2);
          if (t < 4.2) actor(g, 0, t > 3 ? wave(t) : stand(), { who: older(1), s: g.S * 0.7 });
          else actor(g, leave * (g.w / 2 + 20), { move: K().run(t * 0.6, 0.35) }, { who: older(1), yaw: RIGHT, s: g.S * 0.7 });
          if (t > 4) { rect(g.cx - 7, g.floor + 4, 14, 2, '#ffffff'); rect(g.cx - 7, g.floor + 3, 14, 1, '#e8505b'); }
          if (shows(t, 3.2, 4.4)) say(g, g.cx, g.floor - 62 * g.S * 0.7 + 4, 'THANKS, EVERYONE.', { w: 70 });
        },
      },
    ];

    // THE MASTER ------------------------------------------------------------
    scenes.master = [
      {
        bg: 'gym', text: '{} TRAINING SESSIONS. YOU NEVER SKIPPED.',
        draw(g, t) {
          const n = Math.max(1, Math.round(lerp(1, facts().sessions || 60, ease(t, 0.2, 5))));
          board(g.cx - 40, g.y + 4, 80, [fill('SESSION {}', n)], '#7ad0ff');
          const k = (Math.sin(t * 3) + 1) / 2;
          actor(g, 0, lift(k > 0.5 ? 0.4 : 0, k), { s: g.S * 0.8 });
          const bx = Math.round(g.cx), by = g.floor - Math.round(62 * g.S * 0.8 * 0.9);
          const drop = ease(t, 5.2, 6);
          for (const s of [-1, 1]) plate(bx + s * 36 - 3 + s * Math.round(drop * 40), Math.round(by + 16 + k * 3 * 0 + drop * (g.floor - by - 28)), 6, 20 - Math.round(drop * 0), '#3a3a4a');
          sweat(g.cx, g.floor - 62 * g.S * 0.8 + 4, t);
        },
      },
      {
        bg: 'night', text: 'YOU OPEN YOUR OWN ACADEMY.',
        draw(g, t) {
          board(g.cx - 54, g.y + 4, 108, [fill('{} ACADEMY', names()), tr('WORLD SPORT')]);
          const cut = t > 3.4, early = shows(t, 1.6, 2.2);
          const rb = g.floor - 22;
          if (!cut) { rect(g.cx - 56, rb, 112, 3, '#e8303c'); rect(g.cx - 60, rb - 6, 3, 14, '#bbb'); rect(g.cx + 57, rb - 6, 3, 14, '#bbb'); }
          else { rect(g.cx - 56, rb, 52, 3 + Math.round(ease(t, 3.4, 4.4) * 14), '#e8303c'); rect(g.cx + 4, rb, 52, 3 + Math.round(ease(t, 3.4, 4.4) * 14), '#e8303c'); confetti(g, t - 3.4, 40); }
          actor(g, -10, t > 2.6 ? { move: K().balance(0.3) } : stand(), { s: g.S * 0.6, yaw: FRONT });
          const kid = actor(g, 52, early ? walk(t, 3) : stand(), { who: who(1), s: g.S * 0.4, yaw: LEFT });
          if (early) say(g, kid.x, kid.top, 'OOPS!', { w: 26 });
          if (shows(t, 3, 3.5) || shows(t, 3.5, 3.55)) { rect(g.cx - 22, rb - 4, 8, 1, '#ccc'); }
          if (shows(t, 4.4)) say(g, g.cx - 10, g.floor - 62 * g.S * 0.6 + 4, 'IT IS OPEN!', { w: 50 });
        },
      },
      {
        bg: 'gym', text: 'YOUR STUDENTS WIN THE NEXT GAMES.',
        draw(g, t) {
          const beat = Math.floor(t * 1.6) % 3, pose = (d) => { const b = Math.floor(Math.max(0, t - d) * 1.6) % 3; return b === 0 ? stand() : b === 1 ? cheer() : { move: K().balance(0.6) }; };
          const h = actor(g, -(g.w / 2 - 34), t > 4.4 ? stand() : pose(0), { yaw: FRONT, s: g.S * 0.62 });
          for (let i = 0; i < 4; i++) {
            const lag = i === 2 ? 0.7 : 0.15 * (i + 1) * 0.3;
            actor(g, -12 + i * 30, t > 4.4 ? cheer() : pose(lag), { who: who(i + 1), s: g.S * 0.4, yaw: i === 3 ? RIGHT : FRONT });
          }
          void beat;
          if (t > 4.4) { for (let i = 0; i < 4; i++) medal(g.cx - 12 + i * 30, g.floor - 62 * g.S * 0.4 * 0.62, 2); confetti(g, t - 4.4, 30); }
          if (shows(t, 4.6)) { say(g, h.x + 6, h.top, 'SNIF...', { w: 30 }); rect(Math.round(h.x + 10), Math.round(h.top + 18), 4, 3, '#fff'); }
          if (shows(t, 2.4, 4.4)) say(g, g.cx + 48, g.floor - 62 * g.S * 0.4, 'LEFT, NO, THE OTHER LEFT', { w: 72 });
        },
      },
    ];

    // CLEAN: never any help, always back up after a loss -------------------------
    const armsUp = () => root.Poses.make({ arms: [{ elbow: [-16, 53, 0], hand: [-19, 63, 0] }, { elbow: [16, 53, 0], hand: [19, 63, 0] }] });
    const losses = () => Math.max(1, (facts().tries || 0) - (facts().golds || 0));
    scenes.legend = [
      {
        bg: 'gym', text: 'YOU NEVER USED ANY HELP.',
        draw(g, t) {
          const tick = (x, y, k, col) => { for (let i = 0; i < 4 * k; i++) rect(x + i, y + i, k, k, col); for (let i = 0; i < 9 * k; i++) rect(x + 4 * k + i, y + 4 * k - i, k, k, col); };
          if (t < 3.2) {
            // The locker room, and the doping control coming in to test the athlete.
            const lw = Math.floor((g.w - 8) / 6);
            for (let i = 0; i < 6; i++) {
              const x = g.x + 4 + i * lw;
              rect(x, g.floor - 54, lw - 3, 54, '#4a5a80'); rect(x, g.floor - 54, lw - 3, 2, '#7a8ab0');
              rect(x + 3, g.floor - 44, lw - 9, 2, '#2a3454'); rect(x + 3, g.floor - 40, lw - 9, 2, '#2a3454'); rect(x + lw - 8, g.floor - 28, 2, 4, '#c8c8d0');
            }
            const sc = Math.min(g.S * 0.8, (g.h - 12) / 62);
            const hero = actor(g, -g.w * 0.2, stand(), { s: sc });
            const dr = actor(g, lerp(g.w / 2 + 10, g.w * 0.2, ease(t, 0.2, 1.8)), t < 1.8 ? walk(t) : stand(), { who: coat(), yaw: LEFT, s: sc * 0.9 });
            rect(Math.round(dr.x - 11), Math.round(dr.top + 24 * sc / 1), 5, 7, '#f4f4f4'); rect(Math.round(dr.x - 11), Math.round(dr.top + 28 * sc), 5, 3, '#f9d56e');
            if (shows(t, 1.9)) say(g, dr.x, dr.top, 'DOPING CONTROL.', { w: 60 });
          } else {
            // Only the form: a tall, narrow spiral notepad with the athlete and the verdict CLEAN.
            const compact = g.h < 90, ph = g.h - 10, pw = compact ? Math.min(g.w - 40, 120) : Math.min(g.w - 40, 84), px = g.cx - Math.round(pw / 2), py = g.y + 6;
            rect(px - 1, py - 1, pw + 2, ph + 2, INK); rect(px, py, pw, ph, '#f8f4e6');
            for (let yy = py + 16; yy < py + ph - 3; yy += 8) rect(px + 1, yy, pw - 2, 1, '#bcd4ec');
            rect(px + 11, py + 8, 1, ph - 8, '#e8505b');
            for (let xx = px + 5; xx < px + pw - 5; xx += 9) { rect(xx, py - 4, 3, 8, '#8a8a98'); rect(xx + 1, py - 4, 1, 8, '#d8d8e4'); rect(xx, py + 1, 3, 2, '#2a2418'); }
            const note = (str, x, y, size, col) => {
              const w = str.length * 4 * size;
              rect(x - 1, y - 1, w + 2, 6 * size + 1, '#f8f4e6'); text(str, x, y, col + '!', size);
            };
            if (compact) {
              // A short panel (wide screens): the same notepad, written in fewer lines.
              note(tr('DOPING CONTROL'), px + 15, py + 6, 1, '#111');
              note(`${tr('ATHLETE')}: ${names()}`, px + 15, py + 16, 1, '#111');
              note(tr('RESULT'), px + 15, py + 27, 1, '#3a3226');
              if (ease(t, 3.5, 4.0) > 0) { note(tr('CLEAN'), px + 15, py + 36, 2, '#1e7a38'); tick(px + pw - 22, py + 37, 1, '#2f9a4a'); }
            } else {
              const head = tr('DOPING CONTROL').split(' ');
              head.forEach((wd, i) => note(wd, px + 15, py + 7 + i * 8, 1, '#111'));
              const hy = py + 7 + head.length * 8;
              note(tr('ATHLETE'), px + 15, hy + 5, 1, '#3a3226');
              const nm = names(), nsz = nm.length * 8 <= pw - 18 ? 2 : 1;
              note(nm, px + 15, hy + 14, nsz, '#111');
              const ry = hy + 14 + 6 * nsz + 7;
              note(tr('RESULT'), px + 15, ry, 1, '#3a3226');
              if (ease(t, 3.5, 4.0) > 0) {
                const vy = ry + 9, k = Math.max(1, Math.min(2, Math.floor((py + ph - vy - 18) / 10)));
                note(tr('CLEAN'), px + 15, vy, 2, '#1e7a38');
                tick(px + Math.round(pw / 2) - 7 * k + 4, vy + 18 + 5 * k, k, '#2f9a4a');
              }
            }
          }
        },
      },
      {
        bg: 'stadium', text: 'YOU LOST {} TIMES AND CAME BACK EVERY TIME.',
        values: () => [losses()],
        draw(g, t) {
          // Three hurdles knocked down, one try after another; the fourth goes over.
          const len = 2.0, n = Math.min(3, Math.floor(t / len)), u = t - n * len, win = t >= 3 * len;
          const hx = g.cx + 10, startX = g.x + 16, sc = g.S * 0.65;
          // Every try is a real jump; the first three clip the bar on the way down.
          const x = win ? lerp(hx - 14, hx + 34, ease(u, 0.8, 1.6)) : u < 0.8 ? lerp(startX, hx - 14, ease(u, 0, 0.8)) : lerp(hx - 14, hx - 3, ease(u, 0.8, 1.35));
          const knocked = !win && u > 1.3;
          const H = Math.round(24 * sc);
          const jump = win ? Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.7) / 0.7))) * (H + 12) : u > 0.7 && u < 1.3 ? Math.sin(Math.PI * (u - 0.7) / 0.6) * (H * 0.85) : 0;
          // A hurdle about hip high: two legs with feet and a white bar with a red top.
          const bw = Math.round(H * 1.1), by0 = g.floor + 2;
          if (knocked) { rect(hx - bw / 2, by0 - 4, bw, 4, '#f4f4f4'); rect(hx - bw / 2, by0 - 4, bw, 1, '#e8505b'); rect(hx - bw / 2 - 2, by0 - 3, 2, 3, '#aab'); rect(hx + bw / 2, by0 - 3, 2, 3, '#aab'); }
          else {
            rect(hx - bw / 2, by0 - H, 2, H, '#aab'); rect(hx + bw / 2 - 2, by0 - H, 2, H, '#aab');
            rect(hx - bw / 2 - 3, by0 - 2, 8, 2, '#8a8a98'); rect(hx + bw / 2 - 5, by0 - 2, 8, 2, '#8a8a98');
            rect(hx - bw / 2, by0 - H, bw, 5, '#f4f4f4'); rect(hx - bw / 2, by0 - H, bw, 2, '#e8505b');
          }
          let pose;
          // Hurdler in profile: the lead leg straight out in front, the trailing leg tucked back.
          const straddle = root.Poses.make({
            lean: 4,
            legs: [{ knee: [0, 17, 9], foot: [0, 10, 22] }, { knee: [0, 15, -5], foot: [0, 5, -13] }],
            arms: [{ elbow: [0, 46, 7], hand: [0, 55, 15] }, { elbow: [0, 44, -6], hand: [0, 38, -12] }],
          });
          if (jump > 1.5) pose = { move: straddle };
          else if (!win && u > 1.3) pose = fallen(ease(u, 1.3, 1.7));
          else if (win && u > 1.6) pose = { move: armsUp() };
          else pose = walk(t, 3.2);
          const hero = actor(g, x - g.cx, pose, { s: sc, up: jump, yaw: win && u > 1.6 ? FRONT : RIGHT, who: { ...look(), face: win && u > 1.6 ? 'happy' : undefined } });
          const total = losses(), count = win ? total : Math.max(1, Math.round(lerp(1, total, ease(t, 0, 3 * len))));
          board(g.x + 4, g.y + 3, 44, [tr('LOST'), String(count)], win ? '#5be37d' : '#e8505b');
          if (!win && n > 0 && u < 0.9) say(g, hero.x + 4, hero.top, 'AGAIN!', { w: 30 });
          if (win && u > 1.6) say(g, hero.x, hero.top, 'YES!', { w: 24 });
        },
      },
      {
        bg: 'night', text: 'YOU TRAINED {} SESSIONS, DAY AND NIGHT.',
        values: () => [facts().sessions || 60],
        draw(g, t) {
          const half = Math.round(g.w / 2), top = g.y, h = g.floor - g.y;
          rect(g.x, top, half, h, '#6fb8e8'); rect(g.x, g.floor - 10, half, 10, '#5a8a48');
          rect(g.x + 6, top + 6, 11, 11, '#ffd23f'); rect(g.x + 4, top + 9, 15, 5, '#ffd23f'); rect(g.x + 9, top + 4, 5, 15, '#ffd23f');
          rect(g.x + half, top, 1, h, '#fff');
          for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
            if (dx * dx + dy * dy > 40) continue;
            if ((dx - 3) * (dx - 3) + (dy + 1) * (dy + 1) <= 31) continue;
            rect(g.x + g.w - 18 + dx, top + 12 + dy, 1, 1, '#f4f4f0');
          }
          for (let i = 0; i < 6; i++) if ((Math.floor(t * 2) + i) % 3) rect(g.x + half + 8 + i * 12, top + 4 + (i % 3) * 7, 1, 1, '#fff');
          const k = (Math.sin(t * 3) + 1) / 2;
          for (const dx of [-half / 2, half / 2]) { actor(g, dx, lift(k > 0.5 ? 0.4 : 0, k), { s: g.S * 0.6 }); sweat(g.cx + dx, g.floor - 62 * g.S * 0.6 + 4, t); }
        },
      },
    ];

    return scenes;
  }

  const api = { create };
  if (typeof module !== 'undefined') module.exports = api;
  else root.EndingScenes = api;
})(this);
