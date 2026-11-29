// Browsing the advertising spaces: the drone flies from one to the next, with arrows, and the
// visitor books the one on screen.
(function (root) {
  'use strict';

  const Ads = typeof require === 'function' ? require('./ads.js') : root.Ads;
  const Flyover = typeof require === 'function' ? require('./flyover.js') : root.Flyover;

  const TRIP = 0.7;  // seconds from one space to the next
  const SWIPE = 40;  // CSS px sideways that count as a swipe

  // view: the renderer. book(slot) opens the form; close() leaves the picker.
  function create({ view, touch, book, close }) {
    const count = Ads.SPACES.length;
    let on = false, index = 0, from = null, trip = 0, clock = 0;

    const current = () => Ads.SPACES[index];
    // Where the drone goes for a space. The results banner has no place on the track, so
    // the camera waits at the first arch, behind its picture.
    const target = (slot) => Flyover.adPose(Ads.find(slot) || Ads.ARCHES[0], view.W, view.layout.h);

    function open(slot, pose) {
      on = true;
      index = Math.max(0, Ads.SPACES.findIndex((space) => space.slot === slot));
      from = pose;
      trip = clock = 0;
    }

    // step: -1 for the space before, 1 for the next one.
    function move(step) {
      from = Flyover.between(from, target(current().slot), trip / TRIP);
      index = (index + step + count) % count;
      trip = 0;
    }

    function update(dt) {
      trip = Math.min(TRIP, trip + dt);
      clock += dt;
    }

    function boxes() {
      const { w, h, portrait, top, bottom } = view.layout;
      const tall = portrait ? 28 : 18, wide = portrait ? 34 : 30;
      const base = h - bottom - 4;
      const bookH = portrait ? 26 : 17, closeH = portrait ? 18 : 13;
      const closeY = base - closeH;
      const bookY = closeY - 4 - bookH;
      const bw = Math.min(150, w - 2 * (wide + 12));
      return {
        header: { x: 0, y: 0, w, h: top + (portrait ? 36 : 28) },
        prev: { x: 4, y: bookY - (portrait ? 1 : 0.5), w: wide, h: tall },
        next: { x: w - 4 - wide, y: bookY - (portrait ? 1 : 0.5), w: wide, h: tall },
        book: { x: Math.round((w - bw) / 2), y: bookY, w: bw, h: bookH },
        close: { x: Math.round((w - bw) / 2), y: closeY, w: bw, h: closeH },
      };
    }
    const over = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

    function hovering(x, y) {
      const b = boxes();
      return [b.prev, b.next, b.book, b.close].some((box) => over(box, x, y));
    }

    function click(x, y) {
      const b = boxes();
      if (over(b.prev, x, y)) move(-1);
      else if (over(b.next, x, y)) move(1);
      else if (over(b.book, x, y) || view.advertAt(x, y) === current().slot) book(current().slot);
      else if (over(b.close, x, y)) close();
    }

    // A finger dragged sideways also turns the page. Distances in CSS px.
    function swipe(dx, dy) {
      if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return false;
      move(dx < 0 ? 1 : -1);
      return true;
    }

    function key(e) {
      if (e.code === 'ArrowLeft') move(-1);
      else if (e.code === 'ArrowRight') move(1);
      else if (e.code === 'Enter' || e.code === 'Space') book(current().slot);
      else if (e.code === 'Escape' || e.code === 'KeyM') close();
    }

    function button(box, label, color, size = 1) {
      view.rect(box.x, box.y, box.w, box.h, color);
      view.text(label, box.x + box.w / 2, box.y + Math.floor((box.h - 5 * size) / 2), '#10101c', size, 'center');
    }

    // The results banner, shown as it looks under a final table.
    function drawResultsMock(lit) {
      const { w, h } = view.layout;
      const wide = Math.min(180, w - 16), x = Math.round((w - wide) / 2), y = Math.round(h / 2) - 56;
      view.rect(x, y, wide, 78, '#10101c');
      view.text('FINAL RESULTS', w / 2, y + 7, '#f9d56e', 1, 'center');
      for (let i = 0; i < 5; i++) {
        view.rect(x + 8, y + 19 + i * 11, 10, 6, '#667');
        view.rect(x + 24, y + 19 + i * 11, wide - 70 - ((i * 13) % 30), 6, '#445');
        view.rect(x + wide - 30, y + 19 + i * 11, 22, 6, '#556');
      }
      const banner = { x, y: y + 82, w: wide, h: 18 };
      if (lit) view.rect(banner.x - 2, banner.y - 2, banner.w + 4, banner.h + 4, '#fff');
      button(banner, 'YOUR AD HERE', '#f9d56e');
    }

    function draw(race, now) {
      const { w, h } = view.layout;
      const space = current();
      view.scene(race, now, Flyover.between(from, target(space.slot), trip / TRIP));
      const lit = Math.floor(clock * 3) % 2 === 0;
      const b = boxes();
      if (space.slot === 'results') {
        view.ctx.globalAlpha = 0.6;
        view.rect(0, 0, w, h, '#000');
        view.ctx.globalAlpha = 1;
        drawResultsMock(lit);
      } else {
        // A blinking frame around the space, once the camera gets there.
        const box = trip >= TRIP && lit ? view.advertBox(space.slot) : null;
        if (box) {
          const x = box.x - 3, y = box.y - 3, bw = box.w + 6, bh = box.h + 6;
          for (const edge of [[x, y, bw, 2], [x, y + bh - 2, bw, 2], [x, y, 2, bh], [x + bw - 2, y, 2, bh]]) {
            view.rect(...edge, '#5be37d');
          }
        }
      }
      view.rect(b.header.x, b.header.y, b.header.w, b.header.h, '#10101c');
      const head = view.layout.top + (view.layout.portrait ? 8 : 5);
      view.text('CHOOSE YOUR AD SPACE', w / 2, head, '#f9d56e', 2, 'center');
      view.text(`${index + 1}/${count} - ${space.name}`, w / 2, head + (view.layout.portrait ? 17 : 14), '#fff', 1, 'center');
      view.ctx.globalAlpha = 0.75;
      view.rect(0, b.book.y - 6, w, h - b.book.y + 6, '#10101c');
      view.ctx.globalAlpha = 1;
      button(b.prev, '<', '#f9d56e', 3);
      button(b.next, '>', '#f9d56e', 3);
      button(b.book, touch() ? 'BOOK THIS SPACE' : 'BOOK THIS SPACE - ENTER', '#5be37d');
      button(b.close, touch() ? 'CLOSE' : 'CLOSE - ESC', '#9ab');
    }

    return {
      open, move, update, draw, click, key, swipe, hovering, boxes,
      shut: () => { on = false; },
      isOpen: () => on,
      slot: () => current().slot,
    };
  }

  const api = { create, TRIP };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AdPicker = api;
})(this);
