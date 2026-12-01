// The endings of the game: which one a player gets, and the facts their newspaper tells.
// Chosen from the history of journal.js once every gold is won. No DOM access.
(function (root) {
  'use strict';

  const DAY = 86400000;
  const THRESHOLDS = {
    robotFirstTries: 20, // golds won on the first try
    scandalGolds: 4,     // golds won with doping helping
    cleanTail: 8,        // the last golds that must be clean for a redemption
    persistentTries: 15, // tries on one event before its first gold
    prodigyDays: 2,
    veteranDays: 21,
    masterSessions: 60,
  };

  // In order of priority: the first one that fits is told.
  const IDS = ['robot', 'scandal', 'redemption', 'immortal', 'persistent', 'prodigy', 'veteran', 'master', 'legend'];

  // What the history says, in numbers.
  function facts(summary, now = Date.now()) {
    const list = Object.entries(summary.events || {});
    const golds = list.filter(([, t]) => t.firstGoldAttempt !== null);
    const sum = (f) => list.reduce((n, [, t]) => n + f(t), 0);
    const hardest = golds.reduce((best, [id, t]) => (!best || t.firstGoldAttempt > best.tries
      ? { event: id, tries: t.firstGoldAttempt } : best), null);
    const byTime = golds.slice().sort((a, b) => a[1].firstGoldAt - b[1].firstGoldAt);
    const end = summary.completedAt === null || summary.completedAt === undefined ? now : summary.completedAt;
    return {
      golds: golds.length,
      days: Math.max(1, Math.ceil((end - summary.since) / DAY)),
      playMs: summary.playMs || 0,
      tries: sum((t) => t.attempts),
      abandoned: sum((t) => t.abandoned),
      falseStarts: sum((t) => t.falseStarts),
      dopedMedals: sum((t) => t.dopedMedals),
      dopedGolds: golds.filter(([, t]) => t.dopedGold).length,
      firstTry: golds.filter(([, t]) => t.firstGoldAttempt === 1).length,
      hardGolds: golds.filter(([, t]) => t.goldLevel === 'hard').length,
      lastGoldsClean: byTime.slice(-THRESHOLDS.cleanTail).every(([, t]) => !t.dopedGold),
      sessions: Object.values(summary.training || {}).reduce((a, b) => a + b, 0),
      nights: summary.nightAttempts || 0,
      hardest,
    };
  }

  function pick(f) {
    const T = THRESHOLDS;
    if (f.firstTry >= T.robotFirstTries) return 'robot';
    if (f.dopedGolds >= T.scandalGolds) return 'scandal';
    if (f.dopedGolds > 0 && f.lastGoldsClean) return 'redemption';
    if (f.dopedGolds === 0 && f.golds > 0 && f.hardGolds === f.golds) return 'immortal';
    if (f.hardest && f.hardest.tries >= T.persistentTries) return 'persistent';
    if (f.days <= T.prodigyDays) return 'prodigy';
    if (f.days >= T.veteranDays) return 'veteran';
    if (f.sessions >= T.masterSessions) return 'master';
    return 'legend';
  }

  // Numbers to show when an ending is looked at without having earned it.
  const SAMPLES = {
    robot: { golds: 26, days: 6, playMs: 5.1 * 3600000, tries: 41, firstTry: 23, hardest: { event: 'golf', tries: 3 }, sessions: 30 },
    scandal: { golds: 26, days: 9, playMs: 8 * 3600000, tries: 88, dopedGolds: 9, dopedMedals: 11, hardest: { event: 'canoe', tries: 7 }, sessions: 40 },
    redemption: { golds: 26, days: 12, playMs: 9 * 3600000, tries: 97, dopedGolds: 2, dopedMedals: 3, lastGoldsClean: true, hardest: { event: 'skate', tries: 9 }, sessions: 44 },
    immortal: { golds: 26, days: 18, playMs: 14 * 3600000, tries: 160, hardGolds: 26, hardest: { event: 'diving', tries: 11 }, sessions: 52 },
    persistent: { golds: 26, days: 10, playMs: 11 * 3600000, tries: 140, hardest: { event: 'surfing', tries: 27 }, sessions: 35 },
    prodigy: { golds: 26, days: 2, playMs: 4 * 3600000, tries: 60, hardest: { event: 'basketball', tries: 5 }, sessions: 20 },
    veteran: { golds: 26, days: 45, playMs: 16 * 3600000, tries: 120, hardest: { event: 'beam', tries: 8 }, sessions: 55 },
    master: { golds: 26, days: 14, playMs: 12 * 3600000, tries: 110, hardest: { event: 'rowing', tries: 6 }, sessions: 83 },
    legend: { golds: 26, days: 11, playMs: 10 * 3600000, tries: 100, hardest: { event: 'penalty', tries: 6 }, sessions: 40 },
  };
  const sample = (id) => ({
    golds: 26, days: 10, playMs: 3600000, tries: 100, abandoned: 8, falseStarts: 5, dopedMedals: 0, dopedGolds: 0,
    firstTry: 5, hardGolds: 0, lastGoldsClean: true, sessions: 30, nights: 3, hardest: { event: 'golf', tries: 5 },
    ...SAMPLES[id],
  });

  const api = { IDS, THRESHOLDS, facts, pick, sample };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Endings = api;
})(this);
