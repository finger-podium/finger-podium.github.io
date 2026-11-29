'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Events = require('./events.js');
require('./rules-race.js');
require('./rules-field.js');
require('./rules-skill.js');

const ids = Object.keys(Events.specs);
const DT = 1 / 60;
const IDLE = { tiltX: null, tiltY: null, charge: 0, spin: 0, held: 0 };

// A repeatable random source.
const seeded = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

// Plays a whole match; with `idle` nobody touches anything.
function play(id, { idle = false, seed = 1, difficulty = 'normal' } = {}) {
  const m = Events.createMatch(id, { rng: seeded(seed), difficulty });
  for (let n = 0; n < 60 * 60 * 20; n++) {
    let input = IDLE;
    if (m.phase === 'play' && !idle) {
      const move = m.spec.bot(m.state, DT);
      input = { ...IDLE, ...move.input };
      for (const a of move.actions) Events.act(m, a);
    }
    Events.step(m, DT, input);
    if (Events.isOver(m)) return m;
    if (m.phase === 'done') Events.next(m);
  }
  throw new Error(`${id} never ends`);
}

test('there are sixteen newer events', () => assert.strictEqual(ids.length, 16));

for (const id of ids) {
  test(`${id}: a player can finish it and get a mark`, () => {
    const m = play(id);
    const mark = Events.result(m, m.player);
    assert.ok(Number.isFinite(mark), `no mark: ${m.state.note}`);
    assert.strictEqual(Events.standings(m).length, m.spec.kind === 'duel' ? 2 : 6);
  });

  test(`${id}: playing well can win`, () => {
    const wins = [1, 2, 3, 4, 5, 6, 7, 8].filter((seed) =>
      Events.won(play(id, { seed, difficulty: 'easy' }))).length;
    assert.ok(wins >= 2, `won ${wins} of 8`);
  });

  test(`${id}: it ends even if nobody plays, and that does not win`, () => {
    const m = play(id, { idle: true });
    assert.ok(!Events.won(m));
  });
}

test('races allow one false start', () => {
  const m = Events.createMatch('sprint100', { rng: seeded(3) });
  for (let t = 0; t < 1; t += DT) Events.step(m, DT);
  assert.strictEqual(Events.jumpTheGun(m), 'warning');
  for (let t = 0; t < 3; t += DT) Events.step(m, DT);
  assert.strictEqual(Events.jumpTheGun(m), 'out');
  assert.ok(Events.isOver(m));
  assert.strictEqual(m.state.note, 'FALSE START');
});

test('three misses in a row end a high jump', () => {
  const m = play('highJump', { idle: true });
  assert.strictEqual(m.misses, 3);
});

// Penalties.
function penalty() {
  const m = Events.createMatch('penalty', { rng: seeded(4), difficulty: 'normal' });
  Events.step(m, 0.5);
  return m;
}
const runFor = (m, seconds) => { for (let t = 0; t < seconds; t += DT) Events.step(m, DT); };

test('penalties: a touch outside the spots does nothing; a spot arms the power bar', () => {
  const m = penalty();
  Events.act(m, { type: 'press', spot: null });
  assert.strictEqual(m.state.spot, null);
  Events.act(m, { type: 'press', spot: 2 });
  assert.strictEqual(m.state.spot, 2);
  assert.strictEqual(m.state.shot, null);
});

test('penalties: weak is saved, too strong goes out, the green can score', () => {
  const [from, to] = Events.specs.penalty.green(penalty().state);
  const shoot = (power, luck = 0.9) => {
    const m = penalty();
    m.state.rng = () => luck;
    Events.specs.penalty.kick(m.state, 2, power);
    return m.state.shot;
  };
  assert.strictEqual(shoot(from - 0.05).result, 'saved');
  assert.strictEqual(shoot(to + 0.05).result, 'out');
  assert.strictEqual(shoot((from + to) / 2).result, 'goal');
  assert.notStrictEqual(shoot((from + to) / 2).keeper, 2);
  assert.strictEqual(shoot((from + to) / 2, 0.01).result, 'saved'); // the keeper guessed
});

test('penalties: diving to the rival spot saves; the choice is final', () => {
  const m = penalty();
  Events.specs.penalty.kick(m.state, 2, 0.1);
  runFor(m, 3);
  assert.strictEqual(m.state.turn, 'keep');
  runFor(m, 0.5);
  m.state.rng = () => 0.99;
  Events.act(m, { type: 'press', spot: m.state.incoming.spot });
  Events.act(m, { type: 'press', spot: (m.state.incoming.spot + 4) % 8 });
  assert.strictEqual(m.state.dive.spot, m.state.incoming.spot);
  runFor(m, 2.5);
  assert.deepStrictEqual(m.state.log.theirs, [false]);
});

// Rowing.
function stroke(apart) {
  const m = Events.createMatch('rowing', { rng: seeded(5), starter: false });
  runFor(m, 1);
  Events.act(m, { type: 'swipe', dir: 'down', side: 'left', length: 80 });
  runFor(m, apart);
  if (apart < 1) Events.act(m, { type: 'swipe', dir: 'down', side: 'right', length: 80 });
  runFor(m, 0.4);
  return m.state;
}

test('rowing: both oars together push most, one oar least', () => {
  const together = stroke(0), uneven = stroke(0.2), alone = stroke(2);
  assert.ok(together.speed > uneven.speed, `${together.speed} ${uneven.speed}`);
  assert.ok(uneven.speed > alone.speed, `${uneven.speed} ${alone.speed}`);
  assert.strictEqual(together.streak, 1);
});

// Diving: spins at `turn` radians per second until `until` seconds into the fall.
function dive(turn, until) {
  const m = Events.createMatch('diving', { rng: seeded(6) });
  Events.act(m, { type: 'flick' });
  for (let t = 0; m.state.phase === 'air'; t += DT) {
    Events.step(m, DT, { ...IDLE, spin: t < until ? turn * DT : 0 });
  }
  return m;
}

test('diving: landing feet first is a null dive', () => {
  const m = dive(0, 0);
  assert.strictEqual(m.state.score.ok, false);
  for (let t = 0; t < 2; t += DT) Events.step(m, DT);
  assert.strictEqual(m.state.mark, null);
});

test('diving: more somersaults inside the green are worth more', () => {
  const best = {};
  for (let until = 0.1; until < 2.1; until += 0.01) {
    const { score } = dive(10, until).state;
    if (score.ok) best[score.somersaults] = Math.max(best[score.somersaults] || 0, score.judges * score.difficulty);
  }
  assert.ok(best[0] && best[1] && best[2], JSON.stringify(best));
  assert.ok(best[2] > best[0]);
});

// The dash and the cycling pads.
const started = (id) => {
  const m = Events.createMatch(id, { rng: seeded(7), starter: false });
  return m;
};
// Taps `rate` times a second for `seconds`; `sides` is the order of the buttons.
function taps(m, rate, seconds, sides = ['left', 'right']) {
  let n = 0;
  for (let t = 0; t < seconds; t += DT) {
    if (t * rate >= n) Events.act(m, { type: 'press', side: sides[n++ % sides.length] });
    Events.step(m, DT);
  }
  return m.state;
}

test('100 m: faster tapping runs faster; one button alone does not', () => {
  const slow = taps(started('sprint100'), 5, 4), fast = taps(started('sprint100'), 10, 4);
  assert.ok(fast.speed > slow.speed + 1, `${slow.speed} ${fast.speed}`);
  const one = taps(started('sprint100'), 10, 4, ['left']);
  assert.strictEqual(one.strides, 1);
  assert.ok(one.s < slow.s / 4);
});

test('cycling: a steady cadence keeps the legs, spinning too fast burns them', () => {
  const steady = taps(started('cycling'), 6, 20), wild = taps(started('cycling'), 12, 20);
  assert.ok(steady.legs > 0.5, `${steady.legs}`);
  assert.ok(wild.legs < steady.legs - 0.3, `${wild.legs} ${steady.legs}`);
});

// Run-ups: holds from `at` metres and releases after `hold` seconds.
function runUp(id, at, hold) {
  const m = started(id);
  const input = { ...IDLE, charge: 0.85 };
  while (m.state.phase === 'run' && m.state.s < at) Events.step(m, DT, input);
  Events.act(m, { type: 'arm' });
  for (let t = 0; t < hold && !m.state.done; t += DT) Events.step(m, DT, input);
  Events.act(m, { type: 'release' });
  return m;
}

test('javelin: the angle rises while held and crossing the line is a foul', () => {
  const short = runUp('javelin', 20, 0.2).state, long = runUp('javelin', 20, 0.8).state;
  assert.ok(long.flight.angle > short.flight.angle + 10);
  const late = runUp('javelin', 28, 2).state;
  assert.strictEqual(late.note, 'FOUL');
});

test('javelin: a finger held too early does nothing', () => {
  const m = started('javelin');
  Events.act(m, { type: 'arm' });
  assert.strictEqual(m.state.phase, 'run');
});

test('high jump: angle and distance to the bar decide the height', () => {
  const { JUMP_AT } = Events.specs.highJump;
  const peaks = [];
  for (let hold = 0.1; hold < 1.2; hold += 0.1) {
    const { jump } = runUp('highJump', JUMP_AT - 7, hold).state;
    if (jump) peaks.push(jump.peak);
  }
  assert.ok(Math.max(...peaks) > 2.3, `${peaks}`);
  assert.ok(Math.max(...peaks) - Math.min(...peaks) > 0.25, `${peaks}`);
  assert.strictEqual(runUp('highJump', JUMP_AT - 7, 3).state.note, 'RAN PAST');
});
