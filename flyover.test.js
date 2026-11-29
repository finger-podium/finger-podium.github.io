// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const Flyover = require('./flyover.js');
const Ads = require('./ads.js');
const Font = require('./font.js');
const Race = require('./race.js');
const Track = require('./track.js');

const chase = { x: -42, y: -34, heading: 0, dist: 4, h: 2.55, focal: 160, aim: 0.9 };

test('the shots follow each other and then stay on the last one', () => {
  assert.deepStrictEqual([0, 2.7, 5.3, 99].map((t) => Flyover.shotAt(t).id),
    ['aerial', 'boards', 'descent', 'descent']);
});

test('the last shot ends exactly where the race camera is', () => {
  for (const portrait of [false, true]) {
    const end = Flyover.pose(Flyover.DURATION, chase, portrait);
    for (const key of Object.keys(chase)) assert.ok(Math.abs(end[key] - chase[key]) < 1e-9, key);
  }
});

test('every advert can be written with the game font and leaves the hurdles clear', () => {
  for (const ad of [...Ads.BOARDS, ...Ads.ARCHES]) {
    for (const letter of ad.text) assert.ok(letter === ' ' || Font.GLYPHS[letter], letter);
  }
  for (const board of Ads.BOARDS) assert.ok(Math.abs(board.n) > Track.HALF_WIDTH);
  for (const arch of Ads.ARCHES) assert.ok(Race.HURDLES.every((s) => Math.abs(s - arch.s) > 5));
});
