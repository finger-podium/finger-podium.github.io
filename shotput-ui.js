// Shot put screen: circle gesture, throwing circle, flying shot and results.
(function (root) {
  'use strict';

  const BOARD_DELAY = 1.8;
  const GUARD = 0.6;
  const ARROWS = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];

  function create({ view, mobile, shell }) {
    const { ctx, rect, text } = view;
    const scene = Scene3d.create(view);
    const ui = FieldUi.create({ view, mobile, shell });
    const avatar = Avatar.createAvatar(Countries, Font, 4);
    let contest = null, finger = null, trail = [], nextArrow = 0, turn = 0, power = 0;
    let record = null;
    const listen = Cues.create('shotPut');
    let turns = 0; // whole turns of the thrower heard so far
    try { record = Number(localStorage.getItem('shotput.best')) || null; } catch (_) {}

    let inGreen = false; // the athlete is facing the sector, and the phone said so

    // The athlete stays facing where he was at the release, and the shot leaves that way.
    function release(p, facing) {
      mobile.buzz(0);
      turn = facing;
      ShotPut.throwShot(contest, p, (facing * 180) / Math.PI);
    }
    const spin = new Spin.SpinDetector(({ power: p, facing }) => release(p, facing));

    function newAttempt() {
      spin.reset();
      finger = null; trail = []; nextArrow = 0; turn = 0; power = 0; inGreen = false;
    }

    function start(profile) {
      contest = ShotPut.createContest({
        difficulty: profile.difficulty, country: profile.country, playerName: profile.name.trim(),
        edge: profile.edge,
      });
      spin.cfg.spinSpeed = ShotPut.SPIN_SPEED[contest.difficulty] || ShotPut.SPIN_SPEED.normal;
      newAttempt();
    }

    const resultsShown = () => contest.phase === 'landed' && contest.time > BOARD_DELAY;
    // 'win' or 'loss' while the final table is up, otherwise null.
    function outcome() {
      if (!resultsShown() || !ShotPut.isOver(contest)) return null;
      const first = ShotPut.standings(contest)[0];
      return first.isPlayer && ShotPut.best(first) ? 'win' : 'loss';
    }
    const medal = () => (outcome() === null || !ShotPut.best(contest.player) ? null
      : Career.forPlace(ShotPut.standings(contest).indexOf(contest.player)));
    const summary = () => (outcome() === null ? null : {
      place: ShotPut.standings(contest).indexOf(contest.player), mark: ShotPut.best(contest.player),
    });
    const resultsReady = () => resultsShown() && contest.time > BOARD_DELAY + GUARD;

    // ---------- Input ----------

    function feed(dx, dy, t) {
      if (contest.phase !== 'spin' || (!dx && !dy)) return;
      ShotPut.begin(contest);
      spin.feed(dx, dy, t);
      trail.push({ x: spin.x, y: spin.y, t });
    }

    // The last finger to touch draws.
    function down(p) {
      if (!p.mouse) finger = p.id;
    }
    function move(p) {
      // One finger draws the circles; the trackpad pointer needs no button.
      if (p.mouse ? shell.locked() : p.id === finger) feed(p.dx, p.dy, p.t);
    }
    function up(p) {
      if (p.id !== finger) return;
      finger = null;
      if (contest.phase === 'spin') spin.lift(p.t);
    }
    // Lifts are not reported while paused.
    function pause() {
      finger = null;
    }
    const wheel = (dx, dy, t) => feed(dx, dy, t);

    function advance() {
      if (ShotPut.isOver(contest)) shell.restart();
      else {
        ShotPut.nextAttempt(contest);
        newAttempt();
        shell.relock();
      }
    }

    function key(e) {
      if (resultsShown()) {
        if (e.code === 'Enter' && resultsReady()) advance();
        else if (e.code === 'KeyM' || e.code === 'Escape') shell.exit();
        return;
      }
      // Keyboard fallback: arrows in clockwise order, then Space.
      if (ARROWS.includes(e.code)) {
        e.preventDefault();
        if (contest.phase !== 'spin' || e.code !== ARROWS[nextArrow]) return;
        nextArrow = (nextArrow + 1) % ARROWS.length;
        ShotPut.begin(contest);
        spin.drive(Math.PI / 2, 1, 0.035);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (spin.turned > 0) release(spin.power, spin.angle);
      }
    }

    function click(x, y, pointerType) {
      if (resultsShown()) {
        if (!resultsReady()) return;
        const boxes = shell.resultsBoxes();
        if (shell.over(boxes.retry, x, y)) advance();
        else if (shell.over(boxes.menu, x, y)) shell.exit();
      } else if (pointerType !== 'mouse') {
        if (shell.over(shell.quitBox(), x, y)) shell.exit();
      } else if (!shell.locked()) shell.relock();
    }

    // ---------- Simulation ----------

    function update(dt) {
      if (contest.phase === 'spin') {
        spin.update(dt);
        const full = Math.floor(spin.turned / (Math.PI * 2));
        if (full > turns) shell.effect('whoosh'); // one more turn
        turns = full;
        power = spin.power;
        // The thrower spins at his own pace while the circles go on.
        turn += (spin.angle - turn) * Math.min(1, dt * 30);
        // The phone vibrates only while he turns past the green sector.
        const speed = spin.cfg.spinSpeed * spin.momentum * (0.75 + 0.25 * spin.power); // turns per second
        const green = spin.turned >= Math.PI * 2 && speed > 0.15 && onTarget();
        if (green && !inGreen) {
          const left = ShotPut.sector(contest) - spin.direction * facingOff(); // degrees of green ahead
          mobile.buzz(Math.round(Math.max(60, Math.min(600, (left / 360 / speed) * 1000))));
        } else if (!green && inGreen) mobile.buzz(0);
        inGreen = green;
      }
      const before = contest.phase;
      ShotPut.step(contest, dt);
      for (const name of listen(contest, dt, contest.pigeons)) shell.effect(name);
      if (before !== 'landed' && contest.phase === 'landed') {
        const { mark } = contest.result;
        if (mark !== null && (!record || mark > record)) {
          record = mark;
          shell.save('shotput.best', record);
        }
      }
      if (resultsShown()) shell.unlock();
    }

    // ---------- Drawing ----------

    function field() {
      const { poly, project } = scene;
      scene.backdrop();
      const edge = Math.tan((ShotPut.sector(contest) * Math.PI) / 180);
      poly([[0, 0, 1.2], [-26 * edge, 0, 27], [26 * edge, 0, 27]], '#4fae52');
      for (const side of [-edge, edge]) { // sector lines
        poly([[-0.05, 0, 1.2], [0.05, 0, 1.2], [side * 26 + 0.12, 0, 27], [side * 26 - 0.12, 0, 27]], '#f4f4f4');
      }
      const arc = (radius, thick, color) => {
        const half = ShotPut.sector(contest), step = half / 5;
        for (let a = -half; a < half - 0.01; a += step) {
          const at = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, 0, Math.cos(deg * Math.PI / 180) * r];
          poly([at(a, radius), at(a + step, radius), at(a + step, radius + thick), at(a, radius + thick)], color);
        }
      };
      for (let m = 10; m <= 22; m += 2) arc(m, 0.1, '#cfe8cf');
      const rivals = contest.athletes.filter((a) => !a.isPlayer);
      const leader = Math.max(0, ...rivals.map((a) => ShotPut.best(a) || 0));
      if (leader) arc(leader, 0.22, '#f9d71c'); // mark to beat
      for (const side of [-1, 1]) {
        let above = Infinity; // top of the previous (nearer) sign
        for (let m = 10; m <= 22; m += 2) {
          // Signs stand 30 degrees out at every level, where phones can still see them.
          const p = project(side * (m / Math.sqrt(3) + 0.6), 0.6, m * 0.87);
          if (!p || p.s < 3 || p.y > above - 10) continue; // far signs would pile up
          above = p.y;
          const w = String(m).length * 4 + 1;
          rect(p.x - w / 2, p.y - 1, w, 7, '#f4f4f4');
          text(m, p.x, p.y, '#14142a', 1, 'center');
        }
      }
    }

    function throwingCircle() {
      const ring = (r, color) => {
        const points = [];
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          points.push([Math.cos(a) * r, 0, Math.sin(a) * r]);
        }
        scene.poly(points, color);
      };
      ring(1.2, '#f4f4f4');
      ring(1.08, '#9a9aaa');
    }

    function thrower() {
      const feet = scene.project(0, 0, 0);
      if (!feet) return;
      const holding = !contest.shot;
      const country = Countries.byId(contest.player.country);
      const look = {
        skin: '#e0a070', hair: '#3a2418', kit: country.kit, name: contest.player.name === 'YOU' ? '' : contest.player.name,
        number: '10', country: country.id, headband: true,
      };
      const scale = feet.s / 40;
      ctx.globalAlpha = 0.35;
      rect(feet.x - 11 * scale, feet.y - 2 * scale, 22 * scale, 4 * scale, '#000');
      ctx.globalAlpha = 1;
      avatar.draw(ctx, feet.x, feet.y, scale, look,
        { speed: 0, cycle: 0, air: !holding, hold: holding }, turn);
    }

    // Where along its flight the shot is; one stopped by a pigeon ends where they met.
    function flown() {
      const { shot } = contest;
      const k = contest.phase === 'flight' ? contest.time / ShotPut.FLIGHT_TIME : 1;
      return shot.hit ? Math.min(k, shot.hit.k) : k;
    }
    // Seconds since the shot met the pigeon, or null.
    function struck() {
      const { shot } = contest;
      if (!shot || !shot.hit) return null;
      if (contest.phase === 'landed') return ShotPut.FALL_TIME + contest.time;
      const t = contest.time - shot.hit.k * ShotPut.FLIGHT_TIME;
      return t < 0 ? null : t;
    }

    // A pigeon in profile, wings beating, `size` pixels long.
    function pigeon(x, y, size, dir, beat) {
      const u = Math.max(1, size / 9);
      const box = (dx, dy, w, h, color) => rect(x + (dir > 0 ? dx : -dx - w) * u, y + dy * u, w * u, h * u, color);
      const up = Math.sin(beat);
      box(-4.5, -2, 8, 4, '#14101c');
      box(-4, -1.5, 7, 3, '#9aa3b8');
      box(-6.5, -1, 3, 1.5, '#5a6078');          // tail
      box(2, -3.5, 3.5, 3.5, '#14101c');
      box(2.5, -3, 2.5, 2.5, '#6f7894');         // head
      box(3.8, -2.4, 0.8, 0.8, '#14101c');
      box(5, -2, 1.8, 0.9, '#f2a23c');           // beak
      box(1.5, -0.8, 1.8, 1.6, '#4a9a8a');       // neck sheen
      for (let i = 0; i < 4; i++) { // the wing, over or under the body
        box(-2.5 + i * 0.4 - i * 0.2, up > 0 ? -2 - (i + 1) * up * 1.5 : 0.5 - i * up * 1.5, 4.5 - i, 1.6, i > 1 ? '#5a6078' : '#c8cede');
      }
    }
    function pigeons() {
      const hit = struck();
      contest.pigeons.forEach((p, i) => {
        const mine = hit !== null && contest.shot.hit.pigeon === i;
        const when = mine ? contest.air - hit : contest.air;
        let x = ShotPut.pigeonX(p, when), y = p.y + Math.sin(contest.air * 3 + i) * 0.1, dir = p.dir;
        if (mine) { x += dir * hit * 3.5; y += hit * 2.5; } // flies off, startled
        const at = scene.project(x, y, p.z);
        if (!at || at.s < 4) return;
        pigeon(at.x, at.y, Math.min(30, at.s * 0.95), dir, contest.air * (mine ? 40 : 14) + i * 2);
      });
      if (hit === null || hit > 1.4) return;
      const where = ShotPut.along(contest.shot, contest.shot.hit.k);
      const at = scene.project(where.x, where.y, where.z);
      if (!at) return;
      ctx.globalAlpha = Math.max(0, 1 - hit / 1.4);
      for (let i = 0; i < 12; i++) { // feathers
        const a = i * 2.1, far = hit * (12 + (i % 4) * 8);
        rect(at.x + Math.cos(a) * far + Math.sin(hit * 9 + i) * 3, at.y + Math.sin(a) * far * 0.7 + hit * hit * 14, 3, 2, i % 3 ? '#e8ecf4' : '#9aa3b8');
      }
      ctx.globalAlpha = 1;
    }

    function flyingShot() {
      const { shot } = contest;
      const k = flown();
      const at = ShotPut.along(shot, k);
      const hit = struck();
      const x = at.x, z = at.z;
      const h = hit === null ? at.y : Math.max(0.1, at.y - 4.9 * hit * hit); // drops dead
      const ground = scene.project(x, 0, z);
      if (ground) {
        ctx.globalAlpha = 0.35;
        scene.disc(ground.x, ground.y, Math.max(1.5, 0.14 * ground.s), '#000');
        ctx.globalAlpha = 1;
      }
      const p = scene.project(x, Math.max(0.1, h), z);
      if (p) {
        const r = Math.max(2, 0.13 * p.s);
        scene.disc(p.x, p.y, r + 1, '#14101c');
        scene.disc(p.x, p.y, r, '#8890a0');
        rect(p.x - r * 0.4, p.y - r * 0.6, r * 0.4, r * 0.4, '#e8ecf4');
      }
      if (!shot.hit && contest.phase === 'landed' && contest.time < 0.7 && ground) { // dust
        for (let i = 0; i < 20; i++) {
          const a = i * 2.4, spread = contest.time * (14 + (i % 5) * 6);
          rect(ground.x + Math.cos(a) * spread, ground.y - Math.abs(Math.sin(a)) * spread * 0.6, 2, 2, '#8a6a3a');
        }
      }
    }

    function drawScene() {
      const cam = scene.camera;
      const flying = contest.shot && contest.phase !== 'spin';
      const k = flying ? flown() : 0;
      // The camera stays behind the thrower, then chases the shot. When the shot goes
      // the wrong way it backs off instead, to show where it ends up.
      const arc = flying ? Math.sin(Math.PI * Math.min(1, k)) : 0;
      cam.z = -4.4;
      cam.x = 0;
      cam.h = 2.3 + arc * 2;
      if (flying && contest.shot.foul) {
        const { side, forward } = contest.shot;
        cam.z -= (Math.max(0, -forward) + Math.abs(side) * 0.8) * k;
        cam.x = side * k * 0.3;
      } else if (flying) {
        cam.z += Math.max(0, contest.shot.forward * k - 5);
        cam.x = contest.shot.side * k * 0.8;
      }
      field();
      throwingCircle();
      pigeons();
      const aiming = contest.phase === 'spin' && contest.started;
      if (aiming) aimPath(false);
      if (cam.z < -1) thrower();
      if (aiming) aimPath(true);
      if (flying) flyingShot();
    }

    // Degrees the athlete is turned away from the field, -180..180.
    function facingOff() {
      const degrees = (spin.angle * 180) / Math.PI;
      return degrees - 360 * Math.round(degrees / 360);
    }
    const onTarget = () => Math.abs(facingOff()) <= ShotPut.sector(contest);

    // Where the shot would go if thrown now, seen from above: the field is up, the sector
    // green, and the needle turns with the athlete.
    function dialBox() {
      const { w: W, h: H, portrait } = view.layout;
      return portrait ? { x: 34, y: Math.round(H * 0.79), r: 26 } : { x: 34, y: Math.round(H * 0.55), r: 24 };
    }
    function drawDial() {
      const { x, y, r } = dialBox();
      const at = (deg, d) => [x + Math.sin((deg * Math.PI) / 180) * d, y - Math.cos((deg * Math.PI) / 180) * d];
      const wedge = (from, to, d, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let i = 0; i <= 12; i++) ctx.lineTo(...at(from + ((to - from) * i) / 12, d));
        ctx.closePath();
        ctx.fill();
      };
      const half = ShotPut.sector(contest), good = onTarget();
      scene.disc(x, y, r + 3, good ? '#5be37d' : '#14101c');
      scene.disc(x, y, r + 1, '#10101c');
      wedge(-half, half, r, good ? '#3fbf5f' : '#2f6b3d');
      const tip = at(facingOff(), r - 1);
      scene.line(x, y, tip[0], tip[1], 3, good ? '#fff' : '#e8505b');
      scene.disc(tip[0], tip[1], 3.5, good ? '#fff' : '#e8505b');
      scene.disc(x, y, 3, '#f4f4f4');
      text(good ? 'NOW!' : 'AIM', x, y + r + 7, good ? '#5be37d' : '#fff', 1, 'center');
    }

    // The same in the stadium: the flight the shot would take if thrown now, dotted, over its
    // shadow on the grass. `ahead` picks the dots in front of the athlete or behind him.
    function aimPath(ahead) {
      const rad = (facingOff() * Math.PI) / 180;
      if ((Math.cos(rad) >= 0) !== ahead) return;
      const color = onTarget() ? '#5be37d' : '#e8505b';
      const reach = ShotPut.reach(spin.power);
      for (let i = 2; i <= 14; i++) {
        const k = i / 16, d = reach * k;
        const x = Math.sin(rad) * d, z = Math.cos(rad) * d;
        const ground = scene.project(x, 0, z);
        if (ground) {
          const size = Math.max(1, 0.12 * ground.s);
          rect(ground.x - size / 2, ground.y - size / 4, size, size / 2, '#2c6b33');
        }
        const p = scene.project(x, 1.9 * (1 - k) + Math.sin(Math.PI * k) * reach * 0.2, z);
        if (!p) continue;
        const r = Math.max(1.5, Math.min(4, 0.09 * p.s));
        scene.disc(p.x, p.y, r + 1, '#14101c');
        scene.disc(p.x, p.y, r, color);
      }
    }

    // The path of the finger, so the player sees the circles being drawn.
    function drawTrail(now) {
      trail = trail.filter((p) => now - p.t < 450);
      if (!trail.length) return;
      const head = trail[trail.length - 1];
      let cx = 0, cy = 0;
      for (const p of trail) { cx += p.x / trail.length; cy += p.y / trail.length; }
      const { w: W, h: H, portrait } = view.layout;
      const ox = portrait ? W / 2 : W - 52, oy = portrait ? H * 0.82 : H * 0.7;
      const clamp = (v) => Math.max(-36, Math.min(36, v * 0.3));
      for (const p of trail) {
        const size = p === head ? 5 : 2;
        rect(ox + clamp(p.x - cx) - size / 2, oy + clamp(p.y - cy) - size / 2, size, size,
          p === head ? '#fff' : '#f9d56e');
      }
    }

    function draw(now) {
      drawScene();
      if (resultsShown()) {
        const table = ShotPut.standings(contest);
        const over = ShotPut.isOver(contest);
        const { mark, reason } = contest.result;
        ui.results({
          title: !over ? (mark === null ? `${reason}!` : `${mark.toFixed(2)} M`)
            : !ShotPut.best(table[0]) ? 'NO WINNER' : table[0].isPlayer ? 'YOU WIN!' : `${table[0].name} WINS!`,
          role: 'THROWER', table,
          columns: {
            labels: ['T1', 'T2', 'T3'], width: 24,
            cell(a, i) {
              const m = a.marks[i];
              return [m === undefined ? '-' : m === null ? 'X' : m.toFixed(1), m != null && m === ShotPut.best(a)];
            },
          },
          note: over ? `YOUR RECORD ${record ? record.toFixed(2) : '--'} M` : `ROUND ${contest.attempt + 1}/${ShotPut.ATTEMPTS}`,
          next: over ? 'RETRY' : 'NEXT THROW',
        });
        return;
      }
      const { w: W, horizon } = view.layout;
      const left = Math.max(0, ShotPut.TIME_LIMIT - (contest.phase === 'spin' && contest.started ? contest.time : 0));
      ui.topLeft(`THROW ${contest.attempt + 1}/${ShotPut.ATTEMPTS}`, `BEST ${record ? record.toFixed(2) : '--'}`);
      if (contest.phase === 'spin') {
        ui.topRight(`TIME ${left.toFixed(1)}`, '');
        shell.power(power);
        drawTrail(now);
        if (contest.started) drawDial();
        if (!contest.started) {
          const y = Math.round(view.H * (view.layout.portrait ? 0.72 : 0.8)); // below the circle
          const lines = mobile.isTouch()
            ? ['DRAW CIRCLES TO SPIN', 'SWIPE UP WHEN IT TURNS GREEN']
            : ['MOVE IN CIRCLES TO SPIN', 'SWIPE UP WHEN IT TURNS GREEN'];
          if (contest.pigeons.length) lines.push('DO NOT HIT THE PIGEONS');
          ui.lines(lines, y);
        } else if (!spin.circling && spin.idle > 0.6 && left >= 3) {
          text('KEEP SPINNING!', W / 2, horizon - 32, '#e8505b', 2, 'center');
        } else if (power > 0.55 || left < 3) {
          const good = onTarget();
          text(good ? 'SWIPE UP!' : 'WAIT FOR GREEN', W / 2, horizon - (good ? 34 : 30), good ? '#5be37d' : '#fff',
            good ? 3 : 2, 'center');
        }
      } else if (contest.phase === 'flight') {
        if (struck() !== null) text('PIGEON! NO MARK', W / 2, horizon - 30, '#e8505b', 2, 'center');
        else if (contest.shot.foul && !contest.shot.hit) text(contest.shot.wrongWay ? 'WRONG WAY!' : 'OUT OF THE SECTOR', W / 2, horizon - 30, '#e8505b', 2, 'center');
      } else {
        const { mark, reason } = contest.result;
        ui.shade(W / 2 - 66, horizon - 40, 132, 27);
        text(mark === null ? `${reason}!` : `${mark.toFixed(2)} M`, W / 2, horizon - 34,
          mark === null ? '#e8505b' : '#f9d56e', 3, 'center');
      }
      ui.footer(true);
    }

    const peek = () => ({ contest, spin });

    return { peek, lock: true, start, update, draw, key, click, down, move, up, wheel, pause, resultsShown, outcome, medal, summary };
  }

  root.ShotPutUi = { create };
})(this);
