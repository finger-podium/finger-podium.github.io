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

  // chase: the pose of the race camera behind the player, who stands at `s`.
  function pose(t, chase, portrait, s = 0) {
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
    if (id === 'boards') {
      const p = Track.pointAt(lerp(8, 30, k), 4.7);
      return {
        x: p.x, y: p.y, heading: p.heading - (portrait ? 0.75 : 0.85), dist: 11,
        h: lerp(3.2, 2.2, k), focal: portrait ? 175 : 160, aim: portrait ? 0.6 : 0.62,
      };
    }
    const e = smooth(k);
    const p = Track.pointAt(s, 0);
    return {
      x: lerp(p.x, chase.x, e), y: lerp(p.y, chase.y, e),
      heading: chase.heading - 1.1 * (1 - e),
      dist: lerp(28, chase.dist, e), h: lerp(15, chase.h, e),
      focal: lerp(170, chase.focal, e), aim: lerp(0.6, chase.aim, e),
    };
  }

  const api = { SHOTS, DURATION, shotAt, pose };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Flyover = api;
})(this);
