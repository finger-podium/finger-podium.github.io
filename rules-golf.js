// Golf: one par 3 hole. Every stroke is played the same way: the ball is dragged back
// (further is stronger, sideways aims) and released with the accuracy arrow in the
// green. Off the green it flies; on the green it rolls with the slope. No DOM access.
//
// The world is flat and in metres: x to the right, z from the tee towards the pin.
(function (root) {
  'use strict';

  const node = typeof require === 'function';
  const E = node ? require('./events.js') : root.Events;
  const { define, clamp, round } = E;

  const PAR = 3;
  const MAX_STROKES = 7;
  const PULL = 80;          // logical px of drag for full power
  const MIN_POWER = 0.15;   // a shorter drag is not a swing
  const AIM = 0.35;         // metres of aim per px dragged sideways
  const AIM_LIMIT = 22;     // metres to each side
  const REACH = 1.25;       // full power carries this many times the distance to the pin
  const DRIFT = 2.2;        // metres of drift per m/s of crosswind, on a full tee shot
  const SWAY = 3.6;         // radians per second of the accuracy arrow
  const ZONE = 0.22;        // half width of its green zone
  const SPRAY = 24;         // metres off line for the worst release
  const SCATTER = 5;        // metres no swing can control, so a hole in one stays rare
  const AIR = 2.6;          // seconds of a tee shot in the air
  const GREEN = 12;         // radius of the green
  const REACH_BACK = 25;    // the ball never ends further than this beyond the green side
  const FRICTION = { green: 1.2, grass: 3, sand: 6 }; // m/s2 slowing the ball down
  const CUP = 0.32;         // radius that takes a slow ball
  const LIP = 2.4;          // a faster ball runs over the hole
  const GIMME = 0.55;       // stopping this close is tapped in
  const PUTT_REACH = 1.5;   // full power rolls this many times the distance, on a flat green
  const TURN = 0.6;         // radians a putt can be aimed to each side
  const PUTT_AIM = 0.006;   // radians of aim per px dragged sideways
  const PUTT_SPRAY = 0.22;  // radians off line for the worst release of a putt
  const LIMIT = 25;         // seconds to play a stroke
  const REST = 1.2;         // seconds to look at where the ball ended

  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  // Pixels per metre of the putting view, on a screen where the hole is `span` px away.
  const scale = (metres, span = 150) => clamp(span / Math.max(0.1, metres), 5, 36);

  // What lies under a point: 'water', 'sand', 'green' or 'grass'.
  function ground(s, p) {
    const w = s.pond;
    if (p.x * w.side > w.near && p.x * w.side < w.far && p.z > w.from && p.z < w.to) return 'water';
    if (s.bunkers.some((b) => distance(p, b) < b.r)) return 'sand';
    return distance(p, s.pin) < GREEN ? 'green' : 'grass';
  }

  // The frame of a shot: forward to the pin and to its right.
  function frame(from, to) {
    const far = distance(from, to) || 1;
    const f = { x: (to.x - from.x) / far, z: (to.z - from.z) / far };
    return { from: { x: from.x, z: from.z }, f, r: { x: f.z, z: -f.x }, far };
  }

  const say = (s, text, good = true) => { s.flash = { text, good, left: 1.4 }; };

  // Gets the next stroke ready where the ball lies.
  function address(s) {
    s.t = 0;
    s.pull = null;
    s.flight = null;
    s.roll = null;
    s.line = frame(s.ball, s.pin);
    s.phase = s.lie === 'green' ? 'putt' : 'swing';
  }

  // Where the ball lands: `power` and sideways aim, before wind and mistakes.
  function target(s, power, aim) {
    const { from, f, r, far } = s.line;
    const carry = power * far * REACH;
    return { x: from.x + f.x * carry + r.x * aim, z: from.z + f.z * carry + r.z * aim, carry };
  }

  // The accuracy arrow, -1..1.
  const arrow = (s) => Math.sin((s.pull ? s.pull.t : 0) * SWAY / s.ease);
  const zone = (s) => ZONE * s.ease * (s.lie === 'sand' ? 0.6 : 1);

  // How badly the ball was released: 0 inside the green, up to 1 to either side.
  function missed(s) {
    const mark = arrow(s);
    return Math.sign(mark) * clamp((Math.abs(mark) - zone(s)) / (1 - zone(s)));
  }

  function swing(s) {
    const { power, aim } = s.pull;
    const miss = missed(s);
    const at = target(s, power, aim);
    const share = at.carry / s.pin.z; // short shots feel less wind
    const side = s.wind * DRIFT * clamp(share, 0, 1.2) + miss * SPRAY * clamp(share, 0.2, 1);
    const loose = (SCATTER / s.ease) * clamp(share, 0.2, 1);
    const land = {
      x: at.x + s.line.r.x * side + (s.rng() - 0.5) * loose,
      z: at.z + s.line.r.z * side - Math.abs(miss) * 6 + (s.rng() - 0.5) * loose,
    };
    // The stands behind the green stop anything that flies far past it.
    const past = distance(land, s.pin);
    if (past > REACH_BACK - 3 && land.z > s.pin.z - 8) {
      const k = (REACH_BACK - 3) / past;
      land.x = s.pin.x + (land.x - s.pin.x) * k;
      land.z = s.pin.z + (land.z - s.pin.z) * k;
    }
    s.strokes++;
    s.flight = { from: { ...s.ball }, to: land, t: 0, time: 1.2 + (AIR - 1.2) * clamp(share), apex: 4 + at.carry * 0.17, clean: miss === 0 };
    s.pull = null;
    s.phase = 'flight';
    s.buzz = 40;
  }

  function landed(s) {
    const { to, from, clean } = s.flight;
    const lie = ground(s, to);
    const first = s.strokes === 1;
    s.ball = { ...to };
    s.lie = lie;
    if (lie === 'water') {
      // A stroke of penalty, and the ball is dropped on the fairway.
      s.strokes++;
      s.ball = { x: s.pond.side * 5, z: Math.min(to.z, s.pin.z - 14) };
      s.lie = 'grass';
      say(s, 'WATER: +1', false);
    } else if (lie === 'sand') say(s, 'IN THE SAND', false);
    else if (lie === 'green') say(s, distance(to, s.pin) < 4 ? 'GREAT SHOT!' : 'ON THE GREEN!');
    else say(s, distance(to, from) < distance(from, s.pin) - 8 ? 'SHORT' : clean ? 'OFF THE GREEN' : 'WIDE', false);
    if (first) s.tee = lie === 'water' ? 99 : round(distance(s.ball, s.pin));
    if (distance(s.ball, s.pin) <= CUP && lie !== 'water') return holed(s);
    s.phase = 'rest';
    s.t = 0;
  }

  function holed(s) {
    if (s.strokes === 1) s.tee = 0;
    s.ball = { ...s.pin };
    s.phase = 'holed';
    s.t = 0;
    s.buzz = 200;
    say(s, name(s.strokes));
  }

  // What a score is called.
  const name = (strokes) => (strokes === 1 ? 'HOLE IN ONE!'
    : ['EAGLE!', 'BIRDIE!', 'PAR', 'BOGEY', 'DOUBLE BOGEY'][strokes - PAR + 2] || `+${strokes - PAR}`);

  // The rolling speed that stops `metres` ahead on the green.
  const speedFor = (metres) => Math.sqrt(2 * FRICTION.green * metres);

  // The velocity of a ball sent `angle` off the line to roll `metres` on a flat green.
  function velocity(s, angle, metres) {
    const { f, r } = s.line;
    const v = speedFor(metres);
    return {
      vx: (f.x * Math.cos(angle) + r.x * Math.sin(angle)) * v,
      vz: (f.z * Math.cos(angle) + r.z * Math.sin(angle)) * v,
    };
  }

  // How far a putt of this power rolls on a flat green.
  const rollOf = (s, power) => power * s.line.far * PUTT_REACH;

  function putt(s) {
    const { power, angle } = s.pull;
    const miss = missed(s);
    s.strokes++;
    s.roll = velocity(s, angle + miss * PUTT_SPRAY, rollOf(s, power) * (1 - Math.abs(miss) * 0.2));
    s.pull = null;
    s.phase = 'roll';
    s.t = 0;
    s.buzz = 30;
  }

  // One step of a rolling ball. Returns 'in', 'stop' or null.
  function advance(s, ball, roll, dt) {
    const lie = ground(s, ball);
    // From the sand and the rough the ball barely comes out.
    const friction = FRICTION[lie === 'water' ? 'grass' : lie];
    let speed = Math.hypot(roll.vx, roll.vz);
    const slow = Math.min(speed, friction * dt);
    if (speed > 0) { roll.vx -= (roll.vx / speed) * slow; roll.vz -= (roll.vz / speed) * slow; }
    if (lie === 'green') { roll.vx += s.slope.x * dt; roll.vz += s.slope.z * dt; }
    ball.x += roll.vx * dt;
    ball.z += roll.vz * dt;
    speed = Math.hypot(roll.vx, roll.vz);
    if (distance(ball, s.pin) < CUP * s.ease && speed < LIP) return 'in';
    return speed < 0.12 ? 'stop' : null;
  }

  // The first part of the way the slope would bend this putt.
  function preview(s, angle, metres) {
    const ball = { ...s.ball };
    const roll = velocity(s, angle, metres);
    const points = [];
    let gone = 0, last = { ...ball };
    for (let n = 0; n < 600 && gone < metres * 0.55; n++) {
      const end = advance(s, ball, roll, 1 / 60);
      gone += distance(ball, last);
      if (gone - (points.length * metres) / 26 >= 0) points.push({ ...ball });
      last = { ...ball };
      if (end) break;
    }
    return points;
  }

  function rolled(s, dt) {
    const end = advance(s, s.ball, s.roll, dt);
    if (ground(s, s.ball) === 'water') {
      s.strokes++;
      s.ball = { ...s.line.from };
      say(s, 'WATER: +1', false);
    } else if (end === 'in') return holed(s);
    else if (distance(s.ball, s.pin) > REACH_BACK) {
      const k = REACH_BACK / distance(s.ball, s.pin);
      s.ball = { x: s.pin.x + (s.ball.x - s.pin.x) * k, z: s.pin.z + (s.ball.z - s.pin.z) * k };
    } else if (!end && s.t < 12) return null;
    else {
      const left = distance(s.ball, s.pin);
      if (left < GIMME) {
        s.strokes++;
        holed(s);
        say(s, `TAP-IN - ${name(s.strokes)}`);
        return null;
      }
      say(s, left < 1.2 ? 'SO CLOSE!' : `${left.toFixed(1)} M LEFT`, left < 1.2);
    }
    s.lie = ground(s, s.ball);
    s.phase = 'rest';
    s.t = 0;
    return null;
  }

  // Mark of a finished hole: fewer strokes first, then the closer tee shot.
  const mark = (strokes, tee) => strokes * 1000 + Math.min(999, tee);

  // The angle and length that hole a putt, or come closest, for the bot.
  function solve(s) {
    let best = null;
    for (let a = -0.6; a <= 0.601; a += 0.02) {
      for (let k = 0.5; k <= PUTT_REACH; k += 0.05) {
        const metres = s.line.far * k;
        const ball = { ...s.ball };
        const roll = velocity(s, a, metres);
        let end = null, n = 0;
        while (!end && n++ < 600) end = advance(s, ball, roll, 1 / 60);
        const score = end === 'in' ? -1 + Math.abs(k - 1.1) * 0.01 : distance(ball, s.pin);
        if (!best || score < best.score) best = { score, angle: a, metres };
      }
    }
    return best;
  }

  define({
    id: 'golf', name: 'GOLF', kind: 'strokes', PAR, PULL, GREEN, MIN_POWER, MAX_STROKES, REST,
    ground, target, rollOf, arrow, zone, distance, scale, preview, strokeName: name, mark,
    rival(rng, level) {
      const skill = level.rivals - 0.98;
      const two = clamp(0.04 + skill * 1.2, 0.02, 0.4), bad = clamp(0.5 - skill * 2.4, 0.1, 0.8);
      const roll = rng();
      const strokes = roll < two ? 2 : roll > 1 - bad ? (rng() < 0.75 ? 4 : 5) : 3;
      const tee = round(strokes === 2 ? 1 + rng() * 6 : 2.5 + rng() * (strokes > 3 ? 18 : 9));
      return mark(strokes, tee);
    },
    create(env) {
      const { rng } = env;
      const length = Math.round(120 + rng() * 40);
      const side = rng() < 0.5 ? -1 : 1;
      const tilt = rng() * Math.PI * 2, steep = 0.1 + rng() * 0.18;
      const s = {
        done: false, mark: null, note: null, buzz: 0, flash: null, time: 0, ease: env.level.ease, rng,
        pin: { x: 0, z: length }, ball: { x: 0, z: 0 }, lie: 'grass', strokes: 0, tee: 99, idle: 0,
        wind: round((rng() < 0.5 ? -1 : 1) * (1 + rng() * 3.5)), // m/s, positive: to the right
        slope: { x: Math.cos(tilt) * steep, z: Math.sin(tilt) * steep },
        pond: { side, near: 10, far: 34, from: length * 0.55, to: length - 14 },
        bunkers: [{ x: -side * 11, z: length - 7, r: 3.6 }, { x: side * 8, z: length + 12, r: 3.2 }],
        flight: null, roll: null, pull: null, line: null, phase: 'swing', t: 0,
      };
      address(s);
      return s;
    },
    // input.drag {dx, dy}: the finger that is pulling, from where it landed.
    step(s, dt, input) {
      s.time += dt;
      s.t += dt;
      if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
      if (s.phase === 'swing' || s.phase === 'putt') {
        const d = input.drag;
        if (d && d.dy > PULL * MIN_POWER) {
          s.pull = {
            t: s.pull ? s.pull.t + dt : 0, power: clamp(d.dy / PULL), dx: d.dx, dy: d.dy,
            aim: clamp(d.dx * AIM, -AIM_LIMIT, AIM_LIMIT), // metres, in the air
            angle: clamp(d.dx * PUTT_AIM, -TURN, TURN),    // radians, on the green
          };
          s.t = 0;
        } else if (d) s.pull = null; // slid back up: the stroke is called off
      } else if (s.phase === 'flight') {
        if ((s.flight.t += dt) >= s.flight.time) landed(s);
      } else if (s.phase === 'roll') rolled(s, dt);
      else if (s.phase === 'rest') {
        if (s.t >= REST) {
          if (s.strokes >= MAX_STROKES) Object.assign(s, { done: true, mark: null, note: 'PICKED UP' });
          else address(s);
        }
      } else if (s.phase === 'holed' && s.t >= REST) {
        Object.assign(s, { done: true, mark: mark(s.strokes, s.tee), note: name(s.strokes) });
      }
      // Whoever does not play loses strokes.
      if ((s.phase === 'swing' || s.phase === 'putt') && s.t > LIMIT) {
        s.strokes++;
        s.t = 0;
        say(s, 'TOO SLOW: +1', false);
        if (s.strokes >= MAX_STROKES) Object.assign(s, { done: true, mark: null, note: 'PICKED UP' });
      }
    },
    act(s, a) {
      if (a.type !== 'release' || !s.pull) return;
      if (s.phase === 'swing') swing(s);
      else if (s.phase === 'putt') putt(s);
    },
    bot(s) {
      if (s.phase !== 'swing' && s.phase !== 'putt') return { input: {}, actions: [] };
      const far = s.line.far;
      let drag;
      if (s.phase === 'swing') {
        const aim = -s.wind * DRIFT * clamp(far / s.pin.z, 0, 1.2);
        drag = { dx: aim / AIM, dy: PULL / REACH };
      } else {
        if (!s.plan || s.plan.stroke !== s.strokes) s.plan = { stroke: s.strokes, ...solve(s) };
        drag = { dx: s.plan.angle / PUTT_AIM, dy: (PULL * s.plan.metres) / (far * PUTT_REACH) };
      }
      const good = s.pull && s.pull.t > 0.5 && Math.abs(arrow(s)) < zone(s) * 0.6;
      return { input: { drag }, actions: good ? [{ type: 'release' }] : [] };
    },
  });
})(this);
