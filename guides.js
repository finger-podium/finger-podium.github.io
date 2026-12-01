// What the "how to play" cards of each event say and which gesture they show.
//
// A card is { word, color, show(cue) }. show returns what to draw beside the picture:
//   touch  the finger on the phone
//   pad    the finger on the trackpad or the mouse, on computers
//   keys   the keys, on computers
// A pad is { taps: [[x, y, down]] }, { paths: [{points, k, shown}] }, { tilt: -1..1 },
// { move: [x, y] } or { still: true }, with x and y 0..1 on its surface; `cross` strikes
// it out. A key is { cap, lit }. `cue` is what the demo is doing (see demos.js).
(function (root) {
  'use strict';

  const GREEN = '#5be37d', GOLD = '#f9d56e', WHITE = '#ffffff', RED = '#ff6a5a', BLUE = '#74c7ff';
  const TAU = Math.PI * 2;
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const loop = (t, T) => ((t % T) + T) % T;

  // ---------- Pieces ----------

  const key = (cap, lit = false) => ({ cap, lit });
  // A key pressed over and over.
  const beat = (t, T = 0.6) => loop(t, T) < T * 0.45;
  // Lit just after the demo did something.
  const just = (cue, test = () => true, time = 0.22) => !!cue.last && cue.last.age < time && test(cue.last);

  const SPOT = { left: [0.25, 0.72], right: [0.75, 0.72], both: null };
  // Two buttons at the bottom of the phone; `down` names the ones touched.
  const pads = (down) => ({ taps: [[0.27, 0.72, down === 'left' || down === 'both'], [0.73, 0.72, down === 'right' || down === 'both']] });
  const tapAt = (x, y, down) => ({ taps: [[x, y, down]] });
  const path = (points, k, shown = true) => ({ points, k: clamp(k), shown });
  const stroke = (points, t, T = 0.9) => {
    const u = loop(t, T) / T;
    return { paths: [path(points, u / 0.65, u < 0.85)] };
  };
  const DOWN = [[0.55, 0.18], [0.55, 0.75]], UP = [[0.55, 0.75], [0.55, 0.18]];
  const swipeDown = (t, T) => stroke(DOWN, t, T);
  const swipeUp = (t, T) => stroke(UP, t, T);
  // A finger waiting for the moment, then moving.
  const once = (points, since) => (since === null || since < 0 ? { taps: [[points[0][0], points[0][1], false]] }
    : { paths: [path(points, since / 0.3)] });
  const circle = (t) => ({
    paths: [path(Array.from({ length: 21 }, (_, i) => {
      const a = (i / 20) * TAU * 0.9;
      return [0.5 + Math.cos(a) * 0.3, 0.45 + Math.sin(a) * 0.28];
    }), loop(t, 0.7) / 0.7)],
  });
  // The two keys that alternate in the run-ups.
  const runKeys = (t, on = true) => [key('LEFT', on && loop(t, 0.3) < 0.15), key('RIGHT', on && loop(t, 0.3) >= 0.15)];
  const running = (cue) => ({ touch: swipeDown(cue.t, 0.45), pad: swipeDown(cue.t, 0.45), keys: runKeys(cue.t) });

  // Waiting for the "go": nothing moves until then.
  const wait = (go) => ({
    word: 'WAIT', color: WHITE,
    show(cue) {
      if (!cue.go) {
        return { touch: { still: true, cross: true }, pad: { still: true, cross: true } };
      }
      return go(cue);
    },
  });
  // The usual buttons of the races.
  const sides = (cue, side = cue.last && cue.last.side) => {
    const down = just(cue) ? side : null;
    return { touch: pads(down), keys: [key('A', down === 'left'), key('L', down === 'right')] };
  };
  const alternating = (cue) => {
    const side = loop(cue.t, 0.8) < 0.4 ? 'left' : 'right';
    const down = loop(cue.t, 0.4) < 0.2 ? side : null;
    return { touch: pads(down), keys: [key('A', down === 'left'), key('L', down === 'right')] };
  };
  const tilting = (amount) => ({
    touch: { tilt: amount }, keys: [key('LEFT', amount < -0.25), key('RIGHT', amount > 0.25)],
  });
  // The tilt the demo is steering with, from the speed of a value.
  const steer = (cue, value) => tilting(clamp(value, -1, 1));

  // The holds of the climbing wall: touched where they are, not on buttons.
  const holds = (cue, down) => ({
    touch: { taps: [[0.27, 0.4, down === 'left' || down === 'both'], [0.73, 0.28, down === 'right' || down === 'both']] },
    keys: down === 'both' ? [key('SPACE', true)] : [key('A', down === 'left'), key('L', down === 'right')],
  });

  // The angle of a throw or a take-off: tap or Space once it is in the green.
  const angle = {
    word: 'ANGLE!', color: GOLD,
    show(cue) {
      const down = cue.last && ['tap', 'press'].includes(cue.last.type) && cue.last.age < 0.3;
      return { touch: tapAt(0.5, 0.55, down), pad: tapAt(0.5, 0.55, down), keys: [key('SPACE', down)] };
    },
  };

  const GUIDES = {
    // The hurdles draw their own pictures (howto.js).
    hurdles400: {
      goal: '10 HURDLES - FINISH FIRST!',
      steps: [{ id: 'wait', word: 'WAIT', color: WHITE }, { id: 'run', word: 'RUN!', color: GREEN }, { id: 'jump', word: 'JUMP!', color: GOLD }],
    },
    sprint100: {
      goal: 'TAP THE SIDE THAT LIGHTS UP',
      steps: [
        wait((cue) => sides({ last: { side: 'left', age: loop(cue.since, 0.5) } })),
        { word: 'TAP!', color: GOLD, show: (cue) => sides(cue) },
      ],
    },
    swimming: {
      goal: 'ONE ARM, THEN THE OTHER',
      steps: [
        wait((cue) => alternating({ t: cue.since })),
        { word: 'FULL RING!', color: GREEN, show: (cue) => sides(cue) },
      ],
    },
    rowing: {
      goal: 'PRESS WHAT LIGHTS UP',
      steps: [
        wait((cue) => alternating({ t: cue.since })),
        {
          word: 'ROW!', color: GOLD,
          show(cue) {
            const oar = just(cue, () => true, 0.3) ? (cue.last.type === 'both' ? 'both' : cue.last.side) : null;
            return { touch: pads(oar), keys: [key('A', oar === 'left'), key('SPACE', oar === 'both'), key('L', oar === 'right')] };
          },
        },
      ],
    },
    cycling: {
      goal: 'FASTEST OVER 500 M',
      steps: [
        wait((cue) => alternating({ t: cue.since })),
        { word: 'PEDAL!', color: GOLD, show: (cue) => sides(cue) },
        { word: 'IN GREEN!', color: GREEN, show: (cue) => sides(cue) },
      ],
    },
    climbing: {
      goal: 'TOUCH THE LIT HOLD - REACH THE TOP',
      steps: [
        wait((cue) => alternating({ t: cue.since })),
        { word: 'REACH!', color: GREEN, show: (cue) => holds(cue, just(cue) ? cue.last.side : null) },
        {
          word: 'BOTH!', color: RED,
          show: (cue) => holds(cue, just(cue, (a) => a.type === 'both', 0.4) || beat(cue.t, 0.8) ? 'both' : null),
        },
      ],
    },
    canoe: {
      goal: 'PASS THROUGH THE GATES',
      steps: [
        wait((cue) => alternating({ t: cue.since })),
        { word: 'PADDLE!', color: GOLD, show: (cue) => sides(cue) },
        {
          word: 'HOLD!', color: GREEN,
          show(cue) {
            const side = loop(cue.t, 3) < 1.5 ? 'left' : 'right';
            return { touch: pads(side), keys: [key('A', side === 'left'), key('L', side === 'right')] };
          },
        },
      ],
    },
    sailing: {
      goal: 'ROUND THE BUOYS ON THE RIGHT SIDE',
      steps: [
        { word: 'TILT!', color: WHITE, show: (cue) => steer(cue, cue.state.helm * 1.5) },
        // Passing sides, whatever the demo is doing.
        { word: 'RED >', color: RED, show: (cue) => steer(cue, 0.4 + 0.5 * Math.abs(Math.sin(cue.t * 2))) },
        { word: '< YELLOW', color: GOLD, show: (cue) => steer(cue, -0.4 - 0.5 * Math.abs(Math.sin(cue.t * 2))) },
      ],
    },
    javelin: {
      goal: 'THROW BEFORE THE WHITE LINE',
      steps: [
        { word: 'RUN!', color: GREEN, show: running },
        {
          word: 'LINE!', color: GOLD,
          show(cue) {
            const since = cue.t - 1.1;
            return { touch: once(DOWN, since), pad: once(DOWN, since), keys: [key('SPACE', since >= 0 && since < 0.3)] };
          },
        },
        angle,
      ],
    },
    highJump: {
      goal: 'CLEAR THE BAR',
      steps: [
        { word: 'RUN!', color: GREEN, show: running },
        {
          word: 'JUMP!', color: GOLD,
          show(cue) {
            const since = cue.t - 1;
            return { touch: once(UP, since), pad: once(UP, since), keys: [key('SPACE', since >= 0 && since < 0.3)] };
          },
        },
        angle,
      ],
    },
    poleVault: {
      goal: 'CLEAR THE BAR',
      steps: [
        { word: 'RUN!', color: GREEN, show: running },
        {
          word: 'TRACE!', color: GOLD,
          show(cue) {
            const guide = cue.state.guide.map(([x, y]) => [0.1 + x * 0.8, 0.08 + y * 0.74]);
            const pad = { paths: [path(guide, (cue.t - 0.1) / 0.8, cue.t < 1.4)] };
            return { touch: pad, pad };
          },
        },
      ],
    },
    diving: {
      goal: 'MORE SPINS, MORE POINTS',
      steps: [
        { word: 'SPIN IT!', color: WHITE, show: () => ({ touch: { still: true }, pad: { still: true } }) },
        {
          word: 'OPEN!', color: GREEN,
          show(cue) {
            const down = cue.state.phase !== 'air' && cue.t > 1.4 && cue.t < 1.9;
            return { touch: tapAt(0.5, 0.55, down), keys: [key('SPACE', down)] };
          },
        },
      ],
    },
    surfing: {
      goal: 'KEEP THE TUBE OPEN',
      steps: [
        { word: 'TILT!', color: GOLD, show: (cue) => steer(cue, cue.state.tilt / 20) },
        { word: 'GRAB IT!', color: GREEN, show: (cue) => steer(cue, cue.state.tilt / 20) },
        { word: 'DODGE!', color: WHITE, show: (cue) => steer(cue, cue.state.tilt / 20) },
      ],
    },
    beam: {
      goal: 'THE FASTER, THE BETTER',
      steps: [
        { word: 'LOOK!', color: WHITE, show: () => ({ touch: { still: true }, keys: ['LEFT', 'UP', 'DOWN', 'RIGHT'].map((c) => key(c)) }) },
        {
          word: 'SWIPE!', color: GOLD,
          show(cue) {
            const dir = (cue.state.cue && cue.state.cue.dir) || (cue.last && cue.last.dir) || 'up';
            const done = just(cue, () => true, 0.35);
            const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[done ? cue.last.dir : dir];
            const points = [[0.5 - dx * 0.28, 0.46 - dy * 0.28], [0.5 + dx * 0.28, 0.46 + dy * 0.28]];
            return {
              touch: { paths: [path(points, done ? cue.last.age / 0.2 : 0)] },
              keys: ['LEFT', 'UP', 'DOWN', 'RIGHT'].map((c) => key(c, done && c.toLowerCase() === cue.last.dir)),
            };
          },
        },
      ],
    },
    trap: {
      goal: '15 CLAYS - ONE SHOT EACH',
      steps: [
        {
          word: 'TAKE AIM!', color: GOLD,
          show(cue) {
            const { aim } = cue.state;
            const move = [clamp((aim.x - 0.5) * 2.4, -1, 1), clamp((aim.y - 0.45) * 2.4, -1, 1)];
            return {
              touch: { move },
              pad: tapAt(0.2 + aim.x * 0.6, 0.15 + aim.y * 0.6, false),
              keys: [key('LEFT', move[0] < -0.3), key('RIGHT', move[0] > 0.3)],
            };
          },
        },
        {
          word: 'SHOOT!', color: GREEN,
          show(cue) {
            const down = just(cue, (a) => a.type === 'shoot', 0.35);
            return { touch: tapAt(0.5, 0.55, down), pad: tapAt(0.5, 0.55, down), keys: [key('SPACE', down)] };
          },
        },
      ],
    },
    tableTennis: {
      goal: 'FIRST TO 7',
      steps: [
        {
          word: 'SWING!', color: GOLD,
          show(cue) {
            const since = just(cue, () => true, 0.5) ? cue.last.age : null;
            return { touch: once(UP, since), keys: [key('SPACE', since !== null && since < 0.25), key('UP', false)] };
          },
        },
        { word: 'SLICE!', color: BLUE, show: (cue) => ({ touch: swipeDown(cue.t), keys: [key('DOWN', beat(cue.t, 0.9))] }) },
        {
          word: 'PLACE!', color: GREEN,
          show(cue) {
            const left = loop(cue.t, 1.8) < 0.9;
            const points = [[0.5, 0.75], [left ? 0.2 : 0.8, 0.2]];
            return { touch: stroke(points, cue.t), keys: [key('LEFT', left), key('RIGHT', !left)] };
          },
        },
      ],
    },
    penalty: {
      goal: '5 KICKS EACH',
      steps: [
        {
          word: 'TAKE AIM!', color: GOLD,
          show(cue) {
            const down = cue.t > 0.5;
            return { touch: tapAt(0.25, 0.3, down), keys: [key('LEFT', beat(cue.t)), key('RIGHT'), key('SPACE', down)] };
          },
        },
        {
          word: 'IN GREEN!', color: GREEN,
          show(cue) {
            const down = just(cue, (a) => a.type === 'press', 0.35);
            return { touch: tapAt(0.5, 0.62, down), keys: [key('SPACE', down)] };
          },
        },
        {
          word: 'SAVE!', color: BLUE,
          show(cue) {
            const down = !!cue.state.dive;
            return { touch: tapAt(0.75, 0.35, down), keys: [key('LEFT'), key('RIGHT', down), key('SPACE', down)] };
          },
        },
      ],
    },
    fencing: {
      goal: 'FIRST TO 5 TOUCHES',
      steps: [
        {
          word: 'BLOCK!', color: GOLD,
          show(cue) {
            const { a, b } = cue.state.line || cue.state.upcoming;
            // Across his sword: at right angles to its line.
            const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            const n = [-(b[1] - a[1]) * 0.7, (b[0] - a[0]) * 0.7];
            const points = [[mid[0] - n[0], mid[1] - n[1]], [mid[0] + n[0], mid[1] + n[1]]]
              .map(([x, y]) => [clamp(x, 0.08, 0.92), clamp(y * 0.85, 0.08, 0.8)]);
            const since = just(cue, (x) => x.type === 'slash', 0.6) ? cue.last.age : null;
            const pad = once(points, since);
            return { touch: pad, pad };
          },
        },
        {
          word: 'ATTACK!', color: GREEN,
          show(cue) {
            const down = just(cue, (a) => a.type === 'strike', 0.4);
            return { touch: tapAt(0.42, 0.4, down), pad: tapAt(0.42, 0.4, down) };
          },
        },
      ],
    },
    golf: {
      goal: 'ONE HOLE - FEWEST STROKES',
      steps: [
        {
          word: 'PULL!', color: GOLD,
          show(cue) {
            const pad = stroke([[0.5, 0.15], [0.55, 0.75]], cue.t, 1.2);
            return { touch: pad, pad };
          },
        },
        {
          word: 'LET GO!', color: GREEN,
          show(cue) {
            const held = !!cue.state.pull;
            const pad = held ? tapAt(0.55, 0.7, true) : tapAt(0.55, 0.62, false);
            return { touch: pad, pad };
          },
        },
      ],
    },
    basketball: {
      goal: '5 SHOTS AT A MOVING HOOP',
      steps: [
        {
          word: 'HOLD!', color: GOLD,
          show(cue) {
            const down = !!cue.state.jump && !cue.state.released;
            return { touch: tapAt(0.5, 0.65, down), keys: [key('SPACE', down)] };
          },
        },
        {
          word: 'TAKE AIM!', color: WHITE,
          show(cue) {
            const x = 0.5 + clamp(cue.state.aim / 40, -0.35, 0.35);
            const down = !!cue.state.jump && !cue.state.released;
            return {
              touch: { paths: [path([[0.5, 0.75], [x, 0.3]], down ? cue.state.jump.t / 0.3 : 0)] },
              keys: [key('LEFT', down && cue.state.aim < 0), key('RIGHT', down && cue.state.aim >= 0)],
            };
          },
        },
        {
          word: 'LET GO!', color: GREEN,
          show(cue) {
            const down = !!cue.state.jump && !cue.state.released;
            return { touch: tapAt(0.5, down ? 0.6 : 0.4, down), keys: [key('SPACE', down)] };
          },
        },
      ],
    },
    skate: {
      goal: '45 SECONDS ON THE HALF-PIPE',
      steps: [
        {
          word: 'CHOOSE!', color: GOLD,
          show(cue) {
            const done = just(cue, (a) => a.type === 'swipe', 0.5);
            const dir = done ? cue.last.dir : 'up';
            const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
            const points = [[0.5 - dx * 0.28, 0.46 - dy * 0.28], [0.5 + dx * 0.28, 0.46 + dy * 0.28]];
            return {
              touch: { paths: [path(points, done ? cue.last.age / 0.25 : 0)] },
              keys: ['LEFT', 'UP', 'DOWN', 'RIGHT'].map((c) => key(c, done && c.toLowerCase() === dir)),
            };
          },
        },
        {
          word: 'REPEAT!', color: GREEN,
          show(cue) {
            const done = just(cue, (a) => a.type === 'swipe', 0.3);
            const { combo } = cue.state;
            const dir = done ? cue.last.dir : combo ? combo.arrows[Math.min(combo.done, combo.arrows.length - 1)] : 'left';
            const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
            const points = [[0.5 - dx * 0.28, 0.46 - dy * 0.28], [0.5 + dx * 0.28, 0.46 + dy * 0.28]];
            return {
              touch: { paths: [path(points, done ? cue.last.age / 0.25 : 0)] },
              keys: ['LEFT', 'UP', 'DOWN', 'RIGHT'].map((c) => key(c, done && c.toLowerCase() === dir)),
            };
          },
        },
      ],
    },
    longJump: {
      goal: '3 JUMPS - THE LONGEST WINS',
      steps: [
        { word: 'RUN!', color: GREEN, show: running },
        {
          word: 'JUMP!', color: GOLD,
          show(cue) {
            const since = cue.t - 1.2;
            return { touch: once(UP, since), pad: once(UP, since), keys: [key('SPACE', since >= 0 && since < 0.3)] };
          },
        },
        angle,
      ],
    },
    shotPut: {
      goal: 'THROW INSIDE THE SECTOR',
      steps: [
        {
          word: 'SPIN IT!', color: GOLD,
          show: (cue) => ({
            touch: circle(cue.t), pad: circle(cue.t),
            keys: ['LEFT', 'UP', 'DOWN', 'RIGHT'].map((c) => key(c, ['UP', 'RIGHT', 'DOWN', 'LEFT'][Math.floor(cue.t * 8) % 4] === c)),
          }),
        },
        {
          word: 'IN GREEN!', color: GREEN,
          show(cue) {
            const thrown = cue.state.contest.phase !== 'spin';
            const pad = thrown ? once(UP, cue.t - 1.2) : circle(cue.t);
            return { touch: pad, pad, keys: [key('SPACE', thrown && cue.t < 1.7)] };
          },
        },
      ],
    },
    archery: {
      goal: '6 ARROWS - AGAINST THE WIND',
      steps: [
        {
          word: 'DRAW BACK!', color: GOLD,
          show(cue) {
            const pad = { paths: [path([[0.5, 0.2], [0.5, 0.75]], cue.state.contest.draw)] };
            return { touch: pad, pad, keys: [key('SPACE', true)] };
          },
        },
        {
          word: 'TAKE AIM!', color: WHITE,
          show(cue) {
            const pad = tapAt(0.5 + Math.cos(cue.t * 3) * 0.18, 0.55 + Math.sin(cue.t * 2) * 0.12, true);
            return { touch: pad, pad, keys: ['LEFT', 'UP', 'DOWN', 'RIGHT'].map((c, i) => key(c, Math.floor(cue.t * 3) % 4 === i)) };
          },
        },
        {
          word: 'LET GO!', color: GREEN,
          show(cue) {
            const gone = cue.state.contest.phase !== 'aim';
            const pad = tapAt(0.5, gone ? 0.4 : 0.6, !gone);
            return { touch: pad, pad, keys: [key('SPACE', !gone)] };
          },
        },
      ],
    },
    boxing: {
      goal: 'HIT WHEN HIS GUARD IS DOWN',
      steps: [
        {
          word: 'PUNCH!', color: GOLD,
          show(cue) {
            const side = just(cue, (a) => a.type === 'punch', 0.25) ? cue.last.side : null;
            return { touch: pads(side), keys: [key('A', side === 'left'), key('D', side === 'right')] };
          },
        },
        {
          word: 'DODGE!', color: GREEN,
          show(cue) {
            const done = just(cue, (a) => a.type === 'dodge', 0.5);
            const way = done ? (cue.last.dir === 'left' ? -1 : 1) : 0;
            return { touch: { tilt: way * 0.9 }, keys: [key('LEFT', way < 0), key('RIGHT', way > 0)] };
          },
        },
      ],
    },
    weightlifting: {
      goal: '3 LIFTS - THE HEAVIEST WINS',
      steps: [
        {
          word: 'WEIGHT!', color: WHITE,
          show(cue) {
            const down = just(cue, (a) => a.type === 'weight', 0.2);
            return { touch: tapAt(0.75, 0.8, down), pad: tapAt(0.75, 0.8, down), keys: [key('A'), key('L', down), key('ENTER')] };
          },
        },
        { word: 'PULL!', color: GOLD, show: (cue) => sides(cue) },
        { word: 'IN GREEN!', color: GREEN, show: (cue) => sides(cue) },
      ],
    },
  };

  const api = { GUIDES };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Guides = api;
})(this);
