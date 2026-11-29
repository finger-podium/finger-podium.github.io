// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const Contact = require('./contact.js');
const Ads = require('./ads.js');

test('only complete email addresses are accepted', () => {
  assert.ok(Contact.validEmail('ana@brand.com.ar'));
  for (const bad of ['', 'ana', 'ana@brand', 'a na@brand.com', '@brand.com', `${'a'.repeat(260)}@x.com`]) {
    assert.ok(!Contact.validEmail(bad), bad);
  }
});

test('a tap finds the advert in front, unless it is too small to aim at', () => {
  const far = { slot: 'board-1', x0: 0, y0: 0, x1: 40, y1: 20 };
  const near = { slot: 'board-2', x0: 20, y0: 0, x1: 60, y1: 20 };
  assert.strictEqual(Ads.hit([far, near], 30, 10), 'board-2');
  assert.strictEqual(Ads.hit([far, near], 5, 10), 'board-1');
  assert.strictEqual(Ads.hit([far, near], 100, 10), null);
  assert.strictEqual(Ads.hit([{ slot: 'arch-1', x0: 0, y0: 0, x1: 8, y1: 2 }], 4, 1), null);
});

test('every space has its own name', () => {
  const slots = [...Ads.BOARDS, ...Ads.ARCHES].map((ad) => ad.slot);
  assert.strictEqual(new Set(slots).size, slots.length);
});
