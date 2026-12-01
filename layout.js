// Screen layout: which logical canvas size and camera framing each device gets.
// Pure functions, so they can be tested without a browser.
(function (root) {
  'use strict';

  const PHONE_MAX_SIDE = 600; // CSS px: shorter screen side below this is a phone

  const LANDSCAPE = { w: 320, h: 180, res: 2, horizon: 62, ppm: 40, camH: 2.55 };

  const isPhone = (touch, screenMin) => touch && screenMin < PHONE_MAX_SIDE;

  // width/height: viewport in CSS px. inset: safe areas in CSS px.
  function compute({ touch, screenMin, width, height, inset = { top: 0, bottom: 0 } }) {
    const phone = isPhone(touch, screenMin);
    const upright = height > width;
    if (!phone || !upright) {
      // Desktop, tablets and phones turned sideways: 16:9. Tablets must be sideways.
      return { ...LANDSCAPE, portrait: false, rotate: touch && !phone && upright, top: 0, bottom: 0 };
    }
    // Upright phone: fixed width, height follows the screen so nothing is letterboxed.
    const w = 200;
    const h = Math.round((w * height) / width);
    const horizon = Math.round(h * 0.36);
    const ppm = 58; // pixels per meter at the player's depth: close to the athlete
    return {
      w, h, res: 3, horizon, ppm,
      camH: (h * 0.74 - horizon) / ppm, // keeps the feet at 74% of the height
      portrait: true, rotate: false,
      top: Math.ceil((inset.top * w) / width),
      bottom: Math.ceil((inset.bottom * w) / width),
    };
  }

  // ---------- Buttons and panels, in the look of the cards ----------

  const INK = '#180a28';
  // Face, lit upper edge, shaded lower edge and the color of the writing.
  const TONES = {
    green: ['#42d878', '#a8ffc0', '#1c8a58', '#10300f'],
    gold: ['#ffd23f', '#fff2a8', '#d8802a', '#14142a'],
    purple: ['#5a4a90', '#a898e0', '#2a1c50', '#ffffff'],
    blue: ['#2f5fb8', '#74acdf', '#1a3070', '#ffffff'],
    red: ['#e8505b', '#ff9aa2', '#8c1f3a', '#14142a'],
    plum: ['#7a3490', '#c47ad8', '#44185a', '#ffffff'],
    dim: ['#2a1c50', '#4b3a80', '#1a1038', '#8890b0'],
  };

  const framed = (rect, b, color) => {
    rect(b.x - 1, b.y, b.w + 2, b.h, color);
    rect(b.x, b.y - 1, b.w, b.h + 2, color);
  };

  // A raised pixel button; `down` presses it in. Returns the color to write on it.
  function drawKey({ rect }, b, tone = 'purple', down = false) {
    const [face, lit, dark, ink] = TONES[tone] || TONES.purple;
    const y = b.y + (down ? 2 : 0);
    framed(rect, { x: b.x, y, w: b.w, h: b.h - (down ? 2 : 0) }, INK);
    rect(b.x, y, b.w, b.h - (down ? 2 : 0), face);
    rect(b.x, y, b.w, Math.min(2, b.h / 6), lit);
    if (!down) rect(b.x, b.y + b.h - 3, b.w, 3, dark);
    return ink;
  }

  // A key with its word in the middle, in large letters when there is room.
  function drawButton(view, b, label, tone = 'purple', { down = false, large = false } = {}) {
    const ink = drawKey(view, b, tone, down);
    const word = typeof I18n !== 'undefined' ? I18n.t(String(label).toUpperCase()) : String(label);
    const size = large && b.h >= 18 && word.length * 8 <= b.w - 4 ? 2 : 1;
    view.text(label, b.x + b.w / 2, b.y + Math.floor((b.h - 5 * size) / 2) - 1 + (down ? 1 : 0), ink, size, 'center');
  }

  // A box that holds text or pictures, with a rim of color.
  function drawPanel({ rect }, b, { face = '#241750', rim = '#4b3a80' } = {}) {
    framed(rect, { x: b.x - 1, y: b.y - 1, w: b.w + 2, h: b.h + 2 }, INK);
    framed(rect, b, rim);
    rect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, face);
  }

  // The button at the top left of the menus, and how it and the in-game MENU look.
  const backBox = ({ portrait, top }) => ({ x: 4, y: portrait ? top + 3 : 4, w: 60, h: 20 });
  function drawBack(view, b, label = '< BACK') {
    drawKey(view, b, 'purple');
    // A word with an accent (MENÚ) sits lower, to keep the mark inside the button.
    const low = /MENU|BACK/.test(label) && typeof I18n !== 'undefined' && I18n.language === 'es' ? 2 : 0;
    view.text(label, b.x + b.w / 2, b.y + Math.floor((b.h - 10) / 2) + low, '#fff', 2, 'center');
  }

  const api = { backBox, drawBack, drawKey, drawButton, drawPanel, TONES, compute, isPhone, LANDSCAPE };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Layout = api;
})(this);
