// The game's sounds as samples between -1 and 1: the menu music, made from scratch, and the
// recordings in sounds.js. No DOM or audio access.
(function (root) {
  'use strict';

  const Sounds = typeof require === 'function' ? require('./sounds.js') : root.Sounds;

  function decode(base64) {
    if (typeof atob === 'function') return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return Buffer.from(base64, 'base64');
  }

  function recording(name) {
    const { rate, data } = Sounds[name];
    return { rate, samples: Float32Array.from(decode(data), (v) => (v - 128) / 127) };
  }

  // ---------- Music ----------

  const RATE = 22050;
  const BPM = 156;
  const STEP = 60 / BPM / 4; // a sixteenth note, in seconds
  const TAU = Math.PI * 2;
  const NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // 'C4' -> Hz
  const frequency = (name) =>
    440 * 2 ** ((NOTES[name[0]] + 12 * (Number(name.slice(-1)) + 1) - 69) / 12);

  // An original tune: one string per bar, as note:sixteenths ('-' is a rest).
  const MELODY = [
    'E5:2 G5:2 C6:2 G5:1 E5:3 G5:2 A5:2 G5:2', 'F5:2 A5:2 C6:2 A5:1 F5:3 A5:2 B5:2 C6:2',
    'D6:3 B5:3 G5:2 A5:2 B5:2 D6:2 B5:2', 'C6:3 G5:3 E5:2 C5:4 -:2 G5:2',
    'A5:2 A5:1 A5:1 -:2 C6:2 B5:2 A5:2 G5:4', 'F5:2 F5:1 F5:1 -:2 A5:2 G5:2 F5:2 E5:4',
    'D5:2 E5:2 F5:2 G5:2 A5:2 B5:2 C6:2 D6:2', 'C6:4 G5:2 C6:2 -:2 G5:2 C6:4',
    'A5:3 C6:3 A5:2 F5:2 A5:2 C6:4', 'G5:3 C6:3 G5:2 E5:2 G5:2 C6:4',
    'F5:3 A5:3 D6:2 C6:2 A5:2 F5:4', 'G5:2 B5:2 D6:4 -:2 D6:2 B5:2 G5:2',
    'A5:2 -:1 A5:1 C6:2 A5:2 F5:2 A5:2 C6:4', 'E6:4 D6:2 C6:2 G5:4 E5:4',
    'F5:2 A5:2 G5:2 B5:2 A5:2 C6:2 B5:2 D6:2', 'C6:2 -:2 C6:2 -:2 C6:4 G5:1 A5:1 B5:2',
  ];
  const CHORDS = ['C', 'F', 'G', 'C', 'Am', 'F', 'G', 'C', 'F', 'C', 'Dm', 'G', 'F', 'C', 'G', 'C'];
  const TRIADS = {
    C: ['C', 'E', 'G'], F: ['F', 'A', 'C'], G: ['G', 'B', 'D'],
    Am: ['A', 'C', 'E'], Dm: ['D', 'F', 'A'],
  };

  const pulse = (duty, low) => (phase) => (phase < duty ? 1 : low);
  const WAVES = {
    thin: pulse(0.125, -0.14),
    lead: pulse(0.25, -0.33),
    square: pulse(0.5, -1),
    triangle: (phase) => Math.round((4 * Math.abs(phase - 0.5) - 1) * 7.5) / 7.5,
  };

  // Adds sample `i` of a sound starting at sixteenth `at`; the end wraps to the start, so
  // the loop has no seam.
  const add = (out, at, i, v) => { out[(Math.round(at * STEP * RATE) + i) % out.length] += v; };

  function tone(out, at, steps, name, wave, gain, { gate, decay = 0.35, vibrato = 0 }) {
    const seconds = steps * STEP * gate, pitch = frequency(name);
    const length = Math.floor(seconds * RATE);
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / RATE;
      const depth = vibrato * Math.min(1, Math.max(0, (t - 0.12) / 0.15));
      phase = (phase + (pitch * (1 + depth * Math.sin(TAU * 5.5 * t))) / RATE) % 1;
      const edge = Math.max(0, Math.min(1, t / 0.004, (seconds - t) / 0.025));
      add(out, at, i, WAVES[wave](phase) * gain * edge * (1 - (decay * t) / seconds));
    }
  }

  const DRUMS = { kick: 0.12, snare: 0.11, hat: 0.03, open: 0.12 }; // seconds

  function drum(out, rng, at, kind, gain = 1) {
    const length = Math.floor(DRUMS[kind] * RATE);
    let phase = 0, noise = 0;
    for (let i = 0; i < length; i++) {
      const k = i / length;
      if (i % (kind === 'snare' ? 3 : 1) === 0) noise = rng() < 0.5 ? -1 : 1;
      let v;
      if (kind === 'kick') {
        phase += (140 - 95 * k) / RATE;
        v = (Math.round(Math.sin(TAU * phase) * 7) / 7) * 0.5;
      } else v = noise * (kind === 'snare' ? 0.2 : 0.07);
      add(out, at, i, v * (1 - k) ** 2 * gain);
    }
  }

  // Rounds to 8 bits at the given peak. `drive` presses the loud parts together, so that
  // the tune is as loud as the crowd.
  function crush(samples, peak = 0.9, drive = 2.5) {
    let max = 0;
    for (const v of samples) max = Math.max(max, Math.abs(v));
    const scale = max ? 1 / max : 0, limit = Math.tanh(drive);
    for (let i = 0; i < samples.length; i++) {
      const v = (Math.tanh(samples[i] * scale * drive) / limit) * peak;
      samples[i] = Math.round(v * 127) / 127;
    }
    return samples;
  }

  // One round of the menu tune, made to be looped.
  function music() {
    let seed = 5;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = new Float32Array(Math.round(MELODY.length * 16 * STEP * RATE));
    MELODY.forEach((bar, b) => {
      let at = b * 16;
      for (const part of bar.split(' ')) {
        const [name, length] = part.split(':');
        if (name !== '-') {
          tone(out, at, Number(length), name, 'lead', 0.19, { gate: 0.85, vibrato: 0.004 });
        }
        at += Number(length);
      }
      const [root1, third, fifth] = TRIADS[CHORDS[b]];
      const bass = [`${root1}2`, `${root1}3`, `${fifth}2`, `${root1}3`];
      for (let i = 0; i < 8; i++) {
        tone(out, b * 16 + i * 2, 2, bass[i % 4], 'triangle', 0.32, { gate: 0.75, decay: 0.1 });
      }
      for (let i = 0; i < 16; i++) {
        const here = b * 16 + i;
        tone(out, here, 1, `${[root1, third, fifth, third][i % 4]}5`, 'square', 0.03, { gate: 0.7 });
        if (i % 4 === 0 || i === 10) drum(out, rng, here, 'kick');
        if (i % 8 === 4 || (b % 4 === 3 && i >= 13)) drum(out, rng, here, 'snare');
        if (i % 2 === 0) drum(out, rng, here, i % 4 === 2 ? 'open' : 'hat', 0.8);
      }
    });
    return { rate: RATE, samples: crush(out) };
  }

  // The false start signal: two low, harsh beeps.
  function foul() {
    const beep = 0.16, gap = 0.08;
    const out = new Float32Array(Math.round((2 * beep + 2 * gap) * RATE));
    for (const from of [0, beep + gap]) {
      for (let i = 0; i < Math.round(beep * RATE); i++) {
        const t = i / RATE;
        const v = 0.6 * WAVES.square((220 * t) % 1) + 0.4 * WAVES.square((233 * t) % 1);
        out[Math.round(from * RATE) + i] = v * Math.max(0, Math.min(1, t / 0.005, (beep - t) / 0.01));
      }
    }
    return { rate: RATE, samples: crush(out, 0.8, 1) };
  }

  // A shot: a dry crack, the hiss of the powder cut short.
  function shot() {
    let seed = 11, low = 0, peak = 0;
    const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const out = new Float32Array(Math.round(0.35 * RATE));
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE, n = noise();
      low += 0.5 * (n - low);
      out[i] = Math.tanh(2.2 * ((n - low) * Math.exp(-t / 0.012) + low * Math.exp(-t / 0.06)));
      peak = Math.max(peak, Math.abs(out[i]));
    }
    return { rate: RATE, samples: out.map((v) => Math.round((v / peak) * 0.95 * 127) / 127) };
  }

  // ---------- Basketball and skateboarding ----------

  const hiss = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const lowpass = (k) => { let v = 0; return (x) => (v += k * (x - v)); };
  const env = (t, attack, decay) => Math.min(1, t / attack) * Math.exp(-t / decay);
  // A sine gliding from one pitch down to another.
  const sweep = (from, to, tau) => (t) => Math.sin(TAU * (to * t + (from - to) * tau * (1 - Math.exp(-t / tau))));

  // `seconds` of the wave fn(t), as loud as the others and in 8 bits.
  function made(seconds, fn) {
    const out = new Float32Array(Math.round(seconds * RATE));
    let peak = 0;
    for (let i = 0; i < out.length; i++) {
      out[i] = fn(i / RATE);
      peak = Math.max(peak, Math.abs(out[i]));
    }
    return { rate: RATE, samples: out.map((v) => Math.round((v / peak) * 0.9 * 127) / 127) };
  }

  // The ball on the floor: short and dry.
  function bounce() {
    const body = sweep(260, 140, 0.02), noise = hiss(4), soft = lowpass(0.45);
    return made(0.18, (t) => body(t) * env(t, 0.001, 0.035) + 0.6 * soft(noise()) * env(t, 0.001, 0.015));
  }

  // The ball through the net: a soft swish.
  function net() {
    const noise = hiss(5), top = lowpass(0.55), low = lowpass(0.08);
    return made(0.4, (t) => { const x = top(noise()); return (x - low(x)) * env(t, 0.05, 0.09); });
  }

  // Off the iron: a dull knock.
  function rim() {
    const noise = hiss(7), soft = lowpass(0.3);
    const parts = [[240, 1, 1], [610, 0.5, 0.5], [990, 0.2, 0.3]];
    return made(0.35, (t) => parts.reduce((sum, [f, gain, long]) => sum + gain * Math.sin(TAU * f * t) * Math.exp(-t / (long * 0.08)), 0) +
      0.5 * soft(noise()) * env(t, 0.001, 0.02));
  }

  // Rough wheels across the ramp, clicking over the joints: one ride long.
  function wheels() {
    const noise = hiss(9), top = lowpass(0.35), low = lowpass(0.05);
    let click = 0;
    return made(1.5, (t) => {
      const x = top(noise());
      if (t % 0.19 < 1 / RATE) click = 1;
      click *= 0.985;
      return (x - low(x)) * Math.sin((Math.PI * t) / 1.5) * (0.6 + 1.4 * click);
    });
  }

  // The board landing: two clacks.
  function board() {
    const noise = hiss(10), soft = lowpass(0.5), body = sweep(170, 90, 0.02);
    return made(0.3, (t) => soft(noise()) * env(t, 0.001, 0.018) + 0.8 * body(t) * env(t, 0.001, 0.05) +
      (t > 0.045 ? 0.8 * soft(noise()) * env(t - 0.045, 0.001, 0.014) : 0));
  }

  // ---------- The noises of the other events ----------

  const hash01 = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const wave = (f) => (t) => Math.sin(TAU * f * t);
  // Noise between two filters: `top` lets the highs through, `low` takes the lows away
  // (both 0..1, the share of each new sample that gets in).
  function noisy(seed, top, low = 0) {
    const noise = hiss(seed), a = lowpass(top), b = lowpass(low);
    return () => { const x = a(noise()); return x - b(x); };
  }
  // Struck metal or wood: partials [pitch, gain, seconds to fade].
  const struck = (parts) => (t) => parts.reduce((sum, [f, gain, long]) => sum + gain * Math.sin(TAU * f * t) * Math.exp(-t / long), 0);
  // Something moving through air or water: noise that swells and goes.
  function swell(seconds, seed, top, low) {
    const n = noisy(seed, top, low);
    return made(seconds, (t) => n() * Math.sin((Math.PI * t) / seconds) ** 2);
  }
  // A blow: a low body falling in pitch under a slap of noise.
  function blow(seconds, seed, from, to, slap, soft, long = 0.05) {
    const body = sweep(from, to, 0.025), n = noisy(seed, soft);
    return made(seconds, (t) => body(t) * env(t, 0.001, long) + slap * n() * env(t, 0.001, long * 0.4));
  }
  // Notes one after the other, as [pitch, from].
  const notes = (seconds, list, wave_ = 'square', long = 0.09) => made(seconds, (t) => list.reduce((sum, [f, from]) =>
    sum + (t < from ? 0 : WAVES[wave_]((f * (t - from)) % 1) * env(t - from, 0.003, long)), 0));

  const FX = {
    step: () => blow(0.09, 21, 150, 70, 0.9, 0.2, 0.018),
    stroke: () => swell(0.3, 22, 0.3, 0.03),
    oar: () => { const a = noisy(23, 0.4, 0.05), b = sweep(210, 120, 0.05); return made(0.32, (t) => a() * env(t, 0.03, 0.08) + 0.15 * b(t) * env(t, 0.005, 0.04)); },
    pedal: () => made(0.07, (t) => struck([[1250, 0.7, 0.008], [2300, 0.4, 0.006]])(t) + (t > 0.03 ? 0.5 * struck([[900, 1, 0.008]])(t - 0.03) : 0)),
    grab: () => blow(0.12, 24, 330, 190, 0.8, 0.5, 0.025),
    slip: () => { const s = sweep(620, 140, 0.12); return made(0.35, (t) => WAVES.triangle((Math.asin(s(t)) / TAU + 1) % 1) * env(t, 0.005, 0.18)); },
    splash: () => { const a = noisy(25, 0.5, 0.04), b = noisy(26, 0.12); return made(0.8, (t) => a() * env(t, 0.012, 0.17) + b() * env(t, 0.06, 0.25)); },
    wave: () => swell(1.8, 27, 0.14, 0.01),
    chime: () => notes(0.34, [[880, 0], [1319, 0.07]], 'lead'),
    wrong: () => notes(0.3, [[196, 0], [147, 0.1]], 'square', 0.1),
    tick: () => made(0.07, struck([[1760, 1, 0.014]])),
    jump: () => { const s = sweep(190, 520, 0.09), n = noisy(28, 0.35, 0.05); return made(0.22, (t) => s(t) * env(t, 0.01, 0.07) + 0.5 * n() * env(t, 0.04, 0.05)); },
    thud: () => blow(0.3, 29, 130, 50, 0.7, 0.12, 0.07),
    whoosh: () => swell(0.22, 30, 0.35, 0.1),
    throw: () => swell(0.45, 31, 0.5, 0.12),
    sand: () => { const n = noisy(32, 0.7, 0.2); return made(0.45, (t) => n() * env(t, 0.008, 0.11) * (0.7 + 0.3 * Math.sin(t * 190))); },
    clank: () => { const a = struck([[520, 1, 0.12], [1130, 0.7, 0.09], [1870, 0.4, 0.06]]), n = noisy(33, 0.6, 0.1); return made(0.5, (t) => a(t) + n() * env(t, 0.001, 0.015) + (t > 0.16 ? 0.5 * a(t - 0.16) : 0)); },
    drop: () => { const a = blow(0.6, 34, 95, 38, 0.6, 0.2, 0.13).samples, b = struck([[410, 0.5, 0.1], [980, 0.3, 0.07]]); return made(0.6, (t) => a[Math.min(a.length - 1, Math.round(t * RATE))] + 0.6 * b(t)); },
    bump: () => blow(0.28, 35, 120, 55, 1.1, 0.18, 0.06),
    punch: () => blow(0.18, 36, 200, 70, 1.3, 0.35, 0.035),
    block: () => blow(0.14, 37, 150, 90, 0.8, 0.1, 0.03),
    kick: () => blow(0.22, 38, 180, 60, 0.7, 0.3, 0.05),
    crack: () => { const n = noisy(39, 0.9, 0.35); return made(0.25, (t) => n() * (env(t, 0.001, 0.03) + (t > 0.05 ? 0.5 * env(t - 0.05, 0.001, 0.03) : 0))); },
    pock: () => made(0.09, struck([[1080, 1, 0.014], [2150, 0.4, 0.008]])),
    tock: () => made(0.08, struck([[690, 1, 0.014], [1510, 0.3, 0.008]])),
    // A pea whistle: a high tone that warbles.
    whistle: () => made(0.4, (t) => Math.sin(TAU * 2350 * t + 5 * Math.sin(TAU * 31 * t)) * Math.min(1, t / 0.02, (0.4 - t) / 0.04)),
    clash: () => { const a = struck([[2090, 1, 0.07], [3140, 0.7, 0.05], [4410, 0.4, 0.04]]), n = noisy(40, 0.9, 0.5); return made(0.28, (t) => a(t) + n() * env(t, 0.001, 0.012)); },
    // The buzzer of the scoring box.
    touch: () => made(0.4, (t) => (WAVES.square((988 * t) % 1) * 0.7 + 0.3 * wave(1480)(t)) * Math.max(0, Math.min(1, t / 0.005, (0.4 - t) / 0.03))),
    stick: () => blow(0.2, 41, 260, 120, 0.6, 0.45, 0.04),
    // A bow or a pole bending: slow clicks of wood under strain.
    stretch: () => { const n = noisy(42, 0.25, 0.05); return made(0.45, (t) => n() * Math.sin((Math.PI * t) / 0.45) * (0.25 + (Math.sin(TAU * (28 * t + 30 * t * t)) > 0.6 ? 1 : 0))); },
    bow: () => { const a = sweep(240, 190, 0.1), n = noisy(43, 0.5, 0.15); return made(0.4, (t) => (a(t) + 0.5 * a(2 * t)) * env(t, 0.002, 0.07) + 0.6 * n() * env(t, 0.05, 0.09)); },
    thock: () => blow(0.18, 44, 310, 150, 0.9, 0.25, 0.03),
    // Wings in a hurry.
    flap: () => { const n = noisy(45, 0.4, 0.08); return made(0.5, (t) => n() * Math.max(0, Math.sin(TAU * 13 * t)) * env(t, 0.01, 0.22)); },
    // The victory fanfare: a rising call and a long bright chord.
    fanfare: () => notes(2.6, [[523, 0], [659, 0.15], [784, 0.3], [1047, 0.45], [784, 0.8], [1047, 0.95], [1319, 1.2], [1047, 1.2], [784, 1.2], [1568, 1.2]], 'lead', 0.5),
    // The newspaper slapping onto the table, and the things on it rattling.
    paper: () => { const a = blow(0.35, 60, 150, 60, 1.1, 0.5, 0.06).samples, n = noisy(61, 0.6, 0.1); return made(0.5, (t) => a[Math.min(a.length - 1, Math.round(t * RATE))] + 0.5 * n() * env(t, 0.01, 0.12)); },
    clink: () => { const a = struck([[1900, 1, 0.05], [2850, 0.6, 0.04], [4100, 0.3, 0.03]]); return made(0.6, (t) => a(t) + (t > 0.09 ? 0.7 * a(t - 0.09) : 0) + (t > 0.19 ? 0.5 * a(t - 0.19) : 0)); },
    // A firework: the rocket whistling up, then the boom with its crackle.
    rocket: () => { const n = noisy(50, 0.5, 0.1); return made(0.7, (t) => (0.5 * Math.sin(TAU * (500 * t + (1300 / 1.4) * t * t)) + 0.3 * n()) * Math.min(1, t / 0.05) * (1 - t / 0.7) * 0.6); },
    burst: () => { const a = blow(0.9, 51, 110, 36, 1, 0.18, 0.17).samples, n = noisy(52, 0.9, 0.4);
      const crackle = (t) => { let v = 0; for (let i = 0; i < 16; i++) { const at = 0.1 + i * 0.04 + hash01(i) * 0.04; if (t > at) v += Math.exp(-(t - at) / 0.007) * (i % 2 ? 1 : 0.6); } return v; };
      return made(0.95, (t) => a[Math.min(a.length - 1, Math.round(t * RATE))] + 0.45 * n() * crackle(t)); },
    // The ring bell: two strikes.
    bell: () => { const a = struck([[940, 1, 0.28], [2230, 0.5, 0.18], [3300, 0.25, 0.1]]); return made(0.8, (t) => a(t) + (t > 0.2 ? a(t - 0.2) : 0)); },
    club: () => { const a = struck([[1900, 1, 0.02], [3100, 0.5, 0.012]]), n = noisy(46, 0.8, 0.2); return made(0.16, (t) => a(t) + n() * env(t, 0.001, 0.014)); },
    putt: () => made(0.09, struck([[820, 1, 0.016], [1640, 0.35, 0.008]])),
    // The ball rattling into the cup, and a little cheer of notes.
    cup: () => { const a = struck([[610, 1, 0.025], [1440, 0.5, 0.015]]), n = notes(0.7, [[784, 0.22], [988, 0.3], [1319, 0.38]], 'lead').samples;
      return made(0.7, (t) => a(t) + (t > 0.07 ? 0.7 * a(t - 0.07) : 0) + (t > 0.12 ? 0.4 * a(t - 0.12) : 0) + 0.7 * n[Math.min(n.length - 1, Math.round(t * RATE))]); },
  };

  // 'music', 'foul', an effect (those of FX and of MADE), or a recording ('voice', 'cheer',
  // 'boo', 'marks', 'set', 'go') -> { rate, samples }
  const MADE = { music, foul, shot, bounce, net, rim, wheels, board, ...FX };
  const render = (name) => (MADE[name] ? MADE[name]() : recording(name));

  const api = { RATE, BPM, MELODY, CHORDS, EFFECTS: ['shot', 'bounce', 'net', 'rim', 'wheels', 'board', ...Object.keys(FX)], render, frequency };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Synth = api;
})(this);
