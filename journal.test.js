const test = require('node:test');
const assert = require('node:assert');
const Journal = require('./journal.js');

const memory = () => {
  const data = new Map();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
};
const setup = (storage = memory()) => {
  const clock = { t: new Date(2026, 0, 10, 15).getTime() };
  const journal = Journal.create({ storage, now: () => clock.t });
  return { storage, clock, journal };
};
const context = { input: 'touch', language: 'es', medals: {}, stats: { speed: 50 } };

test('keeps the same anonymous id between visits', () => {
  const { storage, journal } = setup();
  assert.match(journal.id, /^[0-9a-f]{32}$/);
  assert.strictEqual(setup(storage).journal.id, journal.id);
});

test('records the starting point only once', () => {
  const { storage, journal } = setup();
  journal.session(context);
  setup(storage).journal.session(context);
  const types = setup(storage).journal.log().map((e) => e.type);
  assert.deepStrictEqual(types, ['baseline', 'session', 'session']);
});

test('counts the tries it takes to win a gold, and the doped ones', () => {
  const { journal, clock } = setup();
  for (const [medal, doped] of [[null, false], ['bronze', true], ['gold', true], ['gold', false]]) {
    journal.begin({ event: 'diving', difficulty: 'normal', stats: {}, doped, input: 'touch' });
    clock.t += 30000;
    journal.end({ place: 1, mark: 10, medal });
  }
  const t = journal.summary().events.diving;
  assert.strictEqual(t.attempts, 4);
  assert.strictEqual(t.firstMedalAttempt, 2);
  assert.strictEqual(t.firstGoldAttempt, 3);
  assert.strictEqual(t.dopedGold, true);
  assert.strictEqual(t.dopedMedals, 2);
  assert.deepStrictEqual(t.medals, { gold: 2, silver: 0, bronze: 1, none: 1 });
  assert.strictEqual(journal.summary().competeMs, 120000);
});

test('a result is taken once, and only inside a competition', () => {
  const { journal } = setup();
  assert.strictEqual(journal.end({ medal: 'gold' }), false);
  journal.begin({ event: 'golf' });
  assert.strictEqual(journal.end({}), true);
  assert.strictEqual(journal.end({}), false);
});

test('leaving, retrying or closing the page counts as abandoning', () => {
  const { storage, journal } = setup();
  journal.begin({ event: 'golf' });
  journal.falseStart();
  journal.abandon();
  journal.begin({ event: 'golf' });
  journal.begin({ event: 'golf' });
  const next = setup(storage).journal;
  next.session(context);
  const t = next.summary().events.golf;
  assert.strictEqual(t.attempts, 3);
  assert.strictEqual(t.abandoned, 3);
  assert.strictEqual(t.falseStarts, 1);
  assert.strictEqual(next.open, false);
});

test('adds up time on screen, ignoring the time asleep', () => {
  const { journal, clock } = setup();
  journal.tick();
  for (let i = 0; i < 100; i++) { clock.t += 16; journal.tick(); }
  clock.t += 3600000; // the phone slept
  journal.tick();
  journal.pause();
  clock.t += 3600000;
  journal.tick();
  assert.strictEqual(journal.summary().playMs, 1600 + 1000);
});

test('splits the log in chunks and drops only the oldest', () => {
  const { storage, journal } = setup();
  const total = Journal.CHUNK * (Journal.MAX_CHUNKS + 2) + 5;
  for (let i = 0; i < total; i++) journal.train('run', {});
  const log = journal.log();
  assert.strictEqual(journal.summary().training.run, total);
  assert.strictEqual(journal.summary().dropped, Journal.CHUNK * 3);
  assert.strictEqual(log.length, total - Journal.CHUNK * 3);
  assert.strictEqual(log[log.length - 1].seq, total - 1);
  assert.ok(storage.data.size <= Journal.MAX_CHUNKS + 3);
});

test('completion is told once', () => {
  const { journal } = setup();
  assert.strictEqual(journal.complete(), true);
  assert.strictEqual(journal.complete(), false);
});

test('a full or broken storage never stops the game', () => {
  const storage = { getItem: () => '{broken', setItem: () => { throw new Error('full'); }, removeItem: () => {} };
  const { journal } = setup(storage);
  journal.session(context);
  journal.begin({ event: 'golf' });
  assert.strictEqual(journal.end({ medal: 'gold' }), true);
});
