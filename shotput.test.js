'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ShotPut = require('./shotput.js');

const seeded = (seed = 11) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// A contest with no pigeons in the way.
const contest = () => Object.assign(ShotPut.createContest({ rng: seeded() }), { pigeons: [] });
const run = (c, seconds) => { for (let i = 0; i < seconds * 60; i++) ShotPut.step(c, 1 / 60); };

const throwIt = (c, power, facing = 0) => {
  assert.ok(ShotPut.throwShot(c, power, facing));
  run(c, ShotPut.FLIGHT_TIME + 0.1);
  return c.result;
};
const heading = (shot) => Math.atan2(shot.side, shot.forward) * 180 / Math.PI;

test('more power throws further, within realistic marks', () => {
  const weak = throwIt(contest(), 0.2).mark, strong = throwIt(contest(), 1).mark;
  assert.ok(weak > 9 && strong > weak && strong <= 22.01, `${weak} ${strong}`);
});

test('the shot leaves exactly where the athlete faces', () => {
  for (const facing of [0, 20, -40, 75, 135, -170, 380, -725]) {
    const c = contest();
    assert.ok(ShotPut.throwShot(c, 0.8, facing));
    assert.ok(Math.abs(Math.cos((heading(c.shot) - facing) * Math.PI / 180) - 1) < 1e-9, String(facing));
  }
});

test('crooked throws lose distance and leave the sector', () => {
  const straight = throwIt(contest(), 0.8).mark;
  assert.ok(throwIt(contest(), 0.8, 30).mark < straight);
  assert.deepStrictEqual(throwIt(contest(), 0.8, -70), { mark: null, reason: 'FOUL' });
});

test('releasing with the back to the field throws the wrong way', () => {
  for (const facing of [120, 180, -100]) {
    assert.deepStrictEqual(throwIt(contest(), 0.8, facing), { mark: null, reason: 'WRONG WAY' });
  }
});

test('facing the field counts, whatever the number of turns', () => {
  const straight = throwIt(contest(), 0.8).mark;
  assert.ok(Math.abs(throwIt(contest(), 0.8, 3 * 360).mark - straight) < 0.01);
});

test('harder levels have a narrower sector', () => {
  const foul = (difficulty) => {
    const c = ShotPut.createContest({ rng: seeded(), difficulty });
    ShotPut.throwShot(c, 0.8, 38);
    return c.shot.foul;
  };
  assert.deepStrictEqual(['easy', 'normal', 'hard'].map(foul), [false, false, true]);
});

test('the clock only runs once the spin starts', () => {
  const c = contest();
  run(c, 20);
  assert.strictEqual(c.phase, 'spin');
  ShotPut.begin(c);
  run(c, ShotPut.TIME_LIMIT + 0.1);
  assert.strictEqual(c.result.reason, 'TIME OUT');
});

test('three attempts with rivals revealed round by round', () => {
  const c = contest();
  for (let i = 1; i <= ShotPut.ATTEMPTS; i++) {
    throwIt(c, 0.5);
    assert.ok(c.athletes.every((a) => a.marks.length === i));
    assert.strictEqual(ShotPut.nextAttempt(c), i < ShotPut.ATTEMPTS);
  }
  assert.ok(ShotPut.isOver(c));
});

test('pigeons only cross the field on normal and hard', () => {
  const count = (difficulty) => ShotPut.createContest({ difficulty, rng: seeded() }).pigeons.length;
  assert.deepStrictEqual(['easy', 'normal', 'hard'].map(count), [0, 2, 3]);
});

// Puts the only pigeon where a straight shot will be when it passes.
function inTheWay(c, power = 0.8) {
  const probe = ShotPut.createContest({ difficulty: 'easy', rng: seeded() });
  ShotPut.throwShot(probe, power);
  const z = 6;
  const k = z / probe.shot.forward;
  const speed = 2;
  const at = c.air + k * ShotPut.FLIGHT_TIME;
  c.pigeons = [{ dir: 1, from: (((9 - speed * at) / 18) % 1 + 1) % 1, speed, y: ShotPut.along(probe.shot, k).y, z }];
}

test('a shot that meets a pigeon does not count', () => {
  const c = ShotPut.createContest({ rng: seeded() });
  inTheWay(c);
  assert.deepStrictEqual(throwIt(c, 0.8), { mark: null, reason: 'PIGEON' });
});

test('a shot that passes clear of the pigeons counts', () => {
  const c = ShotPut.createContest({ rng: seeded() });
  inTheWay(c);
  c.pigeons[0].from = (c.pigeons[0].from + 0.5) % 1; // half a crossing away
  assert.ok(throwIt(c, 0.8).mark > 9);
});

test('pigeons keep crossing and coming back', () => {
  const pigeon = { dir: -1, from: 0.3, speed: 3 };
  const places = Array.from({ length: 200 }, (_, i) => ShotPut.pigeonX(pigeon, i / 10));
  assert.ok(places.every((x) => x >= -9 && x <= 9));
  assert.ok(Math.min(...places) < -8 && Math.max(...places) > 8);
});
