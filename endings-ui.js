// The ending screens: three scenes told one tap at a time, then the newspaper of the player.
(function (root) {
  'use strict';

  const INK = '#180a28', GOLD = '#ffd23f', DIM = '#b8acd8', PAPER = '#f4ecd0', PRINT = '#2a2418';
  const CHAR = 4; // px per letter at size 1
  const box = (x, y, w, h) => ({ x, y, w, h });
  const inside = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

  // The words of each ending. {} stands for a name or a number.
  const STORIES = {
    robot: {
      name: 'THE ROBOT',
      headline: '{} PASSES AS HUMAN, BARELY',
    },
    scandal: {
      name: 'THE SCANDAL',
      headline: '{} STRIPPED OF EVERY MEDAL',
    },
    redemption: {
      name: 'THE REDEMPTION',
      headline: '{}: THE COMEBACK',
    },
    immortal: {
      name: 'THE IMMORTAL',
      headline: '{} HAS A SPORT NAMED AFTER THEM',
    },
    persistent: {
      name: 'NEVER GIVE UP',
      headline: '{} NEVER GAVE UP',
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
      name: 'THE CLEAN LEGEND',
      headline: '{}, THE CLEAN LEGEND',
    },
  };

  const SIGNS = { immortal: 'THE {} RULE', master: '{} ACADEMY' };

  const two = (n) => String(n).padStart(2, '0');
  const hours = (ms) => `${Math.floor(ms / 3600000)}H ${two(Math.floor(ms / 60000) % 60)}M`;

  // I18n and Events are loaded by the page; Home gives the names of the events.
  function create({ view, avatar, look, art }) {
    const { ctx, rect, text } = view;
    const I = () => root.I18n;
    const tr = (s) => (I() ? I().t(s) : s);
    // Fills the {} of a phrase, in the language on screen.
    const fill = (phrase, ...values) => {
      let i = 0;
      return tr(phrase).replace(/\{\}/g, () => String(values[i++]));
    };

    let scenes = null;
    let story = null, facts = null, id = null, scene = 0, since = 0;
    scenes = root.EndingScenes.create({ view, avatar, look, tr, fill, facts: () => facts });
    const eventName = (e) => {
      const found = root.Home && root.Home.EVENTS.find((x) => x.id === e);
      return tr(found ? found.name : e.toUpperCase());
    };

    function start(ending, data, now) {
      id = ending; story = STORIES[ending]; facts = data; scene = 0; since = now;
    }
    const open = () => !!story;
    const shorts = () => scenes[id];
    const last = () => shorts().length; // the newspaper comes after the shorts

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

    const SCENE_TIME = 6.5; // seconds a short runs before the next one starts by itself

    function drawScene(n, now) {
      const { w: W, h: H, portrait, top, bottom } = view.layout;
      const capH = portrait ? 58 : 40;
      const area = box(0, portrait ? top + 28 : 24, W, H - bottom - capH - (portrait ? top + 28 : 24) - 14);
      const g = { x: area.x, y: area.y, w: area.w, h: area.h, cx: Math.round(W / 2), floor: area.y + area.h - 8, S: Math.min(2.4, (area.h - 30) / 62) };
      const s = shorts()[n], t = (now - since) / 1000;
      background(s.bg, g, now);
      ctx.save(); ctx.beginPath(); ctx.rect(g.x, g.y, g.w, g.h); ctx.clip();
      s.draw(g, t);
      ctx.restore();
      const cap = box(6, H - bottom - capH - 6, W - 12, capH);
      Layout.drawPanel(view, cap, { rim: GOLD });
      const phrase = s.text.includes('{}') ? fill(s.text, ...values(id)) : tr(s.text);
      const lines = wrap(phrase, cap.w - 12);
      let left = Math.floor(t * 45);
      lines.forEach((line, i) => {
        text(line.slice(0, Math.max(0, left)), cap.x + 6, cap.y + 8 + i * 10, '#fff', 1);
        left -= line.length + 1;
      });
      return cap;
    }

    // The numbers that go into the phrases of each ending.
    function values(ending) {
      if (ending === 'persistent') return [eventName(facts.hardest.event), facts.hardest.tries];
      if (ending === 'prodigy' || ending === 'veteran') return [facts.days];
      if (ending === 'master') return [facts.sessions];
      return [];
    }

    function paper(now) {
      const { w: W, h: H, portrait, top, bottom } = view.layout;
      Backdrops.menu(view);
      const p = box(6, portrait ? top + 28 : 22, W - 12, H - bottom - (portrait ? top + 28 : 22) - 30);
      rect(p.x - 1, p.y - 1, p.w + 2, p.h + 2, INK); rect(p.x, p.y, p.w, p.h, PAPER);
      text(tr('FINGER PODIUM TIMES'), W / 2, p.y + 6, PRINT, portrait ? 2 : 1, 'center');
      rect(p.x + 6, p.y + (portrait ? 24 : 16), p.w - 12, 1, PRINT);
      const head = story.headline.includes('{}') ? fill(story.headline, facts.name, ...(id === 'prodigy' ? [facts.days] : [])) : tr(story.headline);
      const size = portrait ? 2 : 1;
      const lines = wrap(head, (p.w - 16) / size);
      lines.forEach((l, i) => text(l, W / 2, p.y + (portrait ? 30 : 21) + i * (size * 8 + 2), PRINT, size, 'center'));
      let y = p.y + (portrait ? 34 : 24) + lines.length * (size * 8 + 2);
      const picture = box(p.x + 8, y, portrait ? 70 : 60, portrait ? 84 : 52);
      rect(picture.x - 1, picture.y - 1, picture.w + 2, picture.h + 2, PRINT); rect(picture.x, picture.y, picture.w, picture.h, '#c8bd98');
      ctx.save(); ctx.beginPath(); ctx.rect(picture.x, picture.y, picture.w, picture.h); ctx.clip();
      avatar.draw(ctx, picture.x + picture.w / 2, picture.y + picture.h + 6, portrait ? 1.25 : 0.85, id === 'veteran' ? older() : look(), { move: root.Poses.kinds.balance(0) }, Math.PI);
      ctx.restore();
      root.Countries.drawFlag(ctx, facts.country, picture.x, picture.y + picture.h + 4, 18, 12);
      text(facts.name || 'YOU', picture.x + 22, picture.y + picture.h + 7, PRINT, 1);
      const rows = [
        ['PLAYED', hours(facts.playMs)], ['DAYS', facts.days], ['TRIES', facts.tries],
        ['FIRST TRY GOLDS', facts.firstTry], ['MEDALS WITH DOPING', facts.dopedMedals],
        ['TRAINING SESSIONS', facts.sessions],
      ];
      const x0 = picture.x + picture.w + 8, wide = p.x + p.w - 8 - x0;
      rows.forEach(([label, value], i) => {
        const yy = y + i * (portrait ? 14 : 8);
        const name = tr(label);
        text(name.length * CHAR > wide - 20 ? name.slice(0, Math.floor((wide - 20) / CHAR)) : name, x0, yy, '#5a4a30', 1);
        text(String(value), p.x + p.w - 8, yy + (portrait ? 7 : 0), PRINT, 1, 'right');
      });
      if (facts.hardest) {
        const yy = y + rows.length * (portrait ? 14 : 8) + 2;
        const line = fill('TOUGHEST: {} ({} TRIES)', eventName(facts.hardest.event), facts.hardest.tries);
        wrap(line, wide).forEach((l, i) => text(l, x0, yy + i * 8, '#8a2a2a', 1));
      }
      if (Math.floor(now / 500) % 2) text(tr('TAP OR ENTER: BACK'), W / 2, p.y + p.h + 10, '#fff', 1, 'center');
    }

    function draw(now) {
      const { w: W, h: H, portrait, top } = view.layout;
      rect(0, 0, W, H, '#140c2e'); // nothing from the previous screen may show through
      if (scene < last() && (now - since) / 1000 > SCENE_TIME) { scene++; since = now; }
      if (scene >= last()) paper(now);
      else {
        drawScene(scene, now);
        const dots = last() + 1;
        for (let i = 0; i < dots; i++) rect(Math.round(W / 2 - dots * 5 + i * 10), (portrait ? top + 16 : 14), 6, 3, i === scene ? GOLD : '#4b3a80');
      }
      Layout.drawBack(view, Layout.backBox(view.layout));
      text(tr(story.name), W / 2 + 28, (portrait ? top + 9 : 9), GOLD, 1, 'center');
    }

    // Returns 'back' when the player leaves, 'again' for nothing special.
    function advance(now) {
      if (scene >= last()) return 'back';
      scene++; since = now;
      return null;
    }
    function click(x, y, now) {
      if (inside(Layout.backBox(view.layout), x, y)) return 'back';
      return advance(now);
    }
    function key(e, now) {
      if (e.key === 'Escape' || e.key === 'Backspace') return 'back';
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') return advance(now);
      if (e.key === 'ArrowLeft' && scene > 0) { scene--; since = now; }
      return null;
    }

    return { start, open, draw, click, key, STORIES };
  }

  const api = { STORIES, create };
  if (typeof module !== 'undefined') module.exports = api;
  else root.EndingsUi = api;
})(this);
