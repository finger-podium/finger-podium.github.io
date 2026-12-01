// Screen of the newer events: gathers touch, tilt, mouse and keyboard, feeds the
// rules and shows the HUD and the table. Drawings live in scenes.js.
(function (root) {
  'use strict';

  const DONE_DELAY = 1.4;  // seconds the mark stays on screen before the table
  const GUARD = 0.6;       // seconds before the table buttons react
  const KEY_TILT = 22;     // degrees an arrow key leans
  const DRAG_TILT = 36;    // logical px of drag that lean the same, without a sensor
  const HOWTO_TIME = 4;    // seconds the controls stay up in events without a start

  // For each event: what to write on the setup screen, how to play with the phone
  // and with a computer, and the keys. `run`: arrows (or `runKeys`) fill the power
  // bar. Keys map to a rule action on press, `up` on release; a function gets the state.
  const arrows = ['ArrowLeft', 'ArrowRight'];
  const tap = (side) => ({ type: 'press', side });
  const stroke = (side) => ({ type: 'stroke', side });
  const move = (dir) => ({ type: 'move', dir });

  const GUIDES = {
    sprint100: {
      touch: ['TAP THE SIDE THAT LIGHTS UP', 'THE FASTER THE BETTER'],
      keys: ['A OR L: THE SIDE THAT LIGHTS UP', 'THE FASTER THE BETTER'],
      press: { KeyA: tap('left'), KeyL: tap('right'), ArrowLeft: tap('left'), ArrowRight: tap('right') },
    },
    swimming: {
      touch: ['TAP LEFT AND RIGHT IN TURN', 'TAP WHEN THE RING IS FULL'],
      keys: ['A AND L IN TURN', 'PRESS WHEN THE RING IS FULL'],
      press: { KeyA: tap('left'), KeyL: tap('right') },
    },
    rowing: {
      touch: ['TAP THE BUTTON THAT LIGHTS UP', 'LEFT - BOTH - RIGHT', 'THE FASTER THE BETTER'],
      keys: ['A: LEFT  L: RIGHT  SPACE: BOTH', 'PRESS THE OAR THAT LIGHTS UP', 'THE FASTER THE BETTER'],
      press: { Space: { type: 'both' }, KeyA: { ...stroke('left'), key: true }, KeyL: { ...stroke('right'), key: true } },
    },
    cycling: {
      touch: ['TAP LEFT AND RIGHT: PEDAL', 'KEEP THE CADENCE IN THE GREEN'],
      keys: ['A AND L IN TURN: PEDAL', 'KEEP THE CADENCE IN THE GREEN'],
      press: { KeyA: tap('left'), KeyL: tap('right'), ArrowLeft: tap('left'), ArrowRight: tap('right') },
    },
    climbing: {
      touch: ['TOUCH THE HOLD THAT LIGHTS UP', 'TWO RED ONES: BOTH AT ONCE'],
      keys: ['A: LEFT  L: RIGHT', 'SPACE: BOTH'],
      press: { KeyA: tap('left'), KeyL: tap('right'), ArrowLeft: tap('left'), ArrowRight: tap('right'), Space: { type: 'both' } },
    },
    canoe: {
      touch: ['TILT: STEER', 'TAP LEFT AND RIGHT IN TURN: PADDLE', 'PASS THROUGH THE GATES'],
      keys: ['ARROWS: STEER', 'A AND L IN TURN: PADDLE', 'PASS THROUGH THE GATES'],
      tilt: true, press: { KeyA: { ...stroke('left'), key: true }, KeyL: { ...stroke('right'), key: true } },
    },
    sailing: {
      touch: ['TILT: STEER', 'RED BUOY: PASS ON ITS RIGHT', 'YELLOW: PASS ON ITS LEFT'],
      keys: ['ARROWS: STEER', 'RED BUOY: PASS ON ITS RIGHT', 'YELLOW: PASS ON ITS LEFT'],
      tilt: true, press: {},
    },
    javelin: {
      touch: ['SWIPE DOWN: RUN', 'PAST THE YELLOW LINE SWIPE DOWN', 'THEN TAP WHEN THE ANGLE IS GREEN'],
      keys: ['ARROWS ALTERNATE: RUN', 'PAST THE YELLOW LINE: SPACE', 'SPACE AGAIN IN THE GREEN'],
      runKeys: arrows, press: { Space: (s) => (s.phase === 'run' ? { type: 'swipe', dir: 'down' } : { type: 'tap' }) },
    },
    highJump: {
      touch: ['SWIPE DOWN: RUN', 'NEAR THE BAR SWIPE UP: TAKE OFF', 'TAP WHEN THE ANGLE IS GREEN'],
      keys: ['ARROWS ALTERNATE: RUN', 'NEAR THE BAR SPACE: TAKE OFF', 'SPACE AGAIN IN THE GREEN'],
      runKeys: arrows, press: { Space: (s) => ({ type: s.phase === 'run' ? 'flick' : 'press' }) },
    },
    poleVault: {
      touch: ['SWIPE DOWN: RUN', 'THE POLE PLANTS BY ITSELF', 'TRACE THE ARC FROM START'],
      keys: ['ARROWS ALTERNATE: RUN', 'THE POLE PLANTS BY ITSELF', 'THEN DRAG THE MOUSE ON THE ARC'],
      runKeys: arrows, press: {},
    },
    diving: {
      touch: ['HE JUMPS ON THE GO AND SPINS', 'TAP WHEN HIS HEAD IS IN THE GREEN', 'MORE SPINS: MORE POINTS'],
      keys: ['HE JUMPS ON THE GO AND SPINS', 'SPACE: HEAD IN THE GREEN', 'MORE SPINS: MORE POINTS'],
      press: { Space: { type: 'press' } },
    },
    surfing: {
      touch: ['TILT: MOVE ALONG THE WALL', 'SHELLS KEEP THE TUBE OPEN', 'DODGE THE ROCKS'],
      keys: ['ARROWS: MOVE ALONG THE WALL', 'SHELLS KEEP THE TUBE OPEN', 'DODGE THE ROCKS'],
      tilt: true, press: {},
    },
    beam: {
      touch: ['SWIPE WHERE THE ARROW POINTS', 'THE FASTER THE BETTER'],
      keys: ['ARROW KEYS: AS SHOWN', 'THE FASTER THE BETTER'],
      press: { ArrowUp: move('up'), ArrowDown: move('down'), ArrowLeft: move('left'), ArrowRight: move('right') },
    },
    trap: {
      touch: ['MOVE THE PHONE: AIM', 'TAP: SHOOT'],
      keys: ['MOUSE OR ARROWS: AIM', 'CLICK OR SPACE: SHOOT'], tilt: true,
      press: { Space: { type: 'shoot' } },
    },
    tableTennis: {
      touch: ['SWIPE UP: HIT - SWIPE DOWN: CUT', 'FASTER SWIPE: FASTER BALL', 'THE SWIPE ANGLE PLACES IT'],
      keys: ['SPACE: FAST  UP: SOFT  DOWN: CUT', 'HOLD LEFT OR RIGHT TO PLACE IT'],
      press: {
        Space: (s, t) => ({ type: 'hit', aim: t.x * 0.9, power: 0.85 }),
        ArrowUp: (s, t) => ({ type: 'hit', aim: t.x * 0.9, power: 0.45 }),
        ArrowDown: (s, t) => ({ type: 'hit', aim: t.x * 0.9, power: 0.45, cut: true }),
      },
    },
    penalty: {
      touch: ['SHOOT: TAP A SPOT - THEN THE GREEN', 'SAVE: TAP WHERE TO DIVE'],
      keys: ['ARROWS: CHOOSE A SPOT', 'SPACE: CONFIRM AND KICK'],
      press: {
        Space: { type: 'confirm' }, ArrowLeft: { type: 'move', dir: -1 }, ArrowDown: { type: 'move', dir: -1 },
        ArrowRight: { type: 'move', dir: 1 }, ArrowUp: { type: 'move', dir: 1 },
      },
    },
    fencing: {
      touch: ['HIS SWORD STOPS: SWIPE ACROSS IT', 'THEN TAP WHERE TO HIT HIM', 'NOT WHERE HIS SWORD IS'],
      keys: ['HIS SWORD STOPS: DRAG ACROSS IT', 'THEN CLICK WHERE TO HIT HIM', 'NOT WHERE HIS SWORD IS'],
      press: {},
    },
    golf: {
      // Its instructions are drawn on the course, where they change with the stroke.
      touch: [], keys: [], own: true, press: {},
    },
    basketball: {
      touch: [], keys: [], own: true,
      press: { Space: { type: 'press' }, ArrowLeft: { type: 'turn', dir: -1 }, ArrowRight: { type: 'turn', dir: 1 } },
      up: { Space: { type: 'release' } },
    },
    skate: {
      touch: [], keys: [], own: true,
      press: {
        ArrowUp: { type: 'swipe', dir: 'up' }, ArrowDown: { type: 'swipe', dir: 'down' },
        ArrowLeft: { type: 'swipe', dir: 'left' }, ArrowRight: { type: 'swipe', dir: 'right' },
      },
    },
  };

  const UNITS = { time: 'S', distance: 'M', height: 'M', score: 'PTS', duel: '', strokes: '' };
  const OVER_PAR = (d) => (d < 0 ? `${-d} UNDER PAR` : d > 0 ? `${d} OVER PAR` : 'EVEN PAR');

  // shell: shared pieces of the game (HUD helpers and navigation).
  function create(id, { view, detector, mobile, shell, avatar, motion }) {
    const { text } = view;
    const spec = Events.specs[id], guide = GUIDES[id];
    const field = FieldUi.create({ view, mobile, shell });
    const scenes = Scenes.create({ view, avatar });
    const touch = Touch.create((a) => act(a), () => view.W);
    const keys = new Map();    // code -> time it went down
    let match = null, record = null, pointer = null, usedKeys = false, trail = null;

    try { record = Number(localStorage.getItem(`event.${id}.best`)) || null; } catch (_) {}

    const listen = Cues.create(id);

    function newAttempt() {
      detector.reset();
      touch.reset();
      keys.clear();
      motion.calibrate();
      pointer = null;
    }

    function start(profile) {
      match = Events.createMatch(id, {
        difficulty: profile.difficulty, country: profile.country, playerName: profile.name.trim(),
        edge: profile.edge,
      });
      motion.ask();
      newAttempt();
    }

    const resultsShown = () => match.phase === 'done' && match.time > DONE_DELAY;
    const resultsReady = () => resultsShown() && match.time > DONE_DELAY + GUARD;
    function outcome() {
      if (!resultsShown() || !Events.isOver(match)) return null;
      return Events.won(match) ? 'win' : 'loss';
    }

    // For the history: place from 0, mark and falls once the final table is up.
    function summary() {
      if (outcome() === null) return null;
      const s = match.state, duel = spec.kind === 'duel';
      return {
        place: duel ? (Events.won(match) ? 0 : 1) : Events.standings(match).indexOf(match.player),
        mark: duel ? { mine: s.mark, theirs: s.theirs } : Events.result(match, match.player),
        falls: s.falls || 0,
      };
    }

    function medal() {
      if (outcome() === null) return null;
      const s = match.state;
      if (spec.kind === 'duel') return s.mark === null ? null : Career.forDuel(s.mark, s.theirs);
      if (Events.result(match, match.player) === null) return null;
      return Career.forPlace(Events.standings(match).indexOf(match.player));
    }

    // ---------- Input ----------

    // Moving before the "go".
    function jumpTheGun() {
      if (Events.jumpTheGun(match)) {
        shell.call('foul');
        shell.falseStart();
      }
    }

    // Position on the field of the aiming events, 0..1.
    function onField(x, y) {
      const f = scenes.range();
      return { x: (x - f.x) / f.w, y: (y - f.y) / f.h };
    }

    function act(a) {
      if (!match || resultsShown()) return;
      if (match.phase === 'start') {
        // Running events count strides; the others any touch.
        // Where only the sensor plays, touching early gains nothing.
        if (!spec.run && !spec.free && (a.type === 'press' || a.type === 'stroke' || a.type === 'both')) jumpTheGun();
        else if (spec.run && a.type === 'flick') jumpTheGun();
        return;
      }
      if (match.phase !== 'play') return;
      if (spec.id === 'fencing' && a.type === 'swipe') {
        a = { type: 'slash', a: onBox(a.x - a.dx, a.y - a.dy), b: onBox(a.x, a.y) };
      }
      // Rowing has three buttons across the screen.
      if (spec.id === 'rowing' && a.type === 'press' && a.x !== undefined) a.oar = ['left', 'both', 'right'][Events.clamp(Math.floor((a.x / view.W) * 3), 0, 2)];
      if (spec.id === 'climbing' && a.type === 'press' && a.x !== undefined) a.hit = scenes.holdAt(a.x, a.y, match.state);
      if (spec.id === 'penalty' && a.type === 'press') a.spot = scenes.spotAt(a.x, a.y);
      if (spec.aims && a.type === 'tap' && !motion.tilt()) match.state.aim = onField(a.x, a.y);
      if (spec.id === 'fencing' && a.type === 'press' && a.x !== undefined) a = { type: 'strike', spot: scenes.spotOf(a.x, a.y) };
      Events.act(match, a);
    }

    // A point of the screen in the square where the lines are traced or crossed.
    function onBox(x, y) {
      const f = scenes.drawBox();
      return [(x - f.x) / f.size, (y - f.y) / f.size];
    }

    // Pole vault: the path a finger (or the held mouse) draws.
    function trace(p, end) {
      const s = match && match.state;
      if (!s || spec.id !== 'poleVault' || s.phase !== 'draw' || match.phase !== 'play') return;
      if (!trail || trail.id !== p.id) return;
      s.trail.push(onBox(p.x, p.y));
      if (end) {
        const points = s.trail;
        trail = null;
        // A touch that barely moves is not a try.
        const length = points.reduce((sum, q, i) => (i ? sum + Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) : 0), 0);
        if (length > 0.35) Events.act(match, { type: 'trace', points });
        else s.trail = null;
      }
    }

    function down(p) {
      if (resultsShown() || (!p.mouse && shell.over(shell.quitBox(), p.x, p.y))) return;
      motion.ask();
      pointer = { x: p.x, y: p.y };
      // Only a finger that lands on the start of the arc draws it: a running swipe
      // still going when the arc shows up is not a try.
      if (match && spec.id === 'poleVault' && match.state.phase === 'draw') {
        const at = onBox(p.x, p.y), from = match.state.guide[0];
        if (Math.hypot(at[0] - from[0], at[1] - from[1]) < 0.2) {
          trail = { id: p.id };
          match.state.trail = [at];
        }
      }
      touch.down(p);
    }
    function pointerMove(p) {
      if (!resultsShown()) {
        pointer = { x: p.x, y: p.y };
        trace(p);
        touch.move(p);
      }
    }
    function up(p) {
      if (!resultsShown()) {
        trace(p, true);
        touch.up(p);
      } else touch.reset();
    }

    // Upward flicks of the trackpad; fingers on the screen have their own.
    function flick(source) {
      if (touch.fingers().length || String(source).startsWith('touch')) return;
      act({ type: 'flick' });
    }

    function advance() {
      if (Events.isOver(match)) shell.restart();
      else {
        Events.next(match);
        newAttempt();
      }
    }

    // How the arrows (or the keys of the event) lean the virtual phone, -1..1.
    function keyTilt() {
      const [left, right] = Array.isArray(guide.tilt) ? guide.tilt : arrows;
      const axis = (a, b) => (keys.has(b) ? 1 : 0) - (keys.has(a) ? 1 : 0);
      return { x: axis(left, right), y: axis('ArrowUp', 'ArrowDown') };
    }

    function key(e) {
      if (resultsShown()) {
        if (e.code === 'Enter' && resultsReady()) advance();
        else if (e.code === 'KeyM' || e.code === 'Escape') shell.exit();
        return;
      }
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      usedKeys = true;
      keys.set(e.code, performance.now());
      if (guide.runKeys && guide.runKeys.includes(e.code) &&
          (match.phase === 'start' || match.state.phase === undefined || match.state.phase === 'run')) {
        shell.arrowStroke(e.code === guide.runKeys[0] ? 'ArrowLeft' : 'ArrowRight');
      }
      if (match.phase === 'start' && !spec.run) {
        if (!spec.free) jumpTheGun();
        return;
      }
      if (e.repeat && guide.tilt) return; // a held key does not act again
      if (e.repeat && guide.up && guide.up[e.code]) return; // still held, not pressed again
      let action = guide.press && guide.press[e.code];
      if (typeof action === 'function') action = action(match.state, keyTilt());
      if (!action) return;
      act({ ...action });
    }

    function keyUp(e) {
      keys.delete(e.code);
      const action = guide.up && guide.up[e.code];
      if (action) act({ ...action });
    }

    function click(x, y, pointerType) {
      if (resultsShown()) {
        if (!resultsReady()) return;
        const boxes = shell.resultsBoxes();
        if (shell.over(boxes.retry, x, y)) advance();
        else if (shell.over(boxes.menu, x, y)) shell.exit();
      } else if (pointerType !== 'mouse' && shell.over(shell.quitBox(), x, y)) shell.exit();
    }

    // The mouse aims without pressing.
    function hover(x, y) {
      pointer = { x, y, hover: true };
    }

    // ---------- Simulation ----------

    // What the player is doing this frame.
    function gather(dt, now) {
      const spin = touch.spin();
      let tilt = motion.tilt();
      if (guide.tilt && usedKeys) {
        const k = keyTilt();
        if (k.x || k.y || !tilt) tilt = { x: k.x * KEY_TILT, y: k.y * KEY_TILT };
      }
      // Without a sensor, dragging a finger leans the phone.
      if (!tilt && guide.tilt && !spec.aims) {
        const finger = touch.fingers().find((f) => !f.flicked);
        if (finger) {
          tilt = {
            x: Events.clamp((finger.x - finger.x0) / DRAG_TILT, -1, 1) * KEY_TILT,
            y: Events.clamp((finger.y - finger.y0) / DRAG_TILT, -1, 1) * KEY_TILT,
          };
        }
      }
      let aim = null;
      if (spec.aims) {
        if (usedKeys && (keys.has('ArrowLeft') || keys.has('ArrowRight') || keys.has('ArrowUp') || keys.has('ArrowDown'))) {
          const k = keyTilt(), at = match.state.aim;
          aim = { x: at.x + k.x * dt * 0.9, y: at.y + k.y * dt * 0.9 };
          pointer = null;
        } else if (pointer) aim = onField(pointer.x, pointer.y);
        tilt = motion.tilt(); // keys and mouse aim by position instead
      }
      let drag = null;
      // The finger (or the held mouse) pulling the golf ball back or pointing at the basket.
      if (spec.id === 'golf' || spec.id === 'basketball') {
        const finger = touch.fingers()[0];
        if (finger) drag = { dx: finger.x - finger.x0, dy: finger.y - finger.y0 };
      }
      return {
        drag,
        charge: detector.charge,
        tiltX: tilt ? tilt.x : null,
        tiltY: tilt ? tilt.y : null,
        spin, held: touch.held(now), aim,
      };
    }

    function update(dt, now) {
      if (match.phase === 'start' && spec.run && detector.strokes > 0) {
        jumpTheGun();
        detector.reset(); // forgiven or not, it gives no head start
      }
      const running = match.state.phase === undefined || match.state.phase === 'run';
      detector.update(now, !spec.run || !running);
      const before = match.phase;
      Events.step(match, dt, gather(dt, now));
      if (match.call) shell.call(match.call);
      if (match.call === 'go') {
        newAttempt(); // no head start
        if (id === 'sprint100') mobile.buzz(35); // the first side is up
      }
      if (match.state.buzz) {
        mobile.buzz(match.state.buzz);
        match.state.buzz = 0;
      }
      for (const name of listen(match.state, dt)) shell.effect(name);
      if (match.state.noise) { // the rules' own: one sound, or several at once
        for (const name of [].concat(match.state.noise)) shell.effect(name);
        match.state.noise = null;
      }
      if (before !== 'done' && match.phase === 'done') {
        const mark = spec.kind === 'duel' ? null : Events.result(match, match.player);
        const better = Events.lowerWins(spec) ? mark < record : mark > record;
        if (mark !== null && (!record || better)) {
          record = mark;
          shell.save(`event.${id}.best`, record);
        }
      }
    }

    // Forget held inputs (pause).
    function pause() {
      keys.clear();
      touch.reset();
    }

    // ---------- HUD ----------

    const fmt = (v) => Events.format(spec, v);

    function hud() {
      const s = match.state;
      const many = match.attempts > 1;
      const first = spec.kind === 'time' ? `TIME ${(s.done && s.mark !== null ? s.mark : s.time).toFixed(2)}`
        : spec.kind === 'height' ? `TRY ${match.misses + 1}/3`
          : many ? `TRY ${match.attempt + 1}/${match.attempts}` : spec.kind !== 'duel' ? 'ONE GO' : spec.KICKS ? `${spec.KICKS} KICKS EACH` : `FIRST TO ${spec.TOUCHES || spec.POINTS}`;
      const ball = spec.id === 'basketball' && `BALL ${Math.min(spec.SHOTS, s.shot + 1)}/${spec.SHOTS}`;
      const clock = spec.id === 'skate' && `TIME ${Math.ceil(s.clock)}S`;
      // A best from before an event changed its scoring is no longer there to beat.
      if (spec.MAX && record > spec.MAX) record = null;
      field.topLeft(spec.id === 'golf' ? 'HOLE 1' : ball || clock || first, spec.kind === 'duel' ? '' : `BEST ${fmt(record)}`);
      if (ball) field.topRight(`${s.points} PTS`, '');
      if (spec.id === 'golf') {
        const next = s.phase === 'swing' || s.phase === 'putt';
        field.topRight(`STROKE ${s.strokes + (next ? 1 : 0)}`, '');
      }
      if (spec.kind === 'time') {
        const rivals = match.athletes.slice(1);
        const placed = rivals.filter((a) => a.plan[0] < (s.done ? s.mark : Infinity) &&
          (s.done || RaceRules.along(spec.distance, a.plan[0], s.time) > s.s)).length;
        field.topRight(`${Math.min(spec.distance, s.s).toFixed(0)}/${spec.distance}M`, `${FieldUi.ordinal(placed + 1)}/${match.athletes.length}`);
      } else if (spec.run && s.phase !== 'flight') {
        field.topRight(`${(s.speed * 3.6).toFixed(0)} KM/H`, '');
      }
      if (spec.run && (s.phase === undefined || s.phase === 'run')) shell.power();
    }

    // Clear of the athlete: in the sky on upright phones, in a corner otherwise.
    function howTo(early) {
      const lines = mobile.isTouch() ? guide.touch : guide.keys;
      const { horizon, portrait } = view.layout;
      if (!portrait) {
        // Duels show the score, and its dots, in the middle of the top.
        // Penalties keep the goal and its spots in view: theirs go to the top corner.
        const y = spec.id === 'penalty' ? 6 : early ? 62 : spec.kind === 'duel' ? 52 : 30;
        field.lines(lines, y, (w) => view.W - 5 - w / 2);
        return;
      }
      // Penalties keep the goal and the kicker in view: theirs sit between the two.
      const y = spec.id === 'penalty' ? scenes.goal().mouth + 16
        : early ? horizon + 4 : spec.aims ? horizon + 30 : horizon - 66;
      field.lines(lines, y);
    }

    // The controls leave as soon as the player gets going.
    const busy = () => (spec.run && detector.charge > 0.2) ||
      // Fencing clears the view as soon as the rival moves.
      (spec.id === 'fencing' && (match.state.move !== 'guard' || match.state.mine + match.state.theirs > 0)) ||
      (match.state.phase !== undefined && !['run', 'ready', 'spin', 'play'].includes(match.state.phase));

    function mark() {
      const s = match.state, { W } = view;
      const { horizon, portrait } = view.layout;
      const y = portrait ? horizon - 30 : 36;
      let word;
      if (spec.kind === 'duel') word = s.mine > s.theirs ? 'YOU WIN!' : 'YOU LOSE';
      else if (spec.kind === 'height') word = match.cleared ? 'CLEARED!' : `${s.note || 'NO'}!`;
      else if (spec.id === 'golf') word = s.note;
      else if (s.mark === null) word = `${s.note || 'NO MARK'}!`;
      else word = `${fmt(s.mark)} ${UNITS[spec.kind]}`;
      word = I18n.t(word);
      const size = word.length > 12 ? 2 : 3;
      field.shade(W / 2 - word.length * 2 * size - 6, y - 5, word.length * 4 * size + 12, 5 * size + 10);
      text(word, W / 2, y, s.mark === null && spec.kind !== 'duel' ? '#e8505b' : '#f9d56e', size, 'center');
    }

    function results() {
      const over = Events.isOver(match);
      const table = Events.standings(match);
      const winner = table[0];
      const s = match.state;
      let title;
      if (over) {
        title = Events.result(match, winner) === null ? 'NO WINNER'
          : Events.won(match) ? 'YOU WIN!' : `${winner.isPlayer ? match.athletes[1].name : winner.name} WINS!`;
        if (spec.kind === 'duel' && !Events.won(match)) title = `${match.athletes[1].name} WINS!`;
      } else if (spec.kind === 'height') title = match.cleared ? `${fmt(s.bar)} CLEARED` : 'BAR DOWN';
      else title = s.mark === null ? `${s.note || 'NO MARK'}!` : `${fmt(s.mark)} ${UNITS[spec.kind]}`;

      let columns, golf = null;
      if (spec.id === 'golf') {
        // Once over, the title is what the player's score is called.
        title = s.note;
        const strokes = Math.floor(s.mark / 1000);
        golf = {
          role: 'GOLFER',
          note: s.mark === null ? `YOUR RECORD ${fmt(record)}`
            : `${strokes} ${strokes === 1 ? 'STROKE' : 'STROKES'} - ${OVER_PAR(strokes - spec.PAR)}`,
          footnote: 'TIE: BEST TEE SHOT WINS',
        };
        columns = {
          labels: ['STROKES', 'TEE'], width: 34,
          cell(a, i) {
            const v = Events.result(match, a);
            if (v === null) return ['-', false];
            const tee = v % 1000;
            return [i === 0 ? fmt(v) : tee === 0 ? 'HOLED' : tee >= 99 ? 'WATER' : `${tee.toFixed(1)} M`, a.isPlayer && i === 0];
          },
        };
      } else if (spec.kind === 'distance' || (spec.kind === 'score' && match.attempts > 1)) {
        const sum = spec.kind === 'score';
        const labels = Array.from({ length: match.attempts }, (_, i) => `${sum ? 'D' : 'T'}${i + 1}`);
        if (sum) labels.push('SUM');
        columns = {
          labels, width: 26,
          cell(a, i) {
            if (sum && i === match.attempts) return [fmt(Events.result(match, a)), true];
            const m = a.marks[i];
            const best = !sum && m !== null && m === Events.result(match, a);
            return [m === undefined ? '-' : m === null ? 'X' : fmt(m), best];
          },
        };
      } else if (spec.kind === 'height') {
        columns = {
          labels: ['HEIGHT'], width: 30,
          // The rivals' marks show up as the bar reaches them.
          cell(a) {
            if (a.isPlayer || over) return [fmt(Events.result(match, a)), a.isPlayer];
            const reached = spec.bars.slice(0, match.bar + 1).filter((b) => b <= a.plan[0]);
            return [reached.length ? fmt(reached[reached.length - 1]) : '-', false];
          },
        };
      } else {
        const label = { time: 'TIME', score: 'SCORE', duel: 'POINTS' }[spec.kind];
        columns = {
          labels: [label], width: 30,
          cell: (a) => {
            const v = Events.result(match, a);
            return [v === null ? (a.isPlayer ? 'DNF' : '-') : spec.id === 'trap' ? `${v}/15` : fmt(v), a.isPlayer];
          },
        };
      }
      const next = over ? 'RETRY' : spec.kind === 'height' ? 'NEXT JUMP' : 'NEXT TRY';
      field.results({
        title, role: 'ATHLETE', table, columns, next,
        note: spec.kind === 'duel' ? spec.name : `YOUR RECORD ${fmt(record)} ${UNITS[spec.kind]}`,
        ...golf,
      });
    }

    function render() {
      scenes.draw(match, mobile.isTouch(), touch.fingers()[0] || null);
      if (resultsShown()) {
        results();
        return;
      }
      hud();
      if (match.phase === 'start') {
        shell.startBanner(match.start, 'IS A FOUL');
        howTo(true);
      } else if (match.phase === 'done') mark();
      else {
        if (spec.start && match.time < 0.8) {
          const { horizon } = view.layout;
          text('GO!', view.W / 2, horizon - 32, '#5be37d', 5, 'center');
        }
        if (!spec.start && !guide.own && match.time < HOWTO_TIME && !busy()) howTo(false);
      }
      field.footer(false);
    }

    return {
      lock: false, start, update, draw: render, flick, down, move: pointerMove, up, key, keyUp,
      click, hover, resultsShown, outcome, medal, summary, pause,
    };
  }

  root.EventUi = { create, GUIDES };
})(this);
