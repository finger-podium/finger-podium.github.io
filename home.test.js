'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Home = require('./home.js');
const Layout = require('./layout.js');

const DEVICES = {
  desktop: { touch: false, screenMin: 900, width: 1440, height: 900 },
  smallPhone: { touch: true, screenMin: 375, width: 375, height: 548 },
  notchPhone: { touch: true, screenMin: 390, width: 390, height: 844, inset: { top: 47, bottom: 34 } },
};

const make = (device = DEVICES.desktop) => {
  const view = { layout: Layout.compute(device), rect() {}, text() {} };
  return { view, home: Home.createHome(view) };
};
const centre = (b) => [b.x + b.w / 2, b.y + b.h / 2];

test('only single player can be chosen on the title screen', () => {
  const { view, home } = make();
  const [single, multi] = Home.titleBoxes(view.layout).modes;
  assert.deepStrictEqual(home.title.click(...centre(single)), { type: 'mode', id: 'single' });
  assert.strictEqual(home.title.click(...centre(multi)), null);
  assert.deepStrictEqual(home.title.key({ key: 'Enter' }), { type: 'mode', id: 'single' });
});

test('only the finished events can be chosen', () => {
  const { view, home } = make();
  const { card } = Home.eventBoxes(view.layout);
  const { next } = Home.eventBoxes(view.layout);
  let i = 0;
  Home.GROUPS.forEach((group, page) => {
    if (page) home.events.click(...centre(next));
    for (const id of group.ids) {
      assert.deepStrictEqual(home.events.click(...centre(card(i++))), { type: 'event', id });
    }
  });
});

test('keyboard moves over the events and wraps around', () => {
  const { home } = make();
  home.events.key({ key: 'ArrowLeft' }); // wraps to the last one
  assert.deepStrictEqual(home.events.key({ key: 'Enter' }), { type: 'event', id: 'skate' });
  home.events.key({ key: 'ArrowRight' });
  assert.deepStrictEqual(home.events.key({ key: 'Enter' }), { type: 'event', id: 'sprint100' });
  home.events.key({ key: 'ArrowRight' });
  assert.deepStrictEqual(home.events.key({ key: 'Enter' }), { type: 'event', id: 'hurdles400' });
  assert.deepStrictEqual(home.events.key({ key: 'Escape' }), { type: 'back' });
});

test('every event is in one group, by the kind of challenge', () => {
  const ids = Home.GROUPS.flatMap((g) => g.ids);
  assert.strictEqual(new Set(ids).size, 26);
  assert.deepStrictEqual(Home.EVENTS.map((e) => e.id), ids);
  assert.deepStrictEqual(Home.PAGES, ['SPEED', 'JUMPS AND STRENGTH', 'AIM AND DUELS', 'WATER AND BALANCE']);
  assert.deepStrictEqual(Home.GROUPS.map((g) => g.ids.length), [6, 6, 8, 6]);
});

test('the pages turn both ways', () => {
  const { view, home } = make();
  const { previous, card } = Home.eventBoxes(view.layout);
  home.events.click(...centre(previous));
  const last = Home.EVENTS.findIndex((e) => e.id === 'diving');
  assert.deepStrictEqual(home.events.click(...centre(card(last))), { type: 'event', id: 'diving' });
  home.events.key({ key: 'PageDown' });
  assert.deepStrictEqual(home.events.key({ key: 'Enter' }), { type: 'event', id: 'sprint100' });
});

test('the back button returns to the title', () => {
  const { view, home } = make();
  assert.deepStrictEqual(home.events.click(...centre(Home.eventBoxes(view.layout).back)), { type: 'back' });
});

test('every box fits on screen and event cards hold their picture', () => {
  for (const [name, device] of Object.entries(DEVICES)) {
    const { view } = make(device);
    const { w, h, bottom } = view.layout;
    const events = Home.eventBoxes(view.layout);
    const title = Home.titleBoxes(view.layout);
    const boxes = [...title.modes, ...title.extras, title.tally, events.back, events.previous, events.next,
      ...Home.EVENTS.map((_, i) => events.card(i))];
    for (const b of boxes) {
      assert.ok(b.x >= 0 && b.x + b.w <= w, `${name}: horizontal overflow`);
      assert.ok(b.y >= 0 && b.y + b.h <= h - bottom, `${name}: vertical overflow`);
    }
    // Pictures are 88x48, with the name under them: never below three quarters.
    Home.EVENTS.forEach((event, i) => {
      const { w, h } = events.card(i);
      assert.ok(w - 2 >= 66 && h - 12 >= 36, `${name} ${event.id}: card too small (${w}x${h})`);
    });
  }
});

test('the athlete menus open from the title screen', () => {
  const { view, home } = make();
  const { extras } = Home.titleBoxes(view.layout);
  assert.deepStrictEqual(home.title.click(...centre(extras[0])), { type: 'screen', id: 'athlete' });
  assert.deepStrictEqual(home.title.key({ key: 't' }), { type: 'screen', id: 'training' });
});

test('the final opens only with every gold', () => {
  const medals = {};
  const { view } = make();
  const home = Home.createHome(view, null, () => medals);
  const { tally } = Home.titleBoxes(view.layout);
  assert.strictEqual(home.title.click(...centre(tally)), null);
  for (const event of Home.EVENTS.filter((e) => e.available)) medals[event.id] = 'gold';
  assert.deepStrictEqual(home.title.click(...centre(tally)), { type: 'screen', id: 'champion' });
});

test('pointing at the arrows does not turn the page', () => {
  const { view, home } = make();
  const { next, card } = Home.eventBoxes(view.layout);
  assert.ok(home.events.hovering(...centre(next)));
  assert.deepStrictEqual(home.events.click(...centre(card(0))), { type: 'event', id: 'sprint100' });
});

test('a locked event explains itself and leads to training', () => {
  const { view } = make();
  const home = Home.createHome(view, null, undefined,
    (id) => (id === 'sprint100' ? [{ name: 'JUMP', value: 40, min: 50 }] : []));
  const boxes = Home.eventBoxes(view.layout);
  assert.deepStrictEqual(home.events.click(...centre(boxes.card(0))), { type: 'changed' });
  assert.strictEqual(home.events.click(...centre(boxes.card(1))), null); // the window is on top
  assert.deepStrictEqual(home.events.click(...centre(boxes.locked.close)), { type: 'changed' });
  assert.deepStrictEqual(home.events.click(...centre(boxes.card(1))), { type: 'event', id: 'hurdles400' });
  home.events.click(...centre(boxes.card(0)));
  assert.deepStrictEqual(home.events.click(...centre(boxes.locked.train)), { type: 'screen', id: 'training' });
  home.events.key({ key: 'ArrowLeft' });
  home.events.key({ key: 'ArrowRight' });
});

test('the locked window fits on screen', () => {
  for (const device of Object.values(DEVICES)) {
    const { view } = make(device);
    const { panel } = Home.eventBoxes(view.layout).locked;
    assert.ok(panel.x >= 0 && panel.x + panel.w <= view.layout.w && panel.y >= 0);
  }
});

test('a tired athlete is shown what to train', () => {
  const { view } = make();
  const home = Home.createHome(view, null, undefined,
    (id) => (id === 'fencing' ? [{ name: 'REFLEXES', value: 40, min: 50 }] : []));
  home.events.explain('fencing');
  assert.deepStrictEqual(home.events.key({ key: 'Enter' }), { type: 'screen', id: 'training' });
});
