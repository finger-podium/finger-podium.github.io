// Trackside advertising of the 400 m hurdles. Every space is free until a sponsor takes it:
// tapping one opens the picker of spaces (adpicker.js), which leads to the contact form
// (contact.js).
(function (root) {
  'use strict';

  const OFFERS = {
    ad: { text: 'YOUR AD HERE', back: '#f9d56e', ink: '#14142a' },
    advertise: { text: 'ADVERTISE HERE', back: '#d9283c', ink: '#ffffff' },
    brand: { text: 'YOUR BRAND HERE', back: '#2b62c9', ink: '#ffffff' },
    white: { text: 'YOUR AD HERE', back: '#f4f4f4', ink: '#14142a' },
  };

  // Boards beside the track: from `s`, along `length` meters, `n` meters off its centre.
  const BOARDS = [
    ['advertise', 9, 1], ['ad', 22, 1], ['brand', 44, -1], ['white', 94, 1], ['advertise', 128, -1],
    ['ad', 172, 1], ['brand', 202, -1], ['white', 236, 1], ['advertise', 300, 1], ['ad', 336, -1],
    ['brand', 385, 1],
  ].map(([id, s, side], i) => ({
    ...OFFERS[id], slot: `board-${i + 1}`, s, length: 10, n: side * 4.7, low: 0.15, high: 1.45,
  }));

  // Banners over the track, between hurdles.
  const ARCHES = [['advertise', 62], ['ad', 168], ['white', 272], ['brand', 374]]
    .map(([id, s], i) => ({ ...OFFERS[id], slot: `arch-${i + 1}`, s, low: 3.3, high: 4.7 }));

  // Every space on offer, in the order the picker shows them: along the track, then the
  // banner under the results.
  const SPACES = [
    ...[...BOARDS, ...ARCHES].sort((a, b) => a.s - b.s)
      .map((ad) => ({ slot: ad.slot, name: ad.n === undefined ? 'OVERHEAD BANNER' : 'TRACKSIDE BOARD' })),
    { slot: 'results', name: 'RESULTS SCREEN' },
  ];
  const find = (slot) => BOARDS.find((ad) => ad.slot === slot) || ARCHES.find((ad) => ad.slot === slot) || null;

  // The advert at a screen position. `drawn` lists the pieces on screen, far ones first:
  // {slot, x0, y0, x1, y1}. Adverts too small to aim at do not count.
  const MIN_WIDE = 6, MIN_TALL = 3, MARGIN = 5;
  function hit(drawn, x, y) {
    const size = {};
    for (const p of drawn) {
      const all = size[p.slot] || (size[p.slot] = { ...p });
      all.x0 = Math.min(all.x0, p.x0); all.y0 = Math.min(all.y0, p.y0);
      all.x1 = Math.max(all.x1, p.x1); all.y1 = Math.max(all.y1, p.y1);
    }
    for (let i = drawn.length - 1; i >= 0; i--) {
      const p = drawn[i], all = size[p.slot];
      if (all.x1 - all.x0 < MIN_WIDE || all.y1 - all.y0 < MIN_TALL) continue;
      if (x >= p.x0 - MARGIN && x <= p.x1 + MARGIN && y >= p.y0 - MARGIN && y <= p.y1 + MARGIN) return p.slot;
    }
    return null;
  }

  const api = { OFFERS, BOARDS, ARCHES, SPACES, find, hit };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Ads = api;
})(this);
