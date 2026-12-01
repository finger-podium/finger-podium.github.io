// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const HowTo = require('./howto.js');
const Layout = require('./layout.js');
const I18n = require('./i18n.js');

const SCREENS = [
  ['desktop', { touch: false, screenMin: 720, width: 1280, height: 720 }],
  ['phone', { touch: true, screenMin: 390, width: 390, height: 844 }],
  ['short phone', { touch: true, screenMin: 360, width: 360, height: 560 }],
];
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('cards and buttons fit every screen without covering each other', () => {
  for (const [name, device] of SCREENS) {
    const layout = Layout.compute(device);
    const { back, cards, ready } = HowTo.boxes(layout);
    const all = [back, ...cards, ready];
    for (const b of all) {
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= layout.w && b.y + b.h <= layout.h, name);
    }
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), name)));
  }
});

test('every guide has a goal and headings translated into Spanish', () => {
  I18n.set('es');
  for (const guide of Object.values(HowTo.GUIDES)) {
    for (const words of [guide.goal, ...guide.steps.map((s) => s.word)]) {
      assert.notStrictEqual(I18n.t(words), words, words);
    }
  }
});
