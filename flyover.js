// The drone shots shown before a race. No DOM access.
//
// A pose is a camera looking at a point of the ground: {x, y} of that point, heading, how far
// back (dist) and how high (h) the camera is, the lens (focal) and the height of the screen
// where the point appears (aim, 0 top to 1 bottom).
(function (root) {
  'use strict';

  const Track = typeof require === 'function' ? require('./track.js') : root.Track;

  const SHOTS = [
    { id: 'aerial', time: 2.6 },   // the whole stadium
    { id: 'boards', time: 2.6 },   // low along the home straight
    { id: 'descent', time: 2.4 },  // down to the runner's back
  ];
  const DURATION = SHOTS.reduce((sum, shot) => sum + shot.time, 0);

  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => k * k * (3 - 2 * k);

  // The shot on screen `t` seconds in: {id, index, at (seconds into it), time}.
  function shotAt(t) {
    let at = Math.max(0, t);
    for (let index = 0; index < SHOTS.length; index++) {
      const { id, time } = SHOTS[index];
      if (at < time || index === SHOTS.length - 1) return { id, index, at: Math.min(at, time), time };
      at -= time;
    }
    return null;
  }

  // chase: the pose of the race camera behind the player, who stands at `s` on the track,
  // or at the point of the chase pose itself when the event is on the infield.
  // detail: the low pass of an event, {from: [x, y], to: [x, y], heading, dist, h}, in
  // place of the run along the advertising.
  function pose(t, chase, portrait, s = 0, infield = false, detail = null) {
    const { id, at, time } = shotAt(t);
    const k = at / time;
    if (id === 'aerial') {
      // Upright screens look along the stadium, to fit all of it.
      const turn = portrait ? lerp(-0.2, 0.22, k) : lerp(0.95, 1.65, k);
      return {
        x: 0, y: 0, heading: turn, dist: portrait ? lerp(165, 140, k) : lerp(135, 112, k),
        h: portrait ? lerp(95, 76, k) : lerp(62, 48, k), focal: 172, aim: portrait ? 0.55 : 0.6,
      };
    }
    if (id === 'boards' && detail) {
      return {
        x: lerp(detail.from[0], detail.to[0], k), y: lerp(detail.from[1], detail.to[1], k),
        heading: detail.heading + lerp(-0.08, 0.08, k), dist: detail.dist * (portrait ? 1.2 : 1),
        h: lerp(detail.h * 1.15, detail.h, k), focal: portrait ? 175 : 160, aim: portrait ? 0.62 : 0.66,
      };
    }
    if (id === 'boards') {
      const p = Track.pointAt(lerp(8, 30, k), 4.7);
      return {
        x: p.x, y: p.y, heading: p.heading - (portrait ? 0.75 : 0.85), dist: 11,
        h: lerp(3.2, 2.2, k), focal: portrait ? 175 : 160, aim: portrait ? 0.6 : 0.62,
      };
    }
    const e = smooth(k);
    const p = infield ? chase : Track.pointAt(s, 0);
    return {
      x: lerp(p.x, chase.x, e), y: lerp(p.y, chase.y, e),
      heading: chase.heading - 1.1 * (1 - e),
      dist: lerp(28, chase.dist, e), h: lerp(15, chase.h, e),
      focal: lerp(170, chase.focal, e), aim: lerp(0.6, chase.aim, e),
    };
  }

  // The camera facing one advert (see ads.js) on a screen of w x h logical pixels.
  function adPose(ad, w, h) {
    const arch = ad.n === undefined;
    const s = arch ? ad.s : ad.s + ad.length / 2;
    const p = Track.pointAt(s, arch ? 0 : ad.n);
    const focal = 170;
    const across = arch ? 2 * Track.HALF_WIDTH + 2.4 : ad.length + 3.5; // meters to fit
    const dist = Math.max(arch ? 12 : 9, (across * focal) / (w * 0.92));
    const high = arch ? 5 : 4;
    const centre = (ad.low + ad.high) / 2;
    return {
      x: p.x, y: p.y,
      // Arches are seen running up to them; boards from the track, slightly from behind.
      heading: arch ? p.heading : p.heading - Math.sign(ad.n) * (Math.PI / 2 - 0.2),
      dist, h: high, focal,
      aim: 0.46 + (centre * focal) / (dist * h), // the advert ends up near the middle
    };
  }

  // From pose a to pose b: k goes from 0 to 1. The camera climbs on long trips.
  function between(a, b, k) {
    if (k >= 1) return b;
    const e = smooth(Math.max(0, k));
    const turn = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
    const lift = Math.sin(Math.PI * e) * Math.min(14, Math.hypot(b.x - a.x, b.y - a.y) * 0.25);
    const out = { heading: a.heading + turn * e };
    for (const key of ['x', 'y', 'dist', 'h', 'focal', 'aim']) out[key] = lerp(a[key], b[key], e);
    out.h += lift;
    return out;
  }

  const api = { SHOTS, DURATION, shotAt, pose, adPose, between };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Flyover = api;
})(this);
