const test = require('node:test');
const assert = require('node:assert');
const Endings = require('./endings.js');
const Journal = require('./journal.js');

test('each sample, given its numbers, tells its own ending', () => {
  for (const id of Endings.IDS) assert.strictEqual(Endings.pick(Endings.sample(id)), id, id);
});

test('nine endings, all different', () => {
  assert.strictEqual(new Set(Endings.IDS).size, 9);
});

test('doping outweighs speed and persistence', () => {
  const f = { ...Endings.sample('legend'), dopedGolds: 5, hardest: { event: 'golf', tries: 40 }, days: 1 };
  assert.strictEqual(Endings.pick(f), 'scandal');
});

test('a single doped gold is guilt, no matter how it ends; none at all is a legend', () => {
  const base = Endings.sample('legend');
  assert.strictEqual(Endings.pick({ ...base, dopedGolds: 1, hardest: { event: 'golf', tries: 40 }, days: 1 }), 'redemption');
  assert.strictEqual(Endings.pick({ ...base, dopedGolds: 3, days: 30 }), 'redemption');
  assert.strictEqual(Endings.pick({ ...base, dopedGolds: 0 }), 'legend');
});

test('reads the facts out of a real history', () => {
  const storage = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; }, removeItem() {} };
  let t = new Date(2026, 0, 1, 15).getTime();
  const j = Journal.create({ storage, now: () => t });
  for (const [event, medals] of [['golf', [null, 'gold']], ['diving', ['gold']]]) {
    for (const medal of medals) {
      j.begin({ event, difficulty: 'hard', doped: false });
      t += 60000;
      j.end({ medal });
    }
  }
  t += 3 * 86400000;
  j.complete();
  const f = Endings.facts(j.summary());
  assert.strictEqual(f.golds, 2);
  assert.strictEqual(f.tries, 3);
  assert.strictEqual(f.firstTry, 1);
  assert.strictEqual(f.hardGolds, 2);
  assert.strictEqual(f.days, 4);
  assert.deepStrictEqual(f.hardest, { event: 'golf', tries: 2 });
});
