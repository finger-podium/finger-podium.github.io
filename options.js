// The options screen (sound, language, starting over) and the pages behind it:
// privacy and contact. No DOM access besides the view it draws on.
(function (root) {
  'use strict';

  const SCREENS = ['options', 'privacy', 'contact'];
  // The address shown in the contact page. Placeholder until the real one exists.
  const CONTACT_EMAIL = 'EXAMPLE@GMAIL.COM';

  // What a reset erases: the career and the personal records. Name, country, level
  // and options stay.
  const isProgress = (key) => key === 'career' || /(^|\.)best(400v2)?$/.test(key);

  const PAGES = {
    privacy: {
      title: 'PRIVACY',
      lines: ['YOUR PROGRESS, NAME AND OPTIONS', 'ARE SAVED ONLY IN THIS BROWSER.', '',
        'THE GAME HAS NO ACCOUNTS, COOKIES', 'OR TRACKING OF ITS OWN.', '',
        'THE MOTION SENSOR IS ONLY USED', 'TO PLAY, ON THIS DEVICE.', '',
        'THE AD FORM DOES NOT SEND OR', 'STORE YOUR EMAIL YET.', '',
        'THE SITE IS HOSTED BY GITHUB PAGES,', 'WHICH MAY LOG TECHNICAL DATA', 'SUCH AS YOUR IP ADDRESS.'],
    },
    contact: {
      title: 'CONTACT',
      lines: ['QUESTIONS, IDEAS OR PROBLEMS?', CONTACT_EMAIL || 'A CONTACT ADDRESS IS COMING SOON.', '',
        'TO ADVERTISE IN THE GAME,', 'TAP AN AD IN THE HURDLES.'],
    },
  };
  const LINKS = ['privacy', 'contact'];
  const LANGUAGES = [{ id: 'es', flag: 'ESP', name: 'ESPAÑOL' }, { id: 'en', flag: 'USA', name: 'ENGLISH' }];

  const box = (x, y, w, h) => ({ x, y, w, h });
  const inside = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  const Back = typeof module !== 'undefined' ? require('./layout.js') : root.Layout;

  // Hit boxes in logical coordinates.
  function boxes({ w: W, h: H, portrait, top, bottom }) {
    const back = Back.backBox({ portrait, top });
    const title = { x: portrait ? (W + back.x + back.w) / 2 : W / 2, y: portrait ? top + 11 : 9 };
    const wide = Math.min(W - 16, 220), x = Math.round((W - wide) / 2);
    const half = Math.floor((wide - 6) / 2);
    const y = portrait
      ? { sound: top + 38, label: top + 74, flags: top + 83, links: top + 132, reset: H - bottom - 34 }
      : { sound: 28, label: 56, flags: 64, links: 108, reset: 148 };
      const dialog = box(x, Math.round((H - 98) / 2), wide, 98);
    return {
      back, title,
      sound: box(x, y.sound, wide, portrait ? 28 : 22),
      label: { x: W / 2, y: y.label },
      language: (i) => box(x + i * (half + 6), y.flags, half, 36),
      link: (i) => (portrait ? box(x, y.links + i * 30, wide, 24) : box(x + i * (half + 6), y.links, half, 24)),
      reset: box(x, y.reset, wide, portrait ? 24 : 20),
      dialog,
      yes: box(dialog.x + 6, dialog.y + dialog.h - 26, half - 6, 20),
      no: box(dialog.x + half + 6, dialog.y + dialog.h - 26, half - 6, 20),
      page: { x: W / 2, y: portrait ? top + 44 : 32, step: portrait ? 11 : 9 },
    };
  }

  // settings: () => ({sound, language}).
  function create({ view, settings }) {
    const { ctx, rect, text } = view;
    let asking = false; // the window that confirms a reset
    const layout = () => boxes(view.layout);

    // Actions: {type: 'sound'}, {type: 'language', id}, {type: 'reset'},
    // {type: 'screen', id}, {type: 'back'}, {type: 'changed'} or null.
    function click(screen, x, y) {
      const b = layout();
      if (asking) {
        if (inside(b.yes, x, y)) return answer(true);
        return inside(b.no, x, y) ? answer(false) : null;
      }
      if (inside(b.back, x, y)) return screen === 'options' ? { type: 'back' } : { type: 'screen', id: 'options' };
      if (screen !== 'options') return null;
      if (inside(b.sound, x, y)) return { type: 'sound' };
      const language = LANGUAGES.findIndex((_, i) => inside(b.language(i), x, y));
      if (language >= 0) return { type: 'language', id: LANGUAGES[language].id };
      const link = LINKS.findIndex((_, i) => inside(b.link(i), x, y));
      if (link >= 0) return { type: 'screen', id: LINKS[link] };
      if (!inside(b.reset, x, y)) return null;
      asking = true;
      return { type: 'changed' };
    }

    function answer(yes) {
      asking = false;
      return yes ? { type: 'reset' } : { type: 'changed' };
    }

    // Keys: S sound, L language, 1-2 the pages, R reset, Enter confirms it.
    function key(screen, e) {
      const k = String(e.key).toLowerCase();
      if (asking) {
        if (e.key === 'Enter') return answer(true);
        return e.key === 'Escape' || e.key === 'Backspace' ? answer(false) : null;
      }
      if (e.key === 'Escape' || e.key === 'Backspace') {
        return screen === 'options' ? { type: 'back' } : { type: 'screen', id: 'options' };
      }
      if (screen !== 'options') return null;
      if (k === 's') return { type: 'sound' };
      if (k === 'l') {
        return { type: 'language', id: settings().language === 'es' ? 'en' : 'es' };
      }
      if (LINKS[Number(k) - 1]) return { type: 'screen', id: LINKS[Number(k) - 1] };
      if (k !== 'r') return null;
      asking = true;
      return { type: 'changed' };
    }

    function hovering(screen, x, y) {
      const b = layout();
      if (asking) return inside(b.yes, x, y) || inside(b.no, x, y);
      if (inside(b.back, x, y)) return true;
      return screen === 'options' && [b.sound, b.reset, ...LANGUAGES.map((_, i) => b.language(i)),
        ...LINKS.map((_, i) => b.link(i))].some((at) => inside(at, x, y));
    }

    const middle = (b) => b.y + Math.floor((b.h - 5) / 2);
    function button(b, label, color, ink = '#14142a') {
      rect(b.x, b.y, b.w, b.h, color);
      text(label, b.x + b.w / 2, middle(b), ink, 1, 'center');
    }

    function draw(screen, touch) {
      const b = layout(), { W, H } = view;
      rect(0, 0, W, H, '#14142a');
      for (let y = 0; y < H; y += 6) rect(0, y, W, 1, '#1b1b38');
      root.Layout.drawBack(view, b.back);
      const page = PAGES[screen];
      text(page ? page.title : 'OPTIONS', b.title.x, b.title.y, '#f9d56e', 2, 'center');
      if (page) {
        page.lines.forEach((line, i) => text(line, b.page.x, b.page.y + i * b.page.step, i ? '#d8d8e8' : '#fff', 1, 'center'));
        return;
      }
      const { sound, language } = settings();
      const s = b.sound;
      rect(s.x, s.y, s.w, s.h, '#2b4a78');
      text('SOUND', s.x + 8, middle(s), '#fff');
      const state = box(s.x + s.w - 62, s.y + 3, 58, s.h - 6);
      button(state, sound ? 'ENABLED' : 'MUTED', sound ? '#5be37d' : '#9ab', '#10101c');

      text('LANGUAGE', b.label.x, b.label.y, '#9ab', 1, 'center');
      LANGUAGES.forEach((option, i) => {
        const f = b.language(i), selected = option.id === language;
        rect(f.x, f.y, f.w, f.h, selected ? '#f9d56e' : '#2b2b4a');
        rect(f.x + 2, f.y + 2, f.w - 4, f.h - 4, selected ? '#2b4a78' : '#1f1f3a');
        root.Countries.drawFlag(ctx, option.flag, Math.round(f.x + (f.w - 28) / 2), f.y + 4, 28, 18);
        text(option.name, f.x + f.w / 2, f.y + f.h - 9, selected ? '#fff' : '#9ab', 1, 'center');
      });
      LINKS.forEach((id, i) => button(b.link(i), PAGES[id].title, '#f9d56e'));
      button(b.reset, 'RESET PROGRESS', '#e8505b', '#10101c');
      if (!touch) text('S: SOUND - L: LANGUAGE - R: RESET - ESC', W / 2, view.layout.portrait ? H - 8 : 172, '#667', 1, 'center');
      if (asking) confirm(b, touch);
    }

    function confirm({ dialog: d, yes, no }, touch) {
      const { W, H } = view;
      ctx.globalAlpha = 0.82;
      rect(0, 0, W, H, '#05050f');
      ctx.globalAlpha = 1;
      rect(d.x - 1, d.y - 1, d.w + 2, d.h + 2, '#e8505b');
      rect(d.x, d.y, d.w, d.h, '#14142a');
      const cx = d.x + d.w / 2;
      text('RESET PROGRESS?', cx, d.y + 10, '#f9d56e', 1, 'center');
      ['MEDALS, TRAINING AND RECORDS', 'WILL BE ERASED FOR GOOD.', '', 'NAME, COUNTRY AND OPTIONS STAY.']
        .forEach((line, i) => text(line, cx, d.y + 24 + i * 10, '#fff', 1, 'center'));
      button(yes, touch ? 'YES, ERASE' : 'YES, ERASE - ENTER', '#e8505b', '#10101c');
      button(no, touch ? 'CANCEL' : 'CANCEL - ESC', '#9ab', '#10101c');
    }

    return { click, key, hovering, draw, leave: () => { asking = false; } };
  }

  const api = { SCREENS, PAGES, isProgress, boxes, create };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Options = api;
})(this);
