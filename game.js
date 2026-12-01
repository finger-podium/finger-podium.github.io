// Game shell: input, state machine, HUD and main loop.
(function () {
  'use strict';

  const canvas = document.getElementById('game');
  const view = Renderer.createRenderer(canvas, Track, Race, Countries, Font, Avatar, Layout);
  const menu = Menu.createMenu(view, Avatar.createAvatar(Countries, Font, 4), Countries, Font);
  const { text, rect, ctx } = view;
  const art = Art.createArt(view, Avatar.createAvatar(Countries, Font, 4), Countries);
  // TEMPORARY, remove before launch: "?debug" in the address plays any event without limits
  // or rewards. Nothing is locked or worn out, and no medals or records are saved.
  const freePlay = new URLSearchParams(location.search).has('debug');
  // Training bars and medals, kept between visits.
  const store = {
    career: null,
    save: () => save('career', JSON.stringify(store.career)),
  };
  try { store.career = Career.create(JSON.parse(localStorage.getItem('career'))); } catch (_) {}
  if (!store.career) store.career = Career.create();
  // The history of the player, from which the endings are told. Debug play leaves none.
  let storage = null;
  try { storage = window.localStorage; } catch (_) {}
  store.journal = storage && !freePlay ? Journal.create({
    storage, random: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
  }) : null;
  const heroLook = () => ({
    skin: '#e0a070', hair: '#3a2418', kit: Countries.byId(profile.country).kit,
    name: profile.name, number: '10', country: profile.country, headband: true,
  });
  const endingUi = EndingsUi.create({ view, avatar: Avatar.createAvatar(Countries, Font, 4), look: heroLook, effect: (n) => sound.effect(n) });
  const home = Home.createHome(view, art, () => store.career.medals,
    (id) => (!freePlay && Career.EVENTS[id] ? Career.needs(store.career, id) : []).map((n) => ({ ...n, min: Career.MIN })));
  // The form of the athlete; in debug mode always that of a new one.
  const edgeFor = (id) => Career.edge(freePlay ? Career.create() : store.career, id);
  const careerUi = CareerUi.create({
    view, store, avatar: Avatar.createAvatar(Countries, Font, 4),
    look: () => ({
      skin: '#e0a070', hair: '#3a2418', kit: Countries.byId(profile.country).kit,
      name: profile.name, number: '10', country: profile.country, headband: true,
    }),
  });
  // Small screens for the pictures of "how to play".
  const camera = () => {
    const small = document.createElement('canvas');
    return { canvas: small, view: Renderer.createRenderer(small, Track, Race, Countries, Font, Avatar, Layout) };
  };
  const howto = HowTo.create({
    view, camera,
    play: Demos.create({
      camera,
      avatar: () => Avatar.createAvatar(Countries, Font, 4),
      screens: {
        longJump: LongJumpUi, shotPut: ShotPutUi, archery: ArcheryUi, boxing: BoxingUi,
        weightlifting: WeightliftingUi,
      },
    }),
  });
  let awarded = null; // medal of the final table on screen: {medal, fresh}

  let state, race, starter, resultsAt, jumps, lastSource;
  let introTime = 0; // seconds into the drone shots before an event
  let stage = null; // what the stadium shows in them; null in the other venues
  const venues = Venues.create({
    view,
    avatar: Avatar.createAvatar(Countries, Font, 4),
    // Lane 2 is the player's; the others lend their colors to the people around.
    athlete: (who) => Avatar.lookFor(race.runners[who ? [0, 1, 3, 4, 5][(who - 1) % 5] : race.player.lane], Countries),
  });
  let howtoTime = 0; // seconds the "how to play" cards have been up
  const HOWTO_GUARD = 0.4; // a double tap that skips the intro does not press "ready"
  let eventId = 'hurdles400';
  let debug = false;
  let best = null;
  const profile = { name: '', country: 'ARG', difficulty: 'normal' };
  try {
    profile.name = Font.cleanName(localStorage.getItem('hurdles.name'));
    profile.country = Countries.byId(localStorage.getItem('hurdles.country')).id;
    profile.difficulty = localStorage.getItem('hurdles.level') || 'normal';
    best = Number(localStorage.getItem('hurdles.best400v2')) || null;
  } catch (_) {}
  if (!Race.DIFFICULTY[profile.difficulty]) profile.difficulty = 'normal';
  const save = (key, value) => { try { localStorage.setItem(key, String(value)); } catch (_) {} };

  const detector = new Gestures.GestureDetector((kind, source) => {
    lastSource = kind;
    if (state !== 'event') jump();
    else if (active.flick) active.flick(source);
  });
  try {
    detector.naturalScroll = localStorage.getItem('hurdles.natural') !== '0';
  } catch (_) {}

  const mobile = Mobile.createMobile({ canvas, detector, Font, Layout });
  const sound = Sound.createAudio();
  const settings = { music: true, language: 'es' };
  try {
    settings.music = localStorage.getItem('finger.music') !== '0';
    settings.language = localStorage.getItem('finger.language') || 'es';
  } catch (_) {}
  I18n.set(settings.language);
  settings.language = I18n.language;
  I18n.apply(document);
  sound.enableMusic(settings.music);
  let heard = null; // outcome the crowd has already reacted to
  sound.unlock(); // heard right away where the browser allows it

  // Where it does not, "tap to start" covers the title until the first tap or key,
  // which is consumed: it starts the sound and presses nothing.
  const splash = document.getElementById('splash');
  let splashPressed = false;
  const closeSplash = () => { splash.hidden = true; };
  splash.hidden = !sound.blocked();
  splash.addEventListener('pointerdown', () => { splashPressed = true; });
  splash.addEventListener('click', closeSplash);
  window.addEventListener('keydown', (e) => {
    if (splash.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeSplash();
  }, true);

  function drawSplash(now) {
    const { w: W, h: H } = view.layout;
    const { title, podium: { cx, base, ...size }, modes } = Home.titleBoxes(view.layout);
    Backdrops.stadium(view, base + 4);
    for (const line of title) {
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [-2, 2], [2, 2], [0, 3]]) text(line.text, line.x + dx, line.y + dy, '#180a28', line.size, 'center');
      text(line.text, line.x, line.y, '#ffd23f', line.size, 'center');
    }
    art.podium(cx, base, size, profile.country, now);
    if (Math.floor(now / 500) % 2 === 0) {
      text(mobile.isTouch() ? 'TAP TO START' : 'CLICK TO START', W / 2, modes[0].y + 8, '#fff', 2, 'center');
    }
  }

  // Every event but the hurdles lives in its own screen with a common interface:
  // lock, start, update, draw, key, click and optionally keyUp, flick, down, move, up, wheel,
  // pause (forget held inputs). outcome says whether the final table shows a win or a loss.
  const shell = {
    power: drawPower, panel, button: drawButton, resultsBoxes, quitBox, over,
    startBanner: drawStart, call: (name) => sound.call(name), effect: (name) => sound.effect(name),
    save: (key, value) => { if (!freePlay) save(key, value); }, // personal records
    falseStart: () => { if (store.journal) store.journal.falseStart(); },
    exit: openMenu,
    restart: start,
    relock: () => { if (!mobile.isTouch() && active && active.lock) lockPointer(); },
    unlock: () => { if (document.pointerLockElement) document.exitPointerLock(); },
    locked: () => locked(),
    paused: () => paused,
    arrowStroke,
  };
  const parts = { view, detector, mobile, shell };
  const screens = {
    longJump: LongJumpUi.create(parts),
    shotPut: ShotPutUi.create(parts),
    archery: ArcheryUi.create(parts),
    boxing: BoxingUi.create(parts),
    weightlifting: WeightliftingUi.create(parts),
  };
  const contact = Contact.create(document); // form for advertisers
    // Spaces for sale: browse them with the drone, then ask for one in the form.
  const picker = AdPicker.create({
    view,
    touch: () => mobile.isTouch(),
    book: (slot) => contact.open(slot, { focus: !mobile.isTouch(), onSend: () => closePicker() }),
    close: () => closePicker(),
  });
  function openPicker(slot) {
    if (document.pointerLockElement) document.exitPointerLock();
    picker.open(slot, view.poseNow((stage || race).player));
    canvas.style.cursor = '';
  }
  function closePicker() {
    picker.shut();
    detector.reset(); // nothing done meanwhile starts the race
  }
  const motion = Motion.create(window);
  const athlete = Avatar.createAvatar(Countries, Font, 4);
  for (const id of Object.keys(Events.specs)) {
    screens[id] = EventUi.create(id, { ...parts, avatar: athlete, motion });
  }
  let active = null; // screen of the event being played, null for the hurdles

  // ---------- Pause ----------
  // Computers pause with Escape; phones and tablets with a button beside MENU.

  const HURDLE_BUZZ = 180; // ms the phone vibrates when a hurdle is knocked down
  const ESC_GUARD = 300; // ms; one Escape may arrive both as a key and as a lost pointer
  let paused = false, pausedAt = 0;
  let helping = false; // reading "how to play" from the pause
  const playing = () => (active ? eventId : 'hurdles400'); // the event on screen
  const hasGuide = () => !!HowTo.GUIDES[playing()];

  // A competition is on and its results are not up yet.
  const inPlay = () => state === 'start' || state === 'running' ||
    (state === 'event' && !active.resultsShown());

  function pause() {
    if (paused || (mobile.isTouch() && !hasGuide()) || !inPlay() || picker.isOpen()) return;
    paused = true;
    helping = false;
    pausedAt = performance.now();
    if (active && active.pause) active.pause();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // Must run inside a click or key press so the pointer can be locked.
  function resume() {
    paused = false;
    helping = false;
    detector.reset(); // nothing done meanwhile counts
    if (!mobile.isTouch() && (!active || active.lock)) lockPointer();
  }

  function help() {
    if (!hasGuide()) return;
    helping = true;
    howto.forget();
    howtoTime = HOWTO_GUARD;
  }

  function helpAction(action) {
    if (action === 'back') helping = false;
    else if (action === 'ready') resume();
  }

  // Browsers use Escape to free the pointer without telling the page about the key.
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement) pause();
  });

  function pauseBoxes() {
    const { w, h } = view.layout;
    const results = resultsBoxes();
    const more = hasGuide();
    const height = results.retry.h + 46 + (more ? results.retry.h + 4 : 0);
    const box = { x: results.panel.x, y: Math.round((h - height) / 2), w: results.panel.w, h: height };
    const last = box.y + box.h - results.retry.h - 6;
    const by = more ? last - results.retry.h - 4 : last;
    return {
      panel: box,
      resume: { ...results.retry, y: by },
      menu: { ...results.menu, y: by },
      // Under both, across the two of them.
      help: more ? { ...results.retry, y: last, w: results.menu.x + results.menu.w - results.retry.x } : null,
    };
  }

  function drawPause() {
    const { panel: box, resume: back, menu: toMenu, help: more } = pauseBoxes();
    const { w: W, h: H } = view.layout;
    ctx.globalAlpha = 0.45;
    rect(0, 0, W, H, '#10101c');
    ctx.globalAlpha = 1;
    panel(box.x, box.y, box.w, box.h);
    text('PAUSED', W / 2, box.y + 12, '#f9d56e', 3, 'center');
    const touch = mobile.isTouch();
    drawButton(back, touch ? 'RESUME' : 'RESUME - ENTER', '#5be37d');
    drawButton(toMenu, touch ? 'MENU' : 'MENU - M', '#9ab');
    if (more) drawButton(more, touch ? 'HOW TO PLAY' : 'HOW TO PLAY - H', '#f9d56e');
  }

  function newRace() {
    detector.reset();
    race = Race.createRace({
      difficulty: profile.difficulty, country: profile.country, playerName: profile.name.trim(),
      edge: edgeFor('hurdles400'),
    });
    starter = Starter.create();
    jumps = 0; lastSource = '-';
  }

  // Screens: title -> events -> menu (runner setup) -> start -> running -> finished.
  const racing = () => state === 'running' || state === 'finished';
  const homeScreen = () => (state === 'title' ? home.title : state === 'events' ? home.events : null);
  const endingScreen = () => state === 'ending';
  const careerScreen = () => state === 'athlete' || state === 'training' || state === 'champion';
  const optionScreen = () => Options.SCREENS.includes(state);
  const options = Options.create({ view, settings: () => settings });

  function optionsAction(action) {
    if (!action) return;
    if (action.type === 'music') {
      settings.music = !settings.music;
      sound.enableMusic(settings.music);
      save('finger.music', settings.music ? '1' : '0');
    } else if (action.type === 'language') {
      I18n.set(action.id);
      settings.language = I18n.language;
      I18n.apply(document);
      save('finger.language', settings.language);
    } else if (action.type === 'reset') {
      store.journal = null; // or leaving the page would write the old history back
      try {
        Object.keys(localStorage).filter(Options.isProgress).forEach((key) => localStorage.removeItem(key));
      } catch (_) {}
      location.reload(); // every screen reads its records again
    } else homeAction(action);
  }

  function show(screen) {
    state = screen;
    paused = false;
    helping = false;
    canvas.style.cursor = '';
    mobile.closeName();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // The ending of this player, or a given one with made-up numbers (?ending=, temporary).
  function startEnding(forced) {
    const summary = store.journal && store.journal.summary();
    const real = summary ? Endings.facts(summary) : Endings.sample('legend');
    const id = forced || Endings.pick(real);
    const facts = { ...(forced ? Endings.sample(forced) : real), name: profile.name.trim() || 'YOU', country: profile.country };
    endingUi.start(id, facts, performance.now());
    show('ending');
  }

  function openMenu() {
    if (store.journal) store.journal.abandon(); // nothing to do after the final table
    newRace();
    show('menu');
  }

  function homeAction(action) {
    if (!action) return;
    if (action.type === 'mode') show('events');
    else if (action.type === 'event') {
      eventId = action.id;
      openMenu();
    }
    else if (action.type === 'screen' && action.id === 'ending') startEnding(null);
    else if (action.type === 'screen') show(action.id);
    else if (action.type === 'back') show('title');
  }

  // The competition costs the athlete form; too tired, the next one is refused.
  function spend() {
    // Spent after the form of this competition has been taken.
    if (freePlay) return;
    if (store.journal) {
      store.journal.begin({
        event: eventId, difficulty: profile.difficulty, stats: { ...store.career.stats },
        doped: Career.boosted(store.career, eventId), input: mobile.isTouch() ? 'touch' : 'keys',
      });
    }
    Career.wear(store.career, eventId, profile.difficulty);
    store.save();
  }

  // Must run inside a click or key press so the pointer can be locked.
  const listen = Cues.create('hurdles400');

  function start() {
    // A retry goes straight to the start; coming from the setup, "how to play" first.
    const again = state === 'finished' || state === 'event';
    paused = false;
    // Competing wears the athlete out: too tired, the event explains what to train.
    if (!freePlay && Career.missing(store.career, eventId).length) {
      show('events');
      home.events.explain(eventId);
      return;
    }
    newRace();
    active = screens[eventId] || null;
    if (active) {
      profile.edge = edgeFor(eventId);
      active.start(profile);
    }
    state = again ? (active ? 'event' : 'start') : 'intro';
    introTime = 0;
    setStage();
    if (again) spend(); // otherwise, once ready
    canvas.style.cursor = '';
    mobile.closeName();
    if (mobile.isTouch()) mobile.enterFullscreen();
    else if (again && (!active || active.lock)) lockPointer();
  }

  function saveProfile() {
    save('hurdles.name', profile.name);
    save('hurdles.country', profile.country);
    save('hurdles.level', profile.difficulty);
  }

  function menuAction(action) {
    if (action === 'changed') saveProfile();
    if (action === 'start') start();
    if (action === 'back') show('events');
    if (action === 'name' && mobile.isTouch()) {
      mobile.editName(profile.name, (name) => {
        profile.name = name;
        saveProfile();
      });
    }
  }

  // The athletics events play their intro in the stadium: the athlete waits on the track
  // or on the infield. The other events have a venue of their own (see venues.js).
  function setStage() {
    const id = playing();
    if (!Venues.inStadium(id)) { stage = null; return; }
    if (id === 'hurdles400') { stage = race; return; }
    const me = race.player;
    stage = { ...race, hurdles: [], showcase: true, athlete: me, detail: Venues.TRACK_DETAILS[id] };
    if (id === 'longJump') {
      stage.pit = { board: LongJump.BOARD, target: null };
      stage.splash = null;
      stage.runners = [me];
    } else if (Venues.FIELDS[id]) {
      stage.field = Venues.FIELDS[id];
      stage.detail = stage.field.detail;
      stage.runners = [];
    }
  }

  // After the intro, how to play; "ready" takes the athlete to the start line.
  function skipIntro() {
    state = 'howto';
    howtoTime = 0;
    howto.forget();
    canvas.style.cursor = '';
  }

  // Must run inside a click or key press so the pointer can be locked.
  function howtoAction(action) {
    if (action === 'back') openMenu();
    if (action !== 'ready' || howtoTime < HOWTO_GUARD) return;
    spend();
    if (active) {
      active.start(profile); // afresh: the phone may be held differently by now
      state = 'event';
    } else state = 'start';
    detector.reset();
    if (!mobile.isTouch() && (!active || active.lock)) lockPointer();
  }

  function jump() {
    if (paused || state === 'intro' || state === 'howto') return; // nothing to jump now
    if (state === 'start') jumpTheGun();
    else if (state === 'running' && Race.jump(race.player)) jumps++;
  }

  // Running or jumping before the "go": a warning first, then disqualification.
  function jumpTheGun() {
    const result = Starter.jumpTheGun(starter);
    if (!result) return;
    sound.call('foul');
    shell.falseStart();
    if (result === 'out') {
      race.disqualified = true;
      finish(performance.now());
    }
  }

  function finish(now) {
    state = 'finished';
    resultsAt = now;
    if (document.pointerLockElement) document.exitPointerLock(); // free the cursor
  }

  // ---------- Input ----------

  window.addEventListener('wheel', (e) => {
    e.preventDefault(); // blocks page zoom and back/forward swipe
    // Safari tells whether the scroll direction is inverted.
    if (typeof e.webkitDirectionInvertedFromDevice === 'boolean') {
      detector.naturalScroll = e.webkitDirectionInvertedFromDevice;
    }
    if (paused || picker.isOpen()) return;
    detector.wheel(e, performance.now());
    if (state === 'event' && active.wheel) {
      const sign = detector.naturalScroll ? -1 : 1; // finger direction
      const unit = e.deltaMode === 1 ? 16 : 1;
      active.wheel(e.deltaX * unit * sign, e.deltaY * unit * sign, performance.now());
    }
  }, { passive: false });

  // One finger: pointer movement. Pointer Lock removes the screen edges.
  const locked = () => document.pointerLockElement === canvas;
  function lockPointer() {
    try {
      const request = canvas.requestPointerLock();
      if (request) request.catch(() => {});
    } catch (_) {}
  }
  window.addEventListener('mousemove', (e) => {
    if (!paused && !picker.isOpen() && !mobile.fromTouch()) detector.move(e.movementY, performance.now());
  });

  // Ignores accidental taps right after the results show up.
  const resultsReady = () => performance.now() - resultsAt > 1500;

  // Keyboard fallback: alternate left/right to run, space to jump.
  let lastArrow = '';
  function arrowStroke(code) {
    if ((code !== 'ArrowLeft' && code !== 'ArrowRight') || code === lastArrow) return;
    lastArrow = code;
    detector.addStroke('key');
  }
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; // keep browser shortcuts
    if (mobile.isEditing()) return; // the text field handles its own keys
    if (homeScreen()) {
      const action = e.repeat ? null : homeScreen().key(e);
      if (action) {
        e.preventDefault();
        homeAction(action);
      }
      return;
    }
    if (optionScreen()) {
      const action = e.repeat ? null : options.key(state, e);
      if (action) {
        e.preventDefault();
        optionsAction(action);
      }
      return;
    }
    if (endingScreen()) {
      const action = e.repeat ? null : endingUi.key(e, performance.now());
      if (action === 'back') show('title');
      if (e.key === 'Enter' || e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
      return;
    }
    if (careerScreen()) {
      const action = e.repeat ? null : careerUi.key(state, e, performance.now());
      if (action) {
        e.preventDefault();
        homeAction(action);
      }
      return;
    }
    if (state === 'menu') {
      const action = menu.key(profile, e);
      if (action) e.preventDefault();
      menuAction(action);
      return;
    }
    if (paused) {
      e.preventDefault();
      if (e.repeat) return;
      if (helping) {
        if (e.code === 'Escape') helpAction('back');
        else if (e.code === 'Enter' || e.code === 'Space') helpAction('ready');
        else if (e.code === 'KeyM') openMenu();
        return;
      }
      if (e.code === 'KeyH') { help(); return; }
      const again = e.code === 'Escape' && performance.now() - pausedAt > ESC_GUARD;
      if (again || e.code === 'Enter') resume();
      else if (e.code === 'KeyM') openMenu();
      return;
    }
    if (picker.isOpen()) {
      e.preventDefault();
      if (!e.repeat) picker.key(e);
      return;
    }
    if (e.repeat) return;
    if (state === 'intro') {
      e.preventDefault();
      if (e.code === 'Escape' || e.code === 'KeyM') openMenu();
      else skipIntro();
      return;
    }
    if (state === 'howto') {
      e.preventDefault();
      if (e.code === 'Escape' || e.code === 'KeyM') howtoAction('back');
      else if (e.code === 'Enter' || e.code === 'Space') howtoAction('ready');
      return;
    }
    if (e.code === 'Escape' && inPlay()) {
      e.preventDefault();
      pause();
      return;
    }
    if (state === 'finished') {
      if (e.code === 'Enter' && resultsReady()) start();
      else if (e.code === 'KeyM' || e.code === 'Escape') openMenu();
      return;
    }
    if (e.code === 'KeyR') openMenu();
    else if (e.code === 'KeyI') {
      detector.naturalScroll = !detector.naturalScroll;
      save('hurdles.natural', detector.naturalScroll ? '1' : '0');
    } else if (state === 'event') active.key(e);
    else if (e.code === 'KeyD') debug = !debug;
    else if (e.code === 'Space') { e.preventDefault(); jump(); lastSource = 'key'; }
    else arrowStroke(e.code);
  });
  window.addEventListener('keyup', (e) => {
    if (!paused && state === 'event' && active.keyUp) active.keyUp(e);
  });

  // Raw pointer streams for the event screens: logical position, CSS position and
  // movement since the previous sample (also valid while the pointer is locked).
  const lastSeen = new Map();
  for (const [type, handler] of [
    ['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up'], ['pointercancel', 'up'],
  ]) {
    window.addEventListener(type, (e) => {
      const mouse = e.pointerType === 'mouse';
      const previous = lastSeen.get(e.pointerId);
      const dx = mouse ? e.movementX : previous ? e.clientX - previous[0] : 0;
      const dy = mouse ? e.movementY : previous ? e.clientY - previous[1] : 0;
      if (handler === 'up') lastSeen.delete(e.pointerId);
      else lastSeen.set(e.pointerId, [e.clientX, e.clientY]);
      if (paused || state !== 'event' || !active[handler] || mobile.needsRotation()) return;
      const [x, y] = point(e);
      // The pause button is not part of the game.
      if (handler === 'down' && e.pointerType !== 'mouse' && inPlay() && over(pauseButton(), x, y)) return;
      active[handler]({
        id: e.pointerId, mouse, x, y, cx: e.clientX, cy: e.clientY,
        dx: handler === 'down' ? 0 : dx, dy: handler === 'down' ? 0 : dy, t: performance.now(),
      });
    });
  }

  // Mouse position in logical canvas coordinates.
  function point(e) {
    const box = canvas.getBoundingClientRect();
    return [(e.clientX - box.left) * (view.W / box.width), (e.clientY - box.top) * (view.H / box.height)];
  }
  // Positions that depend on the screen layout.
  function resultsBoxes() {
    const { w, h, portrait } = view.layout;
    const panel = portrait
      ? { x: 5, y: Math.round((h - 172) / 2), w: w - 10, h: 172 }
      : { x: 52, y: 14, w: 216, h: 152 };
    const bw = portrait ? 83 : 90, bh = portrait ? 22 : 15;
    const by = panel.y + panel.h - bh - 6;
    return {
      panel,
      retry: { x: w / 2 - bw - 4, y: by, w: bw, h: bh },
      menu: { x: w / 2 + 4, y: by, w: bw, h: bh },
    };
  }
  // The advertising space under the results of the hurdles.
  function adBox() {
    const { panel: table } = resultsBoxes();
    const { portrait } = view.layout;
    return { x: table.x, y: table.y + table.h + (portrait ? 6 : 2), w: table.w, h: portrait ? 20 : 11 };
  }
  // Touch only: button to leave the race.
  function quitBox() {
    return { x: 4, y: 21 + view.layout.top, w: 40, h: 16 };
  }
  // Touch only. The middle of the screen carries scores, so upright it goes across from
  // MENU (a little lower in boxing, under its second bar). On wide screens, and where the
  // track map has that corner, it goes below MENU.
  function pauseButton() {
    const quit = quitBox();
    if (!view.layout.portrait || playing() === 'hurdles400') return { ...quit, y: quit.y + quit.h + 3, w: 22 };
    const low = playing() === 'boxing' ? 8 : 0;
    return { ...quit, x: view.layout.w - 26, y: quit.y + low, w: 22 };
  }
  function over(b, x, y) {
    return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  }

  window.addEventListener('mousemove', (e) => {
    if (picker.isOpen()) {
      canvas.style.cursor = picker.hovering(...point(e)) ? 'pointer' : 'default';
      return;
    }
    const screen = state === 'menu' ? menu : homeScreen();
    if (!paused && state === 'event' && active.hover) active.hover(...point(e));
    if (paused) {
      const boxes = pauseBoxes(), at = point(e);
      const press = helping ? howto.click(playing(), ...at)
        : over(boxes.resume, ...at) || over(boxes.menu, ...at) || (boxes.help && over(boxes.help, ...at));
      canvas.style.cursor = press ? 'pointer' : 'default';
    } else if (state === 'intro') canvas.style.cursor = introAdvert(...point(e)) ? 'pointer' : 'default';
    else if (state === 'howto') canvas.style.cursor = howto.click(playing(), ...point(e)) ? 'pointer' : 'default';
    else if (screen) canvas.style.cursor = screen.hovering(...point(e)) ? 'pointer' : 'default';
    else if (careerScreen()) canvas.style.cursor = careerUi.hovering(state, ...point(e)) ? 'pointer' : 'default';
    else if (optionScreen()) canvas.style.cursor = options.hovering(state, ...point(e)) ? 'pointer' : 'default';
    else if (state === 'finished' || state === 'event') canvas.style.cursor = 'default';
  });

  // Clicks and taps. Taps act on release, which lets phones open the keyboard.
  // A press that travels is a swipe, so it never presses a button.
  const TAP_SLOP = 12; // CSS px
  const presses = new Map();
  canvas.addEventListener('pointerdown', (e) => presses.set(e.pointerId, [e.clientX, e.clientY]));
  canvas.addEventListener('pointercancel', (e) => presses.delete(e.pointerId));
  canvas.addEventListener('pointerup', (e) => {
    const from = presses.get(e.pointerId);
    presses.delete(e.pointerId);
    if (e.button !== 0 || mobile.needsRotation() || !from) return;
    if (picker.isOpen() && picker.swipe(e.clientX - from[0], e.clientY - from[1])) return;
    if (e.pointerType !== 'mouse' &&
        Math.hypot(e.clientX - from[0], e.clientY - from[1]) > TAP_SLOP) return;
    const [x, y] = point(e);
    if (picker.isOpen()) { picker.click(x, y); return; }
    if (paused) {
      if (helping) { helpAction(howto.click(playing(), x, y)); return; }
      const boxes = pauseBoxes();
      if (over(boxes.resume, x, y)) resume();
      else if (over(boxes.menu, x, y)) openMenu();
      else if (boxes.help && over(boxes.help, x, y)) help();
      return;
    }
    if (homeScreen()) homeAction(homeScreen().click(x, y));
    else if (endingScreen()) { if (endingUi.click(x, y, performance.now()) === 'back') show('title'); }
    else if (careerScreen()) homeAction(careerUi.click(state, x, y, performance.now()));
    else if (optionScreen()) optionsAction(options.click(state, x, y));
    else if (state === 'menu') menuAction(menu.click(profile, x, y));
    else if (state === 'event') {
      if (e.pointerType !== 'mouse' && inPlay() && over(pauseButton(), x, y)) pause();
      else active.click(x, y, e.pointerType);
    }
    else if (state === 'intro') {
      const slot = introAdvert(x, y);
      if (slot) { openPicker(slot); return; } // the shots wait meanwhile
      skipIntro();
    }
    else if (state === 'howto') howtoAction(howto.click(playing(), x, y));
    else if (state === 'finished') {
      if (!resultsReady()) return;
      const boxes = resultsBoxes();
      // Adverts hidden behind the table do not count.
      const slot = over(adBox(), x, y) ? 'results' : over(boxes.panel, x, y) ? null : view.advertAt(x, y);
      if (slot) openPicker(slot);
      else if (over(boxes.retry, x, y)) start();
      else if (over(boxes.menu, x, y)) openMenu();
    } else if (e.pointerType !== 'mouse') {
      // On the start line the adverts in sight can be tapped too.
      const slot = state === 'start' ? view.advertAt(x, y) : null;
      if (over(quitBox(), x, y)) openMenu();
      else if (over(pauseButton(), x, y)) pause();
      else if (slot) openPicker(slot);
    } else if (!locked()) lockPointer();
  });

  // ---------- Simulation ----------

  function update(dt, now) {
    if (paused || mobile.needsRotation() || contact.isOpen() || picker.isOpen()) {
      if (helping && !mobile.needsRotation()) howtoTime += dt;
      if (picker.isOpen() && !mobile.needsRotation()) picker.update(dt);
      detector.update(now, true);
      return;
    }
    if (state === 'event') {
      active.update(dt, now);
      return;
    }
    if (state === 'intro') {
      detector.reset();
      introTime += dt;
      if (introTime >= Flyover.DURATION) skipIntro();
      return;
    }
    if (state === 'howto') {
      detector.reset(); // trying the gestures out counts for nothing
      howtoTime += dt;
      return;
    }
    if (state === 'start') {
      if (detector.strokes > 0) {
        jumpTheGun();
        detector.reset(); // forgiven or not, it gives no head start
      }
      if (state !== 'start') return;
      detector.update(now, false);
      const call = Starter.step(starter, dt);
      if (call) sound.call(call);
      for (const r of race.runners) r.crouch = starter.phase === 'set'; // down on the blocks
      if (call === 'go') {
        state = 'running';
        detector.reset(); // no head start
      }
      return;
    }
    detector.update(now, state === 'running' && race.player.jumpT >= 0);
    if (!racing()) return;

    // The simulation keeps going behind the results so late rivals can finish.
    const knocked = race.player.knocked.size;
    // A disqualified runner stays at the start while the others run.
    Race.step(race, dt, race.disqualified ? 0 : detector.charge * Race.MAX_SPEED);
    for (const name of listen(race, dt)) sound.effect(name);
    if (race.player.knocked.size > knocked) mobile.buzz(HURDLE_BUZZ);

    if (state === 'running' && race.over) {
      finish(now);
      const t = race.player.finishTime;
      if (t !== null && (!best || t < best)) {
        best = t;
        if (!freePlay) save('hurdles.best400v2', best);
      }
    }
  }

  // ---------- HUD ----------

  const ordinal = (n) => n + (['ST', 'ND', 'RD'][n - 1] || 'TH');

  // Power meter, arcade style. Wide and centred on upright phones.
  function drawPower(power = detector.charge) {
    const { h: H, w: W, portrait, bottom } = view.layout;
    const step = portrait ? 11 : 5, tall = portrait ? 10 : 7;
    const left = portrait ? (W - 16 * step + 1) / 2 : 5;
    const meterY = H - bottom - tall - 4;
    text('POWER', left, meterY - 8, '#fff');
    for (let i = 0; i < 16; i++) {
      const on = i < Math.round(power * 16);
      rect(left + i * step, meterY, step - 1, tall, on ? (i < 8 ? '#5be37d' : i < 12 ? '#f9d56e' : '#e8505b') : '#222');
    }
  }

  function drawHowto(now, back) {
    howto.draw(playing(), howtoTime, {
      touch: mobile.isTouch(), race, now, back, skin: Avatar.lookFor(race.player, Countries).skin,
      setup: { touch: () => mobile.isTouch(), country: profile.country },
    });
  }

  function drawHud() {
    const p = race.player;
    const order = Race.standings(race);
    const clock = p.finishTime !== null ? p.finishTime : race.time;
    const { w: W, horizon, portrait, top } = view.layout;
    text(`TIME ${clock.toFixed(2)}`, 5, 5 + top, '#fff');
    text(`BEST ${best ? best.toFixed(2) : '--'}`, 5, 13 + top, '#f9d56e');
    text(`${Math.min(Race.DISTANCE, p.s).toFixed(0)}/${Race.DISTANCE}M`, W - 5, 5 + top, '#fff', 1, 'right');
    text(`${(p.speed * 3.6).toFixed(0)} KM/H`, W - 5, 13 + top, '#fff', 1, 'right');
    text(`${ordinal(order.indexOf(p) + 1)}/${order.length}`, W / 2, 4 + top, '#f9d56e', 2, 'center');
    drawPower();
    view.minimap(race);

    if (state === 'running') {
      const hurdle = race.hurdles[p.next];
      const alertY = horizon - 26;
      if (p.stumble > 0) text('OUCH!', W / 2, alertY, '#e8505b', 3, 'center');
      else if (race.difficulty !== 'hard' && hurdle && hurdle - p.s < p.speed * 0.5 && p.jumpT < 0) {
        text('JUMP!', W / 2, alertY, '#f9d56e', 3, 'center');
      }
      if (race.winner && !race.winner.isPlayer) {
        const winnerY = portrait ? top + 62 : 18;
        text(`${race.winner.name} WINS!`, W / 2, winnerY, '#fff', 2, 'center');
      }
    }

    if (debug) {
      const rows = [
        `CHARGE ${(detector.charge * 100).toFixed(0)}%`, `SWIPES ${detector.strokes}`,
        `SOURCE ${detector.lastSource}`, `NATURAL ${detector.naturalScroll ? 'ON' : 'OFF'}`,
        `LOCK ${locked() ? 'ON' : 'OFF'}`,
        `JUMP ${lastSource}`, `JUMPS ${jumps}`, `UP PEAK ${detector.upPeak.toFixed(0)}`,
      ];
      rows.forEach((r, i) => text(r, W - 5, 70 + top + i * 8, '#fff', 1, 'right'));
    }
  }

  function panel(x, y, w, h) {
    ctx.globalAlpha = 0.92;
    Layout.drawPanel(view, { x, y, w, h }, { face: '#1c1038', rim: '#7a64b8' });
    ctx.globalAlpha = 1;
  }

  function drawResults() {
    const { panel: box, retry, menu: toMenu } = resultsBoxes();
    const W = view.W;
    panel(box.x, box.y, box.w, box.h);
    const winner = race.winner;
    // After a disqualification the results come up before anyone has finished.
    if (race.disqualified) text('DISQUALIFIED', W / 2, box.y + 6, '#e8505b', 3, 'center');
    else text(winner.isPlayer ? 'YOU WIN!' : `${winner.name} WINS!`, W / 2, box.y + 6, '#f9d56e', 3, 'center');
    const left = box.x + 14, right = box.x + box.w - 14;
    text('POS', left, box.y + 28, '#9ab');
    text('RUNNER', left + 24, box.y + 28, '#9ab');
    text('TIME', right, box.y + 28, '#9ab', 1, 'right');
    Race.standings(race).forEach((r, i) => {
      const y = box.y + 39 + i * 13;
      if (r.isPlayer) rect(box.x + 8, y - 3, box.w - 16, 11, '#2b4a78');
      const color = r.isPlayer ? '#fff' : '#d8d8e8';
      text(ordinal(i + 1), left, y, color);
      Countries.drawFlag(ctx, r.country, left + 20, y - 1, 10.5, 7);
      text(r.name, left + 34, y, color);
      const result = r.finishTime !== null ? r.finishTime.toFixed(2)
        : r.isPlayer ? (race.disqualified ? 'DQ' : 'DNF') : 'RUNNING';
      text(result, right, y, color, 1, 'right');
    });
    const cleared = Race.HURDLES.length - race.player.knocked.size;
    if (race.player.finishTime !== null) {
      text(`HURDLES CLEARED ${cleared}/${Race.HURDLES.length}`, W / 2, box.y + 120, '#9ab', 1, 'center');
    }
    for (const [button, label, color] of [
      [retry, mobile.isTouch() ? 'RETRY' : 'RETRY - ENTER', '#5be37d'],
      [toMenu, mobile.isTouch() ? 'MENU' : 'MENU - M', '#9ab'],
    ]) {
      drawButton(button, label, color);
    }
    const ad = adBox();
    rect(ad.x, ad.y, ad.w, ad.h, '#f9d56e');
    text(`YOUR AD HERE - ${mobile.isTouch() ? 'TAP' : 'CLICK'} TO BOOK`, W / 2, ad.y + Math.floor((ad.h - 5) / 2),
      '#10101c', 1, 'center');
  }

  // The screens name a button by the color it had: green, gold, red, grey or off.
  const BUTTON_TONES = { '#5be37d': 'green', '#f9d56e': 'gold', '#e8505b': 'red', '#556': 'dim' };
  function drawButton(b, label, color) {
    Layout.drawButton(view, b, label, BUTTON_TONES[color] || 'purple');
  }

  // The starter's calls, in the middle of the sky.
  function drawStart(start, penalty) {
    const banner = Starter.banner(start, penalty);
    if (!banner) return;
    const { w: W, horizon } = view.layout;
    const y = horizon - 34;
    text(banner.text, W / 2, y, banner.color, banner.size, 'center');
    if (banner.note) text(banner.note, W / 2, y + 19, '#fff', 1, 'center');
  }

  // Spaces can be booked from the intros held in the stadium.
  const introAdvert = (x, y) => (stage ? view.advertAt(x, y) : null);

  // Over the drone shots: cinema bars, the name of the event and how to skip them.
  function drawIntro() {
    const { w: W, h: H, portrait, top, bottom } = view.layout;
    const shot = Flyover.shotAt(introTime);
    // A blink of black between shots.
    const edge = Math.min(shot.index ? shot.at : 1, shot.index < 2 ? shot.time - shot.at : 1);
    if (edge < 0.18) {
      ctx.globalAlpha = 1 - edge / 0.18;
      rect(0, 0, W, H, '#000');
      ctx.globalAlpha = 1;
    }
    const upper = (portrait ? 30 : 16) + top, lower = (portrait ? 28 : 18) + bottom;
    rect(0, 0, W, upper, '#000');
    rect(0, H - lower, W, lower, '#000');
    if (shot.id === 'aerial') {
      ctx.globalAlpha = 0.7;
      rect(0, upper + 4, W, portrait ? 38 : 46, '#10101c');
      ctx.globalAlpha = 1;
      const name = Home.EVENTS.find((ev) => ev.id === playing()).name;
      // As large as the name fits.
      const size = Math.max(1, Math.min(portrait ? 3 : 4, Math.floor((W - 4) / (I18n.t(name).length * 4))));
      text(name, W / 2, upper + 10 + (portrait ? 3 - size : 4 - size) * 2, '#f9d56e', size, 'center');
      text(Venues.place(playing()), W / 2, upper + (portrait ? 31 : 36), '#fff', 1, 'center');
    } else if (shot.id === 'descent') {
      text('GET READY', W / 2, upper + 10, '#fff', 2, 'center');
    }
    // Invites to take one of the spaces while they are on screen.
    if (stage && shot.id !== 'aerial' && Math.floor(introTime * 2.5) % 3 !== 2) {
      const invite = `${mobile.isTouch() ? 'TAP' : 'CLICK'} AN AD TO BOOK IT`;
      const wide = I18n.t(invite).length * 4 + 9, y = H - lower - 15;
      rect((W - wide) / 2, y, wide, 11, '#f9d56e');
      text(invite, W / 2, y + 3, '#10101c', 1, 'center');
    }
    text(mobile.isTouch() ? 'TAP ELSEWHERE TO SKIP' : 'CLICK ELSEWHERE OR PRESS A KEY TO SKIP', W / 2,
      H - bottom - (portrait ? 17 : 12), '#9ab', 1, 'center');
  }

  function drawPauseButton() {
    const hold = pauseButton();
    rect(hold.x, hold.y, hold.w, hold.h, '#fff');
    rect(hold.x + 1, hold.y + 1, hold.w - 2, hold.h - 2, '#3a3a68');
    for (const dx of [-5, 2]) rect(hold.x + hold.w / 2 + dx, hold.y + 4, 3, hold.h - 8, '#fff');
  }

  function drawOverlay() {
    const { w: W, h: H, horizon } = view.layout;
    const live = state === 'running' || state === 'start';
    if (live && mobile.isTouch()) {
      const quit = quitBox();
      Layout.drawBack(view, quit, 'MENU');
      drawPauseButton();
      if (state === 'start') {
        rect(W / 2 - 78, horizon - 3, 156, 11, '#10101c');
        text('SWIPE DOWN TO RUN - FLICK UP TO JUMP', W / 2, horizon, '#fff', 1, 'center');
      }
    } else if (live && !locked() && !paused) {
      text('CLICK TO CAPTURE THE POINTER', W / 2, H - 30, '#fff', 1, 'center');
    }
    if (state === 'start') drawStart(starter, 'DISQUALIFIES');
    if (state === 'running' && race.time < 0.8) text('GO!', W / 2, horizon - 32, '#5be37d', 5, 'center');
    if (state === 'finished') drawResults();
  }

  // Music in the menus. In a competition, the crowd cheers or boos when the final table
  // comes up, and hushes when it goes away.
  function soundtrack() {
    sound.menu(state === 'title' || state === 'events' || state === 'menu' || careerScreen() || optionScreen());
    let outcome = null;
    if (state === 'finished') outcome = race.winner && race.winner.isPlayer ? 'win' : 'loss';
    else if (state === 'event') outcome = active.outcome();
    else if (endingScreen() && endingUi.congratulating()) outcome = 'win'; // the crowd of the podium
    if (outcome === heard) return;
    heard = outcome;
    sound.react(outcome);
  }

  // Medal for the final table on screen, or null.
  function medalNow() {
    if (state === 'event') return active.medal();
    if (state !== 'finished' || race.disqualified || race.player.finishTime === null) return null;
    return Career.forPlace(Race.standings(race).indexOf(race.player));
  }

  function award() {
    if (freePlay) return;
    const medal = medalNow();
    if (!medal) { awarded = null; return; }
    if (awarded) return;
    const event = active ? eventId : 'hurdles400';
    awarded = { medal, fresh: Career.award(store.career, event, medal) };
    if (awarded.fresh) store.save();
  }

  // Place, mark and falls of the final table on screen, or null.
  function resultNow() {
    if (state === 'event') return active.summary();
    if (state !== 'finished') return null;
    const out = race.disqualified || race.player.finishTime === null;
    return {
      place: out ? null : Race.standings(race).indexOf(race.player),
      mark: race.player.finishTime, falls: race.player.knocked.size,
    };
  }

  // Writes down the competition that has just ended.
  function chronicle() {
    const { journal } = store;
    if (!journal) return;
    journal.tick();
    if (!journal.open) return;
    const result = resultNow();
    if (!result) return;
    journal.end({ ...result, medal: medalNow(), fresh: !!(awarded && awarded.fresh) });
    if (Career.champion(store.career)) journal.complete();
  }

  // Announced above the final table.
  function drawMedal() {
    const { panel: table } = resultsBoxes();
    const y = Math.max(0, table.y - 19);
    const label = Career.champion(store.career) && awarded.fresh ? 'THE FINAL IS OPEN!'
      : `${awarded.fresh ? 'NEW ' : ''}${awarded.medal.toUpperCase()} MEDAL!`;
    const wide = I18n.t(label).length * 4 + 28, x = Math.round((view.layout.w - wide) / 2);
    panel(x, y, wide, 17);
    CareerUi.medal(rect, awarded.medal, x + 10, y + 1);
    text(label, x + 21, y + 6, CareerUi.MEDAL_COLORS[awarded.medal]);
  }

  let last = performance.now();
  function frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!contact.isOpen()) mobile.syncLayout(view.resize); // the keyboard shrinks the screen
    I18n.keep(profile.name.trim());
    update(dt, now);
    soundtrack();
    award();
    chronicle();
    const shown = paused ? pausedAt : now; // animations stop too
    if (picker.isOpen()) {
      picker.draw(state === 'intro' && stage ? stage : race, now);
    } else if (state === 'title') {
      home.title.draw(profile.country, now, mobile.isTouch());
    } else if (state === 'events') {
      home.events.draw(mobile.isTouch());
    } else if (state === 'menu') {
      const cue = menu.draw(profile, now, mobile.isTouch(), {
        ...Home.EVENTS.find((ev) => ev.id === eventId),
        needs: freePlay ? null : Career.needs(store.career, eventId, profile.difficulty),
        medal: store.career.medals[eventId],
        locked: !freePlay && Career.missing(store.career, eventId).length > 0,
      });
      // The preview's noises, unless a window covers it.
      if (cue && splash.hidden && !paused && !document.hidden) sound.effect(cue);
    } else if (endingScreen()) {
      if (!splash.hidden) endingUi.hold(now); // the show starts when the sound is allowed
      endingUi.draw(now);
    } else if (careerScreen()) {
      careerUi.draw(state, now, mobile.isTouch(), art);
    } else if (optionScreen()) {
      options.draw(state, mobile.isTouch());
    } else if (state === 'event') {
      active.draw(shown);
      if (mobile.isTouch() && inPlay()) drawPauseButton();
    } else if (state === 'intro') {
      if (stage) view.scene(stage, shown, introTime);
      else venues.draw(playing(), introTime);
      drawIntro();
    } else if (state === 'howto') {
      if (active) active.draw(shown);
      else view.scene(race, shown);
      drawHowto(shown, 'MENU');
    } else {
      view.scene(race, shown);
      if (state !== 'finished') drawHud();
      drawOverlay();
    }
    if (awarded && !picker.isOpen()) drawMedal();
    if (paused && helping) drawHowto(now, 'BACK');
    else if (paused) drawPause();
    if (freePlay) text('DEBUG', 2, view.layout.h - view.layout.bottom - 6, '#ff5de4');
    // The sound may start by itself a moment after loading.
    if (!splash.hidden && !splashPressed && !sound.blocked()) closeSplash();
    if (!splash.hidden) drawSplash(now);
    document.body.classList.toggle('rotate', mobile.needsRotation());
    requestAnimationFrame(frame);
  }

  if (store.journal) {
    store.journal.session({
      input: mobile.isTouch() ? 'touch' : 'keys', language: settings.language,
      medals: store.career.medals, stats: store.career.stats,
    });
    const away = () => { if (store.journal) store.journal.pause(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
    window.addEventListener('pagehide', away);
  }
  show('title');
  // TEMPORARY, remove with ?debug: "?ending=robot" (or scandal, redemption, immortal, persistent,
  // prodigy, veteran, master, legend) shows that ending with made-up numbers.
  const forcedEnding = new URLSearchParams(location.search).get('ending');
  if (forcedEnding && Endings.IDS.includes(forcedEnding)) startEnding(forcedEnding);
  requestAnimationFrame(frame);
})();
