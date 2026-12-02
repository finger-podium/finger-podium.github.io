// The ending screens: three scenes told one tap at a time, then the newspaper of the player.
(function (root) {
  'use strict';

  const INKC = '#0c0a12', INK = '#180a28', GOLD = '#ffd23f', DIM = '#b8acd8', PAPER = '#f4ecd0', PRINT = '#2a2418';
  const CHAR = 4; // px per letter at size 1
  const box = (x, y, w, h) => ({ x, y, w, h });
  const inside = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

  // The words of each ending. {} stands for a name or a number.
  const STORIES = {
    robot: {
      name: 'CHEATING',
      comic: false, // podium, then the newspaper left on the table
      headline: 'PRODIGY OR CHEAT?',
      article: '{} WON ALMOST EVERY GOLD ON THE FIRST TRY WITHOUT REPEATING A SINGLE EVENT',
    },
    scandal: {
      name: 'SCANDAL',
      headline: '{} DISQUALIFIED FOR POSITIVE DOPING',
      article: 'THE {} CHAMPION WON 26 GOLDS BUT {} OF THEM WITH HELP. EVERY MEDAL RETURNED',
      photo: 'ashamed', caption: '{} HIDING FROM THE PRESS', suspicious: true,
    },
    redemption: {
      name: 'GUILT',
      headline: '{} RETURNS THE MEDALS WON BY CHEATING',
      article: 'THE {} CHAMPION RETURNED {} GOLDS. THE REST WERE CLEAN BUT THE GUILT STAYS',
      photo: 'guilty', guilty: true,
    },
    immortal: {
      name: 'EXPERT',
      headline: '{}, THE EXPERT NOBODY COULD MATCH',
      article: 'THE {} CHAMPION WON 26 GOLDS ON HARD WITH NO HELP. THE MOST COMPLETE EXPERT',
      photo: 'carried', expert: true,
    },
    persistent: {
      name: 'NEVER GIVE UP',
      headline: '{} WINS GOLD IN {} ON TRY {}',
      article: 'AGAINST ALL ODDS, THE {} CHAMPION SHOWED THAT TALENT IS TRAINED',
      photo: 'coach', caption: '{} AND HIS COACH', persistent: true,
    },
    prodigy: {
      name: 'THE PRODIGY',
      headline: '{}, FAMOUS IN {} DAYS',
    },
    veteran: {
      name: 'THE VETERAN',
      headline: '{} RETIRES AS A LEGEND',
    },
    master: {
      name: 'THE MASTER',
      headline: '{} OPENS THE ACADEMY',
    },
    legend: {
      name: 'CLEAN',
      headline: '{}, MORE THAN AN ATHLETE, A ROLE MODEL',
      article: 'THE {} CHAMPION WON 26 MEDALS PROVING THAT THOSE WHO ARE RESILIENT ALWAYS ACHIEVE THEIR DREAMS',
      photo: 'medals', clean: true,
    },
  };

  const DEMONYM = { ARG: 'ARGENTINIAN', BRA: 'BRAZILIAN', URU: 'URUGUAYAN', CHI: 'CHILEAN', COL: 'COLOMBIAN', MEX: 'MEXICAN', USA: 'AMERICAN', ESP: 'SPANISH', FRA: 'FRENCH', ITA: 'ITALIAN', JPN: 'JAPANESE', JAM: 'JAMAICAN' };
  const SIGNS = { immortal: 'THE {} RULE', master: '{} ACADEMY' };

  const two = (n) => String(n).padStart(2, '0');
  const hours = (ms) => `${Math.floor(ms / 3600000)}H ${two(Math.floor(ms / 60000) % 60)}M`;

  // I18n and Events are loaded by the page; Home gives the names of the events.
  function create({ view, avatar, look, art, effect }) {
    const { ctx, rect, text } = view;
    const I = () => root.I18n;
    const tr = (s) => (I() ? I().t(s) : s);
    // Fills the {} of a phrase, in the language on screen.
    const fill = (phrase, ...values) => {
      let i = 0;
      return tr(phrase).replace(/\{\}/g, () => String(values[i++]));
    };

    let scenes = null, phase = 0, manual = 0, panelAt = [];
    const fired = new Set();
    const ease01 = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
    const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    let story = null, facts = null, id = null, scene = 0, since = 0;
    scenes = root.EndingScenes.create({ view, avatar, look, tr, fill, facts: () => facts, eventName: (e) => eventName(e) });
    const eventName = (e) => {
      const found = root.Home && root.Home.EVENTS.find((x) => x.id === e);
      return tr(found ? found.name : e.toUpperCase());
    };

    function start(ending, data, now) {
      id = ending; story = STORIES[ending]; facts = data; scene = 0; since = now; phase = 0; manual = 0; panelAt = []; fired.clear();
    }
    const open = () => !!story;
    const shorts = () => scenes[id];

    function wrap(str, width) {
      const out = [];
      let line = '';
      for (const word of str.split(' ')) {
        if ((line + ' ' + word).trim().length * CHAR > width) { out.push(line); line = word; } else line = (line + ' ' + word).trim();
      }
      if (line) out.push(line);
      return out;
    }

    // ---------- Pictures ----------

    const gray = () => {
      const base = look();
      const kit = Object.fromEntries(Object.entries(base.kit).map(([k, v]) => [k, typeof v === 'string' ? '#9aa0aa' : v]));
      return { ...base, kit, skin: '#9aa0aa', hair: '#767c88', name: '', number: '' };
    };
    const older = () => ({ ...look(), hair: '#e4e4e4' });

    function background(kind, g, now) {
      const { x, y, w, h } = g;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      const sky = {
        stadium: [['#2b1c5c', 0], ['#e0603a', 0.7], ['#ffb347', 1]], night: [['#07061a', 0], ['#1a1244', 1]],
        dawn: [['#3a2a78', 0], ['#e87a6a', 0.75], ['#ffd08a', 1]], lab: [['#16283a', 0], ['#27465e', 1]],
        press: [['#1c1030', 0], ['#3a2060', 1]], gym: [['#1a1030', 0], ['#2c1c50', 1]],
      }[kind];
      for (let i = 0; i < h; i += 2) {
        const f = i / h, [a, b] = sky.length === 3 ? (f < sky[1][1] ? [sky[0], sky[1]] : [sky[1], sky[2]]) : [sky[0], sky[1]];
        const span = sky.length === 3 ? (f < sky[1][1] ? sky[1][1] : 1 - sky[1][1]) : 1;
        const local = sky.length === 3 ? (f < sky[1][1] ? f / sky[1][1] : (f - sky[1][1]) / span) : f;
        rect(x, y + i, w, 2, mixColor(a[0], b[0], local));
      }
      if (kind === 'night' || kind === 'stadium' || kind === 'press') {
        for (let i = 0; i < 40; i++) rect(x + ((i * 37) % w), y + ((i * 53) % Math.floor(h * 0.5)), 1, 1, i % 3 ? '#a898e0' : '#fff6c0');
      }
      if (kind === 'stadium' || kind === 'night' || kind === 'dawn') {
        for (let i = 0, cx = x; cx < x + w; i++, cx += 9) {
          const tall = 10 + ((i * 7) % 5) * 6;
          rect(cx, g.floor - tall, 10, tall, kind === 'dawn' ? '#4a2a6a' : '#140c30');
          if (i % 2) rect(cx + 3, g.floor - tall + 4, 2, 2, '#f9d56e');
        }
      }
      if (kind === 'lab') for (let i = 0; i < w; i += 16) rect(x + i, y, 1, g.floor - y, '#34566e');
      if (kind === 'gym') for (let i = 0; i < w; i += 20) rect(x + i, g.floor - 40, 12, 3, '#4b3a80');
      const ground = { stadium: '#c8553a', night: '#241a48', dawn: '#6a3a58', lab: '#1d3347', press: '#2c1c50', gym: '#4a3a70' }[kind];
      rect(x, g.floor, w, y + h - g.floor, ground);
      rect(x, g.floor, w, 2, '#00000040');
      ctx.restore();
    }
    const mixColor = (a, b, f) => {
      const p = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
      const m = (i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * Math.min(1, Math.max(0, f)));
      return `rgb(${m(0)},${m(1)},${m(2)})`;
    };

    // The numbers that go into the phrases of each ending.
    function values(ending) {
      if (ending === 'scandal' || ending === 'redemption') return [facts.dopedGolds];
      if (ending === 'immortal') return [facts.name];
      if (ending === 'persistent') return [eventName(facts.hardest.event), facts.hardest.tries];
      if (ending === 'prodigy' || ending === 'veteran') return [facts.days];
      if (ending === 'master') return [facts.sessions];
      if (ending === 'legend') return [Math.max(1, facts.tries - facts.golds)];
      return [];
    }

    // The front page, drawn with its corner at (0, 0): masthead, headline, photo, columns.
    const TEXT_BARS = ['#4a4438', '#5a5446'];
    function bars(x, y, w, rows, seed) {
      for (let i = 0; i < rows; i++) rect(x, y + i * 3, Math.max(8, w - Math.round(hash(seed + i) * (i % 4 === 3 ? w * 0.6 : 5))), 1, TEXT_BARS[i % 2]);
    }
    // Ink on paper: flat dark letters, the big ones struck twice to look bold.
    const ink = (str, x, y, color, size = 1, align = 'left') => text(str, x, y, color + '!', size, align);
    const bold = (str, x, y, color, size, align) => { ink(str, x, y, color, size, align); ink(str, x + 1, y, color, size, align); };
    function page(now, p) {
      const { portrait } = view.layout, W = p.w;
      rect(p.x - 1, p.y - 1, p.w + 2, p.h + 2, INK); rect(p.x, p.y, p.w, p.h, '#f8f4e6');
      const m = 7, inner = W - m * 2;
      ink(fill('{} - TUESDAY', '1.50'), m, 4, '#3a3226');
      ink(tr('SPECIAL EDITION'), W - m, 4, '#b01e2c', 1, 'right');
      bold(tr('FINGER PODIUM TIMES'), W / 2, 12, INKC, 2, 'center');
      rect(m, 31, inner, 2, INKC); rect(m, 34, inner, 1, INKC);
      // The headline.
      const country = tr(DEMONYM[facts.country] || 'ATHLETE');
      const head = story.headline.includes('{}') ? (id === 'persistent' ? fill(story.headline, facts.name, ...values(id)) : fill(story.headline, facts.name, tr(root.Countries.byId(facts.country).name), ...(id === 'prodigy' ? [facts.days] : []))) : tr(story.headline);
      const hl = wrap(head, inner / 2);
      const step = hl.length > 2 ? 15 : 17;
      hl.forEach((l, i) => bold(l, W / 2, 40 + i * step, INKC, 2, 'center'));
      let y = 40 + hl.length * step + 1;
      rect(m, y, inner, 1, INKC); y += 5;
      // The photo of the athlete: a wave with the victory sign.
      const pic = box(m, y, Math.round(inner * 0.5), portrait ? 74 : (hl.length > 2 ? 32 : hl.length > 1 ? 40 : 56));
      rect(pic.x - 1, pic.y - 1, pic.w + 2, pic.h + 2, INKC); rect(pic.x, pic.y, pic.w, pic.h, '#c9c0a0');
      ctx.save(); ctx.beginPath(); ctx.rect(pic.x, pic.y, pic.w, pic.h); ctx.clip();
      for (let i = 0; i < pic.h; i += 2) rect(pic.x, pic.y + i, pic.w, 1, '#bdb494');
      // A still photo: both arms up in the air, a winner's pose, from the waist up.
      const sc = pic.h / 56;
      const guilty = { ...root.Poses.make({ arms: [{ elbow: [-17, 34, -2], hand: [-9, 27, 3] }, { elbow: [17, 34, -2], hand: [9, 27, 3] }] }), bow: 0.8, dip: -2 };
      const carried = story.photo === 'carried';
      if (carried) {
        // Lifted on the hands of the crowd: three fans below with their arms up, the winner
        // on top with both arms in the air.
        const up = root.Poses.make({ arms: [{ elbow: [-16, 53, 0], hand: [-19, 63, 0] }, { elbow: [16, 53, 0], hand: [19, 63, 0] }] });
        // The winner is sat up on their hands, legs hanging, arms in the air.
        const seated = root.Poses.make({
          lift: -12,
          legs: [-1, 1].map((sd) => ({ knee: [sd * 8, 12, 9], foot: [sd * 9, 3, 7] })),
          arms: [{ elbow: [-16, 53, 0], hand: [-19, 63, 0] }, { elbow: [16, 53, 0], hand: [19, 63, 0] }],
        });
        const sc = pic.h / 70, hy = pic.y + Math.round(pic.h * 0.58), cs = sc * 0.8;
        const civil = (skin, hair, shirt) => ({ ...look(), skin, hair, name: '', number: '', headband: false, kit: { shirt, stripe: shirt, short: '#34507a', shoe: '#222', ink: '#10182c' } });
        const fans = [[-26, civil('#c88a5a', '#111', '#e8505b')], [26, civil('#f0c8a0', '#8a5a2a', '#5bb878')], [0, civil('#8a5a3a', '#111', '#f0c040')], [-13, civil('#e0a070', '#3a2418', '#4a7ad0')], [13, civil('#f0c8a0', '#d8b060', '#9a5ac8')]];
        for (const [dx, lk] of fans) avatar.draw(ctx, pic.x + pic.w / 2 + Math.round(dx * sc), hy + Math.round(71 * cs) + (dx % 26 ? 2 : 0), cs, lk, { move: up }, Math.PI);
        avatar.draw(ctx, pic.x + pic.w / 2, hy + Math.round(9 * sc), sc, look(), { move: seated }, Math.PI);
      }
      const cheering = story.photo === 'guilty' ? guilty : story.photo === 'ashamed'
        ? { ...root.Poses.make({ lean: 11, lift: -5, arms: [{ elbow: [-9, 41, 10], hand: [-2, 55, 13] }, { elbow: [9, 41, 10], hand: [2, 55, 13] }] }), dip: -3 }
        : story.photo === 'coach' ? root.Poses.make({ arms: [{ elbow: [-16, 53, 0], hand: [-19, 63, 0] }, { elbow: [16, 53, 0], hand: [19, 63, 0] }] })
        : root.Poses.make({ arms: [{ elbow: [-19, 54, 0], hand: [-23, 71, 0] }, { elbow: [19, 54, 0], hand: [23, 71, 0] }] });
      const coach = story.photo === 'coach', hxp = pic.x + (coach ? Math.round(pic.w * 0.4) : pic.w / 2);
      if (coach) {
        // The old coach beside the winner, arms up too.
        const old = { ...look(), skin: '#d0a070', hair: '#eeeeee', name: '', number: '', headband: false, kit: { shirt: '#3a6a4a', stripe: '#2a5a3a', short: '#2a3a4a', shoe: '#ddd', ink: '#10182c' } };
        avatar.draw(ctx, pic.x + Math.round(pic.w * 0.74), pic.y + pic.h + Math.round(24 * sc), sc * 0.92, old, { move: cheering }, Math.PI);
      }
      if (!carried) avatar.draw(ctx, hxp, pic.y + pic.h + Math.round(24 * sc), sc, id === 'veteran' ? older() : look(), { move: cheering }, Math.PI);
      if (story.photo === 'medals' || coach) {
        // Five gold medals, each on its own black ribbon, all hanging from the same neck:
        // the ribbons fan out from the collar and the medals sit in an arc on the chest.
        const mx = hxp, fy = pic.y + pic.h + Math.round(24 * sc);
        const ny = fy - Math.round(49 * sc), r = Math.max(2, Math.round(2.4 * sc)), wd = Math.round(3 * sc), sp = Math.round(r * 1.9);
        const medals = (coach ? [[0, 5.2]] : [[-2, 3.8], [-1, 4.9], [0, 5.6], [1, 4.9], [2, 3.8]]).map(([k, d]) => [mx + k * sp, ny + Math.round(d * r)]);
        const line = (x0, y0, x1, y1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) rect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), 1, 1, '#111'); };
        for (const [x, y] of medals) { line(mx - wd, ny, x, y - r); line(mx + wd, ny, x, y - r); }
        const coin = (x, y) => {
          for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r + r * 0.6 - dy * dy)); rect(x - w - 1, y + dy, (w + 1) * 2 + 1, 1, '#2a2418'); }
          for (let dy = -r + 1; dy <= r - 1; dy++) { const w = Math.floor(Math.sqrt(r * r - dy * dy)); rect(x - w, y + dy, w * 2 + 1, 1, GOLD); }
        };
        for (const i of [0, 4, 1, 3, 2].filter((j) => medals[j])) coin(medals[i][0], medals[i][1]);
      }
      ctx.restore();
      wrap(fill(story.caption || '{} AFTER GOLD NUMBER 26', facts.name), pic.w).forEach((l, i) => ink(l, pic.x, pic.y + pic.h + 4 + i * 8, '#2e2618'));
      // The story, to the right of the photo.
      const bx = pic.x + pic.w + 7, bw = W - m - bx;
      if (story.article) {
        wrap(fill(story.article, country, ...values(id)), bw).forEach((l, i) => ink(l, bx, y + 1 + i * 9, INKC));
      } else {
        ink(tr('BY THE NUMBERS'), bx, y + 3, '#a01828');
        [['TRIES', facts.tries], ['FIRST TRY GOLDS', facts.firstTry], ['DAYS', facts.days]].forEach(([label, value], i) => {
          const yy = y + 13 + i * 9, name = tr(label), room = Math.floor((bw - 16) / CHAR);
          ink(name.slice(0, room), bx, yy, '#2e2618'); ink(String(value), bx + bw, yy, INKC, 1, 'right');
        });
      }
      // Two columns of small print under the photo, up to the fold.
      const cy = y + pic.h + (portrait ? 24 : 18);
      for (let c = 0; c < 3; c++) {
        const cw = Math.floor((inner - 8) / 3), cx = m + c * (cw + 4);
        rect(cx, cy, cw, 1, INKC);
        bars(cx, cy + 4, cw, Math.max(2, Math.floor((p.h - cy - 14) / 3)), c * 7 + 11);
      }
      // The fold: the paper is folded in half and ends here. A strip of the underside
      // shows, darker, with the shade of the crease above it.
      for (let i = 0; i < 6; i++) rect(0, p.h - 12 + i, W, 1, `rgba(60,50,30,${0.02 * i * i / 4})`);
      rect(0, p.h - 5, W, 5, '#e3dcc6'); rect(0, p.h - 5, W, 1, '#b8b09a'); rect(0, p.h - 1, W, 1, INK);
    }

    // ---------- The newspaper falls on a table and the camera goes in ----------

    const TABLE_AT = 0.3, LAND = 1.1;
    function table(W, H, t, portrait) {
      rect(0, 0, W, H, '#7a4a26');
      for (let i = 0; i < H; i += 12) {
        rect(0, i, W, 1, '#5e3819'); rect(0, i + 1, W, 1, '#8a5a30');
        for (let j = 0; j < 5; j++) rect(Math.round(hash(i * 3 + j) * W), i + 4 + j, 10 + j * 8, 1, '#6a4020');
      }
      for (const x of [W * 0.31, W * 0.68]) rect(Math.round(x), 0, 1, H, '#4a2a12'); // the gaps between planks
      // Things on the table jump a little when the newspaper lands.
      const hit = t > LAND ? Math.exp(-(t - LAND) * 5) : 0;
      const jolt = (seed) => [Math.round(Math.sin((t - LAND) * 34 + seed) * 3 * hit), Math.round(Math.cos((t - LAND) * 29 + seed * 2) * 2 * hit)];
      // A big mug seen from above, with steam.
      const [mx, my] = jolt(1), cx = Math.round(W * (portrait ? 0.74 : 0.09)) + mx, cy = Math.round(H * (portrait ? 0.78 : 0.4)) + my, R = 21;
      for (let dy = -R; dy <= R; dy++) { const w = Math.floor(Math.sqrt(R * R - dy * dy)); rect(cx - w, cy + dy, w * 2 + 1, 1, Math.abs(dy) > R - 4 ? '#b8b0a4' : '#f4f0e4'); }
      for (let dy = -14; dy <= 14; dy++) { const w = Math.floor(Math.sqrt(196 - dy * dy)); rect(cx - w, cy + dy, w * 2 + 1, 1, dy < -8 ? '#2a1608' : '#3a2010'); }
      rect(cx - 8, cy - 6, 6, 3, '#6a4020'); rect(cx + 2, cy + 3, 9, 2, '#6a4020'); // the foam
      rect(cx + R - 2, cy - 5, 10, 9, '#f4f0e4'); rect(cx + R + 4, cy - 3, 4, 5, '#7a4a26'); // the handle
      for (let i = 0; i < 3; i++) rect(cx - 10 + i * 9 + Math.round(Math.sin(t * 2 + i) * 3), cy - R - 6 - ((t * 9 + i * 6) % 18), 2, 5, '#ffffff66');
      // Reading glasses.
      const [gjx, gjy] = jolt(3), gx = Math.round(W * 0.07) + gjx, gy = Math.round(H * (portrait ? 0.9 : 0.84)) + gjy;
      for (const dx of [0, 30]) { rect(gx + dx, gy, 24, 16, '#222'); rect(gx + dx + 2, gy + 2, 20, 12, '#9ad0e8'); rect(gx + dx + 3, gy + 3, 7, 2, '#ffffffaa'); }
      rect(gx + 24, gy + 6, 6, 2, '#222'); rect(gx - 8, gy + 4, 8, 2, '#222'); rect(gx + 54, gy + 4, 8, 2, '#222');
      // A pen.
      const [pjx, pjy] = jolt(5), px = Math.round(W * (portrait ? 0.46 : 0.42)) + pjx, py = Math.round(H * (portrait ? 0.95 : 0.93)) + pjy;
      rect(px, py, 58, 6, INK); rect(px + 1, py + 1, 50, 4, '#2a4a8a'); rect(px + 51, py + 1, 6, 4, '#c8c8d0'); rect(px + 58, py + 2, 4, 2, '#222'); rect(px + 4, py + 1, 20, 1, '#5a7ac0');
    }

    function paper(now) {
      const { w: W, h: H, portrait, top, bottom } = view.layout;
      const t = (now - since) / 1000;
      const pw = portrait ? W - 30 : 210, ph = portrait ? 205 : 150;
      table(W, H, t, portrait);
      if (effect && t >= TABLE_AT && !fired.has('whoosh')) { fired.add('whoosh'); effect('whoosh'); }
      if (effect && t >= LAND && !fired.has('thud')) { fired.add('thud'); effect('paper'); }
      if (effect && t >= LAND + 0.05 && !fired.has('clink')) { fired.add('clink'); effect('clink'); }
      const drop = Math.min(1, Math.max(0, (t - TABLE_AT) / (LAND - TABLE_AT)));
      const high = (1 - drop) * (1 - drop); // 1 high above the table, 0 on it
      const bounce = t > LAND ? Math.exp(-(t - LAND) * 6) * Math.sin((t - LAND) * 20) * 0.03 : 0;
      const rest = -0.045, scale = 1 + high * 1.1 + bounce;
      const rot = rest + high * 0.9;
      const landY = portrait ? Math.round((H - bottom - top) * 0.42 + top) : 16 + ph / 2;
      const sx = W / 2 + (portrait ? 0 : 24) + high * 18, sy = landY - high * 14;
      if (t >= TABLE_AT) {
        // The shadow grows sharper and closer as the paper comes down.
        const off = 5 + high * 26;
        ctx.globalAlpha = 0.15 + 0.3 * (1 - high);
        rect(Math.round(sx - pw / 2 + off), Math.round(sy - ph / 2 + off * 1.2), pw, ph, '#000');
        ctx.globalAlpha = 1;
      }
      if (t >= TABLE_AT) {
        ctx.save();
        ctx.translate(sx, sy); ctx.rotate(rot); ctx.scale(scale, scale); ctx.translate(-pw / 2, -ph / 2);
        ctx.beginPath(); ctx.rect(-2, -2, pw + 4, ph + 4); ctx.clip();
        page(now, box(0, 0, pw, ph));
        ctx.restore();
      }
      if (t > 1.8 && Math.floor(now / 500) % 2) text(tr('TAP OR ENTER: BACK'), W / 2, H - bottom - 8, '#fff', 1, 'center');
    }

    // ---------- Congratulations: the podium and the fireworks ----------

    const FIRE = ['#ffd23f', '#e8505b', '#7ad0ff', '#5be37d', '#ff9ad0', '#fff'];
    const LAUNCH = 0.8, RISE = 0.7, BURST = 1.6;
    function fireworks(g, t, portrait) {
      const k1 = Math.floor((t - 0.3) / LAUNCH), k0 = Math.max(0, k1 - 2);
      for (let k = k0; k <= k1; k++) {
        const u = t - 0.3 - k * LAUNCH;
        if (u < 0) continue;
        const x = g.x + g.w * (0.1 + 0.8 * hash(k * 3.1)), y1 = g.y + 40 + hash(k * 7.7) * g.h * 0.28, color = FIRE[k % FIRE.length];
        if (effect && !fired.has('r' + k)) { fired.add('r' + k); effect('rocket'); }
        if (u < RISE) {
          const e = 1 - (1 - u / RISE) ** 2, y = g.floor - 16 + (y1 - (g.floor - 16)) * e;
          rect(Math.round(x), Math.round(y), 2, 4, '#fff6c0'); rect(Math.round(x), Math.round(y + 5), 1, 4, '#ffb347');
          continue;
        }
        if (effect && !fired.has('b' + k)) { fired.add('b' + k); effect('burst'); }
        const b = (u - RISE) / BURST;
        if (b > 1) continue;
        if (b < 0.1) rect(Math.round(x - 6), Math.round(y1 - 6), 13, 13, '#ffffff55');
        ctx.globalAlpha = Math.min(1, (1 - b) * 1.6);
        const power = (g.w > 240 ? 34 : 40) * (0.8 + 0.4 * hash(k + 5));
        for (let i = 0; i < 30; i++) {
          const ang = (i / 30) * Math.PI * 2, sp = power * (i % 2 ? 1 : 0.62), e = 1 - (1 - b) ** 2;
          const px = x + Math.cos(ang) * sp * e, py = y1 + Math.sin(ang) * sp * e + 26 * b * b;
          rect(Math.round(px), Math.round(py), 2, 2, i % 5 === 0 ? '#fff' : color);
        }
        ctx.globalAlpha = 1;
      }
    }

    function congrats(now) {
      const { w: W, h: H, portrait, top, bottom } = view.layout;
      const y0 = portrait ? top + 26 : 18;
      const g = { x: 0, y: y0, w: W, h: H - bottom - y0 };
      g.cx = Math.round(W / 2); g.floor = g.y + g.h - 8;
      const t = (now - since) / 1000;
      rect(0, 0, W, H, '#07061a');
      background('night', g, now);
      if (effect && t >= 0.1 && !fired.has('fanfare')) { fired.add('fanfare'); effect('fanfare'); }
      fireworks(g, t, portrait);
      // The podium: second, first and third.
      const S = Math.min(portrait ? 2.3 : 1.7, g.h / 150), sw = Math.round(Math.min(56, W / 4)), steps = [[-sw, 22, 2], [0, 34, 1], [sw, 14, 3]];
      steps.forEach(([dx, h, n]) => {
        const x = g.cx + dx - Math.round(sw / 2) + 1;
        rect(x - 1, g.floor - h - 1, sw, h + 1, INK);
        rect(x, g.floor - h, sw - 2, h, n === 1 ? '#e8b730' : n === 2 ? '#b8bcc8' : '#b8743a'); rect(x, g.floor - h, sw - 2, 2, '#ffffff66');
        text(String(n), x + sw / 2 - 1, g.floor - h + 5, INK, 2, 'center');
      });
      const rival = (i) => ({ ...look(), kit: root.Countries.byId(['BRA', 'JPN'][i]).kit, skin: i ? '#c88a5a' : '#8a5a3a', hair: '#111', name: '', number: '', headband: false, country: ['BRA', 'JPN'][i] });
      const kinds = root.Poses.kinds;
      // Second: ashamed, bent forward with the hands over the face. Third: arms crossed,
      // head low. Both only breathe and now and then let out a slow sigh.
      // The head goes down slowly and comes back up, every few seconds.
      const nodDown = (off) => { const u = ((t + off) % 4) / 4; return u < 0.7 ? Math.sin(Math.PI * (u / 0.7)) ** 1.5 : 0; };
      const d3 = nodDown(0.6), tremble = Math.sin(t * 38) * 0.7 + Math.sin(t * 23) * 0.4;
      const ashamed = { ...root.Poses.make({ lean: 11, lift: -5 + tremble,
        arms: [{ elbow: [-9, 41, 10], hand: [-2, 55 + tremble, 13] }, { elbow: [9, 41, 10], hand: [2, 55 + tremble, 13] }] }), dip: -3 };
      const sulking = { ...root.Poses.make({ lean: 4 + 2 * d3, lift: -1 - d3, arms: [{ elbow: [-9, 36, 8], hand: [8, 39, 11] }, { elbow: [9, 36, 8], hand: [-8, 39, 11] }] }), dip: -5 * d3 };
      if (story.persistent) {
        // The first rival applauds over the head, the second waves to the winner.
        const clap = (off) => { const c = (Math.sin(t * 10 + off) + 1) / 2; return root.Poses.make({ arms: [{ elbow: [-13, 52, 3], hand: [-5 + 3.5 * c, 61, 6] }, { elbow: [13, 52, 3], hand: [5 - 3.5 * c, 61, 6] }] }); };
        const hiw = root.Poses.make({ arms: [{ elbow: [-15, 52, 0], hand: [-18 - Math.sin(t * 6) * 3, 62, 0] }, { elbow: [10, 33, 0], hand: [10, 22, 0] }] });
        avatar.draw(ctx, g.cx - sw + 1, g.floor + 3 - 22, S * 0.8, rival(0), { move: clap(0) }, Math.PI);
        avatar.draw(ctx, g.cx + sw + 1, g.floor + 3 - 14, S * 0.8, rival(1), { move: hiw }, Math.PI);
      } else if (story.clean) {
        // Friendly respect: each rival waves with one hand, the other arm hanging.
        const hi = (off, sd) => root.Poses.make({ arms: [{ elbow: [-sd * 15, 52, 0], hand: [-sd * (18 + Math.sin(t * 6 + off) * 3), 62, 0] }, { elbow: [sd * 10, 33, 0], hand: [sd * 10, 22, 0] }] });
        ctx.save(); ctx.translate(g.cx - sw + 1, 0); ctx.scale(-1, 1);
        avatar.draw(ctx, 0, g.floor + 3 - 22, S * 0.8, rival(0), { move: hi(0, 1) }, Math.PI);
        ctx.restore();
        // The second one is flipped horizontally.
        avatar.draw(ctx, g.cx + sw + 1, g.floor + 3 - 14, S * 0.8, rival(1), { move: hi(1.3, 1) }, Math.PI);
      } else if (story.expert) {
        // The rivals applaud over their heads, impressed: clear of the shoulders.
        const clap = (off) => { const c = (Math.sin(t * 10 + off) + 1) / 2; return root.Poses.make({ arms: [{ elbow: [-13, 52, 3], hand: [-5 + 3.5 * c, 61, 6] }, { elbow: [13, 52, 3], hand: [5 - 3.5 * c, 61, 6] }] }); };
        avatar.draw(ctx, g.cx - sw + 1, g.floor + 3 - 22, S * 0.8, rival(0), { move: clap(0) }, Math.PI);
        avatar.draw(ctx, g.cx + sw + 1, g.floor + 3 - 14, S * 0.8, rival(1), { move: clap(1.3) }, Math.PI);
      } else if (story.guilty) {
        // Respect, held back: both stand still with a slow nod.
        const calm = (off) => ({ ...root.Poses.make({}), dip: -2 * nodDown(off) });
        avatar.draw(ctx, g.cx - sw + 1, g.floor + 3 - 22, S * 0.8, rival(0), { move: calm(0.2) }, Math.PI - 0.3);
        avatar.draw(ctx, g.cx + sw + 1, g.floor + 3 - 14, S * 0.8, rival(1), { move: calm(1.4) }, Math.PI + 0.3);
      } else if (story.suspicious) {
        // Both look sideways at the winner, arms crossed, and now and then whisper.
        const doubt = root.Poses.make({ arms: [{ elbow: [-9, 36, 8], hand: [8, 39, 11] }, { elbow: [9, 36, 8], hand: [-8, 39, 11] }] });
        avatar.draw(ctx, g.cx - sw + 1, g.floor + 3 - 22, S * 0.8, rival(0), { move: doubt }, Math.PI - 0.75);
        avatar.draw(ctx, g.cx + sw + 1, g.floor + 3 - 14, S * 0.8, rival(1), { move: doubt }, Math.PI + 0.75);
        if (t > 1.2 && Math.floor(t * 1.5) % 2) text('?', g.cx - sw + 1, g.floor - 22 - 62 * S * 0.8 - 8, '#fff', 2, 'center');
        if (t > 1.9 && Math.floor(t * 1.5 + 0.5) % 2) text('?', g.cx + sw + 1, g.floor - 14 - 62 * S * 0.8 - 8, '#fff', 2, 'center');
      } else {
        avatar.draw(ctx, g.cx - sw + 1, g.floor + 3 - 22, S * 0.8, rival(0), { move: ashamed }, Math.PI);
        avatar.draw(ctx, g.cx + sw + 1, g.floor + 3 - 14, S * 0.8, rival(1), { move: sulking }, Math.PI);
      }
      // First: Chun-Li's victory hop. A squat with the fists beside the head, then a jump
      // with both arms up, over and over.
      const cyc = (t * 0.55) % 1, sq = cyc < 0.3 ? ease01(cyc / 0.3) : cyc < 0.42 ? 1 : cyc > 0.96 ? ease01((1 - cyc) / 0.04) : 0;
      const a = cyc >= 0.42 && cyc <= 0.96 ? (cyc - 0.42) / 0.54 : 0, up = ease01(a * 4) * (a > 0 ? 1 : 0), air = Math.sin(Math.PI * a);
      const mix2 = (x, y, k) => x + (y - x) * k;
      const sides2 = (fn) => [-1, 1].map(fn);
      const hop = root.Poses.make({
        lift: -9 * sq,
        legs: sides2((sd) => ({ knee: [sd * mix2(mix2(5, 11, sq), 7, up), mix2(mix2(12, 9, sq), 19, up), mix2(0, 5, sq)], foot: [sd * mix2(mix2(5, 12, sq), 9, up), mix2(2, 11, up), mix2(0, -2, up)] })),
        arms: sides2((sd) => ({ elbow: [sd * mix2(mix2(13.5, 17, sq), 10, up), mix2(mix2(37, 47, sq), 58, up), mix2(0, 2, sq)], hand: [sd * mix2(mix2(14, 9, sq), 5, up), mix2(mix2(30, 56, sq), 73, up), mix2(0, 5, sq)] })),
      });
      if (story.expert || story.clean || story.persistent) {
        // Both arms up in the air, a big smile, a small pump of the fists.
        const pump = Math.sin(t * 6) * 2;
        const cheer = root.Poses.make({ arms: [{ elbow: [-16, 53 + pump * 0.4, 0], hand: [-19, 63 + pump * 0.8, 0] }, { elbow: [16, 53 + pump * 0.4, 0], hand: [19, 63 + pump * 0.8, 0] }] });
        avatar.draw(ctx, g.cx, g.floor + 3 - 34, S, { ...look(), face: 'happy' }, { move: cheer }, Math.PI);
        if (story.persistent) { const hy = g.floor + 3 - 34 - 56 * S; for (let i = 0; i < 3; i++) rect(Math.round(g.cx + (i % 2 ? 1 : -1) * (8 + i * 2) * S * 0.6), Math.round(hy - 4 + ((t * 18 + i * 7) % 14)), 2, 3, '#7ad0ff'); }
      } else if (story.guilty) {
        // Hands on the hips, the eyes on the floor and a sigh now and then: no jumping.
        const k = t % 5, lifted = k < 1.2 ? 0 : k < 2 ? ease01((k - 1.2) / 0.8) : k < 3 ? 1 : k < 3.8 ? 1 - ease01((k - 3) / 0.8) : 0;
        const bowAt = 0.85 - 0.85 * lifted;
        const humble = { ...root.Poses.make({ arms: [{ elbow: [-17, 34, -2], hand: [-9, 27, 3] }, { elbow: [17, 34, -2], hand: [9, 27, 3] }] }), bow: bowAt, dip: -2 };
        avatar.draw(ctx, g.cx, g.floor + 3 - 34, S, look(), { move: humble }, Math.PI);
      } else if (story.suspicious) {
        // Not a winner's hop: a nervous smile and a small wave with one hand, the other
        // arm hanging down, glancing at the rivals and sweating.
        const wv = Math.sin(t * 7) * 3.5, glance = Math.sin(t * 1.6) * 0.55;
        const uneasy = root.Poses.make({
          arms: [{ elbow: [-17, 52, 0], hand: [-20 + wv, 63, 0] }, { elbow: [10, 33, 0], hand: [10, 22, 0] }],
        });
        avatar.draw(ctx, g.cx, g.floor + 3 - 34, S, look(), { move: uneasy }, Math.PI + glance);
        const hy = g.floor + 3 - 34 - 56 * S;
        for (let i = 0; i < 3; i++) rect(Math.round(g.cx + (i % 2 ? 1 : -1) * (8 + i * 2) * S * 0.6), Math.round(hy - 4 + ((t * 18 + i * 7) % 14)), 2, 3, '#7ad0ff');
      } else avatar.draw(ctx, g.cx, g.floor + 3 - 34 - Math.round(Math.min(air * 40 * S, g.h * 0.2)), S, look(), { move: hop }, Math.PI);
      // The title: big, gold, with a dark outline so that it reads over the fireworks.
      const size = 3, bob = Math.round(Math.sin(t * 5) * 2);
      const title = tr('CONGRATULATIONS!'), ty = g.y + 8 + bob;
      const outlined = (str, x, y, color, sz) => {
        for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) text(str, x + ox * sz, y + oy * sz, INK, sz, 'center');
        text(str, x, y, color, sz, 'center');
      };
      const shine = Math.floor(t * 8) % 2 ? '#fff6c0' : GOLD;
      outlined(title, g.cx, ty, shine, size);
      // The name and the medals: under the title on a phone, to the side on a wide screen
      // so that the jumping athlete does not cover them.
      const pw = portrait ? Math.min(W - 24, Math.max(title.length * CHAR * 2.2, (facts.name.length + 2) * 8 + 20)) : 120;
      const pcx = portrait ? g.cx : 12 + pw / 2, py = portrait ? ty + size * 8 + 8 : g.y + 56;
      rect(pcx - pw / 2 - 1, py - 1, pw + 2, 33, INK); rect(pcx - pw / 2, py, pw, 31, '#2a1a58'); rect(pcx - pw / 2, py, pw, 2, GOLD);
      text(facts.name, pcx, py + 6, '#fff', 2, 'center');
      text(fill('{} GOLD MEDALS', 26), pcx, py + 21, GOLD, 1, 'center');
      if (t > 1.5 && Math.floor(now / 500) % 2) text(tr('TAP OR ENTER'), g.cx, g.floor + 3 - 0, '#fff', 1, 'center');
    }

    // ---------- The comic ----------

    const GUTTER = 4, GAP = 3, SLIDE = 0.4; // seconds between one panel and the next, and for one to slide in
    function panelBoxes(n) {
      const { w: W, h: H, portrait, top, bottom } = view.layout;
      const y0 = (portrait ? top + 26 : 18) + 4, h = H - bottom - y0 - 4;
      const boxes = [];
      if (portrait) {
        const ph = Math.floor((h - (n - 1) * GUTTER) / n);
        for (let i = 0; i < n; i++) boxes.push(box(4, y0 + i * (ph + GUTTER), W - 8, ph));
      } else if (n === 2) {
        const pw = Math.floor((W - 8 - GUTTER) / 2);
        boxes.push(box(4, y0, pw, h), box(4 + pw + GUTTER, y0, pw, h));
      } else if (n === 3) {
        const ph = Math.floor((h - GUTTER) / 2), pw = Math.floor((W - 8 - GUTTER) / 2);
        boxes.push(box(4, y0, W - 8, ph), box(4, y0 + ph + GUTTER, pw, ph), box(4 + pw + GUTTER, y0 + ph + GUTTER, pw, ph));
      } else if (n === 5) {
        const yy = y0 + 6, ph = Math.floor((h - 6 - GUTTER) / 2), p3 = Math.floor((W - 8 - 2 * GUTTER) / 3), p2 = Math.floor((W - 8 - GUTTER) / 2); // a bit lower, clear of the back button
        for (let i = 0; i < 3; i++) boxes.push(box(4 + i * (p3 + GUTTER), yy, p3, ph));
        for (let i = 0; i < 2; i++) boxes.push(box(4 + i * (p2 + GUTTER), yy + ph + GUTTER, p2, ph));
      } else {
        const ph = Math.floor((h - GUTTER) / 2), pw = Math.floor((W - 8 - GUTTER) / 2);
        for (let i = 0; i < n; i++) boxes.push(box(4 + (i % 2) * (pw + GUTTER), y0 + Math.floor(i / 2) * (ph + GUTTER), pw, ph));
      }
      return boxes;
    }

    function comic(now) {
      const { w: W, h: H } = view.layout;
      rect(0, 0, W, H, '#140c2e');
      const list = shorts(), boxes = panelBoxes(list.length);
      const count = Math.min(list.length, Math.max(manual, Math.floor((now - since) / 1000 / GAP) + 1));
      for (let i = 0; i < count; i++) {
        if (panelAt[i] === undefined) panelAt[i] = now;
        const q = boxes[i], s = list[i], t = (now - panelAt[i]) / 1000;
        // Each panel sweeps in from a side, one from the left and the next from the right.
        const slide = 1 - ease01(t / SLIDE), off = Math.round(slide * (W + 8) * (i % 2 ? 1 : -1));
        if (effect && !fired.has('p' + i)) { fired.add('p' + i); effect('whoosh'); }
        ctx.save(); ctx.translate(off, 0);
        rect(q.x - 2, q.y - 2, q.w + 4, q.h + 4, '#f4ecd0'); rect(q.x - 1, q.y - 1, q.w + 2, q.h + 2, INK);
        const phrase = s.text.includes('{}') ? fill(s.text, ...(s.values ? s.values() : values(id))) : tr(s.text);
        const lines = wrap(phrase, q.w - 12), capH = lines.length * 9 + 5;
        const g = { x: q.x, y: q.y + capH, w: q.w, h: q.h - capH };
        g.cx = Math.round(g.x + g.w / 2); g.floor = g.y + g.h - 3; g.S = Math.min(2.4, Math.max(0.5, (g.h - 12) / 62));
        background(s.bg, g, now);
        ctx.save(); ctx.beginPath(); ctx.rect(g.x, g.y, g.w, g.h); ctx.clip();
        s.draw(g, Math.max(0, t - SLIDE));
        ctx.restore();
        rect(q.x, q.y, q.w, capH, '#ffe27a'); rect(q.x, q.y + capH - 1, q.w, 1, INK);
        let left = Math.floor(Math.max(0, t - SLIDE) * 40);
        lines.forEach((line, j) => { text(line.slice(0, Math.max(0, left)), q.x + 4, q.y + 3 + j * 9, INK, 1); left -= line.length + 1; });
        ctx.restore();
      }
      return count >= list.length && (now - panelAt[list.length - 1]) / 1000 > 3.5; // the last gag gets to finish
    }

    function draw(now) {
      const { w: W, portrait, top } = view.layout;
      if (phase === 0) congrats(now);
      else if (phase === 1) {
        if (comic(now) && Math.floor(now / 500) % 2) text(tr('TAP OR ENTER'), W / 2, view.layout.h - view.layout.bottom - 3, '#fff', 1, 'center');
      } else paper(now);
      Layout.drawBack(view, Layout.backBox(view.layout));
      if (phase === 1) text(tr(story.name), W / 2 + 28, (portrait ? top + 9 : 9), GOLD, 1, 'center');
    }

    // Returns 'back' when the player leaves.
    function advance(now) {
      if (phase === 0) {
        if (now - since < 1200) return null;
        phase = story.comic === false ? 2 : 1; since = now; manual = 0; panelAt = []; fired.clear();
        return null;
      }
      if (phase === 1) {
        const n = shorts().length, shown = Math.min(n, Math.max(manual, Math.floor((now - since) / 1000 / GAP) + 1));
        if (shown < n) { manual = shown + 1; return null; }
        if (panelAt[n - 1] === undefined || now - panelAt[n - 1] < 3500) return null;
        phase = 2; since = now; fired.clear(); return null;
      }
      // The newspaper stays on the table; a tap, once it has landed, goes back to the menu.
      return now - since < 1500 ? null : 'back';
    }
    function click(x, y, now) {
      if (inside(Layout.backBox(view.layout), x, y)) return 'back';
      return advance(now);
    }
    function key(e, now) {
      if (e.key === 'Escape' || e.key === 'Backspace') return 'back';
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') return advance(now);
      return null;
    }
    // While the page waits for the first tap (sound blocked) the show does not start.
    const hold = (now) => { if (phase === 0) { since = now; fired.clear(); } };
    const congratulating = () => !!story && phase === 0;

    return { start, open, draw, click, key, hold, congratulating, STORIES };
  }

  const api = { STORIES, create };
  if (typeof module !== 'undefined') module.exports = api;
  else root.EndingsUi = api;
})(this);
