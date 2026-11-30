// Golf: one par 3 hole. Off the green, swings are dragged back and released with the
// accuracy arrow in the green; on the green the ball is putted, aiming with the tilt of
// the phone and hitting with a swipe up. No DOM access.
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
  const TILT = 30, TURN = 0.6; // degrees of tilt that turn the aim these radians
  const KEY_TURN = 0.35;    // radians per second with an arrow held
  const SWIPE_GAIN = 1.5;   // the ball rolls this many times the length of the swipe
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
    s.lean = 0;
    s.flight = null;
    s.roll = null;
    s.line = frame(s.ball, s.pin);
    if (s.lie !== 'green') {
      s.phase = 'swing';
    } else {
      s.phase = 'aim';
      s.angle = 0;
      s.calibrate = true; // the way the phone is held now aims at the hole
    }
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

  function swing(s) {
    const { power, aim } = s.pull;
    const mark = arrow(s);
    const miss = Math.sign(mark) * clamp((Math.abs(mark) - zone(s)) / (1 - zone(s)));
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

  function putt(s, angle, metres) {
    const { f, r } = s.line;
    const v = speedFor(metres);
    s.strokes++;
    s.roll = {
      vx: (f.x * Math.cos(angle) + r.x * Math.sin(angle)) * v,
      vz: (f.z * Math.cos(angle) + r.z * Math.sin(angle)) * v,
    };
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

  // The first part of the way a putt at the pace of the hole would follow on this line.
  function preview(s, angle) {
    const { f, r, far } = s.line;
    const v = speedFor(far * 1.1);
    const ball = { ...s.ball };
    const roll = { vx: (f.x * Math.cos(angle) + r.x * Math.sin(angle)) * v, vz: (f.z * Math.cos(angle) + r.z * Math.sin(angle)) * v };
    const points = [];
    let gone = 0, last = { ...ball };
    for (let n = 0; n < 600 && gone < far * 0.55; n++) {
      const end = advance(s, ball, roll, 1 / 60);
      gone += distance(ball, last);
      if (gone - (points.length * far) / 26 >= 0) points.push({ ...ball });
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
      for (let k = 0.5; k <= 2.4; k += 0.05) {
        const metres = s.line.far * k;
        const trial = { ...s, strokes: 0 };
        const { f, r } = s.line;
        const v = speedFor(metres);
        const ball = { ...s.ball };
        const roll = { vx: (f.x * Math.cos(a) + r.x * Math.sin(a)) * v, vz: (f.z * Math.cos(a) + r.z * Math.sin(a)) * v };
        let end = null, n = 0;
        while (!end && n++ < 600) end = advance(trial, ball, roll, 1 / 60);
        const score = end === 'in' ? -1 + Math.abs(k - 1.1) * 0.01 : distance(ball, s.pin);
        if (!best || score < best.score) best = { score, angle: a, metres };
      }
    }
    return best;
  }

  define({
    id: 'golf', name: 'GOLF', kind: 'strokes', PAR, PULL, GREEN, MIN_POWER, MAX_STROKES, SWIPE_GAIN, REST,
    ground, target, arrow, zone, distance, scale, preview, strokeName: name, mark,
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
        flight: null, roll: null, pull: null, line: null, angle: 0, lean: 0, calibrate: false, sensor: false, keyed: false, phase: 'swing', t: 0,
      };
      address(s);
      return s;
    },
    // input.drag {dx, dy}: the finger that is pulling, from where it landed.
    // input.tiltX aims a putt; input.steer does it with the arrows.
    step(s, dt, input) {
      s.time += dt;
      s.t += dt;
      if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
      if (s.phase === 'swing') {
        const d = input.drag;
        if (d && d.dy > PULL * MIN_POWER) {
          s.pull = {
            t: s.pull ? s.pull.t + dt : 0,
            power: clamp(d.dy / PULL), aim: clamp(d.dx * AIM, -AIM_LIMIT, AIM_LIMIT), dx: d.dx, dy: d.dy,
          };
          s.t = 0;
        } else if (d) s.pull = null; // slid back up: the swing is called off
      } else if (s.phase === 'aim') {
        if (input.steer) s.keyed = true;
        if (input.tiltX !== null && input.tiltX !== undefined) {
          const want = clamp(input.tiltX / TILT, -1, 1) * TURN;
          s.angle += (want - s.angle) * Math.min(1, dt * 10);
          s.sensor = true;
        } else {
          s.angle = clamp(s.angle + (input.steer || 0) * KEY_TURN * dt, -TURN, TURN);
          s.sensor = false;
        }
        // Without a sensor or arrows, the direction of the swipe aims: show it on the way.
        const d = input.drag;
        s.lean = d && d.dy < -8 && !s.sensor && !s.keyed ? Math.atan2(d.dx, -d.dy) : 0;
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
      if ((s.phase === 'swing' || s.phase === 'aim') && s.t > LIMIT) {
        s.strokes++;
        s.t = 0;
        say(s, 'TOO SLOW: +1', false);
        if (s.strokes >= MAX_STROKES) Object.assign(s, { done: true, mark: null, note: 'PICKED UP' });
      }
    },
    act(s, a) {
      if (s.phase === 'swing' && a.type === 'release') {
        if (s.pull) swing(s);
      } else if (s.phase === 'aim' && a.type === 'swipe' && a.dy < -8) {
        const lean = s.sensor || s.keyed ? 0 : Math.atan2(a.dx, -a.dy);
        const quick = 0.9 + 0.2 * clamp((a.speed - 0.2) / 1.2);
        const metres = (a.length * SWIPE_GAIN * quick) / scale(s.line.far);
        putt(s, clamp(s.angle + lean, -TURN * 1.5, TURN * 1.5), metres);
      }
    },
    bot(s) {
      const idle = { input: {}, actions: [] };
      if (s.phase === 'swing') {
        const far = s.line.far;
        const share = clamp(far / s.pin.z, 0, 1.2);
        const aim = -s.wind * DRIFT * share;
        const drag = { dx: aim / AIM, dy: (PULL * far) / (far * REACH) };
        const good = s.pull && s.pull.t > 0.5 && Math.abs(arrow(s)) < zone(s) * 0.6;
        return { input: { drag }, actions: good ? [{ type: 'release' }] : [] };
      }
      if (s.phase !== 'aim' || s.t < 0.6) return idle;
      const plan = solve(s);
      const length = (plan.metres * scale(s.line.far)) / SWIPE_GAIN;
      const speed = 0.8; // a middle pace: neither longer nor shorter than the swipe
      return {
        input: {},
        actions: [{ type: 'swipe', dx: Math.tan(plan.angle) * length, dy: -length, length, speed }],
      };
    },
  });
})(this);
