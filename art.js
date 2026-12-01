// Pixel illustrations for the title and event screens. Everything is painted by code,
// so there are no image files to load.
(function (root) {
  'use strict';

  const HAIR = '#3a2418';

  function createArt(view, avatar, Countries) {
    const { rect, text } = view;
    const painted = new Map(); // card pictures already painted, by event and size

    // The picture of an event (card-art.js) filling w x h px with its corner at (x, y).
    function event(id, x, y, w, h) {
      const key = `${id} ${w}x${h}`;
      let picture = painted.get(key);
      if (!picture) {
        picture = document.createElement('canvas');
        picture.width = w;
        picture.height = h;
        const pen = picture.getContext('2d');
        root.CardArt.render(id, w, h).forEach((color, i) => {
          pen.fillStyle = color;
          pen.fillRect(i % w, Math.floor(i / w), 1, 1);
        });
        painted.set(key, picture);
      }
      view.ctx.imageSmoothingEnabled = false;
      view.ctx.drawImage(picture, Math.round(x), Math.round(y), w, h);
    }

    // Three runners on the podium, centred on cx and standing on baseY.
    // size: {step, height, scale}: step width, winner step height and runner scale.
    function podium(cx, baseY, size, winner, now) {
      const { step, height, scale } = size;
      const others = ['BRA', 'JAM', 'ARG'].filter((id) => id !== winner);
      const places = [
        { place: '2', dx: -1, h: Math.round(height * 0.7), color: '#c9d1dc', country: others[0] },
        { place: '1', dx: 0, h: height, color: '#f9d56e', country: winner },
        { place: '3', dx: 1, h: Math.round(height * 0.5), color: '#d08a52', country: others[1] },
      ];
      // Confetti keeps falling over the whole podium.
      const tall = height + Math.round(66 * scale);
      const colors = ['#f9d56e', '#5be37d', '#e8505b', '#74acdf', '#f4f4f4'];
      for (let i = 0; i < 28; i++) {
        const fall = (i * 29 + (now / 40) * (1 + (i % 3) * 0.4)) % tall;
        const drift = Math.sin(now / 500 + i) * 3;
        rect(cx - step * 1.5 + ((i * 47) % (step * 3)) + drift, baseY - tall + fall, 2, 2, colors[i % colors.length]);
      }
      places.forEach((p, i) => {
        const x = Math.round(cx + p.dx * step - step / 2);
        const mix = root.CardPaint.mix;
        rect(x - 1, baseY - p.h - 1, step + 1, p.h + 1, '#180a28');
        rect(x, baseY - p.h, step - 1, p.h, p.color);
        for (let v = Math.round(p.h * 0.55); v < p.h; v++) {
          for (let u = v % 2; u < step - 1; u += 2) rect(x + u, baseY - p.h + v, 1, 1, mix(p.color, '#5a2060', 0.4));
        }
        rect(x + step - 5, baseY - p.h, 4, p.h, mix(p.color, '#5a2060', 0.35));
        rect(x, baseY - p.h, step - 1, 2, mix(p.color, '#fff6d8', 0.7));
        text(p.place, x + step / 2, baseY - p.h + Math.max(3, Math.floor((p.h - 10) / 2)), '#14142a', 2, 'center');
        const look = {
          skin: ['#c98a5c', '#e0a070', '#8d5a3b'][i], hair: ['#6b3e1d', HAIR, '#0d0a08'][i],
          kit: Countries.byId(p.country).kit, name: '', number: p.place,
          country: p.country, headband: i === 1,
        };
        const sway = Math.sin(now / 700 + i * 2) * 0.3;
        avatar.draw(view.ctx, x + step / 2, baseY - p.h, scale, look,
          { speed: 0, cycle: 0, air: false }, Math.PI + sway);
      });
      rect(cx - step * 1.6, baseY, step * 3.2, 2, '#180a28');
    }

    return { event, podium };
  }

  root.Art = { createArt };
})(this);
