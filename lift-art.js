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
      rect(0, 0, W, H, '#1b1830');
      rect(0, 0, W, ground + 2, '#221e3d');
      const shades = ['#3a3560', '#453d6e', '#32305a', '#514574', '#3d3a66'];
      for (let row = 0, y = ground - 6; y > 30; row++, y -= 7) {
        for (let x = (row % 2) * 4; x < W; x += 8) rect(x, y, 4, 4, shades[(x * 7 + y * 13) % 5]);
      }
      rect(0, ground, W, 4, '#c9a227');
      rect(0, ground + 4, W, H - ground - 4, '#4a3a33');
    }

    function platform(width = 200) {
      const left = -width / 2, side = width * 0.17, top = FLOOR - 8;
      rect(left, top, width, 22, '#a9743f');
      rect(left, top, width, 3, '#c98f55');
      rect(left, top + 19, width, 3, OUTLINE);
      rect(left, top, side, 22, '#2b2733');
      rect(-left - side, top, side, 22, '#2b2733');
    }

    return { hall, platform };
  }

  root.LiftArt = { create, FLOOR };
})(this);
