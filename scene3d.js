// Small pinhole camera for the events held on the infield. The camera looks
// towards +z; x grows to the right and h is the height above the ground.
(function (root) {
  'use strict';

  const NEAR = 0.5;

  function create(view) {
    const { ctx, rect } = view;
    const camera = { x: 0, h: 2, z: 0, focal: 160 };
    const horizon = () => view.layout.horizon;

    // World point -> screen position and pixels per meter; null behind the camera.
    function project(x, h, z) {
      const d = z - camera.z;
      if (d < NEAR) return null;
      const s = camera.focal / d;
      return { x: view.W / 2 + (x - camera.x) * s, y: horizon() + (camera.h - h) * s, s, d };
    }

    // Filled polygon of [x, h, z] points, clipped against the near plane.
    function poly(points, color) {
      // The margin keeps clipped points projectable despite rounding.
      const near = camera.z + NEAR + 1e-6;
      const out = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        if (a[2] >= near) out.push(a);
        if ((a[2] >= near) !== (b[2] >= near)) {
          const k = (near - a[2]) / (b[2] - a[2]);
          out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, near]);
        }
      }
      if (out.length < 3) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      out.forEach(([x, h, z], i) => {
        const p = project(x, h, z);
        if (i) ctx.lineTo(Math.round(p.x), Math.round(p.y));
        else ctx.moveTo(Math.round(p.x), Math.round(p.y));
      });
      ctx.closePath();
      ctx.fill();
    }

    // Pixel disc.
    function disc(cx, cy, radius, color) {
      const r = Math.max(0.5, radius);
      const from = Math.round(cy - r), to = Math.round(cy + r);
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let y = from; y < to; y++) {
        const half = Math.sqrt(Math.max(0, r * r - (y + 0.5 - cy) ** 2));
        ctx.rect(Math.round(cx - half), y, Math.round(half * 2), 1);
      }
      ctx.fill();
    }

    // Thick pixel line between two screen points.
    function line(x0, y0, x1, y1, size, color) {
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let i = 0; i <= steps; i++) {
        const x = x0 + ((x1 - x0) * i) / steps, y = y0 + ((y1 - y0) * i) / steps;
        rect(x - size / 2, y - size / 2, size, size, color);
      }
    }

    const FANS = ['#e8505b', '#f9d56e', '#4ac6d4', '#f4f4f4', '#8a5cc4', '#f39c4a'];
    const noise = (a, b) => Math.abs(Math.sin(a * 12.9 + b * 78.2) * 43758.5) % 1;

    // Sky, stands on the horizon and a mown grass field.
    function backdrop() {
      const W = view.W, H = view.H, y = horizon();
      const yy = Math.round(y), shift = -camera.x * 2;
      const tall = Math.ceil(Math.max(60, yy) / 24) * 24; // in steps: the horizon moves
      const strip = Backdrops.painted(`track ${tall}`, 480, tall, (p, l) => {
        const H = p.H;
        Backdrops.air(p, l, 480, H - 24, 'sunset', [84, H - 62, 14]);
        for (const [cx, cy, k] of [[60, 0.3, 1], [230, 0.18, 0.8], [390, 0.42, 1.2]]) {
          p.solid(l, CardPaint.any(CardPaint.oval(cx, H * cy, 14 * k, 5 * k), CardPaint.oval(cx + 10 * k, H * cy - 4 * k, 9 * k, 5 * k)), '#ffb0b8', { edge: false });
        }
        Backdrops.skyline(p, l, 480, H - 30, '#4b2a6e', '#ffd070', 13);
        for (const fx of [150, 310, 450]) Backdrops.floodlight(p, l, fx, H - 74, H - 24);
        Backdrops.crowd(p, l, 480, H - 30, H - 3);
        p.rect(l, 0, H - 3, 480, 3, '#fff0d8');
      });
      rect(0, 0, W, H, '#34b456');
      for (let x = -(((-shift % 480) + 480) % 480); x < W; x += 480) view.ctx.drawImage(strip, Math.round(x), yy - strip.height);
      rect(0, y, W, H - y, '#34b456');
      for (let z = Math.floor(camera.z / 8) * 8; z < camera.z + 90; z += 8) { // mow stripes
        poly([[-80, 0, z], [80, 0, z], [80, 0, z + 4], [-80, 0, z + 4]], '#1f9450');
      }
    }

    return { camera, project, poly, disc, line, backdrop };
  }

  root.Scene3d = { create };
})(this);
