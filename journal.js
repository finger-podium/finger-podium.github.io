// The history of a player: every competition and training session, kept in the browser
// until there is a server to send it to. The endings of the game are told from it. No DOM
// access: storage, clock and randomness are given.
//
// Two things are stored:
//   the log      raw events, only ever appended, in chunks so that saving one stays cheap;
//   the summary  counters that survive even if old chunks are dropped.
(function (root) {
  'use strict';

  const VERSION = 1;
  const CHUNK = 100;       // events per storage key
  const MAX_CHUNKS = 50;   // the oldest are dropped beyond this
  const HEARTBEAT = 15000; // ms of play between two saves of the time counter
  const MAX_FRAME = 1000;  // ms; longer gaps mean the page was asleep
  const NIGHT_END = 6;     // local hour at which the night is over

  const ID = 'journal.id', SUMMARY = 'journal.summary', PART = 'journal.log.';

  const blank = (now) => ({
    version: VERSION,
    since: now,        // when this history starts; older play is not in it
    seq: 0,            // of the next event
    dropped: 0,        // events no longer in the log
    open: null,        // the competition going on
    sessions: 0,
    playMs: 0,         // time with the game on screen
    competeMs: 0,      // time inside competitions
    nightAttempts: 0,
    inputs: {},        // attempts by control: {touch, keys}
    events: {},        // by event id, see `tally`
    training: {},      // sessions by action
    completedAt: null, // when the last gold was won
  });

  const tally = () => ({
    attempts: 0, finished: 0, abandoned: 0, falseStarts: 0, falls: 0,
    medals: { gold: 0, silver: 0, bronze: 0, none: 0 },
    doped: 0,          // competitions entered with an inflated bar helping
    dopedMedals: 0,
    firstMedalAttempt: null, firstGoldAttempt: null, firstGoldAt: null, dopedGold: null,
    goldLevel: null,   // difficulty of the first gold
  });

  const read = (storage, key) => {
    try { return JSON.parse(storage.getItem(key)); } catch (_) { return null; }
  };
  const write = (storage, key, value) => {
    try { storage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
  };

  const randomId = (random) => Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16)).join('');

  // storage: like localStorage. now: () => ms. random: () => [0, 1).
  function create({ storage, now = Date.now, random = Math.random }) {
    let id = read(storage, ID);
    if (typeof id !== 'string') write(storage, ID, id = randomId(random));
    const saved = read(storage, SUMMARY);
    const fresh = !saved || saved.version !== VERSION;
    const summary = fresh ? blank(now()) : saved;
    let unsaved = 0, last = null;

    const keep = () => { write(storage, SUMMARY, summary); unsaved = 0; };
    const of = (event) => summary.events[event] || (summary.events[event] = tally());

    function append(type, data = {}) {
      const seq = summary.seq++;
      const part = Math.floor(seq / CHUNK);
      const chunk = (seq % CHUNK && read(storage, PART + part)) || [];
      chunk.push({ seq, at: now(), type, ...data });
      write(storage, PART + part, chunk);
      if (seq % CHUNK === 0 && part >= MAX_CHUNKS) {
        try { storage.removeItem(PART + (part - MAX_CHUNKS)); } catch (_) {}
        summary.dropped += CHUNK;
      }
      keep();
    }

    // Everything still in the log, oldest first.
    function log() {
      const list = [];
      for (let part = Math.floor(summary.dropped / CHUNK); part * CHUNK < summary.seq; part++) {
        list.push(...(read(storage, PART + part) || []));
      }
      return list;
    }

    // Leaving a competition before its final table.
    function abandon() {
      const open = summary.open;
      if (!open) return false;
      summary.open = null;
      of(open.event).abandoned++;
      append('abandon', { event: open.event, falseStarts: open.falseStarts });
      return true;
    }

    // A competition begins. data: {event, difficulty, stats, doped, input}.
    function begin(data) {
      abandon();
      const t = of(data.event);
      t.attempts++;
      if (data.doped) t.doped++;
      if (new Date(now()).getHours() < NIGHT_END) summary.nightAttempts++;
      if (data.input) summary.inputs[data.input] = (summary.inputs[data.input] || 0) + 1;
      summary.open = {
        event: data.event, at: now(), attempt: t.attempts, doped: !!data.doped, falseStarts: 0,
        difficulty: data.difficulty || 'normal',
      };
      append('attempt', { ...data, attempt: t.attempts });
    }

    function falseStart() {
      if (!summary.open) return;
      summary.open.falseStarts++;
      of(summary.open.event).falseStarts++;
      keep();
    }

    // The final table is up. data: {place, mark, medal, fresh, falls}.
    function end({ place = null, mark = null, medal = null, fresh = false, falls = 0 } = {}) {
      const open = summary.open;
      if (!open) return false;
      summary.open = null;
      const t = of(open.event), ms = Math.max(0, now() - open.at);
      t.finished++;
      t.falls += falls;
      t.medals[medal || 'none']++;
      summary.competeMs += ms;
      if (medal) {
        if (t.firstMedalAttempt === null) t.firstMedalAttempt = open.attempt;
        if (open.doped) t.dopedMedals++;
      }
      if (medal === 'gold' && t.firstGoldAttempt === null) {
        Object.assign(t, {
          firstGoldAttempt: open.attempt, firstGoldAt: now(), dopedGold: open.doped, goldLevel: open.difficulty,
        });
      }
      append('result', {
        event: open.event, attempt: open.attempt, place, mark, medal, fresh, falls,
        falseStarts: open.falseStarts, doped: open.doped, ms,
      });
      return true;
    }

    // changes: what Career.train returned.
    function train(action, changes) {
      summary.training[action] = (summary.training[action] || 0) + 1;
      append('train', { action, changes });
    }

    // Every gold is won. Told only once.
    function complete() {
      if (summary.completedAt !== null) return false;
      summary.completedAt = now();
      append('complete', { playMs: summary.playMs, ms: summary.completedAt - summary.since });
      return true;
    }

    // Call on every frame the game is on screen.
    function tick() {
      const t = now();
      if (last !== null) {
        const gap = Math.max(0, Math.min(MAX_FRAME, t - last));
        summary.playMs += gap;
        unsaved += gap;
      }
      last = t;
      if (unsaved >= HEARTBEAT) keep();
    }

    // The page is going to the background.
    function pause() {
      last = null;
      keep();
    }

    // Opens a session. context: {input, language, medals, stats}; the first one also
    // records where the athlete stood, as older play left no history.
    function session({ input, language, medals, stats }) {
      if (fresh && !summary.seq) append('baseline', { medals, stats });
      summary.sessions++;
      append('session', { input, language, medals: Object.keys(medals || {}).length });
      // A competition left open means the page was closed in the middle of it.
      abandon();
    }

    return {
      get id() { return id; },
      get open() { return !!summary.open; },
      summary: () => summary,
      log, session, begin, falseStart, end, abandon, train, complete, tick, pause,
    };
  }

  const api = { VERSION, CHUNK, MAX_CHUNKS, create };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Journal = api;
})(this);
