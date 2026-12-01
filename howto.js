// "How to play": numbered cards shown between the intro of an event and its start, and
// from the pause. Each card pairs the gesture (a finger on the phone or the trackpad, and
// the keys) with what it does, shown by the game's own camera and animated in a loop.
// An event has a guide if it is in GUIDES.
(function (root) {
  'use strict';

  const INK = '#10101c', WHITE = '#ffffff', DIM = '#9ab', GOLD = '#f9d56e';
  const GREEN = '#5be37d', RED = '#e8505b';
  const clamp = (v) => Math.max(0, Math.min(1, v));

  // A pointing hand. The tip of the index finger is at column 4.5, row 0.
  const HAND = [
    '....##......',
    '...#oo#.....',
    '...#oo#.....',
    '...#oo#.....',
    '...#oo###...',
    '...#oo#oo##.',
    '##.#oo#oo#o#',
    '#o##oooooooo#',
    '#oo#oooooooo#',
    '.#oooooooooo#',
    '..#ooooooooo#',
    '...#oooooooo#',
    '...#ooooooo#.',
    '....########.',
  ];

  // Beats of each loop, in seconds.
  const WAIT_T = 3, GO_AT = 1.7;  // "set", then "go"
  const RUN_T = 0.5;              // one swipe of each finger
  const JUMP_T = 2.2, TAKE_OFF = 0.85; // one hurdle cleared
  const SPEED = 8;                     // m/s of the athlete shown

  const GUIDES = {
    hurdles400: {
      goal: '10 HURDLES - FINISH FIRST!',
      steps: [
        { id: 'wait', word: 'WAIT', color: WHITE },
        { id: 'run', word: 'RUN!', color: GREEN },
        { id: 'jump', word: 'JUMP!', color: GOLD },
      ],
    },
  };

  // Where everything goes on a screen of this layout.
  function boxes({ w, h, portrait, top = 0, bottom = 0 }, count = 3) {
    if (portrait) {
      const head = top + 52, foot = bottom + 36, gap = 5;
      const tall = Math.min(124, Math.floor((h - head - foot - gap * (count - 1)) / count));
      const from = head + Math.floor((h - head - foot - tall * count - gap * (count - 1)) / 2);
      return {
        back: { x: 4, y: top + 3, w: 60, h: 20 },
        title: top + 27,
        cards: Array.from({ length: count }, (_, i) => ({ x: 4, y: from + i * (tall + gap), w: w - 8, h: tall })),
        ready: { x: 4, y: h - bottom - 31, w: w - 8, h: 26 },
      };
    }
    const gap = 4, wide = Math.floor((w - 8 - gap * (count - 1)) / count);
    return {
      back: { x: 4, y: 4, w: 60, h: 18 },
      title: 5,
      cards: Array.from({ length: count }, (_, i) => ({ x: 4 + i * (wide + gap), y: 28, w: wide, h: h - 28 - 26 })),
      ready: { x: w / 2 - 64, y: h - 22, w: 128, h: 18 },
    };
  }

  // view: the screen. camera(): a { canvas, view } to show the game in a card.
  function create({ view, camera }) {
    const { ctx, rect, text } = view;

    // A filled box with its corners cut, and a border.
    function slab(x, y, w, h, color, edge) {
      rect(x + 2, y, w - 4, h, edge || color);
      rect(x, y + 2, w, h - 4, edge || color);
      rect(x + 1, y + 1, w - 2, h - 2, edge || color);
      if (edge) rect(x + 2, y + 2, w - 4, h - 4, color);
    }

    function hand(tipX, tipY, px, skin) {
      HAND.forEach((row, r) => [...row].forEach((c, i) => {
        if (c !== '.') rect(tipX + (i - 4.5) * px, tipY + r * px, px, px, c === '#' ? INK : skin);
      }));
    }

    // A thick arrow from y0 to y1, pointing at y1.
    function arrow(x, y0, y1, px, color) {
      const way = Math.sign(y1 - y0), head = 5 * px;
      const neck = y1 - way * head;
      rect(x - px * 1.5, Math.min(y0, neck), px * 3, Math.abs(neck - y0), color);
      for (let i = 0; i < 5; i++) {
        const half = (5 - i) * px, y = neck + way * i * px;
        rect(x - half, way > 0 ? y : y - px, half * 2, px, color);
      }
    }

    function cross(x, y, px, color) {
      for (let i = -4; i <= 4; i++) {
        rect(x + i * px, y + i * px, px * 2, px * 2, color);
        rect(x + i * px, y - i * px, px * 2, px * 2, color);
      }
    }

    // A key of the keyboard, lit while pressed. `mark`: 'left', 'right' or a word.
    function key(x, y, w, h, mark, lit, color) {
      const drop = lit ? 1 : 0;
      slab(x, y + 2, w, h, '#6a6a88');
      slab(x, y + drop, w, h, lit ? color : WHITE);
      const cx = x + w / 2, cy = y + drop + h / 2;
      if (mark !== 'left' && mark !== 'right') {
        text(mark, cx, cy - 2, INK, 1, 'center');
        return;
      }
      const way = mark === 'left' ? -1 : 1;
      rect(cx - 4, cy - 1, 8, 2, INK);
      for (let i = 0; i < 4; i++) rect(cx + way * (4 - i) - (way < 0 ? 0 : 1), cy - i - 1, 1, i * 2 + 2, INK);
    }

    // The phone or trackpad of a gesture box; returns the surface the finger moves on.
    function device(box, px, touch) {
      const h = Math.min(box.h - 2, 40 * px);
      const w = touch ? 28 * px : 36 * px;
      const keys = touch ? 0 : 34 * px; // room for two keys, or the space bar
      const x = Math.round(box.x + (box.w - w - keys - (keys ? 3 * px : 0)) / 2);
      const y = Math.round(box.y + (box.h - h) / 2);
      if (touch) {
        slab(x, y, w, h, '#3a3a58', '#c8c8dc');
        rect(x + 3, y + 5 * px, w - 6, h - 9 * px, '#24243c');
        rect(x + w / 2 - 4 * px, y + 2 * px, 8 * px, px, '#c8c8dc');
      } else slab(x, y + 3 * px, w, h - 6 * px, '#3a3a58', '#c8c8dc');
      return { x, y, w, h, keys: x + w + 3 * px };
    }

    // One finger sliding along an arrow: k 0..1 is how far, `way` 1 down, -1 up.
    function slide(x, d, k, way, px, color, skin, shown = true) {
      const high = d.y + d.h * 0.14, low = d.y + Math.max(d.h * 0.45, d.h - 15 * px); // the hand fits
      const from = way > 0 ? high : low, to = way > 0 ? low : high;
      arrow(x - 6 * px, from, to, px, color);
      if (shown) hand(x + px, from + (to - from) * k, px, skin);
    }

    // What the player does.
    function gesture(step, t, box, px, touch, skin) {
      const d = device(box, px, touch);
      const mid = d.x + d.w / 2;
      const kw = 15 * px, kh = 14 * px, ky = d.y + (d.h - kh) / 2;
      if (step === 'wait') {
        const u = t % WAIT_T, go = u >= GO_AT;
        if (go) slide(mid + 2 * px, d, clamp((u - GO_AT - 0.15) / 0.35), 1, px, GREEN, skin);
        else {
          hand(mid + px, d.y + d.h * 0.3, px, skin);
          cross(mid - 5 * px, d.y + d.h * 0.32, px, RED);
        }
        if (!touch) {
          key(d.keys, ky, kw, kh, 'left', go && u % 0.4 < 0.2, GREEN);
          key(d.keys + kw + 3 * px, ky, kw, kh, 'right', go && u % 0.4 >= 0.2, GREEN);
          if (!go) cross(d.keys + kw + px, ky + kh / 2, px, RED);
        }
        return;
      }
      if (step === 'run') {
        const u = (t % RUN_T) / RUN_T;
        if (touch) { // two fingers, one after the other
          [-1, 1].forEach((side, i) => {
            const v = (u + i * 0.5) % 1;
            slide(mid + side * 7 * px + 2 * px, d, clamp(v / 0.6), 1, px, GREEN, skin, v < 0.75);
          });
        } else {
          slide(mid + 2 * px, d, clamp(u / 0.6), 1, px, GREEN, skin, u < 0.75);
          key(d.keys, ky, kw, kh, 'left', u < 0.5, GREEN);
          key(d.keys + kw + 3 * px, ky, kw, kh, 'right', u >= 0.5, GREEN);
        }
        return;
      }
      const u = t % JUMP_T, k = clamp((u - TAKE_OFF + 0.2) / 0.25);
      slide(mid + 2 * px, d, k, -1, px, GOLD, skin);
      if (!touch) key(d.keys, ky, 33 * px, kh, 'SPACE', u > TAKE_OFF - 0.1 && u < TAKE_OFF + 0.3, GOLD);
    }

    // The race as it looks while playing: the athlete of `race` placed as the step asks.
    function pose(step, t, race) {
      const runners = race.runners.map((r) => ({ ...r, knocked: new Set(), stumble: 0, jumpT: -1 }));
      const player = runners.find((r) => r.isPlayer);
      const u = step === 'wait' ? t % WAIT_T : step === 'jump' ? t % JUMP_T : t;
      const going = step !== 'wait' || u >= GO_AT;
      let s = 0;
      if (step === 'wait') s = going ? SPEED * (u - GO_AT) ** 2 / 2 : 0;
      else if (step === 'run') s = 8 + ((u * SPEED) % 24); // between the line and the first hurdle
      else s = race.hurdles[0] - SPEED * (TAKE_OFF + 0.28) + u * SPEED;
      runners.forEach((r) => {
        // Rivals run alongside, and are left behind where they would hide the hurdle.
        r.s = r === player ? s : step === 'jump' ? s - 40 : step === 'run' ? s + (r.lane - player.lane) * 0.4 : s;
        r.speed = going ? SPEED : 0;
        r.cycle = going ? t * 13 + r.lane : 0;
        r.crouch = !going;
        if (r !== player) r.name = ''; // no names over such small pictures
      });
      const since = u - TAKE_OFF;
      if (step === 'jump' && since >= 0 && since < Race.JUMP_TIME) player.jumpT = since;
      return { race: { ...race, runners, player }, going, u };
    }

    // The power meter of the race, along the bottom.
    function meter(mini, w, h, level) {
      const step = Math.floor((w - 6) / 16), left = Math.floor((w - 16 * step + 1) / 2);
      for (let i = 0; i < 16; i++) {
        mini.rect(left + i * step, h - 8, step - 1, 5, i < level ? (i < 8 ? GREEN : i < 12 ? GOLD : RED) : '#222');
      }
    }

    const screens = new Map(); // one small camera per card, each with its own motion

    // What the gesture does, seen as in the game.
    function result(step, t, box, race, now) {
      if (!screens.has(step)) screens.set(step, camera());
      const screen = screens.get(step), res = view.layout.res;
      const size = `${box.w}x${box.h}x${res}`;
      if (screen.size !== size) {
        const horizon = Math.round(box.h * 0.32), ppm = Math.min(box.h * 0.27, box.w * 0.3);
        screen.view.resize({
          w: box.w, h: box.h, res, horizon, ppm, camH: (box.h * 0.84 - horizon) / ppm,
          portrait: false, top: 0, bottom: 0,
        });
        screen.size = size;
      }
      const mini = screen.view, shown = pose(step, t, race);
      mini.scene(shown.race, now);
      if (step === 'wait') {
        mini.text(shown.going ? 'GO!' : 'SET', box.w / 2, 4, shown.going ? GREEN : WHITE, box.h > 70 ? 3 : 2, 'center');
      } else if (step === 'run') meter(mini, box.w, box.h, 4 + Math.floor(((t % 2) / 2) * 12));
      slab(box.x - 2, box.y - 2, box.w + 4, box.h + 4, '#4a4a70');
      ctx.drawImage(screen.canvas, box.x, box.y, box.w, box.h);
    }

    function card(step, i, t, box, touch, race, now, skin, portrait) {
      slab(box.x, box.y, box.w, box.h, '#1b1b34', '#4a4a70');
      // Number and word, together in the middle of the heading.
      const word = I18n.t(step.word), size = portrait ? 3 : 2;
      const wide = 13 + 5 + word.length * 4 * size - size;
      const x = Math.round(box.x + (box.w - wide) / 2);
      slab(x, box.y + 5 + (size - 2) * 1, 13, 13, step.color);
      text(String(i + 1), x + 7, box.y + 7 + (size - 2), INK, 2, 'center');
      text(step.word, x + 18, box.y + (size === 3 ? 5 : 7), step.color, size);
      const top = box.y + 25;
      if (portrait) { // gesture and result side by side
        const tall = box.h - 30;
        const left = { x: box.x + 4, y: top, w: Math.round(box.w * 0.4), h: tall };
        const from = left.x + left.w + 12;
        gesture(step.id, t, left, touch && tall >= 54 ? 2 : 1, touch, skin);
        chevron(left.x + left.w + 3, top + tall / 2);
        result(step.id, t, { x: from, y: top, w: box.x + box.w - 6 - from, h: tall }, race, now);
        return;
      }
      const room = box.h - 30, upper = Math.round(room * 0.4);
      gesture(step.id, t, { x: box.x + 3, y: top, w: box.w - 6, h: upper }, 1, touch, skin);
      result(step.id, t, { x: box.x + 5, y: top + upper + 4, w: box.w - 10, h: room - upper - 3 }, race, now);
    }

    function chevron(x, y) {
      for (let i = 0; i < 4; i++) rect(x + i, y - 3 + i, 2, 7 - i * 2, DIM);
    }

    // Draws the guide of event `id` over whatever is on screen. t: seconds it has been up.
    // `skin` colours the hand and `back` names the button at the top.
    function draw(id, t, { touch, race, now, skin, back = 'MENU' }) {
      const guide = GUIDES[id];
      const { w: W, h: H, portrait } = view.layout;
      const b = boxes(view.layout, guide.steps.length);
      ctx.globalAlpha = 0.86;
      rect(0, 0, W, H, INK);
      ctx.globalAlpha = 1;
      Layout.drawBack(view, b.back, back);
      if (portrait) {
        text('HOW TO PLAY', W / 2, b.title, GOLD, 3, 'center');
        text(guide.goal, W / 2, b.title + 18, DIM, 1, 'center');
      } else {
        text('HOW TO PLAY', W / 2, b.title, GOLD, 2, 'center');
        text(guide.goal, W / 2, b.title + 15, DIM, 1, 'center');
      }
      guide.steps.forEach((step, i) => card(step, i, t, b.cards[i], touch, race, now, skin, portrait));
      const r = b.ready, beat = Math.floor(t * 2) % 2;
      slab(r.x, r.y, r.w, r.h, beat ? '#7df09b' : GREEN, INK);
      text(touch ? "I'M READY!" : "I'M READY! - ENTER", r.x + r.w / 2, r.y + Math.floor((r.h - 10) / 2), INK, 2, 'center');
    }

    // 'ready', 'back' or null.
    function click(id, x, y) {
      const b = boxes(view.layout, GUIDES[id].steps.length);
      const inside = (r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
      return inside(b.ready) ? 'ready' : inside(b.back) ? 'back' : null;
    }

    return { draw, click };
  }

  const api = { GUIDES, boxes, create };
  if (typeof module !== 'undefined') module.exports = api;
  else root.HowTo = api;
})(this);
