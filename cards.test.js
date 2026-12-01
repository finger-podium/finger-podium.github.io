'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const CardArt = require('./card-art.js');
const Home = require('./home.js');

// Card pictures of the menu: wide screens, upright phones (crowded and roomy pages).
const SIZES = [[94, 48], [73, 49], [92, 57], [92, 82], [92, 108]];

test('every event of the menu has a card picture, and no picture is left over', () => {
  assert.deepStrictEqual([...CardArt.IDS].sort(), Home.EVENTS.map((e) => e.id).sort());
});

test('a card is painted edge to edge at every size', () => {
  for (const id of CardArt.IDS) {
    for (const [w, h] of SIZES) {
      const pixels = CardArt.render(id, w, h);
      assert.strictEqual(pixels.length, w * h, `${id} ${w}x${h}`);
      assert.ok(pixels.every((c) => /^#[0-9a-f]{6}$/.test(c)), `${id} ${w}x${h} has holes or odd colors`);
    }
  }
});

test('the same card is painted the same way every time', () => {
  assert.deepStrictEqual(CardArt.render('diving', 92, 82), CardArt.render('diving', 92, 82));
});

test('the page loads the painter before the pictures', () => {
  const page = fs.readFileSync(`${__dirname}/index.html`, 'utf8');
  const at = (file) => page.indexOf(`<script src="${file}"></script>`);
  assert.ok(at('card-paint.js') > 0 && at('card-paint.js') < at('card-art.js') && at('card-art.js') < at('art.js'));
});
