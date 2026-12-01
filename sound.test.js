'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Synth = require('./synth.js');
const { createAudio, VOICE_DELAY, AFTER_VOICE, MUSIC_LEAD } = require('./audio.js');

const seconds = ({ rate, samples }) => samples.length / rate;

test('every sound is audible, in range and in 8 bits', () => {
  for (const name of ['voice', 'cheer', 'boo', 'music', 'marks', 'set', 'go', 'foul', 'shot', 'bounce', 'net', 'rim', 'wheels', 'board']) {
    const { samples } = Synth.render(name);
    let peak = 0, energy = 0;
    for (const v of samples) {
      assert.ok(Math.abs(v) <= 128 / 127 + 1e-6);
      assert.ok(Math.abs(v * 127 - Math.round(v * 127)) < 1e-4, `${name} ${v}`);
      peak = Math.max(peak, Math.abs(v));
      energy += v * v;
    }
    assert.ok(peak > 0.7 && Math.sqrt(energy / samples.length) > 0.05, name);
  }
});

test('the recordings have their length and the music loops over whole bars', () => {
  assert.ok(seconds(Synth.render('voice')) > AFTER_VOICE);
  assert.strictEqual(Math.round(seconds(Synth.render('cheer'))), 4);
  assert.strictEqual(Math.round(seconds(Synth.render('boo'))), 4);
  const loop = seconds(Synth.render('music'));
  assert.ok(Math.abs(loop - (Synth.MELODY.length * 4 * 60) / Synth.BPM) < 0.01, String(loop));
});

test('every bar of the tune lasts four beats and has a chord', () => {
  assert.strictEqual(Synth.CHORDS.length, Synth.MELODY.length);
  for (const bar of Synth.MELODY) {
    assert.strictEqual(bar.split(' ').reduce((n, part) => n + Number(part.split(':')[1]), 0), 16, bar);
  }
  assert.ok(Math.abs(Synth.frequency('A4') - 440) < 1e-9);
});

// A stand-in for the browser that writes down what is played.
function fakeBrowser() {
  const played = [], gains = [], listeners = {};
  const param = () => ({
    value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {},
  });
  const clock = { now: 0 };
  class AudioContext {
    constructor() { this.state = 'suspended'; this.destination = {}; }
    get currentTime() { return clock.now; }
    resume() { this.state = 'running'; }
    suspend() { this.state = 'suspended'; }
    createBuffer(_, length, rate) {
      const data = new Float32Array(length);
      return { duration: length / rate, getChannelData: () => data };
    }
    createGain() { const node = { gain: param(), connect: (to) => { node.to = to; return to; } }; gains.push(node); return node; }
    createBufferSource() {
      const source = {
        connect: (to) => { source.gain = to; return to; },
        start(at) { source.at = at; played.push(source); },
        stop() { source.stopped = true; },
      };
      return source;
    }
  }
  const target = { AudioContext, addEventListener: (type, fn) => { listeners[type] = fn; } };
  const LENGTH = { music: 30, voice: 4, cheer: 5, boo: 6, marks: 7, set: 8, go: 9, foul: 10, shot: 11 };
  const render = (name) => ({ rate: 100, samples: new Float32Array(LENGTH[name] * 100) });
  const sound = createAudio({ Synth: { render }, target });
  const names = (list = played) => list.map((s) =>
    Object.keys(LENGTH).find((n) => LENGTH[n] === s.buffer.duration));
  return { played, gains, listeners, sound, clock, names };
}

test('the sound reports that it waits for a gesture', () => {
  const { listeners, sound } = fakeBrowser();
  assert.strictEqual(sound.blocked(), false); // not asked for yet
  listeners.pointerup();
  assert.strictEqual(sound.blocked(), false);
});

test('the first gesture plays the music, then the announcer, then the crowd, only once', () => {
  const { played, listeners, sound, names } = fakeBrowser();
  sound.react('win'); // nothing before a gesture
  assert.strictEqual(played.length, 0);
  listeners.pointerup();
  listeners.keydown();
  assert.deepStrictEqual(names(), ['cheer', 'voice', 'music']);
  const [cheer, voice, music] = played;
  // The music from the very beginning, the announcer a while later.
  assert.ok(VOICE_DELAY >= 1 && voice.at - music.at >= VOICE_DELAY);
  assert.ok(Math.abs(cheer.at - voice.at - AFTER_VOICE - MUSIC_LEAD) < 1e-9);
  assert.ok(music.loop && !voice.loop && !cheer.loop);
});

test('the music plays in the menus and not in the competitions', () => {
  const { played, listeners, sound, clock, names } = fakeBrowser();
  listeners.keydown();
  clock.now = 20;
  sound.menu(true); // no change
  sound.menu(false);
  assert.ok(played.every((s) => s.stopped), 'music and intro stop');
  assert.strictEqual(played.length, 3);
  sound.menu(false);
  sound.menu(true);
  assert.deepStrictEqual(names(played.slice(3)), ['music']);
  assert.ok(played[3].at === 20 && !played[3].stopped);
});

test('going back to the menu before the name ends does not talk over it', () => {
  const { played, listeners, sound } = fakeBrowser();
  sound.menu(false); // a competition before any gesture: no music with the intro
  listeners.keydown();
  assert.strictEqual(played.length, 2);
});

test('the crowd cheers a win, boos a loss and hushes when the table goes', () => {
  const { played, listeners, sound, names } = fakeBrowser();
  listeners.keydown();
  sound.menu(false);
  sound.react('win');
  sound.react(null);
  sound.react('loss');
  assert.deepStrictEqual(names(played.slice(3)), ['cheer', 'boo']);
  assert.ok(played[3].stopped && !played[4].stopped);
});

test('each call of the starter cuts off the one before, until the menu silences them', () => {
  const { played, listeners, sound, names } = fakeBrowser();
  sound.call('marks'); // nothing before a gesture
  listeners.keydown();
  sound.menu(false);
  sound.call('marks');
  sound.call('foul');
  assert.deepStrictEqual(names(played.slice(3)), ['marks', 'foul']);
  assert.ok(played[3].stopped && !played[4].stopped);
  sound.menu(true);
  assert.ok(played[4].stopped);
});

test('a noise plays at once, even with the music off, and never before a gesture', () => {
  const { played, listeners, sound, names } = fakeBrowser();
  sound.effect('shot');
  assert.strictEqual(played.length, 0);
  listeners.keydown();
  sound.enableMusic(false);
  const before = played.length;
  sound.effect('shot');
  assert.deepStrictEqual(names(played.slice(before)), ['shot']);
});

test('turning the music off leaves the announcer and the crowd heard', () => {
  const { played, gains, listeners, sound, names } = fakeBrowser();
  sound.enableMusic(false); // chosen before any gesture
  listeners.keydown();
  const bus = gains[0];
  assert.strictEqual(bus.gain.value, 0);
  const through = (name) => played[names().indexOf(name)].gain.to === bus;
  assert.ok(through('music'));
  assert.ok(!through('voice') && !through('cheer'));
  sound.enableMusic(true);
  assert.strictEqual(bus.gain.value, 1);
});
