// Shot put rules: spin, throw, flight, landing and standings. No DOM access.
//
// Phases of one attempt: spin -> flight -> landed.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const Contest = node ? require('./contest.js') : root.Contest;
  const { round, best } = Contest;

  const ATTEMPTS = 3;
  const TIME_LIMIT = 10;    // seconds to throw once the spin starts
  // Degrees to each side of straight ahead where a shot counts.
  const SECTOR = { easy: 50, normal: 42, hard: 33 };
  const MIN_DISTANCE = 8;
  const RANGE = 14;         // m added by a full power bar
  const FLIGHT_TIME = 1.7;  // seconds on screen
  // Turns per second of the athlete in full swing: slower leaves longer to aim.
  const SPIN_SPEED = { easy: 0.5, normal: 0.65, hard: 0.8 };
  const DIFFICULTY = { easy: 0.96, normal: 1, hard: 1.04 };
  const BASE_MARKS = [15.2, 16.4, 17.5, 18.5, 19.6];
  // Pigeons cross the field in front of the thrower: a shot that meets one does not count.
  const PIGEONS = { easy: 0, normal: 2, hard: 3 };
  const PIGEON_SPEED = { easy: 0, normal: 2.8, hard: 3.5 }; // m/s
  const SPAN = 18;          // m a pigeon crosses before it comes in again
  const PIGEON_Z = 6;       // m in front of the circle
  const PIGEON_Y = 4;       // m high
  const HIT = { side: 0.75, height: 1.3 }; // m around a pigeon that the shot cannot pass
  const FALL_TIME = 1.1;    // seconds the shot takes to drop after meeting one

  function createContest({
    difficulty = 'normal', rng = Math.random, playerName = 'YOU', country = 'ARG',
    edge = { rivals: 1, ease: 1 },
  } = {}) {
    const factor = (DIFFICULTY[difficulty] || 1) * edge.rivals;
    const athletes = Contest.athletes({
      rng, country, playerName, bases: BASE_MARKS,
      plan: (base) => Array.from({ length: ATTEMPTS }, () =>
        (rng() < 0.1 ? null : round((base + (rng() - 0.5) * 1.4) * factor))),
    });
    const contest = { difficulty, athletes, player: athletes[0], attempt: 0, rng, air: 0 };
    startAttempt(contest);
    return contest;
  }

  function startAttempt(c) {
    c.phase = 'spin';
    c.time = 0;       // seconds in the current phase
    c.started = false;
    c.shot = null;    // {distance, side, forward, foul, hit}
    c.result = null;
    const count = PIGEONS[c.difficulty] || 0;
    c.pigeons = Array.from({ length: count }, (_, i) => ({
      dir: i % 2 ? -1 : 1, from: (i + c.rng() * 0.4) / count,
      speed: PIGEON_SPEED[c.difficulty] * (0.9 + c.rng() * 0.2),
      y: PIGEON_Y + (c.rng() - 0.5) * 0.8, z: PIGEON_Z + i * 0.7,
    }));
  }

  // Meters to the side where a pigeon is at a moment of the air clock.
  function pigeonX(p, time) {
    const along = (((p.from * SPAN + p.speed * time) % SPAN) + SPAN) % SPAN;
    return p.dir * (along - SPAN / 2);
  }

  // Where the shot is at the part `k` (0..1) of its flight.
  const along = (shot, k) => ({
    x: shot.side * k, z: shot.forward * k, y: 1.9 * (1 - k) + Math.sin(Math.PI * k) * shot.distance * 0.2,
  });

  // The first pigeon a shot leaving now would meet: {k, pigeon}, or null.
  function meets(c, shot) {
    for (let k = 0.02; k < 1; k += 0.005) {
      const at = along(shot, k);
      const pigeon = c.pigeons.findIndex((p) => Math.abs(at.z - p.z) < 0.35 && Math.abs(at.y - p.y) < HIT.height &&
        Math.abs(at.x - pigeonX(p, c.air + k * FLIGHT_TIME)) < HIT.side);
      if (pigeon >= 0) return { k, pigeon };
    }
    return null;
  }

  function setPhase(c, phase) {
    c.phase = phase;
    c.time = 0;
  }

  function finish(c, mark, reason) {
    c.result = { mark, reason };
    Contest.record(c.athletes, c.attempt, mark);
    setPhase(c, 'landed');
  }

  // The clock starts with the first movement.
  function begin(c) {
    if (c.phase === 'spin' && !c.started) {
      c.started = true;
      c.time = 0;
    }
  }

  const sector = (c) => SECTOR[c.difficulty] || SECTOR.normal;

  // Meters of a straight shot thrown with this power (0..1).
  const reach = (power) => MIN_DISTANCE + RANGE * Math.max(0, Math.min(1, power)) ** 0.85;

  // power: 0..1. facing: degrees the athlete is turned away from the field at the
  // release, positive to the right. The shot leaves exactly that way.
  function throwShot(c, power, facing = 0) {
    if (c.phase !== 'spin') return false;
    const off = facing - 360 * Math.round(facing / 360); // -180..180
    const crooked = Math.min(60, Math.abs(off));
    const distance = reach(power) * Math.cos((crooked * Math.PI) / 450); // slightly less when crooked
    const rad = (off * Math.PI) / 180;
    c.shot = {
      distance, side: Math.sin(rad) * distance, forward: Math.cos(rad) * distance,
      foul: Math.abs(off) > sector(c), wrongWay: Math.abs(off) > 90,
    };
    c.shot.hit = meets(c, c.shot);
    setPhase(c, 'flight');
    return true;
  }

  // Seconds the shot stays in play: less than the whole flight when a pigeon stops it.
  const airTime = (shot) => (shot.hit ? shot.hit.k * FLIGHT_TIME + FALL_TIME : FLIGHT_TIME);

  function step(c, dt) {
    c.air += dt;
    if (c.phase !== 'spin' || c.started) c.time += dt;
    if (c.phase === 'spin' && c.started && c.time >= TIME_LIMIT) finish(c, null, 'TIME OUT');
    else if (c.phase === 'flight' && c.time >= airTime(c.shot)) {
      if (c.shot.hit) finish(c, null, 'PIGEON');
      else if (c.shot.foul) finish(c, null, c.shot.wrongWay ? 'WRONG WAY' : 'FOUL');
      else finish(c, round(c.shot.distance), null);
    }
  }

  const isOver = (c) => c.phase === 'landed' && c.attempt === ATTEMPTS - 1;

  function nextAttempt(c) {
    if (c.phase !== 'landed' || isOver(c)) return false;
    c.attempt++;
    startAttempt(c);
    return true;
  }

  const standings = (c) => Contest.byBest(c.athletes);

  const api = {
    ATTEMPTS, TIME_LIMIT, SECTOR, SPIN_SPEED, FLIGHT_TIME, FALL_TIME, DIFFICULTY, PIGEONS, pigeonX, along,
    createContest, sector, reach, begin, throwShot, step, nextAttempt, isOver, best, standings,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.ShotPut = api;
})(this);
