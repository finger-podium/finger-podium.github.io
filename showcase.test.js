'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Showcase = require('./showcase.js');
const Home = require('./home.js');

const finite = (value) => (typeof value === 'number' ? Number.isFinite(value)
  : !value || typeof value !== 'object' || Object.values(value).every(finite));

test('every choreography belongs to an event and is sound at any moment', () => {
  const events = new Set(Home.EVENTS.map((e) => e.id));
  for (const id of Showcase.ids) {
    assert.ok(events.has(id), id);
    for (let t = 0; t < 30; t += 1 / 30) assert.ok(finite(Showcase.frame(id, t)), `${id} at ${t.toFixed(2)}`);
  }
});

test('the trap gun goes off once per clay', () => {
  const shots = new Set();
  let flashes = 0, lit = false;
  for (let t = 0; t < Showcase.TRAP_T * 5; t += 1 / 60) {
    const f = Showcase.frame('trap', t);
    if (f.flash !== null) {
      shots.add(f.shot);
      if (!lit) flashes++;
    }
    lit = f.flash !== null;
  }
  assert.strictEqual(flashes, 5);
  assert.strictEqual(shots.size, 5);
});

test('table tennis alternates forehand and backhand', () => {
  const strokes = [0, 1, 2, 3].map((n) => Showcase.frame('tableTennis', (n + 0.5) * Showcase.RALLY).stroke);
  assert.deepStrictEqual(strokes, ['forehand', 'backhand', 'forehand', 'backhand']);
});

test('the penalty taker is never left without a ball in the air or on its way', () => {
  for (let t = 0; t < 12; t += 0.05) {
    const { balls } = Showcase.frame('penalty', t);
    const u = t % 3;
    if (u < 2 || u > 2.5) assert.ok(balls.length > 0, t.toFixed(2));
  }
});

test('the beam shows every element of the event', () => {
  const seen = new Set();
  for (let t = 0; t < 20; t += 0.1) seen.add(Showcase.frame('beam', t).name);
  for (const name of Showcase.ELEMENTS) assert.ok(seen.has(name), name);
});

test('the basketball preview drops one ball through the net per cycle', () => {
  let drops = 0, was = false;
  for (let t = 0; t < 3.2 * 4; t += 1 / 60) {
    const inside = Showcase.frame('basketball', t).net !== null;
    if (inside && !was) drops++;
    was = inside;
  }
  assert.strictEqual(drops, 4);
});

