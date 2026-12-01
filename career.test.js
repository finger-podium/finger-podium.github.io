const test = require('node:test');
const assert = require('node:assert');
const Career = require('./career.js');
const Home = require('./home.js');
const Font = require('./font.js');

test('every event has bars and every bar helps some event', () => {
  assert.deepStrictEqual(Object.keys(Career.EVENTS).sort(), Home.EVENTS.filter((e) => e.available).map((e) => e.id).sort());
  const stats = Career.STATS.map((s) => s.id);
  const main = new Set(Object.values(Career.EVENTS).map((e) => e[1]));
  assert.deepStrictEqual([...main].sort(), stats.slice().sort());
  for (const [, a, b] of Object.values(Career.EVENTS)) assert.ok(stats.includes(a) && stats.includes(b) && a !== b);
});

test('every bar can be filled with free training', () => {
  const career = Career.create();
  let now = 1;
  for (let i = 0; i < 40; i++) {
    for (const action of Career.ACTIONS.filter((a) => !a.risky)) {
      Career.train(career, action.id, Math.random, now += Career.MAX_REST);
    }
  }
  assert.ok(Object.values(career.stats).every((v) => v === Career.MAX));
});

test('doping fills one bar at random and lowers the others', () => {
  const career = Career.create();
  const changes = Career.train(career, 'doping', () => 0.99);
  assert.strictEqual(career.stats.reflexes, 100);
  assert.strictEqual(career.stats.speed, Career.START - 5);
  assert.strictEqual(changes.reflexes, 100 - Career.START);
  for (let i = 1; i <= 5; i++) Career.train(career, 'doping', () => 0.99, Date.now() + i * Career.MAX_REST);
  assert.strictEqual(career.stats.speed, Career.START - 30);
});

test('a fitter athlete meets weaker rivals and easier controls', () => {
  const weak = Career.create({ version: 2, stats: { strength: 0, balance: 0 } });
  const fit = Career.create({ stats: { strength: 100, balance: 100 } });
  assert.strictEqual(Career.form(fit, 'shotPut'), 1);
  assert.ok(Career.edge(fit, 'shotPut').rivals < 1 && Career.edge(weak, 'shotPut').rivals > 1);
  assert.ok(Career.edge(fit, 'shotPut').ease > Career.edge(weak, 'shotPut').ease);
});

test('only a better medal replaces the one won', () => {
  const career = Career.create();
  assert.ok(Career.award(career, 'diving', 'silver'));
  assert.ok(!Career.award(career, 'diving', 'bronze'));
  assert.ok(!Career.award(career, 'diving', null));
  assert.ok(Career.award(career, 'diving', 'gold'));
  assert.strictEqual(Career.count(career, 'gold'), 1);
});

test('gold in every event makes a champion', () => {
  const career = Career.create();
  const ids = Object.keys(Career.EVENTS);
  ids.slice(1).forEach((id) => Career.award(career, id, 'gold'));
  assert.ok(!Career.champion(career));
  Career.award(career, ids[0], 'gold');
  assert.ok(Career.champion(career));
});

test('a saved career comes back and damaged data is ignored', () => {
  const career = Career.create();
  Career.train(career, 'run');
  Career.award(career, 'trap', 'bronze');
  assert.deepStrictEqual(Career.create(JSON.parse(JSON.stringify(career))), career);
  const broken = Career.create({ stats: { speed: 'x', jump: 900 }, medals: { trap: 'tin', nope: 'gold' } });
  assert.strictEqual(broken.stats.speed, Career.START);
  assert.strictEqual(broken.stats.jump, 100);
  assert.deepStrictEqual(broken.medals, {});
});

test('medals by place and by duel margin', () => {
  assert.deepStrictEqual([0, 1, 2, 3].map(Career.forPlace), ['gold', 'silver', 'bronze', null]);
  assert.deepStrictEqual([[5, 3], [4, 5], [2, 5], [0, 5]].map(([a, b]) => Career.forDuel(a, b)),
    ['gold', 'silver', 'bronze', null]);
});

test('the game font can draw the names', () => {
  const names = [...Career.STATS, ...Career.ACTIONS].map((x) => x.name)
    .concat(Object.values(Career.EVENTS).map((e) => e[0]));
  for (const name of names) {
    for (const c of name) assert.ok(c === ' ' || Font.GLYPHS[c], `${name}: ${c}`);
  }
});

test('every screen puts its buttons inside, without overlapping', () => {
  const CareerUi = require('./career-ui.js');
  const layouts = [
    { w: 320, h: 180, portrait: false, top: 0, bottom: 0 },
    { w: 200, h: 356, portrait: true, top: 0, bottom: 0 },
    { w: 200, h: 433, portrait: true, top: 20, bottom: 12 },
  ];
  for (const layout of layouts) {
    const b = CareerUi.boxes(layout);
    const training = [b.back, b.stage, b.other, ...Career.ACTIONS.map((_, i) => b.action(i))];
    const athlete = [b.back, b.link, ...Career.STATS.map((_, i) => b.stat(i))];
    for (const list of [training, athlete]) {
      list.forEach((a, i) => {
        assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= layout.w && a.y + a.h <= layout.h && a.h > 0, `${layout.h} ${i} ${JSON.stringify(a)}`);
        for (const c of list.slice(i + 1)) {
          assert.ok(a.x + a.w <= c.x || c.x + c.w <= a.x || a.y + a.h <= c.y || c.y + c.h <= a.y,
            `${layout.h}: ${JSON.stringify(a)} ${JSON.stringify(c)}`);
        }
      });
    }
    // The bars of the training room sit between the athlete and the exercises.
    const end = b.bars.y + 7 * b.bars.step;
    if (layout.portrait) assert.ok(b.bars.y >= b.stage.y + b.stage.h && end <= b.action(0).y);
    else assert.ok(b.bars.y >= b.stage.y + b.stage.h && end <= layout.h);
  }
});

test('training changes how strong the rivals of every event are', () => {
  const edge = { rivals: 1.1, ease: 0.8 };
  const seeded = () => { let s = 7; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; };
  const marks = (module, options) => require(module).createContest({ rng: seeded(), ...options }).athletes[1].plan;
  for (const module of ['./longjump.js', './shotput.js', './archery.js', './weightlifting.js']) {
    assert.notDeepStrictEqual(marks(module, { edge }), marks(module, {}), module);
  }
  const Race = require('./race.js');
  const pace = (o) => Race.createRace({ rng: seeded(), ...o }).runners.find((r) => !r.isPlayer).pace;
  assert.ok(pace({ edge }) > pace({}));
  const Boxing = require('./boxing.js');
  assert.ok(Boxing.createBout({ edge }).level.windup < Boxing.createBout().level.windup);
  const Events = require('./events.js');
  require('./rules-race.js');
  const dash = (o) => Events.createMatch('sprint100', { rng: seeded(), ...o }).athletes[1].plan[0];
  assert.ok(dash({ edge }) < dash({}));
});

test('one session, then a rest', () => {
  const career = Career.create();
  assert.strictEqual(Career.wait(career, 1000), 0);
  assert.ok(Career.train(career, 'weights', Math.random, 1000));
  assert.strictEqual(Career.train(career, 'rope', Math.random, 2000), null);
  assert.strictEqual(Career.wait(career, 1000 + Career.FIRST_REST - 1), 1);
  assert.ok(Career.train(career, 'rope', Math.random, 1000 + Career.FIRST_REST));
});

test('the rest grows with the medals, from 5 minutes to an hour', () => {
  const career = Career.create();
  const events = Object.keys(Career.EVENTS);
  const times = [Career.restTime(career)];
  for (const id of events) {
    Career.award(career, id, 'bronze');
    times.push(Career.restTime(career));
  }
  assert.strictEqual(times[0], 5 * 60000);
  assert.strictEqual(times[events.length], 60 * 60000);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] > times[i - 1] && times[i] % 60000 === 0);
  Career.award(career, events[0], 'gold'); // a better medal in the same event adds nothing
  assert.strictEqual(Career.restTime(career), times[events.length]);
});

test('a medal won while resting does not extend that rest', () => {
  const career = Career.create();
  Career.train(career, 'weights', Math.random, 1000);
  Career.award(career, 'archery', 'gold');
  assert.strictEqual(Career.wait(career, 1000), Career.FIRST_REST);
  Career.train(career, 'rope', Math.random, 1000 + Career.FIRST_REST);
  assert.strictEqual(Career.wait(career, 1000 + Career.FIRST_REST), Career.restTime(career));
});

test('the rest survives a reload and never exceeds its length', () => {
  const career = Career.create();
  Career.train(career, 'weights', Math.random, 5e9);
  const back = Career.create(JSON.parse(JSON.stringify(career)));
  assert.strictEqual(Career.wait(back, 5e9 + 1000), Career.FIRST_REST - 1000);
  assert.strictEqual(Career.wait(back, 0), Career.FIRST_REST);
});

test('a rest saved without its length follows the medals', () => {
  const old = Career.create({ version: 2, trainedAt: 5e9 });
  assert.strictEqual(Career.wait(old, 5e9), Career.FIRST_REST);
});

test('a session that changes nothing needs no rest', () => {
  const career = Career.create({ version: 2, stats: { strength: 100 } });
  Career.train(career, 'weights', Math.random, 1000);
  assert.strictEqual(Career.wait(career, 1000), 0);
});

test('an event needs both of its bars at the minimum', () => {
  const career = Career.create();
  for (const id of Object.keys(Career.EVENTS)) assert.deepStrictEqual(Career.missing(career, id), []);
  career.stats.jump = Career.MIN - 1;
  assert.deepStrictEqual(Career.missing(career, 'hurdles400').map((n) => n.id), ['jump']);
});

test('athletes saved with low bars are raised once', () => {
  const old = Career.create({ stats: { speed: 20, aim: 90 } });
  assert.strictEqual(old.stats.speed, Career.START);
  assert.strictEqual(old.stats.aim, 90);
  assert.strictEqual(Career.create({ version: old.version, stats: { speed: 20 } }).stats.speed, 20);
});

test('competing spends the two bars of the event', () => {
  const career = Career.create();
  assert.deepStrictEqual(Career.wear(career, 'hurdles400', 'easy'), { stamina: -10, jump: -5 });
  assert.strictEqual(career.stats.stamina, Career.START - 10);
  assert.strictEqual(career.stats.jump, Career.START - 5);
  assert.strictEqual(career.stats.speed, Career.START);
  assert.ok(Career.missing(career, 'hurdles400').length);
});

test('a bar never goes below empty', () => {
  const career = Career.create({ version: 2, stats: { stamina: 4, jump: 0 } });
  assert.deepStrictEqual(Career.wear(career, 'hurdles400'), { stamina: -4 });
});

test('harder levels wear the athlete out less', () => {
  const cost = (level) => Career.needs(Career.create(), 'hurdles400', level).reduce((sum, n) => sum + n.cost, 0);
  assert.ok(cost('hard') < cost('normal') && cost('normal') < cost('easy'));
});

test('remembers the bars inflated by doping until they wear down again', () => {
  const career = Career.create();
  const speed = Career.STATS.findIndex((s) => s.id === 'speed');
  Career.train(career, 'doping', () => (speed + 0.5) / Career.STATS.length, 1000);
  assert.deepStrictEqual(career.doped, { speed: Career.START });
  assert.ok(Career.boosted(career, 'sprint100'));
  assert.ok(!Career.boosted(career, 'archery'));
  assert.deepStrictEqual(Career.create(JSON.parse(JSON.stringify(career))).doped, career.doped);
  for (let i = 0; i < 20; i++) Career.wear(career, 'sprint100', 'normal');
  assert.deepStrictEqual(career.doped, {});
});
