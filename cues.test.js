'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Cues = require('./cues.js');
const Synth = require('./synth.js');
const Events = require('./events.js');
require('./rules-race.js');
require('./rules-field.js');
require('./rules-skill.js');
require('./rules-golf.js');
require('./rules-hoops.js');
require('./rules-skate.js');
const Home = require('./home.js');

const DT = 1 / 60;
const random = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// The events with a screen of their own.
const OWN = ['hurdles400', 'longJump', 'shotPut', 'archery', 'boxing', 'weightlifting'];
const shared = Home.EVENTS.map((e) => e.id).filter((id) => !OWN.includes(id));

// Lets the bot play a whole match and returns every noise of it, from the ears and from
// the rules.
function played(id) {
  const match = Events.createMatch(id, { rng: random(7), starter: false });
  const listen = Cues.create(id);
  const heard = [];
  for (let n = 0; n < 60 * 600 && !Events.isOver(match); n++) {
    if (match.phase === 'done') Events.next(match);
    const bot = match.spec.bot(match.state, DT);
    for (const action of bot.actions) Events.act(match, action);
    Events.step(match, DT, { tiltX: null, tiltY: null, charge: 0, spin: 0, held: 0, ...bot.input });
    heard.push(...listen(match.state, DT));
    if (match.state.noise) { heard.push(...[].concat(match.state.noise)); match.state.noise = null; }
  }
  return heard;
}

test('every event of the game has ears', () => {
  assert.deepStrictEqual([...Cues.IDS].sort(), Home.EVENTS.map((e) => e.id).sort());
});

test('every shared event is heard while it is played, with noises that exist', () => {
  for (const id of shared) {
    const heard = played(id);
    assert.ok(heard.length >= 3, `${id}: ${heard}`);
    for (const name of heard) assert.ok(Synth.EFFECTS.includes(name), `${id}: ${name}`);
  }
});

test('a noise is heard once when something happens, and not again on a new attempt', () => {
  const listen = Cues.create('cycling');
  const state = { turns: 0, done: false };
  assert.deepStrictEqual(listen(state, DT), []);
  state.turns = 1;
  assert.deepStrictEqual(listen(state, 0.2), ['pedal']);
  assert.deepStrictEqual(listen(state, 0.2), []);
  assert.deepStrictEqual(listen({ turns: 5 }, 0.2), []);
});

test('noises that come too close together are heard once', () => {
  const listen = Cues.create('cycling');
  const state = { turns: 0 };
  listen(state, DT);
  state.turns = 1;
  assert.deepStrictEqual(listen(state, DT), ['pedal']);
  state.turns = 2;
  assert.deepStrictEqual(listen(state, DT), []);
});

test('the screens with their own contest are heard', () => {
  const box = { phase: 'intro', events: [], opponent: { state: 'guard' } };
  const ring = Cues.create('boxing');
  ring(box, DT);
  Object.assign(box, { phase: 'fight', events: [{ type: 'hit' }] });
  assert.deepStrictEqual(ring(box, DT), ['punch', 'bell']);

  const bow = Cues.create('archery');
  const arrow = { phase: 'aim', draw: 0, result: null, wind: {} };
  bow(arrow, DT, arrow.wind);
  arrow.draw = 0.5;
  assert.deepStrictEqual(bow(arrow, DT, arrow.wind), ['stretch']);
  arrow.phase = 'flight';
  assert.deepStrictEqual(bow(arrow, DT, arrow.wind), ['bow']);
  Object.assign(arrow, { phase: 'landed', result: { points: 10 } });
  assert.deepStrictEqual(bow(arrow, DT, arrow.wind), ['thock', 'chime']);
});
