// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const HowTo = require('./howto.js');
const Layout = require('./layout.js');
const I18n = require('./i18n.js');
const Events = require('./events.js');
const Demos = require('./demos.js');
const Home = require('./home.js');
require('./rules-race.js');
require('./rules-field.js');
require('./rules-skill.js');
require('./rules-golf.js');
require('./rules-hoops.js');
require('./rules-skate.js');

const SCREENS = [
  ['desktop', { touch: false, screenMin: 720, width: 1280, height: 720 }],
  ['phone', { touch: true, screenMin: 390, width: 390, height: 844 }],
  ['short phone', { touch: true, screenMin: 360, width: 360, height: 560 }],
];
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('cards and buttons fit every screen without covering each other', () => {
  for (const [name, device] of SCREENS) {
    const layout = Layout.compute(device);
    for (const count of [2, 3]) {
      const { back, cards, ready } = HowTo.boxes(layout, count);
      const all = [back, ...cards, ready];
      assert.strictEqual(cards.length, count);
      for (const b of all) {
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= layout.w && b.y + b.h <= layout.h, name);
      }
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), name)));
    }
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

test('every event has a guide, with a demo for each of its cards', () => {
  for (const { id } of Home.EVENTS) {
    const guide = HowTo.GUIDES[id];
    assert.ok(guide, id);
    assert.ok(guide.steps.length >= 2 && guide.steps.length <= 3, id);
    if (id === 'hurdles400') continue; // draws its own pictures
    const scripts = Demos.SCRIPTS[id] || Demos.OWN[id];
    assert.strictEqual(scripts.length, guide.steps.length, id);
    assert.ok(Demos.FOCUS[id], id);
  }
});

test('the robot reaches the moment of every card, and its gestures can be drawn', () => {
  const STEP = 1 / 60;
  const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [id, scripts] of Object.entries(Demos.SCRIPTS)) {
    scripts.forEach((script, i) => {
      const name = `${id} card ${i + 1}`;
      const spec = Events.specs[id];
      const match = Events.createMatch(id, { difficulty: 'easy', rng: seeded(12345), playerName: '', starter: false });
      const show = HowTo.GUIDES[id].steps[i].show;
      let last = null, t = 0;
      const look = (cue) => {
        const what = show(cue);
        assert.ok(what.touch || what.keys, name);
        assert.ok(JSON.stringify(what).indexOf('null,null') < 0 && !JSON.stringify(what).includes('NaN'), name);
      };
      if (script.wait) {
        look({ t: 0.2, go: false, since: -1.3, state: match.state, last: null });
        look({ t: 1.8, go: true, since: 0.3, state: match.state, last: null });
        return;
      }
      for (; t < 90 && !script.from(match.state); t += STEP) {
        if (match.phase !== 'play') break;
        const play = spec.bot(match.state, STEP);
        for (const a of play.actions) {
          if (script.keep && a.type === 'release') continue;
          last = { ...a, at: t };
          Events.act(match, a);
          if (match.phase !== 'play') break;
        }
        if (match.phase === 'play') {
          Events.step(match, STEP, { tiltX: null, tiltY: null, charge: 0, spin: 0, held: 0, ...play.input });
        }
        match.state.noise = null;
      }
      assert.ok(script.from(match.state), `${name} is never reached`);
      look({ t: 0.5, last: last && { ...last, age: 0.1 }, state: match.state });
    });
  }
});
