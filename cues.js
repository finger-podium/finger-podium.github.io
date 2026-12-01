// The noises of the events, found by watching how their state changes from one frame to
// the next, so that the rules know nothing about sound. The few noises the rules ask for
// themselves (state.noise) are not repeated here. No DOM or audio access.
(function (root) {
  'use strict';

  // Seconds before a noise may be heard again; the rest may follow after REPEAT.
  const REPEAT = 0.07;
  const GAPS = { step: 0.11, whoosh: 0.16, wave: 4.5, tick: 0.05, flap: 0.5 };
  const WAVES_EVERY = 4.6; // s between the waves of the events on the sea

  // A footfall each time the stride of a runner turns over.
  const stride = (s, running = true) => (running && s.speed > 0.8 ? Math.floor(s.cycle) : null);
  const count = (list, value) => list.filter((item) => item.passed === value).length;

  // For each event: `see` keeps what matters of a state; `hear` compares two of those and
  // calls play(name) for what happened in between.
  const run = {
    see: (s) => ({ step: stride(s, s.phase === undefined || s.phase === 'run') }),
    hear(was, now, play) { if (now.step !== null && was.step !== null && now.step !== was.step) play('step'); },
  };
  // The jumps and the javelin: the run-up, then what `see` and `hear` add.
  const field = (see, hear) => ({
    see: (s) => ({ ...run.see(s), phase: s.phase, ...see(s) }),
    hear(was, now, play) {
      run.hear(was, now, play);
      hear(was, now, play, (phase) => now.phase === phase && was.phase !== phase);
    },
  });
  // Something that crossed a moment of its phase between the two frames.
  const passed = (was, now, at) => was.phase === now.phase && was.time < at && now.time >= at;

  const EVENTS = {
    sprint100: {
      see: (s) => ({ ...run.see(s), trip: s.trip }),
      hear(was, now, play) { run.hear(was, now, play); if (now.trip > was.trip) play('wrong'); },
    },
    hurdles400: { // watches the race
      see: ({ player: p }) => ({ step: stride(p, p.jumpT < 0), jumping: p.jumpT >= 0, knocked: p.knocked.size, done: p.finishTime !== null }),
      hear(was, now, play) {
        run.hear(was, now, play);
        if (now.jumping && !was.jumping) play('jump');
        if (now.knocked > was.knocked) play('clank');
        if (now.done && !was.done) play('chime');
      },
    },
    swimming: {
      see: (s) => ({ arms: s.arms, flash: s.flash && s.flash.text }),
      hear(was, now, play) {
        if (now.arms > was.arms) play('stroke');
        if (now.flash === 'USE THE OTHER ARM' && was.flash !== now.flash) play('wrong');
      },
    },
    rowing: {
      see: (s) => ({ oars: s.oars.left + s.oars.right, pause: s.pause }),
      hear(was, now, play) {
        if (now.oars > was.oars) play('oar');
        if (now.pause > was.pause && now.pause > 0.28) play('wrong');
      },
    },
    cycling: {
      see: (s) => ({ turns: s.turns }),
      hear(was, now, play) { if (now.turns > was.turns) play('pedal'); },
    },
    climbing: {
      see: (s) => ({ next: s.next, slip: s.slip }),
      hear(was, now, play) {
        if (now.slip > was.slip) play('slip');
        else if (now.next > was.next) play('grab');
      },
    },
    canoe: {
      see: (s) => ({ since: s.since, clean: count(s.gates, true), missed: count(s.gates, false), bumps: s.boats.filter((b) => b.touching).length }),
      hear(was, now, play) {
        if (now.since < was.since) play('oar');
        if (now.clean > was.clean) play('chime');
        if (now.missed > was.missed) play('wrong');
        if (now.bumps > was.bumps) play('bump');
      },
    },
    sailing: {
      sea: true,
      see: (s) => ({ clean: count(s.buoys, true), missed: count(s.buoys, false) }),
      hear(was, now, play) {
        if (now.clean > was.clean) play('chime');
        if (now.missed > was.missed) play('wrong');
      },
    },
    surfing: {
      sea: true,
      see: (s) => ({ shells: s.shells, falls: s.falls }),
      hear(was, now, play) {
        if (now.shells > was.shells) play('chime');
        if (now.falls > was.falls) play('splash');
      },
    },
    beam: {
      see: (s) => ({ asked: s.asked, hit: s.hit, falls: s.falls, doing: !!s.doing }),
      hear(was, now, play) {
        if (now.asked > was.asked) play('tick');
        if (now.hit > was.hit) play('jump');
        if (now.falls > was.falls) { play('thud'); play('wrong'); } else if (was.doing && !now.doing) play('thud');
      },
    },
    trap: {
      see: (s) => ({ thrown: s.thrown, broken: !!(s.clay && s.clay.broken) }),
      hear(was, now, play) {
        if (now.thrown > was.thrown) play('throw');
        if (now.broken && !was.broken) play('crack');
      },
    },
    tableTennis: {
      see: ({ ball: b, mine, theirs }) => ({ dir: b ? b.dir : null, depth: b ? b.depth : null, mine, theirs }),
      hear(was, now, play) {
        if (now.dir && now.dir !== was.dir) play('pock'); // a racket meets it
        // The bounce on the far half of its way.
        if (now.dir === was.dir && ((now.dir < 0 && was.depth > 0.28 && now.depth <= 0.28) ||
          (now.dir > 0 && was.depth < 0.72 && now.depth >= 0.72))) play('tock');
        if (now.mine > was.mine) play('chime');
        if (now.theirs > was.theirs) play('wrong');
      },
    },
    penalty: {
      enter: 'whistle',
      see: (s) => ({ shot: !!s.shot, judged: !!(s.shot && s.shot.judged), result: s.shot && s.shot.result, turn: s.turn }),
      hear(was, now, play) {
        if (now.shot && !was.shot) play('kick');
        if (now.judged && !was.judged) play(now.result === 'goal' ? 'net' : now.result === 'saved' ? 'block' : 'wrong');
        if (now.turn !== was.turn) play('whistle');
      },
    },
    fencing: {
      see: (s) => ({ move: s.move, slash: !!s.slash, result: s.result }),
      hear(was, now, play) {
        if (now.slash && !was.slash) play('whoosh');
        if (now.move === was.move) return;
        if (now.move === 'attack' || now.move === 'thrust') play('whoosh');
        if (now.move === 'open') play('clash');
        if (now.move === 'dodged') play(now.result === 'parry' ? 'clash' : 'whoosh');
        if (now.move === 'scored' || now.move === 'struck') play('touch');
      },
    },
    javelin: field((s) => ({ time: s.time }), (was, now, play, entered) => {
      if (entered('angle')) play('tick');
      if (entered('flight')) play('throw');
      if (passed(was, now, 1.85)) if (now.phase === 'flight') play('stick');
    }),
    highJump: field((s) => ({ time: s.time, down: !!s.down }), (was, now, play, entered) => {
      if (entered('angle')) play('tick');
      if (entered('air')) play('jump');
      if (entered('crash') || (now.down && !was.down)) play('clank');
      if (now.phase === 'air' && passed(was, now, 1.2)) play('thud');
    }),
    poleVault: field((s) => ({ time: s.time, down: !!(s.judged && s.clear < s.bar) }), (was, now, play, entered) => {
      if (entered('draw')) play('stretch');
      if (entered('air')) play('jump');
      if (now.down && !was.down) play('clank');
      if (now.phase === 'air' && passed(was, now, 1.4)) play('thud');
    }),
    diving: {
      see: (s) => ({ phase: s.phase, turns: s.turns }),
      hear(was, now, play) {
        if (now.turns > was.turns) play('whoosh');
        if (now.phase === was.phase) return;
        if (now.phase === 'air') play('jump');
        if (now.phase === 'open') play('tick');
        if (now.phase === 'water') play('splash');
      },
    },
    golf: {
      see: (s) => ({ phase: s.phase, strokes: s.strokes, lie: s.lie }),
      hear(was, now, play) {
        if (now.phase === was.phase) return;
        if (now.phase === 'flight') play('club');
        if (now.phase === 'roll') play('putt');
        if (now.phase === 'holed') play('cup');
        if (now.phase !== 'rest') return;
        // A stroke added on the way down is the penalty of the water.
        if (now.strokes > was.strokes) play('splash');
        else if (was.phase === 'flight') play(now.lie === 'sand' ? 'sand' : 'thud');
      },
    },
    basketball: { // the ball on the floor, the iron and the net come from the rules
      see: (s) => ({ jumping: !!s.jump, shot: s.shot }),
      hear(was, now, play) {
        if (now.jumping && !was.jumping) play('jump');
        if (now.shot > was.shot) play('whoosh');
      },
    },
    skate: { // wheels and board come from the rules
      see: ({ combo: c, phase }) => ({ combo: !!c, done: c ? c.done : 0, result: c && c.result, phase }),
      hear(was, now, play) {
        if ((now.combo && !was.combo) || now.done > was.done) play('tick');
        if (now.result === 'done' && was.result !== 'done') play('chime');
        if (now.result === 'lost' && was.result !== 'lost') play('wrong');
        if (now.phase === 'fall' && was.phase !== 'fall') play('thud');
      },
    },

    // The events with a screen of their own watch their whole contest.
    longJump: {
      see: (c) => ({ ...run.see({ ...c.jumper, phase: c.phase }), phase: c.phase, stretch: !!c.stretch }),
      hear(was, now, play) {
        run.hear(was, now, play);
        if (now.stretch && !was.stretch) play('tick');
        if (now.phase === was.phase) return;
        if (now.phase === 'angle') play('jump');
        if (now.phase === 'landed' && was.phase === 'flight') play('sand');
      },
    },
    shotPut: {
      see: (c) => ({ phase: c.phase, time: c.time, hit: c.shot && c.shot.hit ? c.shot.hit.k : null }),
      hear(was, now, play, lib) {
        if (now.phase === 'flight' && was.phase !== 'flight') play('throw');
        if (now.hit !== null && passed(was, now, now.hit * lib.FLIGHT_TIME)) play('flap');
        if (now.phase === 'landed' && was.phase === 'flight') play('thud');
      },
    },
    archery: {
      see: (c) => ({ phase: c.phase, drawn: c.draw > 0, points: c.result && c.result.points }),
      hear(was, now, play) {
        if (now.drawn && !was.drawn && now.phase === 'aim') play('stretch');
        if (now.phase === was.phase) return;
        if (now.phase === 'flight') play('bow');
        if (now.phase === 'landed') {
          play(now.points ? 'thock' : 'wrong');
          if (now.points >= 9) play('chime');
        }
      },
    },
    boxing: { // what happened is listed in bout.events until the screen takes it
      see: (b) => ({ phase: b.phase, events: b.events.map((e) => e.type), swinging: b.opponent.state === 'strike' }),
      hear(was, now, play) {
        const noises = { hit: 'punch', block: 'block', miss: 'whoosh', hurt: 'bump', dodged: 'whoosh' };
        for (const type of now.events) play(noises[type]);
        if (now.swinging && !was.swinging) play('whoosh');
        if (now.phase !== was.phase) play('bell');
      },
    },
    weightlifting: { // like boxing, with contest.events
      see: (c) => ({ events: c.events.map((e) => e.type) }),
      hear(was, now, play) {
        const noises = { tap: 'tick', ok: 'tick', catch: 'clank', jerk: 'throw', good: 'chime', fail: 'drop' };
        for (const type of now.events) play(noises[type]);
      },
    },
  };

  // The ears of one event: watch(state, dt) returns the noises of the last frame. A new
  // state (the next attempt) starts afresh; screens that keep one contest for all the
  // attempts pass as `turn` something that each attempt replaces.
  function create(id, lib = root.ShotPut) {
    const event = EVENTS[id];
    let last = null, was = null, clock = 0, sea = 0;
    const heard = {}; // when each noise was last played
    return function watch(next, dt, turn = next) {
      const names = [];
      const play = (name) => {
        if (!name || clock - (heard[name] ?? -Infinity) < (GAPS[name] || REPEAT)) return;
        heard[name] = clock;
        names.push(name);
      };
      clock += dt;
      const now = event.see(next);
      if (turn !== last) {
        last = turn;
        if (event.enter) play(event.enter);
      } else event.hear(was, now, play, lib);
      was = now;
      if (event.sea && (sea -= dt) <= 0 && !next.done) {
        sea = WAVES_EVERY;
        play('wave');
      }
      return names;
    };
  }

  const api = { create, IDS: Object.keys(EVENTS) };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Cues = api;
})(this);
