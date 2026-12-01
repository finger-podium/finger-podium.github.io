const test = require('node:test');
const assert = require('node:assert');
const I18n = require('./i18n.js');
const Options = require('./options.js');

test('Spanish is the default and English leaves every text as written', () => {
  assert.strictEqual(I18n.language, 'es');
  assert.strictEqual(I18n.t('OPTIONS'), 'OPCIONES');
  I18n.set('en');
  assert.strictEqual(I18n.t('OPTIONS'), 'OPTIONS');
  I18n.set('es');
});

test('translating a translation changes nothing', () => {
  for (const [english, spanish] of Object.entries(I18n.ES)) {
    if (english.includes('{}')) continue;
    assert.strictEqual(I18n.t(spanish), spanish, `${english} -> ${spanish} -> ${I18n.t(spanish)}`);
  }
});

test('the player name is never translated', () => {
  I18n.keep('OPTIONS');
  assert.strictEqual(I18n.t('OPTIONS'), 'OPTIONS');
  I18n.keep('');
  assert.notStrictEqual(I18n.t('OPTIONS'), 'OPTIONS');
});

test('every text of the options pages has a translation', () => {
  const lines = Object.values(Options.PAGES).flatMap((page) => [page.title, ...page.lines]);
  for (const line of lines.filter((l) => l && !l.includes('@'))) {
    assert.ok(line in I18n.ES, `missing: ${line}`);
  }
});

test('a reset erases the career and the records, not the athlete or the options', () => {
  const erased = ['career', 'journal.id', 'journal.log.0', 'archery.best', 'longjump.best', 'hurdles.best400v2', 'event.surfing.normal.best'];
  const kept = ['finger.music', 'finger.language', 'playerName', 'country', 'level'];
  for (const key of erased) assert.ok(Options.isProgress(key), key);
  for (const key of kept) assert.ok(!Options.isProgress(key), key);
});

test('the options controls stay on screen and do not overlap', () => {
  for (const layout of [{ w: 320, h: 180, portrait: false, top: 0, bottom: 0 },
    { w: 180, h: 360, portrait: true, top: 10, bottom: 8 }]) {
    const b = Options.boxes(layout);
    const all = [b.music, b.language(0), b.language(1), b.link(0), b.link(1), b.reset];
    all.forEach((a, i) => {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= layout.w && a.y + a.h <= layout.h);
      for (const c of all.slice(i + 1)) {
        assert.ok(a.x + a.w <= c.x || c.x + c.w <= a.x || a.y + a.h <= c.y || c.y + c.h <= a.y);
      }
    });
  }
});
