// Weightlifting art: the hall and the platform. The lifter and the barbell are the
// athlete model of avatar.js.
//
// The platform is drawn in "stage" units: x = 0 is its middle and the lifter's feet are
// at y = FLOOR. The screen decides where the stage goes and its scale.
(function (root) {
  'use strict';

  const FLOOR = 150;
  const OUTLINE = '#14101c';

  function create(view) {
    const { rect, text, ctx } = view;

    // Crowd, wall trim and floor over the whole screen; `ground` is the screen y of the trim.
    function hall(ground) {
      const { W, H } = view;
      const wall = Backdrops.arena(W, ground + 2);
      rect(0, 0, W, H, '#0a0824');
      ctx.drawImage(wall, 0, Math.round(ground + 2) - wall.height);
      ctx.drawImage(Backdrops.floor(W, H - ground - 2, 'gym'), 0, Math.round(ground + 2));
    }

    function platform(width = 200) {
      const left = -width / 2, side = width * 0.17, top = FLOOR - 8;
      rect(left - side - 1, top - 1, width + side * 2 + 2, 24, '#180a28');
      rect(left, top, width, 22, '#d0803e');
      rect(left, top, width, 3, '#ffd090');
      for (let x = left + 12; x < left + width; x += 14) rect(x, top + 3, 1, 16, '#a85c30');
      rect(left, top + 19, width, 3, OUTLINE);
      for (const x of [left, -left - side]) {
        rect(x, top, side, 22, '#4b3a80');
        rect(x, top, side, 3, '#8a78c0');
      }
    }

    return { hall, platform };
  }

  root.LiftArt = { create, FLOOR };
})(this);
