// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const AdPicker = require('./adpicker.js');
const Ads = require('./ads.js');
const Flyover = require('./flyover.js');

const start = { x: 0, y: 0, heading: 0, dist: 4, h: 2.5, focal: 160, aim: 0.9 };

function make() {
  const done = [];
  const view = {
    W: 195, layout: { w: 195, h: 390, portrait: true, top: 0, bottom: 0 }, advertAt: () => null,
  };
  const picker = AdPicker.create({
    view, touch: () => true, book: (slot) => done.push(slot), close: () => done.push('close'),
  });
  return { picker, done };
}
const middle = (b) => [b.x + b.w / 2, b.y + b.h / 2];

test('the picker offers every space once, the results banner last', () => {
  const slots = Ads.SPACES.map((space) => space.slot);
  assert.strictEqual(slots.length, Ads.BOARDS.length + Ads.ARCHES.length + 1);
  assert.strictEqual(new Set(slots).size, slots.length);
  assert.strictEqual(slots.at(-1), 'results');
});

test('it opens on the tapped space and the arrows go round all of them', () => {
  const { picker, done } = make();
  picker.open('arch-2', start);
  assert.strictEqual(picker.slot(), 'arch-2');
  const seen = new Set();
  for (let i = 0; i < Ads.SPACES.length; i++) {
    picker.click(...middle(picker.boxes().next));
    seen.add(picker.slot());
  }
  assert.strictEqual(seen.size, Ads.SPACES.length);
  assert.strictEqual(picker.slot(), 'arch-2');
  picker.click(...middle(picker.boxes().prev));
  picker.key({ code: 'ArrowRight' });
  assert.strictEqual(picker.slot(), 'arch-2');
  assert.ok(picker.swipe(-60, 5));
  assert.notStrictEqual(picker.slot(), 'arch-2');
  assert.ok(!picker.swipe(5, 80));
  assert.deepStrictEqual(done, []);
});

test('booking asks for the space on screen', () => {
  const { picker, done } = make();
  picker.open('board-3', start);
  picker.click(...middle(picker.boxes().book));
  picker.key({ code: 'ArrowRight' });
  picker.key({ code: 'Enter' });
  picker.click(...middle(picker.boxes().close));
  assert.deepStrictEqual(done, ['board-3', picker.slot(), 'close']);
});

test('the buttons do not overlap on phones or computers', () => {
  for (const layout of [
    { w: 180, h: 320, portrait: true, top: 0, bottom: 0 }, { w: 320, h: 180, portrait: false, top: 0, bottom: 0 },
  ]) {
    const picker = AdPicker.create({ view: { W: layout.w, layout }, touch: () => true });
    const { prev, next, book, close } = picker.boxes();
    assert.ok(prev.x + prev.w < book.x && book.x + book.w < next.x);
    assert.ok(book.y + book.h < close.y && close.y + close.h <= layout.h);
  }
});

test('the drone ends facing the chosen advert', () => {
  for (const ad of [...Ads.BOARDS, ...Ads.ARCHES]) {
    const pose = Flyover.adPose(ad, 180, 320);
    for (const value of Object.values(pose)) assert.ok(Number.isFinite(value), ad.slot);
    assert.strictEqual(Flyover.between(start, pose, 1), pose);
    assert.ok(Math.abs(Flyover.between(start, pose, 0).x - start.x) < 1e-9);
  }
});
