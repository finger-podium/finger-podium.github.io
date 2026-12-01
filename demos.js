// The game playing itself, for the "how to play" cards. Each card gets its own small
// screen with the real drawings of the event, driven by a robot to the moment the card
// is about and replayed in a loop. Every demo has:
//   advance(dt)  plays on
//   render()     draws the game on `canvas`
//   cue()        what the robot is doing, for the gesture beside it:
//                {t, last: {type, side, dir..., age}, state}
//   banner()     words to write over the picture, {word, color}, or null
//   focus        where to look at on upright phones and on wide screens, 0..1
(function (root) {
  'use strict';

  const STEP = 1 / 60;
  const GREEN = '#5be37d', WHITE = '#ffffff';
  const SET_FOR = 1.5; // seconds of "set" before the "go" of the waiting cards

  // The same numbers every time, so that a loop looks the same.
  function seeded(seed) {
    return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  }

  // Where to look, [upright, wide]: the height of the screen at the middle of the picture,
  // or one height for each card.
  const FOCUS = {
    sprint100: [0.76, 0.62], swimming: [0.77, 0.65], rowing: [0.77, 0.65], cycling: [0.74, 0.65],
    climbing: [0.5, 0.55], canoe: [0.73, 0.65], sailing: [0.55, 0.57], javelin: [[0.53, 0.53, 0.72], 0.65],
    highJump: [[0.53, 0.53, 0.68], 0.62], poleVault: [0.36, 0.5], diving: [0.5, 0.55], surfing: [0.68, 0.55],
    beam: [0.52, 0.55], trap: [0.45, 0.5], tableTennis: [0.62, 0.6], penalty: [[0.62, 0.68, 0.62], 0.58],
    fencing: [0.48, 0.5], golf: [0.62, 0.58], basketball: [0.5, 0.55], skate: [0.5, 0.52],
    longJump: [0.62, 0.62], shotPut: [0.68, 0.6], archery: [0.45, 0.52], boxing: [0.6, 0.55],
    weightlifting: [0.7, 0.55],
  };

  // Upright, the share of the height that must be in the picture, where a window as wide
  // as the screen would cut the scene: the picture gets narrower instead.
  const SPAN = { tableTennis: 0.62, penalty: 0.58, basketball: 0.62, skate: 0.99, surfing: 0.64, weightlifting: 0.68 };

  // ---------- Events with shared rules (events.js) ----------

  // from(state): the moment the card is about; len: seconds shown from there.
  // lead: seconds shown before it. gentle(state): holds the robot back for a moment.
  const at = (phase) => (s) => s.phase === phase;
  const always = () => true;
  const SCRIPTS = {
    sprint100: [{ wait: true }, { from: (s) => s.s > 12, len: 4 }],
    swimming: [{ wait: true }, { from: (s) => s.arms > 3, len: 4 }],
    rowing: [{ wait: true }, { from: (s) => s.time > 2, len: 5 }],
    cycling: [{ wait: true }, { from: (s) => s.time > 0.1, len: 3 }, { from: (s) => s.time > 6, len: 4 }],
    climbing: [{ wait: true }, { from: (s) => s.next === 1, len: 1.4 }, { from: (s) => s.next === 5, len: 1.4, lead: 0.5 }],
    canoe: [{ wait: true }, { from: (s) => s.time > 2, len: 3 }, { from: (s) => s.time > 6, len: 4 }],
    sailing: [{ from: (s) => s.time > 1, len: 4 }, { from: (s) => s.time > 5, len: 4 }, { from: (s) => s.time > 9, len: 4 }],
    javelin: [{ from: (s) => s.s > 6, len: 2 }, { from: at('angle'), lead: 1.1, len: 0.5 }, { from: at('angle'), len: 2.2 }],
    highJump: [{ from: (s) => s.s > 3, len: 1.5 }, { from: at('angle'), lead: 1, len: 0.4 }, { from: at('angle'), len: 2.4 }],
    poleVault: [{ from: (s) => s.s > 12, len: 2.5 }, { from: at('draw'), len: 2.6 }],
    diving: [{ from: at('air'), len: 3 }, { from: at('open'), lead: 1.5, len: 1.8 }],
    surfing: [
      { from: (s) => s.time > 1, len: 2.2 },
      { from: (s) => s.time > 5 && s.things.some((t) => !t.rock && !t.gone && t.d - s.x > 6 && t.d - s.x < 14), len: 2 },
      { from: (s) => s.time > 8 && s.things.some((t) => t.rock && t.d - s.x > 12 && t.d - s.x < 18), len: 2 },
    ],
    beam: [{ from: (s) => !!s.cue, len: 0.45, stop: true }, { from: (s) => !!s.cue, len: 5 }],
    trap: [{ from: (s) => !!s.clay, len: 0.6 }, { from: (s) => !!s.clay && s.clay.t > 0.3, len: 1.3 }],
    tableTennis: [{ from: always, len: 4 }, { from: (s) => s.serves > 1, len: 4 }, { from: (s) => s.serves > 2, len: 4 }],
    penalty: [
      { from: (s) => s.turn === 'shoot' && s.spot === null, len: 1 },
      { from: (s) => s.turn === 'shoot' && s.spot !== null, len: 2.2 },
      { from: (s) => s.turn === 'keep', len: 3 },
    ],
    fencing: [
      { from: (s) => s.move === 'attack', lead: 0.5, len: 1.1 }, { from: (s) => s.move === 'open', len: 2.4 },
    ],
    golf: [{ from: (s) => !!s.pull, lead: 0.4, len: 0.8, keep: true }, { from: (s) => !!s.pull, lead: 0.1, len: 3.2 }],
    basketball: [
      { from: (s) => s.phase === 'jump' && !s.released && s.shot === 1, lead: 0.4, len: 0.9 },
      { from: (s) => s.phase === 'jump' && !s.released && s.shot === 2, len: 0.64 },
      { from: (s) => s.phase === 'jump' && !s.released && s.shot === 3 && s.jump.t > 0.4, lead: 0.2, len: 1.5 },
    ],
    skate: [
      { from: (s) => s.phase === 'air' && s.airs === 1 && !s.combo, len: 1.4 },
      { from: (s) => s.phase === 'air' && s.airs === 2 && !!s.combo, lead: 0.2, len: 2.2 },
    ],
  };

  // ---------- Screens of their own ----------

  // `play(peek, ui, t, say)` is the robot; `from` and `len` as above.
  const CIRCLE = 2.2; // turns of the finger per second when putting the shot
  function spinning(throwIt) {
    let angle = 0;
    return ({ contest, spin }, ui, t, say) => {
      if (contest.phase !== 'spin') return;
      const next = angle + STEP * CIRCLE * Math.PI * 2;
      ui.wheel((Math.cos(next) - Math.cos(angle)) * 60, (Math.sin(next) - Math.sin(angle)) * 60, t * 1000);
      angle = next;
      const off = Math.atan2(Math.sin(spin.angle), Math.cos(spin.angle));
      if (throwIt && spin.power > 0.6 && Math.abs(off) < 0.2) {
        say({ type: 'throw' });
        ui.key({ code: 'Space', preventDefault() {} });
      }
    };
  }
  const runner = ({ contest }, ui, t, say) => {
    if (contest.phase === 'run' && contest.jumper.s > LongJump.BOARD - 1.2) {
      say({ type: 'flick' });
      ui.flick('swipe');
    } else if (contest.phase === 'angle' && contest.angle >= LongJump.BEST_ANGLE) {
      say({ type: 'tap' });
      LongJump.release(contest);
    }
  };
  // Draws the bow, steadies the sight against the wind and lets go.
  const archer = ({ contest }, ui, t, say) => {
    if (contest.phase !== 'aim') return;
    if (contest.draw < 1) Archery.pull(contest, contest.draw + STEP * 0.9);
    else {
      const push = Archery.blow(contest.wind, contest.wind.speed * 0.055);
      const now = Archery.sight(contest);
      const dx = -push.x - now.x, dy = -push.y - now.y;
      Archery.moveAim(contest, dx * STEP * 2.5, dy * STEP * 2.5);
      if (contest.held > 2.9) {
        say({ type: 'release' });
        Archery.loose(contest);
      }
    }
  };
  const boxer = (dodges) => {
    let rest = 0, side = 'left';
    return ({ bout }, ui, t, say) => {
      const o = bout.opponent;
      rest -= STEP;
      if (dodges && o.state === 'windup' && o.t > o.length * 0.72) {
        const direction = o.side === 'left' ? 'right' : 'left';
        if (Boxing.dodge(bout, direction)) say({ type: 'dodge', dir: direction });
      } else if (!dodges && rest <= 0 && o.state !== 'windup' && o.state !== 'strike' && Boxing.punch(bout, side)) {
        say({ type: 'punch', side });
        side = side === 'left' ? 'right' : 'left';
        rest = 0.55;
      }
    };
  };
  const lifter = () => {
    let rest = 0, asked = 0;
    return ({ contest }, ui, t, say) => {
      rest -= STEP;
      if (rest > 0) return;
      const tap = (side) => {
        const code = side === 'left' ? 'KeyA' : 'KeyL';
        ui.key({ code, preventDefault() {} });
        ui.keyUp({ code });
        say({ type: 'tap', side });
      };
      if (contest.phase === 'choose') { // asks for a bit more, then goes
        if (asked++ < 3) {
          Weightlifting.changeWeight(contest, 1);
          say({ type: 'weight' });
        } else ui.key({ code: 'Enter', preventDefault() {} });
        rest = 0.7;
      } else if (contest.phase === 'pull') {
        // The side that is lower.
        const lean = Weightlifting.tilt(contest);
        tap(Math.abs(lean) > 0.03 ? (lean > 0 ? 'right' : 'left') : Math.floor(t * 8) % 2 ? 'left' : 'right');
        rest = 0.11;
      } else if (contest.phase === 'hold' && contest.time > 0.8) {
        const side = Weightlifting.SIDES.find((s) => contest.markers[s].stopped === null);
        if (side && Math.abs(Weightlifting.marker(contest, side) - Weightlifting.GREEN) < 0.03) {
          tap(side);
          rest = 0.5;
        }
      }
    };
  };
  const OWN = {
    longJump: [
      { play: () => runner, from: (p) => p.contest.phase === 'run' && p.contest.jumper.s > 8, len: 2.5 },
      { play: () => runner, from: (p) => p.contest.phase === 'angle', lead: 1.2, len: 0.5 },
      { play: () => runner, from: (p) => p.contest.phase === 'angle', len: 2.4 },
    ],
    shotPut: [
      { play: () => spinning(false), from: (p) => p.contest.started && p.spin.turned > 7, len: 3 },
      { play: () => spinning(true), from: (p) => p.contest.phase === 'flight', lead: 1.2, len: 1.5 },
    ],
    archery: [
      { play: () => archer, from: (p) => p.contest.draw > 0.02, len: 1.1 },
      { play: () => archer, from: (p) => p.contest.draw >= 1, len: 1.5 },
      { play: () => archer, from: (p) => p.contest.phase === 'flight', lead: 0.7, len: 2.2 },
    ],
    boxing: [
      { play: () => boxer(false), from: (p) => p.bout.phase === 'fight', len: 3.5 },
      { play: () => boxer(true), from: (p) => p.bout.phase === 'fight' && p.bout.opponent.state === 'windup', lead: 0.3, len: 2 },
    ],
    weightlifting: [
      { play: lifter, from: (p) => p.contest.phase === 'choose', len: 2 },
      { play: lifter, from: (p) => p.contest.phase === 'pull', len: 2.8 },
      { play: lifter, from: (p) => p.contest.phase === 'hold', len: 3 },
    ],
  };

  const focusOf = (id, card) => FOCUS[id].map((f) => (Array.isArray(f) ? f[card] : f));
  const spanOf = (id) => SPAN[id] || 0;

  // camera(): a { canvas, view } with the renderer of the game. screens: the event
  // screens with their own drawings, as constructors. avatar(): an athlete painter.
  function create({ camera, screens, avatar }) {
    // The power meter of the run-ups, as on the screen of the game.
    function meter(view, power) {
      const { w, h, portrait, bottom } = view.layout;
      const step = portrait ? 11 : 5, tall = portrait ? 10 : 7;
      const left = portrait ? (w - 16 * step + 1) / 2 : 5;
      for (let i = 0; i < 16; i++) {
        const on = i < Math.round(power * 16);
        view.rect(left + i * step, h - bottom - tall - 4, step - 1, tall,
          on ? (i < 8 ? GREEN : i < 12 ? '#f9d56e' : '#e8505b') : '#222');
      }
    }

    // The parts a demo shares: a loop that rebuilds itself and fast-forwards.
    function loop(script, build) {
      let game, t, since, last, saved = null;
      function restart() {
        game = build();
        t = 0; last = null; since = 0;
        const say = (a) => { last = { ...a, at: t }; };
        // Runs to the moment of the card, remembering where `lead` seconds before it was.
        const lead = script.lead || 0;
        if (saved === null) {
          let n = 0;
          while (n < 60 * 90 && !script.from(game.peek())) {
            t += STEP;
            game.tick(t, say);
            n++;
          }
          if (!script.from(game.peek())) console.warn('demo: moment never reached');
        saved = Math.max(0, n - Math.round(lead / STEP));
          game = build();
          t = 0; last = null;
        }
        for (let i = 0; i < saved; i++) {
          t += STEP;
          game.tick(t, say);
        }
      }
      let spare = 0;
      restart();
      return {
        advance(dt) {
          spare += dt;
          while (spare >= STEP) {
            spare -= STEP;
            since += STEP;
            if (since > (script.lead || 0) + script.len) restart();
            else {
              t += STEP;
              game.tick(t, (a) => { last = { ...a, at: t }; });
            }
          }
        },
        cue: () => ({ t: since, last: last && { ...last, age: t - last.at }, state: game.peek() }),
        render: () => game.render(t),
      };
    }

    function eventDemo(id, index, setup) {
      const { canvas, view } = camera();
      const scenes = Scenes.create({ view, avatar: avatar() });
      const script = SCRIPTS[id][index];
      const spec = Events.specs[id];
      let match = null;
      const draw = () => {
        scenes.draw(match, setup.touch(), null);
        const s = match.state;
        if (spec.run && (s.phase === undefined || s.phase === 'run')) meter(view, match.charge || 0);
      };
      const make = () => {
        match = Events.createMatch(id, {
          difficulty: 'easy', rng: seeded(12345), country: setup.country, playerName: '', starter: false,
        });
        return match;
      };

      if (script.wait) { // on the start line, then off
        let t = 0, run = 0;
        make();
        match.phase = 'start';
        return {
          canvas, view, focus: focusOf(id, index), span: spanOf(id),
          advance(dt) {
            t += dt;
            if (t >= SET_FOR + 1.4) { t = 0; run = 0; make(); match.phase = 'start'; return; }
            if (t < SET_FOR) return;
            match.phase = 'play';
            for (run += dt; run >= STEP; run -= STEP) tick(match, spec, () => {});
          },
          cue: () => ({ t, go: t >= SET_FOR, since: t - SET_FOR, state: match.state, last: null }),
          banner: () => (t < SET_FOR ? { word: 'SET', color: WHITE } : { word: 'GO!', color: GREEN }),
          render: draw,
        };
      }

      const run = loop(script, () => {
        make();
        return {
          // A card about reading the screen leaves the robot's hands still.
          tick: (t, say) => tick(match, spec, say, script),
          peek: () => match.state,
          render: draw,
        };
      });
      return { canvas, view, focus: focusOf(id, index), span: spanOf(id), banner: () => null, ...run };
    }

    function tick(match, spec, say, script = {}) {
      if (match.phase !== 'play') {
        Events.step(match, STEP);
        return;
      }
      const reached = script.from && script.from(match.state);
      const play = spec.bot(match.state, STEP);
      for (const a of play.actions) {
        if (script.stop && reached) break;
        if (script.keep && a.type === 'release') continue; // holds the stroke
        say(a);
        Events.act(match, a);
        if (match.phase !== 'play') break;
      }
      const input = { tiltX: null, tiltY: null, charge: 0, spin: 0, held: 0, ...play.input };
      match.charge = input.charge;
      if (match.phase === 'play') Events.step(match, STEP, input);
      // What the screen of the game would hear and feel.
      match.state.noise = null;
      match.state.buzz = 0;
    }

    function ownDemo(id, index, setup) {
      const { canvas, view } = camera();
      const script = OWN[id][index];
      const detector = { charge: 0.85, strokes: 0, reset() { this.strokes = 0; }, update() {} };
      const mobile = { isTouch: setup.touch, buzz() {} };
      // The screen of the event, cut off from everything outside the card.
      const ui = screens[id].create({
        view, detector, mobile, motion: null,
        shell: {
          demo: true,
          power: (value = detector.charge) => meter(view, value),
          panel() {}, button() {}, quitBox: () => ({ x: -100, y: -100, w: 1, h: 1 }), over: () => false,
          resultsBoxes: () => ({}), startBanner() {}, call() {}, effect() {}, save() {}, exit() {},
          restart() {}, relock() {}, unlock() {}, locked: () => true, paused: () => false, arrowStroke() {},
        },
      });
      const run = loop(script, () => {
        // Demos make the same moves each time.
        const random = Math.random;
        Math.random = seeded(777);
        ui.start({ name: '', country: setup.country, difficulty: 'easy', edge: { rivals: 1, ease: 1 } });
        Math.random = random;
        const play = script.play();
        return {
          tick(t, say) {
            play(ui.peek(), ui, t, say);
            ui.update(STEP, t * 1000);
          },
          peek: () => ui.peek(),
          render: (t) => (ui.draw || ui.render)(t * 1000),
        };
      });
      return { canvas, view, focus: focusOf(id, index), span: spanOf(id), banner: () => null, ...run };
    }

    // setup: { touch(), country }.
    return (id, index, setup) => (OWN[id] ? ownDemo : eventDemo)(id, index, setup);
  }

  const api = { create, SCRIPTS, OWN, FOCUS, SPAN };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Demos = api;
})(this);
