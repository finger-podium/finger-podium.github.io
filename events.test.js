'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Events = require('./events.js');
const RaceRules = require('./rules-race.js');
require('./rules-field.js');
require('./rules-skill.js');
require('./rules-golf.js');
require('./rules-hoops.js');
require('./rules-skate.js');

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

test('there are twenty newer events', () => assert.strictEqual(ids.length, 20));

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

// Rowing: answers the call after `delay` seconds, `strokes` times.
function rows(delay, strokes, wrong = false) {
  const m = Events.createMatch('rowing', { rng: seeded(5), starter: false });
  for (let i = 0; i < strokes; i++) {
    runFor(m, delay);
    const ask = wrong ? ['left', 'right', 'both'].find((o) => o !== m.state.ask) : m.state.ask;
    Events.act(m, ask === 'both' ? { type: 'both' } : { type: 'stroke', side: ask, key: true });
    runFor(m, 0.4);
  }
  return m.state;
}

test('rowing: the sooner the call is answered the faster the boat', () => {
  assert.ok(rows(0.3, 8).speed > rows(1.2, 8).speed + 1);
});

test('rowing: the wrong oar drags the boat', () => {
  const s = rows(0.3, 4, true);
  assert.strictEqual(s.speed, 0);
});

test('rowing: two fingers at once count as both oars, and so does the middle button', () => {
  const call = () => {
    const m = Events.createMatch('rowing', { rng: seeded(5), starter: false });
    m.state.ask = 'both';
    return m;
  };
  const two = call();
  Events.act(two, { type: 'press', oar: 'left' });
  runFor(two, 0.1);
  Events.act(two, { type: 'press', oar: 'right' });
  assert.ok(two.state.speed > 1);
  const one = call();
  Events.act(one, { type: 'press', oar: 'both' });
  assert.ok(one.state.speed > 1);
  assert.ok(one.state.buzz > 0);
});

test('rowing: a swipe does nothing any more', () => {
  const m = underway('rowing');
  Events.act(m, { type: 'swipe', dir: 'down', side: 'left' });
  assert.strictEqual(m.state.speed, 0);
});

// Diving: presses `after` seconds into the fall (null: never).
function dive(after) {
  const m = Events.createMatch('diving', { rng: seeded(6), starter: false });
  Events.step(m, DT); // off the board
  let pressed = false;
  for (let t = 0; m.state.phase !== 'water'; t += DT) {
    if (!pressed && after !== null && t >= after) {
      pressed = true;
      Events.act(m, { type: 'press' });
    }
    Events.step(m, DT);
  }
  return m;
}

test('diving: never opening is a null dive', () => {
  const m = dive(null);
  assert.strictEqual(m.state.score.ok, false);
  runFor(m, 2);
  assert.strictEqual(m.state.mark, null);
  assert.strictEqual(m.state.note, 'NEVER OPENED');
});

test('diving: only the first press counts', () => {
  const m = Events.createMatch('diving', { rng: seeded(6), starter: false });
  runFor(m, 0.3);
  Events.act(m, { type: 'press' });
  const { angle } = m.state;
  runFor(m, 0.3);
  Events.act(m, { type: 'press' });
  assert.strictEqual(m.state.angle, angle);
});

test('diving: more spins inside the green are worth more', () => {
  const best = {};
  for (let after = 0.05; after < 8.35; after += 0.005) {
    const { score } = dive(after).state;
    if (score.ok) best[score.somersaults] = Math.max(best[score.somersaults] || 0, score.judges * score.difficulty);
  }
  assert.ok(best[0] && best[1] && best[2] && best[3], JSON.stringify(best));
  assert.ok(best[1] > best[0] && best[3] > best[2]);
  assert.ok(best[10] > best[3], 'the tower leaves time for ten somersaults');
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

// The dash: answers the side asked after `delay` seconds, `n` times.
function dash(delay, n, wrong = false) {
  const m = started('sprint100');
  for (let i = 0; i < n; i++) {
    runFor(m, delay);
    const side = m.state.ask === 'left' ? 'right' : 'left';
    Events.act(m, { type: 'press', side: wrong ? side : m.state.ask });
  }
  return m.state;
}

test('100 m: the sooner the lit side is pressed the faster the run', () => {
  assert.ok(dash(0.25, 8).speed > dash(0.7, 8).speed + 1);
});

test('100 m: the wrong side gives no speed', () => {
  const s = dash(0.5, 4, true);
  assert.strictEqual(s.strides, 0);
  assert.strictEqual(s.speed, 0);
});

test('cycling: a steady cadence keeps the legs, spinning too fast burns them', () => {
  const steady = taps(started('cycling'), 5, 20), wild = taps(started('cycling'), 12, 20);
  assert.ok(steady.legs > 0.9, `${steady.legs}`);
  assert.ok(wild.legs < steady.legs - 0.3, `${wild.legs} ${steady.legs}`);
});

// Run-ups up to `at` metres.
function runUp(id, at) {
  const m = started(id);
  while (m.state.phase === 'run' && !m.state.done && m.state.s < at) Events.step(m, DT, { ...IDLE, charge: 0.85 });
  return m;
}

test('javelin: a swipe down shows the angle and holds the run, a tap throws', () => {
  const m = runUp('javelin', 28);
  Events.act(m, { type: 'tap' });
  assert.strictEqual(m.state.phase, 'run');
  Events.act(m, { type: 'swipe', dir: 'down' });
  const at = m.state.s;
  runFor(m, 0.8);
  assert.strictEqual(m.state.phase, 'angle');
  assert.strictEqual(m.state.s, at);
  Events.act(m, { type: 'press' }); // the start of another swipe
  Events.act(m, { type: 'swipe', dir: 'down' });
  assert.strictEqual(m.state.phase, 'angle');
  Events.act(m, { type: 'tap' });
  assert.strictEqual(m.state.phase, 'flight');
  assert.ok(m.state.flight.angle > 25);
});

test('javelin: a swipe before the yellow line is only running, and crossing the line is a foul', () => {
  const m = runUp('javelin', 15);
  Events.act(m, { type: 'swipe', dir: 'down' });
  assert.strictEqual(m.state.phase, 'run');
  while (!m.state.done) Events.step(m, DT, { ...IDLE, charge: 0.85 });
  assert.strictEqual(m.state.note, 'FOUL');
});

test('high jump: angle and distance to the bar decide the height', () => {
  const { JUMP_AT } = Events.specs.highJump;
  const peaks = [];
  for (const hold of [0.25, 0.68, 1, 1.5]) {
    const m = runUp('highJump', JUMP_AT - 0.6);
    Events.act(m, { type: 'flick' });
    runFor(m, hold);
    Events.act(m, { type: 'press' });
    peaks.push(m.state.jump.peak);
  }
  assert.ok(Math.max(...peaks) > 2.4, `${peaks}`);
  assert.ok(Math.max(...peaks) - Math.min(...peaks) > 0.3, `${peaks}`);
});

test('pole vault: a faithful trace goes higher than a poor one', () => {
  const peak = (change) => {
    const m = runUp('poleVault', 40);
    assert.strictEqual(m.state.phase, 'draw');
    Events.act(m, { type: 'trace', points: change(m.state.guide) });
    return m.state.jump.peak;
  };
  const faithful = peak((g) => g), shifted = peak((g) => g.map(([x, y]) => [x + 0.1, y + 0.05]));
  const backwards = peak((g) => g.slice().reverse());
  assert.ok(faithful > 6, `${faithful}`);
  assert.ok(faithful > shifted + 0.5);
  assert.ok(faithful > backwards + 0.5);
});

test('climbing: the lit hold moves up, a touch elsewhere slips', () => {
  const m = underway('climbing');
  Events.act(m, { type: 'press', hit: m.state.holds[0] });
  assert.strictEqual(m.state.next, 1);
  Events.act(m, { type: 'press', hit: 'miss' });
  assert.strictEqual(m.state.next, 1);
  assert.ok(m.state.slip > 0);
});

test('beam: the right swipe scores more the sooner it comes; the wrong one falls', () => {
  const routine = (delay, wrong) => {
    const m = underway('beam');
    while (m.phase === 'play') {
      Events.step(m, DT);
      const c = m.state.cue;
      if (c && c.t >= delay) Events.act(m, { type: 'swipe', dir: wrong ? 'none' : c.dir });
    }
    return m.state.mark;
  };
  assert.ok(routine(0.35) > routine(0.9) + 2);
  assert.ok(routine(0.35, true) < 4);
});

test('table tennis: a faster swipe sends a faster ball', () => {
  const time = (speed) => {
    const m = underway('tableTennis');
    runFor(m, 1.2);
    Events.act(m, { type: 'swipe', dir: 'up', dx: 0, dy: -80, speed });
    return m.state.ball.time;
  };
  assert.ok(time(0.4) > time(1.4) + 0.5);
});

// Fencing: blocks the first attack, leaving the rival open.
function riposte() {
  const m = underway('fencing');
  runFor(m, 2.7);
  assert.strictEqual(m.state.move, 'attack');
  const [a, b] = [m.state.line.a, m.state.line.b];
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [-(b[1] - a[1]) / 2, (b[0] - a[0]) / 2];
  Events.act(m, { type: 'slash', a: [mid[0] - n[0], mid[1] - n[1]], b: [mid[0] + n[0], mid[1] + n[1]] });
  assert.strictEqual(m.state.move, 'open');
  return m;
}
const uncovered = (m) => m.spec.BODY.find((spot) => spot !== m.state.cover);

test('fencing: a block opens him up and the thrust lands after its slow motion', () => {
  const m = riposte();
  m.state.rng = () => 0.99;
  Events.act(m, { type: 'strike', spot: uncovered(m) });
  assert.strictEqual(m.state.move, 'thrust');
  runFor(m, m.spec.THRUST - 0.2);
  assert.strictEqual(m.state.mine, 0);
  runFor(m, 0.3);
  assert.strictEqual(m.state.mine, 1);
});

test('fencing: he parries the spot his sword covers and may dodge the others', () => {
  for (const [roll, covered, text] of [[0.99, true, 'PARRIED!'], [0, false, 'DODGED!']]) {
    const m = riposte();
    m.state.rng = () => roll;
    Events.act(m, { type: 'strike', spot: covered ? m.state.cover : uncovered(m) });
    runFor(m, m.spec.THRUST + 0.05);
    assert.strictEqual(m.state.flash.text, text);
    assert.strictEqual(m.state.mine, 0);
  }
});

test('fencing: waiting or repeating the same spot makes a dodge likelier', () => {
  const m = riposte();
  const s = m.state, spot = uncovered(m);
  const now = m.spec.dodge(s, spot);
  s.t = 1;
  assert.ok(m.spec.dodge(s, spot) > now + 0.2);
  s.last = spot;
  assert.ok(m.spec.dodge(s, spot) > now + 0.4);
});

test('fencing: an attack nobody blocks is a touch against', () => {
  const m = underway('fencing');
  runFor(m, 4.7);
  assert.strictEqual(m.state.theirs, 1);
});

// Runs a match with the phone held a certain way.
const tilted = (m, seconds, tiltX) => {
  for (let t = 0; t < seconds; t += DT) Events.step(m, DT, { ...IDLE, tiltX });
};
// A started race of one of the events, past the "go".
function underway(id, difficulty = 'normal') {
  return Events.createMatch(id, { rng: seeded(5), starter: false, difficulty });
}

// Swimming: taps an arm once the ring of the last stroke reaches `fill`.
function arm(m, side, fill = 1) {
  while (m.spec.fill(m.state) < fill) Events.step(m, DT, IDLE);
  Events.act(m, { type: 'press', side });
}

test('swimming: a tap on a full ring pushes more than a rushed one', () => {
  const full = underway('swimming'), soon = underway('swimming');
  for (const [m, fill] of [[full, 1], [soon, 0.4]]) {
    arm(m, 'left');
    arm(m, 'right', fill);
  }
  assert.strictEqual(full.state.flash.text, 'FULL STROKE');
  assert.strictEqual(soon.state.flash.text, 'TOO SOON');
  assert.ok(full.state.speed > soon.state.speed + 0.2);
});

test('swimming: the same arm twice does nothing, and letting go has no effect', () => {
  const m = underway('swimming');
  arm(m, 'left');
  const { speed } = m.state;
  Events.act(m, { type: 'release', side: 'left' });
  Events.act(m, { type: 'press', side: 'left' });
  assert.strictEqual(m.state.speed, speed);
  assert.strictEqual(m.state.flash.text, 'USE THE OTHER ARM');
});

test('swimming: stopping only lets the water slow the swimmer down', () => {
  const m = underway('swimming');
  m.state.speed = 3;
  runFor(m, 2);
  assert.ok(m.state.speed < 2 && m.state.speed > 0);
  assert.ok(!('air' in m.state));
});

test('canoe: each button takes the boat to its side', () => {
  for (const [side, sign] of [['left', -1], ['right', 1]]) {
    const tap = underway('canoe'), hold = underway('canoe'), still = underway('canoe');
    Events.act(tap, { type: 'press', side });
    runFor(tap, 0.5);
    for (let t = 0; t < 0.5; t += DT) Events.step(hold, DT, { ...IDLE, steer: sign });
    runFor(still, 0.5);
    assert.ok((tap.state.x - still.state.x) * sign > 0.08, `${tap.state.x}`);
    assert.ok((hold.state.x - still.state.x) * sign > 0.3, `${hold.state.x}`);
  }
});

// A canoe next to one rival boat, past the start.
function beside(offset, mine, theirs) {
  const m = underway('canoe');
  const s = m.state;
  s.time = 5;
  const total = 42;
  const rival = { total, lane: 0, x: 0, s: RaceRules.along(150, total, s.time), speed: 0, bump: 0, touching: false };
  s.boats = [rival];
  Object.assign(s, { s: rival.s - offset, speed: mine, gates: [] });
  Events.step(m, DT, IDLE);
  return { s, rival };
}

test('canoe: the rivals paddle the same river', () => {
  const m = underway('canoe');
  assert.strictEqual(m.state.boats.length, 5);
  runFor(m, 5);
  assert.ok(m.state.boats.every((b) => b.s > 5));
});

test('canoe: a hit from behind pushes ahead, running into a rival slows down', () => {
  const pushed = beside(-1.5, 1.8); // it comes from behind
  assert.strictEqual(pushed.s.flash.text, 'PUSHED AHEAD!');
  assert.ok(pushed.s.speed > 5, `${pushed.s.speed}`);
  const crashed = beside(1.5, 6); // we run into it
  assert.strictEqual(crashed.s.flash.text, 'CRASH!');
  assert.ok(crashed.s.speed < 3.5, `${crashed.s.speed}`);
});

test('canoe: tilting the phone does nothing', () => {
  const leaning = underway('canoe'), still = underway('canoe');
  tilted(leaning, 1, 30);
  runFor(still, 1);
  assert.strictEqual(leaning.state.x, still.state.x);
});

test('canoe: strokes on one side count as much as alternate ones', () => {
  const paddle = (sides) => {
    const m = underway('canoe');
    for (let i = 0; i < 8; i++) {
      Events.act(m, { type: 'press', side: sides[i % 2] });
      runFor(m, 0.3);
    }
    return m.state.s;
  };
  assert.ok(Math.abs(paddle(['left', 'right']) - paddle(['left', 'left'])) < 0.01);
});

test('canoe: rushed strokes pull less than strokes in time', () => {
  const paddle = (every) => {
    const m = underway('canoe');
    for (let i = 0; i * every < 3; i++) {
      Events.act(m, { type: 'press', side: i % 2 ? 'right' : 'left' });
      runFor(m, every);
    }
    return m.state.s;
  };
  assert.ok(paddle(0.3) > paddle(0.08));
});

test('high jump: brushing the bar is a foul', () => {
  const jump = (over) => {
    const m = underway('highJump');
    const s = m.state;
    Object.assign(s, { phase: 'air', time: 0, jump: { peak: s.bar + over } });
    while (!s.done) Events.step(m, DT, IDLE);
    return s;
  };
  assert.strictEqual(jump(0.02).note, 'FOUL');
  assert.strictEqual(jump(0.02).mark, null);
  assert.ok(jump(0.1).mark > 0);
});

test('canoe: a missed gate adds two seconds', () => {
  const m = underway('canoe');
  const [gate] = m.state.gates;
  m.state.s = gate.at - 0.01;
  m.state.x = -gate.x;
  runFor(m, 0.1);
  assert.strictEqual(gate.passed, false);
  assert.strictEqual(m.state.penalty, m.spec.MISS);
});

test('sailing: the right side of a buoy adds an arrow and the wrong one empties them', () => {
  const m = underway('sailing');
  const [first, second] = m.state.buoys;
  for (const [buoy, side] of [[first, 1], [second, -1]]) {
    m.state.s = buoy.at - 0.01;
    m.state.speed = 5;
    m.state.helm = 0;
    m.state.x = buoy.x + side * (buoy.red ? 1 : -1);
    Events.step(m, DT, IDLE);
    assert.strictEqual(m.state.power, side > 0 ? 1 : 0);
  }
});

test('sailing: the phone steers and the boat never capsizes', () => {
  const m = underway('sailing');
  tilted(m, 3, 45);
  assert.strictEqual(m.state.x, m.spec.HALF);
  assert.ok(m.state.speed > 4);
});

// Surfing: the ride with nothing in the tube but `things`, as {d, p, rock}.
function tube(...things) {
  const m = underway('surfing');
  const s = m.state;
  Object.assign(s, { x: 0, next: 1e9, things: things.map((t) => ({ gone: false, rock: false, ...t })) });
  return m;
}
const ride = (m, seconds, tiltX = 0) => {
  for (let t = 0; t < seconds; t += DT) Events.step(m, DT, { ...IDLE, tiltX });
  return m.state;
};

test('surfing: tilting carves up the wall, and no further than its edge', () => {
  const m = tube();
  assert.ok(ride(m, 0.3, 30).p > 0.2);
  assert.strictEqual(ride(m, 2, 30).p, 1);
  assert.ok(ride(m, 0.5, -30).p < 0.5);
});

test('surfing: shells score and open the tube, more for each in a row', () => {
  const m = tube({ d: 5, p: 0 }, { d: 10, p: 0 });
  m.state.gap = 0.5;
  const plain = ride(tube(), 1.2).points;
  const s = ride(m, 1.2);
  assert.strictEqual(s.shells, 2);
  assert.strictEqual(s.chain, 2);
  assert.ok(s.points > plain + 40);
  assert.ok(s.gap > 0.5);
});

test('surfing: a rock throws the rider off and closes the tube', () => {
  const s = ride(tube({ d: 5, p: 0, rock: true }), 0.6);
  assert.strictEqual(s.falls, 1);
  assert.strictEqual(s.flash.text, 'WIPEOUT!');
  assert.ok(s.down > 0 && s.gap < 0.8);
});

test('surfing: taking nothing, the tube shuts, and opens again after the fall', () => {
  const m = tube();
  m.state.gap = 0.02;
  const s = ride(m, 1);
  assert.strictEqual(s.falls, 1);
  assert.strictEqual(s.flash.text, 'THE TUBE SHUT!');
  assert.ok(s.gap > 0.5);
});

test('surfing: no rock sits on the way the shells lead, and steering well never falls', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const m = Events.createMatch('surfing', { rng: seeded(seed), difficulty: 'hard' });
    const s = m.state;
    for (let t = 0; t < 60 && !s.done; t += DT) {
      const b = m.spec.bot(s);
      Events.step(m, DT, { ...IDLE, ...b.input });
    }
    assert.ok(s.done);
    assert.strictEqual(s.falls, 0, `seed ${seed}`);
  }
});

test('high jump: running into the bar knocks it down and is a foul', () => {
  const m = underway('highJump');
  const s = m.state;
  while (s.phase === 'run') Events.step(m, DT, { ...IDLE, charge: 0.85 });
  assert.strictEqual(s.phase, 'crash');
  assert.ok(s.down && !s.done);
  while (!s.done) Events.step(m, DT, IDLE);
  assert.deepStrictEqual([s.mark, s.note], [null, 'FOUL']);
});

test('fencing: the attack lands where the sword was heading all along', () => {
  const m = underway('fencing');
  const s = m.state;
  for (let round = 0; round < 3; round++) {
    while (s.move !== 'guard') Events.step(m, DT, IDLE);
    const heading = s.upcoming;
    while (s.move === 'guard') Events.step(m, DT, IDLE);
    assert.strictEqual(s.move, 'attack');
    assert.deepStrictEqual(s.line, heading);
  }
});

// ---------- Golf ----------

const golf = (seed = 4, difficulty = 'normal') => Events.createMatch('golf', { rng: seeded(seed), difficulty });
function run(m, seconds, input = {}) {
  for (let t = 0; t < seconds; t += DT) Events.step(m, DT, { ...IDLE, ...input });
}
// Drags the ball back by (dx, dy) and lets go with the arrow in the middle.
function drive(m, dx, dy) {
  const s = m.state, input = { drag: { dx, dy } };
  run(m, 0.3, input);
  for (let i = 0; i < 600 && Math.abs(m.spec.arrow(s)) > 0.05; i++) Events.step(m, DT, { ...IDLE, ...input });
  Events.act(m, { type: 'release' });
}

test('golf: a longer drag carries further and the wind pushes the ball', () => {
  const land = (dy, dx = 0) => {
    const m = golf();
    m.state.wind = 3;
    drive(m, dx, dy);
    return m.state.flight.to;
  };
  assert.ok(land(70).z > land(40).z + 30);
  assert.ok(land(60).x > 4, 'drifts with the wind');
  assert.ok(Math.abs(land(60, -3 * 2.2 / 0.35).x) < 3, 'aiming into the wind makes up for it');
});

test('golf: releasing with the arrow out of the green sends the ball wide', () => {
  const m = golf();
  m.state.wind = 0;
  const input = { drag: { dx: 0, dy: 60 } };
  run(m, 0.2, input);
  for (let i = 0; i < 600 && m.spec.arrow(m.state) < 0.97; i++) Events.step(m, DT, { ...IDLE, ...input });
  Events.act(m, { type: 'release' });
  assert.ok(m.state.flight.to.x > 10);
});

test('golf: a short drag or sliding back up does not swing', () => {
  const m = golf();
  run(m, 0.2, { drag: { dx: 0, dy: 5 } });
  Events.act(m, { type: 'release' });
  run(m, 0.2, { drag: { dx: 0, dy: 50 } });
  run(m, 0.2, { drag: { dx: 0, dy: -4 } });
  Events.act(m, { type: 'release' });
  assert.strictEqual(m.state.strokes, 0);
  assert.strictEqual(m.state.phase, 'swing');
});

test('golf: water costs a stroke and the ball is dropped on dry ground', () => {
  const m = golf();
  const s = m.state, w = s.pond;
  s.wind = 0;
  const z = (w.from + w.to) / 2, x = w.side * 20;
  drive(m, x / 0.35, (80 * z) / (s.pin.z * 1.25));
  run(m, 3);
  assert.strictEqual(s.strokes, 2);
  assert.notStrictEqual(m.spec.ground(s, s.ball), 'water');
});

// Drives short of the pin, leaving a putt on a flat green.
function toGreen(short = 5) {
  const m = golf(), s = m.state;
  s.wind = 0;
  s.slope = { x: 0, z: 0 };
  drive(m, 0, (80 * (s.pin.z - short)) / (s.pin.z * 1.25));
  run(m, 4);
  assert.strictEqual(s.phase, 'putt');
  return m;
}

test('golf: on the green the ball is putted like a drive, and a straight firm one drops', () => {
  const m = toGreen();
  const metres = m.state.line.far * 1.1;
  drive(m, 0, (80 * metres) / (m.state.line.far * 1.5));
  run(m, 6);
  assert.ok(m.state.done);
  assert.strictEqual(Events.format(m.spec, m.state.mark), '2');
});

test('golf: dragging sideways aims the putt and a longer drag rolls further', () => {
  const rolled = (dx, dy) => {
    const m = toGreen(6), s = m.state, from = { ...s.ball };
    drive(m, dx, dy);
    const { r, f } = s.line;
    run(m, 1);
    const x = s.ball.x - from.x, z = s.ball.z - from.z;
    return { side: x * r.x + z * r.z, ahead: x * f.x + z * f.z };
  };
  assert.ok(rolled(50, 30).side > 0.3);
  assert.ok(rolled(-50, 30).side < -0.3);
  assert.ok(rolled(0, 40).ahead > rolled(0, 20).ahead + 0.5);
});

test('golf: releasing a putt out of the green pulls it off line', () => {
  const m = toGreen(6), s = m.state;
  const input = { drag: { dx: 0, dy: 40 } };
  run(m, 0.2, input);
  for (let i = 0; i < 600 && m.spec.arrow(s) > -0.97; i++) Events.step(m, DT, { ...IDLE, ...input });
  Events.act(m, { type: 'release' });
  const { r, f } = s.line;
  assert.ok(Math.atan2(s.roll.vx * r.x + s.roll.vz * r.z, s.roll.vx * f.x + s.roll.vz * f.z) < -0.15);
});

test('golf: fewer strokes win and a tie goes to the closer tee shot', () => {
  const m = golf();
  const { mark } = m.spec;
  m.athletes.slice(1).forEach((a, i) => { a.plan = [mark(3, 5 + i)]; });
  Object.assign(m.state, { done: true, mark: mark(3, 2) });
  Events.step(m, DT);
  assert.strictEqual(Events.standings(m)[0], m.player);
  assert.ok(Events.won(m));
  m.athletes[1].marks = [mark(2, 40)];
  assert.ok(!Events.won(m));
});

test('golf: whoever does not play picks the ball up', () => {
  const m = golf();
  run(m, 200);
  assert.strictEqual(m.state.mark, null);
  assert.strictEqual(m.state.note, 'PICKED UP');
});

test('golf: off the green the ball is swung, even close to the pin', () => {
  const m = golf(), s = m.state;
  s.wind = 0;
  const b = s.bunkers[0];
  drive(m, (b.x - 0) / 0.35, (80 * b.z) / (s.pin.z * 1.25));
  s.flight.to = { x: b.x, z: b.z };
  run(m, 4);
  assert.strictEqual(s.lie, 'sand');
  assert.strictEqual(s.phase, 'swing');
});

test('diving: he spins faster and faster on the way down', () => {
  const m = Events.createMatch('diving', { rng: seeded(6), starter: false });
  Events.step(m, DT);
  const turned = [];
  for (let second = 0; second < 8; second++) {
    const from = m.state.angle;
    runFor(m, 1);
    turned.push(m.state.angle - from);
  }
  turned.slice(1).forEach((a, i) => assert.ok(a > turned[i] + 1, `second ${i + 2}: ${turned}`));
  assert.ok(turned[7] > turned[0] * 3.5);
});

test('trap: each cartridge fired is heard once', () => {
  const m = Events.createMatch('trap', { rng: () => 0.5, difficulty: 'normal' });
  for (let i = 0; i < 600 && !m.state.clay; i++) Events.step(m, 1 / 60, { tiltX: null });
  assert.ok(m.state.clay);
  Events.act(m, { type: 'tap' });
  assert.strictEqual(m.state.noise, 'shot');
  m.state.noise = null;
  Events.act(m, { type: 'tap' }); // one cartridge per clay
  assert.strictEqual(m.state.noise, null);
});

// ---------- Basketball ----------

const hoops = () => Events.createMatch('basketball', { rng: seeded(5), difficulty: 'normal' });
// Jumps and lets go with the line `off` degrees from where the hoop is going to be.
function jumpShot(m, { hold = 0.8, off = 0, chase = false } = {}) {
  const s = m.state;
  while (s.phase !== 'ready' || s.balls.length) Events.step(m, DT, IDLE);
  Events.act(m, { type: 'press' });
  let drag = null;
  while (s.jump.t < hold) {
    const later = chase ? 0 : hold - s.jump.t + m.spec.FLIGHT * m.spec.SCORES_AT;
    const a = ((m.spec.ahead(s, later) + off) * Math.PI) / 180;
    drag = { dx: Math.sin(a) * 30, dy: -Math.cos(a) * 30 };
    Events.step(m, DT, { ...IDLE, drag });
  }
  Events.act(m, { type: 'release' });
  return s.balls[s.balls.length - 1];
}
// Lets the ball get there.
const arrived = (m, ball) => { while (!ball.counted) Events.step(m, DT, IDLE); return ball; };

test('basketball: the hoop never stops', () => {
  const m = hoops(), s = m.state;
  const seen = [];
  for (let i = 0; i < 40; i++) { run(m, 0.25); seen.push(s.basket); }
  assert.ok(Math.max(...seen) > m.spec.SWAY * 0.9 && Math.min(...seen) < -m.spec.SWAY * 0.9);
});

test('basketball: leading the hoop scores, whenever the ball is let go', () => {
  for (const hold of [0.35, 0.8, 1.7]) {
    const m = hoops();
    assert.strictEqual(arrived(m, jumpShot(m, { hold })).result, 'swish');
    assert.strictEqual(m.state.points, 3);
  }
  const wide = hoops();
  assert.ok(!arrived(wide, jumpShot(wide, { off: 20 })).made);
});

test('basketball: pointing at where the hoop is now misses it while it moves fast', () => {
  const m = hoops();
  m.state.swing = -1.2; // near the middle when the ball leaves
  assert.ok(!arrived(m, jumpShot(m, { chase: true })).made);
});

test('basketball: five shots, one at a time, for 15 at the most', () => {
  const m = hoops();
  for (let i = 0; i < 5; i++) jumpShot(m);
  Events.act(m, { type: 'press' });
  run(m, 2);
  assert.strictEqual(m.state.shot, 5);
  assert.strictEqual(m.state.mark, 15);
});

test('basketball: held to the end of the jump, the ball goes by itself along the line', () => {
  const m = hoops(), s = m.state;
  Events.act(m, { type: 'press' });
  while (s.shot === 0) Events.step(m, DT, IDLE);
  assert.ok(Math.abs(s.jump.t - m.spec.RISE - m.spec.HANG) < 2 * DT);
});

// ---------- Skateboarding ----------

const skate = () => Events.createMatch('skate', { rng: seeded(5), difficulty: 'normal' });
const rideTo = (m, phase) => { while (m.state.phase !== phase) Events.step(m, DT, IDLE); };
// Picks a trick in the next air and repeats its arrows.
function trick(m, dir = 'up') {
  const s = m.state;
  rideTo(m, 'air');
  Events.act(m, { type: 'swipe', dir });
  for (const arrow of s.combo.arrows) Events.act(m, { type: 'swipe', dir: arrow });
}

test('skate: the sequence repeated, the trick scores on landing and builds up height', () => {
  const m = skate(), s = m.state;
  trick(m);
  assert.strictEqual(s.combo.result, 'done');
  assert.strictEqual(s.score, 0);
  rideTo(m, 'ride');
  assert.strictEqual(s.score, m.spec.value('up', m.spec.LOW, 0));
  assert.strictEqual(s.high, m.spec.LOW + m.spec.GAIN);
  assert.ok(m.spec.value('up', 3, 1) < m.spec.value('up', 3, 0));
});

test('skate: choosing a trick slows the fall down', () => {
  const plain = skate(), slow = skate();
  rideTo(plain, 'air');
  rideTo(slow, 'air');
  Events.act(slow, { type: 'swipe', dir: 'up' });
  const usual = plain.spec.airTime(plain.state.high);
  for (let t = 0; t < usual + DT; t += DT) {
    Events.step(plain, DT, IDLE);
    Events.step(slow, DT, IDLE);
  }
  assert.strictEqual(plain.state.phase, 'ride');
  assert.strictEqual(slow.state.phase, 'air');
});

test('skate: a wrong arrow, or none in time, drops him to his knees and the clock runs on', () => {
  for (const wrong of [true, false]) {
    const m = skate(), s = m.state;
    rideTo(m, 'air');
    Events.act(m, { type: 'swipe', dir: 'down' });
    if (wrong) Events.act(m, { type: 'swipe', dir: s.combo.arrows[0] === 'up' ? 'down' : 'up' });
    rideTo(m, 'fall');
    const left = s.clock;
    rideTo(m, 'ride');
    assert.deepStrictEqual([s.score, s.falls, s.high], [0, 1, m.spec.LOW]);
    assert.ok(s.clock < left - 1);
  }
});

test('skate: an air without a trick is no fall, and it is too late to start one near the ramp', () => {
  const m = skate(), s = m.state;
  rideTo(m, 'air');
  while (s.k <= m.spec.LATEST) Events.step(m, DT, IDLE);
  Events.act(m, { type: 'swipe', dir: 'up' });
  assert.strictEqual(s.combo, null);
  rideTo(m, 'ride');
  assert.strictEqual(s.falls, 0);
});

test('skate: the run ends with the clock', () => {
  const m = skate(), s = m.state;
  while (!s.done && s.time < 70) Events.step(m, DT, IDLE);
  assert.ok(s.done);
  assert.ok(s.time >= m.spec.LIMIT && s.time < m.spec.LIMIT + 8);
});

// What an event asks to be heard over `seconds`, clearing it as the screen does.
function sounds(m, seconds) {
  const heard = [];
  for (let t = 0; t < seconds; t += DT) {
    heard.push(...(m.state.noise || []));
    m.state.noise = null;
    Events.step(m, DT, IDLE);
  }
  return heard;
}

test('basketball: the net or the iron, then the floor', () => {
  const clean = hoops();
  jumpShot(clean);
  assert.deepStrictEqual(sounds(clean, 1.5), ['net', 'bounce']);
  const iron = hoops();
  jumpShot(iron, { off: iron.state.ease * 11 });
  assert.deepStrictEqual(sounds(iron, 1.5), ['rim', 'bounce']);
});

test('skate: wheels on every ride and the board on every landing, falls too', () => {
  const m = skate(), all = sounds(m, 60);
  const board = all.filter((n) => n === 'board').length;
  assert.strictEqual(board, m.state.airs);
  assert.ok(board > 8);
  assert.ok(Math.abs(all.filter((n) => n === 'wheels').length - board) <= 1);
});

