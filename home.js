// Title screen (single player or multiplayer) and event selection.
(function (root) {
  'use strict';

  const MODES = [
    { id: 'single', name: 'SINGLE PLAYER', available: true },
    { id: 'multi', name: 'MULTIPLAYER', available: false },
  ];

  // To add an event: set `available`, give it a scene in art.js and register its
  // screen in game.js. `hint` is shown on the runner setup of touch devices.
  const LIST = [
    { id: 'hurdles400', name: '400M HURDLES', available: true, hint: 'SWIPE DOWN: RUN - FLICK UP: JUMP' },
    { id: 'longJump', name: 'LONG JUMP', available: true, hint: 'SWIPE DOWN: RUN - FLICK UP: JUMP' },
    { id: 'shotPut', name: 'SHOT PUT', available: true, hint: 'CIRCLES: SPIN - SWIPE UP: THROW' },
    { id: 'archery', name: 'ARCHERY', available: true, hint: 'PULL DOWN, AIM AND LIFT' },
    { id: 'boxing', name: 'BOXING', available: true, hint: 'TAP: PUNCH - TILT: DODGE' },
    { id: 'weightlifting', name: 'WEIGHTLIFTING', available: true, hint: 'TAP LEFT AND RIGHT TO LIFT' },
    ...[
      ['sprint100', '100M DASH', 'TAP THE LIT SIDE - FAST'],
      ['javelin', 'JAVELIN', 'SWIPE DOWN: AIM - TAP: THROW'],
      ['highJump', 'HIGH JUMP', 'SWIPE UP - TAP: ANGLE'],
      ['poleVault', 'POLE VAULT', 'RUN - TRACE THE ARC'],
      ['cycling', 'TRACK CYCLING', 'TAP THE PEDALS IN TURN'],
      ['climbing', 'SPEED CLIMBING', 'TOUCH THE LIT HOLDS'],
      ['swimming', '100M FREESTYLE', 'TAP IN TURN'],
      ['diving', 'DIVING', 'TAP WHEN HIS HEAD IS GREEN'],
      ['rowing', 'ROWING', 'TAP THE LIT BUTTON'],
      ['canoe', 'CANOE SLALOM', 'LEFT AND RIGHT BUTTONS'],
      ['surfing', 'SURFING', 'TILT: RIDE THE TUBE'],
      ['sailing', 'SAILING', 'TILT: STEER'],
      ['beam', 'BALANCE BEAM', 'SWIPE THE ARROWS - FAST'],
      ['trap', 'TRAP SHOOTING', 'MOVE THE PHONE - TAP: SHOOT'],
      ['tableTennis', 'TABLE TENNIS', 'FAST SWIPE: FAST BALL'],
      ['penalty', 'PENALTY KICKS', 'TAP A SPOT - TAP THE POWER'],
      ['golf', 'GOLF', 'PULL BACK AND LET GO'],
      ['fencing', 'FENCING', 'BLOCK - THEN CUT'],
      ['basketball', 'BASKETBALL', 'HOLD, POINT AND LET GO'],
      ['skate', 'SKATEBOARDING', 'TRICKS IN SLOW MOTION'],
    ].map(([id, name, hint, available = true]) => ({ id, name, available, hint })),
  ];
  // The event grid shows one group at a time, by the kind of challenge.
  const GROUPS = [
    { name: 'SPEED', ids: ['sprint100', 'hurdles400', 'swimming', 'rowing', 'cycling', 'climbing'] },
    { name: 'JUMPS AND STRENGTH', ids: ['longJump', 'highJump', 'poleVault', 'javelin', 'shotPut', 'weightlifting'] },
    { name: 'AIM AND DUELS', ids: ['archery', 'trap', 'golf', 'basketball', 'penalty', 'tableTennis', 'boxing', 'fencing'] },
    { name: 'WATER AND BALANCE', ids: ['diving', 'canoe', 'surfing', 'sailing', 'beam', 'skate'] },
  ];
  const PAGES = GROUPS.map((g) => g.name);
  const NAME_STRIP = 11; // px at the foot of a card, under its picture
  // Every event, in the order of the grid.
  const EVENTS = GROUPS.flatMap((g) => g.ids.map((id) => LIST.find((e) => e.id === id)));
  // The group of the event i, where each group starts and how many it holds.
  const pageOf = (i) => GROUPS.findIndex((_, p) => i < startOf(p + 1));
  const startOf = (page) => GROUPS.slice(0, page).reduce((n, g) => n + g.ids.length, 0);
  const sizeOf = (page) => GROUPS[page].ids.length;
  // Cards across the grid: two on upright phones; wide screens take a fourth column
  // for the biggest group.
  const columns = (page, portrait) => (portrait ? 2 : sizeOf(page) > 6 ? 4 : 3);
  // Those that can be played: the ones that count for medals and the final.
  const playable = () => EVENTS.filter((e) => e.available).length;

  const inside = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  const box = (x, y, w, h) => ({ x, y, w, h });
  const Back = typeof module !== 'undefined' ? require('./layout.js') : root.Layout;

  // Hit boxes and positions in logical coordinates.
  function titleBoxes({ w: W, h: H, portrait, top, bottom }) {
    if (!portrait) {
      return {
        title: [{ text: 'FINGER PODIUM', x: W / 2, y: 10, size: 4 }],
        podium: { cx: W / 2, base: 126, step: 50, height: 32, scale: 0.8 },
        modes: [box(4, 146, 75, 22), box(241, 146, 75, 22)],
        extras: [box(83, 146, 75, 22), box(162, 146, 75, 22), box(W - 50, 5, 46, 15)], // options in the corner
        tally: box(70, 130, 180, 13),
        hint: { x: W / 2, y: 172 },
      };
    }
    const hint = H - bottom - 10;
    const multi = box(10, hint - 34, W - 20, 24);
    const third = (W - 28) / 3;
    const extras = [0, 1, 2].map((i) => box(10 + i * (third + 4), multi.y - 32, third, 26));
    const single = box(10, extras[0].y - 36, W - 20, 30);
    const tally = box(10, single.y - 19, W - 20, 15);
    const titleY = top + 14;
    const free = tally.y - (titleY + 70); // room between the title and the buttons
    const height = Math.min(48, Math.round(free * 0.32));
    const scale = Math.min(1.2, (free - height - 14) / 66);
    return {
      title: [
        { text: 'FINGER', x: W / 2, y: titleY, size: 6 },
        { text: 'PODIUM', x: W / 2, y: titleY + 36, size: 6 },
      ],
      podium: {
        cx: W / 2, base: Math.round(titleY + 70 + (free + height + 66 * scale) / 2),
        step: 60, height, scale,
      },
      modes: [single, multi],
      extras,
      tally,
      hint: { x: W / 2, y: hint },
    };
  }

  // The window that explains why an event is locked.
  function popupBoxes(W, H) {
    const w = Math.min(W - 12, 190), h = 108;
    const panel = box(Math.round((W - w) / 2), Math.round((H - h) / 2), w, h);
    const bw = Math.floor((w - 18) / 2), by = panel.y + h - 24;
    return { panel, train: box(panel.x + 6, by, bw, 18), close: box(panel.x + 12 + bw, by, bw, 18) };
  }

  function eventBoxes({ w: W, h: H, portrait, top, bottom }) {
    const first = portrait ? top + 26 : 26;
    const back = Back.backBox({ portrait, top });
    const end = portrait ? H - bottom - 36 : 154;
    const pager = portrait ? H - bottom - 31 : 158;
    const side = portrait ? 4 : 10; // of the buttons that turn the page
    // Card of the event i, on its own page; a card left alone or in a short last row
    // is centred.
    const card = (i) => {
      const page = pageOf(i), n = sizeOf(page), at = i - startOf(page);
      const cols = columns(page, portrait);
      const rows = Math.max(portrait ? 3 : 2, Math.ceil(n / cols));
      const tight = cols > 3;
      const gap = portrait || tight ? 4 : 6, edge = portrait || tight ? 4 : 10;
      const w = Math.floor((W - edge * 2 - gap * (cols - 1)) / cols);
      const h = Math.floor((end - first - gap * (rows - 1)) / rows);
      const row = Math.floor(at / cols), inRow = Math.min(cols, n - row * cols);
      const shift = Math.floor(((cols - inRow) * (w + gap)) / 2);
      return box(edge + shift + (at % cols) * (w + gap), first + row * (h + gap), w, h);
    };
    return {
      back,
      title: { x: portrait ? (W + back.x + back.w) / 2 : W / 2, y: portrait ? top + 9 : 9, size: portrait ? 1 : 2 },
      locked: popupBoxes(W, H),
      card,
      previous: box(side, pager, 40, portrait ? 20 : 12),
      next: box(W - side - 40, pager, 40, portrait ? 20 : 12),
      group: { x: W / 2, y: pager + (portrait ? 4 : 0) },
      hint: { x: W / 2, y: portrait ? H - bottom - 8 : 172 },
    };
  }

  // The athlete's menus, reached from the title screen.
  const EXTRAS = [
    { id: 'athlete', name: 'MY ATHLETE', key: 'a' },
    { id: 'training', name: 'TRAINING', key: 't' },
    { id: 'options', name: 'OPTIONS', key: 'o' },
  ];

  // art: createArt() result; only needed by the draw functions.
  // medals: () => {eventId: 'gold' | 'silver' | 'bronze'} won so far.
  // needs: (eventId) => [{name, value, min}] bars it asks for; short ones lock it.
  function createHome(view, art, medals = () => ({}), needs = () => []) {
    const { rect, text } = view;
    let focus = 0; // keyboard focus on the event grid
    let page = 0;
    let asked = null; // locked event whose window is open
    const locked = (id) => needs(id).some((n) => n.value < n.min);

    // A locked event explains itself instead of starting.
    function choose(i) {
      const action = pick(EVENTS, i, 'event');
      if (!action || !locked(action.id)) return action;
      asked = EVENTS[i];
      return { type: 'changed' };
    }
    // Shows the group of a locked event with its window open.
    function explain(id) {
      const i = EVENTS.findIndex((e) => e.id === id);
      focus = i;
      page = pageOf(i);
      asked = EVENTS[i];
    }
    function answer(train) {
      asked = null;
      return train ? { type: 'screen', id: 'training' } : { type: 'changed' };
    }

    // Shows another group; the focus keeps its place in the grid.
    function turn(step) {
      const place = focus - startOf(page);
      page = (page + step + PAGES.length) % PAGES.length;
      focus = startOf(page) + Math.min(place, sizeOf(page) - 1);
      return { type: 'changed' };
    }

    const golds = () => Object.values(medals()).filter((m) => m === 'gold').length;
    const champion = () => golds() === playable(); // the final is open

    // Actions: {type: 'mode', id}, {type: 'event', id}, {type: 'screen', id},
    // {type: 'back'}, {type: 'changed'} or null.
    const pick = (list, i, type) => (list[i] && list[i].available ? { type, id: list[i].id } : null);

    function titleKey(e) {
      if (e.key === 'Enter') return pick(MODES, 0, 'mode');
      const key = String(e.key).toLowerCase();
      const extra = EXTRAS.find((x) => x.key === key);
      if (extra) return { type: 'screen', id: extra.id };
      return key === 'f' && champion() ? { type: 'screen', id: 'champion' } : null;
    }

    function titleClick(x, y) {
      const boxes = titleBoxes(view.layout);
      const extra = boxes.extras.findIndex((b) => inside(b, x, y));
      if (extra >= 0) return { type: 'screen', id: EXTRAS[extra].id };
      if (champion() && inside(boxes.tally, x, y)) return { type: 'screen', id: 'champion' };
      return pick(MODES, boxes.modes.findIndex((b) => inside(b, x, y)), 'mode');
    }

    function eventKey(e) {
      if (asked) {
        if (e.key === 'Enter') return answer(true);
        return e.key === 'Escape' || e.key === 'Backspace' ? answer(false) : null;
      }
      if (e.key === 'PageDown') return turn(1);
      if (e.key === 'PageUp') return turn(-1);
      if (e.key === 'Escape' || e.key === 'Backspace') return { type: 'back' };
      if (e.key === 'Enter') return choose(focus);
      const cols = columns(page, view.layout.portrait);
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
      if (!step) return null;
      focus = (focus + step + EVENTS.length) % EVENTS.length;
      page = pageOf(focus);
      return { type: 'changed' };
    }

    function eventClick(x, y) {
      const boxes = eventBoxes(view.layout);
      if (asked) {
        if (inside(boxes.locked.train, x, y)) return answer(true);
        return inside(boxes.locked.close, x, y) ? answer(false) : null;
      }
      if (inside(boxes.back, x, y)) return { type: 'back' };
      if (inside(boxes.previous, x, y)) return turn(-1);
      if (inside(boxes.next, x, y)) return turn(1);
      return choose(cardAt(x, y));
    }

    // Event whose card on this page holds the point, or -1.
    function cardAt(x, y) {
      const { card } = eventBoxes(view.layout);
      return EVENTS.findIndex((_, n) => pageOf(n) === page && inside(card(n), x, y));
    }

    const titleHovering = (x, y) => titleClick(x, y) !== null;
    // Only looks: pointing at an arrow must not turn the page.
    const eventHovering = (x, y) => {
      const b = eventBoxes(view.layout);
      if (asked) return inside(b.locked.train, x, y) || inside(b.locked.close, x, y);
      return [b.back, b.previous, b.next].some((box_) => inside(box_, x, y)) ||
        pick(EVENTS, cardAt(x, y), 'event') !== null;
    };

    function background() {
      Backdrops.menu(view);
    }

    const middle = (b, size = 1) => b.y + Math.floor((b.h - 5 * size) / 2);

    // A raised pixel button: ink outline, lit top, shaded foot.
    function key(b, face, lit, dark) {
      rect(b.x - 1, b.y, b.w + 2, b.h, '#180a28'); rect(b.x, b.y - 1, b.w, b.h + 3, '#180a28');
      rect(b.x, b.y, b.w, b.h, face);
      rect(b.x, b.y, b.w, 2, lit); rect(b.x, b.y + b.h - 3, b.w, 3, dark);
    }

    // The title: yellow letters, lit on top, over a thick ink shadow.
    function lettering(lines) {
      for (const line of lines) {
        const s = line.size;
        for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [-2, 2], [2, 2], [0, 3]]) text(line.text, line.x + dx, line.y + dy, '#180a28', s, 'center');
        text(line.text, line.x, line.y + 1, '#ff6a4a', s, 'center');
        text(line.text, line.x, line.y, '#ffd23f', s, 'center');
        view.ctx.save(); view.ctx.beginPath(); view.ctx.rect(0, line.y, view.W, s * 2); view.ctx.clip();
        text(line.text, line.x, line.y, '#fff2a8', s, 'center'); view.ctx.restore();
      }
    }

    function drawTitle(country, now, touch) {
      const boxes = titleBoxes(view.layout);
      Backdrops.stadium(view, boxes.podium.base + 4);
      lettering(boxes.title);
      const { cx, base, ...size } = boxes.podium;
      art.podium(cx, base, size, country, now);
      MODES.forEach((mode, i) => {
        const b = boxes.modes[i];
        if (mode.available) key(b, '#42d878', '#a8ffc0', '#1c8a58');
        else key(b, '#2a1c50', '#4b3a80', '#1a1038');
        if (mode.available) {
          text(mode.name, b.x + b.w / 2, middle(b), '#10300f', 1, 'center');
        } else {
          text(mode.name, b.x + b.w / 2, b.y + b.h / 2 - 7, '#8890b0', 1, 'center');
          text('COMING SOON', b.x + b.w / 2, b.y + b.h / 2 + 3, '#f9d56e', 1, 'center');
        }
      });
      EXTRAS.forEach((extra, i) => {
        const b = boxes.extras[i];
        key(b, '#ffd23f', '#fff2a8', '#d8802a');
        text(extra.name, b.x + b.w / 2, middle(b), '#14142a', 1, 'center');
      });
      const t = boxes.tally;
      if (!champion()) key({ x: t.x, y: t.y + 1, w: t.w, h: t.h - 2 }, '#1c1240', '#4b3a80', '#120a2a');
      if (champion()) {
        rect(t.x, t.y, t.w, t.h, Math.floor(now / 400) % 2 ? '#f9d56e' : '#ffffff');
        text('PLAY THE FINAL!', t.x + t.w / 2, middle(t), '#14142a', 1, 'center');
      } else {
        text(`GOLD ${golds()}/${playable()} - WIN ALL FOR THE FINAL`, t.x + t.w / 2, middle(t), '#f9d56e', 1, 'center');
      }
      if (!touch) text('ENTER: PLAY - A: ATHLETE - T: TRAINING - O: OPTIONS', boxes.hint.x, boxes.hint.y, '#fff2d8', 1, 'center');
    }

    function drawEvents(touch) {
      const boxes = eventBoxes(view.layout);
      const { ctx } = view;
      background();
      Back.drawBack(view, boxes.back);
      text('CHOOSE YOUR EVENT', boxes.title.x, boxes.title.y, '#f9d56e', boxes.title.size, 'center');
      const { portrait, top } = view.layout;
      const tally = `GOLD ${golds()}/${playable()}`;
      if (portrait) text(tally, boxes.title.x, top + 17, '#fff', 1, 'center');
      else text(tally, view.W - 6, 8, '#fff', 1, 'right');

      for (const [b, label] of [[boxes.previous, '<'], [boxes.next, '>']]) {
        rect(b.x, b.y, b.w, b.h, '#f9d56e');
        text(label, b.x + b.w / 2, middle(b, 2), '#14142a', 2, 'center');
      }
      text(PAGES[page], boxes.group.x, boxes.group.y, '#fff', 1, 'center');
      PAGES.forEach((_, i) => rect(boxes.group.x - 17 + i * 9, boxes.group.y + 8, 5, 3, i === page ? '#f9d56e' : '#556'));

      EVENTS.forEach((event, i) => {
        if (pageOf(i) !== page) return;
        const c = boxes.card(i);
        const focused = !touch && i === focus;
        const border = focused ? '#ffffff' : event.available ? '#f9d56e' : '#2b2b4a';
        rect(c.x, c.y, c.w, c.h, border);
        rect(c.x + 1, c.y + 1, c.w - 2, c.h - 2, event.available ? '#2b4a78' : '#1f1f3a');

        // The picture fills the card down to the strip with the name.
        const w = c.w - 2, high = c.h - 2 - NAME_STRIP;
        art.event(event.id, c.x + 1, c.y + 1, w, high);
        rect(c.x + 1, c.y + 1 + high, w, NAME_STRIP, '#14142a');
        if (!event.available) {
          ctx.globalAlpha = 0.45;
          rect(c.x + 1, c.y + 1, w, high, '#14142a');
          ctx.globalAlpha = 1;
          rect(c.x + w - 23, c.y + 3, 21, 9, '#10101c'); // badge in the corner
          text('SOON', c.x + w - 12, c.y + 5, '#f9d56e', 1, 'center');
        }
        text(event.name, c.x + c.w / 2, c.y + high + 4, event.available ? '#f9d56e' : '#8890b0', 1, 'center');
        if (locked(event.id)) drawLock(c, event.id, high + 1);
        if (focused) { // a second white line, to stand out over any picture
          for (const [x, y, wide, tall] of [[1, 1, w, 1], [1, c.h - 2, w, 1], [1, 1, 1, c.h - 2], [c.w - 2, 1, 1, c.h - 2]]) {
            rect(c.x + x, c.y + y, wide, tall, '#ffffff');
          }
        }
        const won = medals()[event.id];
        if (won) root.CareerUi.medal(rect, won, c.x + c.w - 9, c.y + 2);
      });
      if (!touch) {
        text('ARROWS: MOVE - PAGE UP/DOWN - ENTER - ESC', boxes.hint.x, boxes.hint.y, '#667', 1, 'center');
      }
      if (asked) drawPopup(boxes.locked, touch);
    }

    function padlock(cx, y) {
      rect(cx - 4, y, 8, 2, '#c9d1dc');
      rect(cx - 4, y, 2, 6, '#c9d1dc');
      rect(cx + 2, y, 2, 6, '#c9d1dc');
      rect(cx - 6, y + 5, 12, 9, '#f9d56e');
      rect(cx - 1, y + 7, 2, 4, '#14142a');
    }

    // Over the picture of a card, `high` px: a padlock and the bars still missing.
    function drawLock(c, id, high) {
      const { ctx } = view;
      const short = needs(id).filter((n) => n.value < n.min);
      ctx.globalAlpha = 0.8;
      rect(c.x + 1, c.y + 1, c.w - 2, high - 1, '#05050f');
      ctx.globalAlpha = 1;
      const cx = c.x + c.w / 2;
      const y = c.y + Math.max(2, Math.floor((high - 24 - short.length * 7) / 2));
      padlock(cx, y);
      text('TRAIN TO UNLOCK', cx, y + 17, '#fff', 1, 'center');
      short.forEach((n, i) => text(`${n.name} ${n.value}/${n.min}`, cx, y + 25 + i * 7, '#ff8890', 1, 'center'));
    }

    function drawPopup({ panel, train, close }, touch) {
      const { ctx, W, H } = view;
      ctx.globalAlpha = 0.7;
      rect(0, 0, W, H, '#05050f');
      ctx.globalAlpha = 1;
      rect(panel.x - 1, panel.y - 1, panel.w + 2, panel.h + 2, '#f9d56e');
      rect(panel.x, panel.y, panel.w, panel.h, '#14142a');
      const cx = panel.x + panel.w / 2;
      padlock(cx, panel.y + 6);
      text(asked.name, cx, panel.y + 26, '#f9d56e', 1, 'center');
      text('TRAIN TO UNLOCK THIS EVENT', cx, panel.y + 36, '#fff', 1, 'center');
      needs(asked.id).forEach((n, i) => {
        const ok = n.value >= n.min;
        text(`${n.name} ${n.value}% - NEEDS ${n.min}%`, cx, panel.y + 52 + i * 10, ok ? '#5be37d' : '#ff8890', 1, 'center');
      });
      for (const [b, label, color] of [[train, 'GO TRAIN', '#5be37d'], [close, 'CLOSE', '#9ab']]) {
        rect(b.x, b.y, b.w, b.h, color);
        text(touch ? label : `${label} - ${b === train ? 'ENTER' : 'ESC'}`, b.x + b.w / 2, middle(b), '#10101c', 1, 'center');
      }
    }

    return {
      title: { key: titleKey, click: titleClick, hovering: titleHovering, draw: drawTitle },
      events: { key: eventKey, click: eventClick, hovering: eventHovering, draw: drawEvents, explain },
    };
  }

  const api = { MODES, EXTRAS, EVENTS, GROUPS, PAGES, createHome, titleBoxes, eventBoxes };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Home = api;
})(this);
