// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const Venues = require('./venues.js');
const Flyover = require('./flyover.js');
const Home = require('./home.js');
const I18n = require('./i18n.js');
const Font = require('./font.js');

const ids = Home.EVENTS.map((e) => e.id);
const numbers = (value, out = []) => {
  if (typeof value === 'number') out.push(value);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) numbers(v, out);
  return out;
};
const writable = (words) => [...words].every((ch) => ch === ' ' || Font.GLYPHS[ch]);

test('every event has a place for its intro: the stadium or a venue of its own', () => {
  for (const id of ids) {
    assert.strictEqual(Venues.inStadium(id), !Venues.VENUES[id], id);
    assert.ok(Venues.place(id), id);
  }
  for (const id of [...Object.keys(Venues.VENUES), ...Venues.STADIUM]) assert.ok(ids.includes(id), id);
  for (const id of [...Object.keys(Venues.FIELDS), ...Object.keys(Venues.TRACK_DETAILS)]) {
    assert.ok(Venues.inStadium(id), id);
  }
});

test('the drone ends every venue behind the athlete', () => {
  for (const id of Object.keys(Venues.VENUES)) {
    for (const portrait of [false, true]) {
      const last = Venues.pose(id, Flyover.DURATION, portrait);
      const end = Venues.ending(id, portrait);
      for (const key of Object.keys(end)) assert.ok(Math.abs(last[key] - end[key]) < 1e-9, `${id} ${key}`);
      assert.strictEqual(last.heading, Venues.VENUES[id].face, id);
      for (let t = 0; t <= Flyover.DURATION; t += 0.2) {
        const pose = Venues.pose(id, t, portrait);
        assert.ok(numbers(pose).every(Number.isFinite), `${id} at ${t}`);
        assert.ok(pose.h > pose.z && pose.dist > 0, `${id} at ${t}`);
      }
    }
  }
});

test('every set is made of finite pieces, with the athlete in it', () => {
  const sets = [
    ...Object.entries(Venues.VENUES).map(([id, v]) => [id, (t) => v.build(t)]),
    ...Object.entries(Venues.FIELDS).map(([id, f]) => [id, () => f.build()]),
  ];
  for (const [id, build] of sets) {
    for (const t of [0, 1.3, 5.7]) {
      const set = build(t), all = [...set.ground, ...set.things];
      assert.ok(numbers(all).every(Number.isFinite), id);
      assert.strictEqual(set.things.filter((p) => p.t === 'man' && p.who === 0).length, 1, id);
    }
  }
});

test('the names of the places and the signs are translated into drawable words', () => {
  const words = new Set(ids.map((id) => Venues.place(id)));
  for (const v of Object.values(Venues.VENUES)) {
    for (const piece of v.build(0).things) if (piece.t === 'sign') words.add(piece.words);
  }
  I18n.set('es');
  for (const id of ids) assert.notStrictEqual(I18n.t(Venues.place(id)), Venues.place(id), id);
  for (const word of words) {
    assert.ok(writable(word), word);
    assert.ok(writable(I18n.t(word)), I18n.t(word));
    assert.strictEqual(I18n.t(I18n.t(word)), I18n.t(word), word);
  }
  I18n.set('en');
});
