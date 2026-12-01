# Finger Podium (PoC)

Pixel-art Olympic games in 26 events, controlled with a phone (touch and motion sensors) or a
computer (trackpad, mouse and keyboard). Vanilla JavaScript and Canvas 2D. No dependencies,
no build step.

| Group | Events |
|---|---|
| Speed | 100 m dash, 400 m hurdles, 100 m freestyle, rowing, track cycling, speed climbing |
| Jumps and strength | Long jump, high jump, pole vault, javelin, shot put, weightlifting |
| Aim and duels | Archery, trap shooting, golf, basketball, penalty kicks, table tennis, boxing, fencing |
| Water and balance | Diving, canoe slalom, surfing, sailing, balance beam, skateboarding |

The goal of the career is a gold medal in every playable event, which opens the final.

## The start

The 400 m hurdles, the timed races and every long jump attempt begin with a starter: "On your marks", "Set" and,
after a random wait of 1 to 2 s, "Go!", said aloud and written on screen. Power only counts from
the "go". In the hurdles and the long jump the athletes crouch in the start position on "Set".

Swiping or jumping before it is a false start, signalled with two beeps (a swipe in the first
0.4 s is forgiven). The first one repeats the start. The second one disqualifies the runner in the
hurdles and, in the long jump, makes that attempt a foul.

## 400 m hurdles rules

- One lap, six lanes, ten hurdles. On Easy they are regular (first at 45 m, then every 35 m);
  Normal and Hard place them anew in every race (27-43 m and 22-48 m apart).
- It opens with its [intro](#intros) and then [How to play](#how-to-play): wait, run, jump.
- Advertising boards beside the track and banners over it offer their space (`ads.js`). Tapping
  one (during the intros held in the stadium, on the start line of a touch screen or around the results), or the
  banner under the results, opens the picker (`adpicker.js`): the drone flies from space to space
  with the arrows (also swipes and arrow keys) and "Book this space" opens a form that asks for
  an email (`contact.js`). The race waits meanwhile.
- **The form does not send or store anything yet**: with a valid email it just closes. Connect
  it in `deliver()` (`contact.js`), which receives `{email, company, slot}`; `slot` is the chosen
  space (`board-1`..`board-11`, `arch-1`..`arch-4` or `results`), kept in a hidden field.
- Lanes share the same distance, so everyone starts on the same line.
- Hitting a hurdle makes the runner stumble and lose speed.
- Results show the winner and standings; late rivals fill in as they finish.
- If every rival has finished, you have 25 s left before being marked DNF.
- Difficulty is chosen in the menu. Hard also hides the `JUMP!` hint.
- Android phones vibrate when you knock down a hurdle.

## Long jump

- Three attempts. The best mark wins; ties are broken by the next best one.
- Run up for 40 m, take off close to the board, then set the angle (about 22 degrees is best).
- Stepping over the board is a foul. Distance lost before the board is not recovered.
- A well-timed second swipe in the air stretches the legs and adds up to 0.5 m. Swipes in the
  first moments of the flight are ignored, so the finger may move after setting the angle.
- On a phone the angle is set with a new tap after the take-off flick; the meter waits 0.3 s
  for it. Android phones give a long vibration on landing.
- Level changes rival strength and the angle meter speed. Hard hides the cues.

| Step | Phone | Trackpad | Keyboard |
|---|---|---|---|
| Run | Swipe down, alternating fingers | Swipe down repeatedly | Alternate Left / Right |
| Take off | Flick up | Flick up | Hold Space |
| Set the angle | Tap | Click | Release Space |
| Stretch the legs | Swipe down in the air | Swipe down in the air | Down arrow |

## Shot put

- Three attempts, 10 seconds each to spin and throw. The best mark wins.
- Circles build power and keep the athlete spinning at a pace of his own (0.5 / 0.65 / 0.8 turns
  per second in easy / normal / hard), however fast they are drawn. When they stop, he winds
  down to a standstill in about a second and the power drains eight times faster.
- A dial and a dotted flight path show where the shot would go; they turn green when it would
  count. An upward swipe throws the way the athlete faced **when the swipe began**, whatever its
  direction.
- It counts inside a sector of 50 / 42 / 33 degrees to each side (easy / normal / hard) and is a
  foul outside it, or WRONG WAY beyond 90 degrees. Crooked throws lose a little distance.
- A swipe too short to throw while the finger moves throws when the finger is lifted.
- After the first full turn, Android phones vibrate only while he turns past the green sector.
- The yellow arc marks the rival distance to beat.
- On normal and hard, pigeons (2 / 3) cross the field in front of the thrower. A shot that meets
  one drops and does not count (PIGEON).

| Step | Phone | Trackpad | Keyboard |
|---|---|---|---|
| Spin | Draw circles with one finger | Draw circles with one finger on the pad | Arrow keys in clockwise order |
| Throw (facing the field) | Swipe straight up | Swipe straight up | Space |

## Archery

- Six arrows at 70 m. The highest total wins.
- A full draw is needed: a weak draw drops the arrow, and a very weak one cancels the shot.
- The wind blows in any of eight directions, in gusts. It carries the arrow off the sight,
  5.5 cm for each m/s at the release: aim the opposite way. The score screen says how far it
  went. At least half of the level's wind always blows (up to 4 / 5 / 6 m/s on easy / normal /
  hard, half as much again in gusts). The sight itself drifts only barely.
- A dial at the top points the way the wind blows, with its speed and direction (green under
  2 m/s, yellow under 4, red from 4), backed up by a flag and streaks on the field.
- Holding the bow drawn for long makes the aim shake.
- While aiming only the sight is in view, close to the eye. On release the camera follows the
  arrow to the target and shows the score.

| Step | Phone | Trackpad / mouse | Keyboard |
|---|---|---|---|
| Aim | Move the finger that draws | Move the pointer, no button | Arrow keys |
| Draw | Touch and pull down | Hold the click and drag back (down) | Hold Space |
| Shoot | Lift the finger | Release the click | Release Space |

With a mouse it works like a cue: while the string is held, moving sideways still corrects the
aim, and pushing forward again relaxes the string to cancel the shot.

## Boxing

- One 60 second bout, ending by knockout or on health points.
- He answers if you keep hammering his guard.
- A flashing glove and `!` announce a punch. It always comes down the middle, so dodging to
  either side slips it. Dodging leans and ducks your head under the punch while you stay on
  your spot.
- Every punch goes to the face. The opponent raises and lowers his guard: hit while it is
  down; with it up he blocks most punches. A late punch stops his own.
- Nobody gets dazed: what a slipped punch costs is stamina. Both boxers spend it to punch,
  and extra when they miss. A tired opponent heaves, lets his guard sag, defends worse and
  needs a breath before attacking: that is the time to unload.
- Dodging when no punch is coming also costs stamina, and a tired boxer cannot dodge.

| Action | Phone | Keyboard | Mouse / trackpad |
|---|---|---|---|
| Left / right punch | Tap that half of the screen | A / D | Click that half |
| Dodge | Tilt the phone, or swipe sideways | Left / Right | Drag sideways |

Android phones vibrate every time you are hit.

Tilting needs a secure context (HTTPS or `localhost`); iPhone also asks for permission.
Over plain `http://<computer-ip>:8000` use the sideways swipe.

## Weightlifting

- Clean and jerk, three attempts. The heaviest good lift wins.
- Before each lift choose the weight in 5 kg steps. It cannot go down, and after a good lift it
  must go up.
- **Pull**: tap both sides to raise the bar. Each side rises with its own taps and sags on its
  own, and one side gets weaker from time to time. A tilted bar is lost; a slow pull times out.
- The clean and the jerk play on their own.
- **Hold**: each side has a marker swinging over a bar. Stop each one inside the green zone with
  a single tap, in any order. One miss drops the bar on that side.
- Heavier bars need faster tapping and give a smaller, quicker target.

| Action | Keyboard | Phone |
|---|---|---|
| Choose the weight | A / L or arrows | `-5` and `+5` buttons |
| Start the lift | Enter or Space | `LIFT` button |
| Left / right side | A / L | Tap that half of the screen |

The same two LEFT and RIGHT buttons as in the other events sit at the bottom: with the bar
leaning only the low side stays yellow, and in the hold a side turns grey once it is timed.
Tapping anywhere on that half of the screen works too.

Android phones vibrate with the effort. iPhone Safari and computers do not vibrate.

## Track and field

All of them are one attempt at a time; javelin throws have three and heights end after three misses.

| Event | Phone | Computer |
|---|---|---|
| 100 m dash | Tap the button that lights up (picked at random; the phone vibrates): the sooner, the more speed; the wrong one trips you | A / L (or Left / Right), whichever lights up |
| Javelin | Swipe down to run; past the yellow line swipe down to show the angle (the run freezes), then tap in the green | Arrows run; Space, then Space again |
| High jump | Swipe down to run; near the bar swipe up to take off, tap when the angle is green. Seen from behind; touching the bar, or running into it, knocks it off its pegs: a foul | Arrows run; Space takes off, Space again |
| Pole vault | Seen from behind. Swipe down to run; the pole plants by itself, then trace the arc with a finger from START: the truer the trace, the higher | Arrows run; drag the mouse along the arc |

## Water, wheels and walls

| Event | Phone | Computer |
|---|---|---|
| 100 m freestyle | Tap left and right in turn; tap when the ring around the next button is full for a whole stroke | A / L in turn |
| Diving | The diver jumps off a 42 m tower on the "go" and spins faster and faster, with time for ten somersaults and more; tap once while his head is in the green. Each full spin adds difficulty | Space once |
| Rowing | The game lights the left, both or right button: tap it (two fingers also count as both). The sooner, the faster the boat; the wrong one drags it; the phone vibrates on every press | A / L / Space for left, right, both |
| Canoe slalom | Tilt to steer; tap left and right in turn to paddle (a second stroke on the same side does nothing, rushed ones push less; the phone vibrates) and watch the paddle follow; a missed gate adds 2 s. The rivals share the river: running into one costs speed, and one that hits you from behind shoves you ahead | Left / Right arrows steer, A / L in turn paddle |
| Sailing | Tilt to steer around buoys that zigzag across the course; red ones on their right, yellow on their left; good ones fill the power arrows | Left / Right arrows |
| Surfing | From behind, inside the tube: tilt to carve along the wall, take shells to keep the way out open (more for each in a row) and dodge the rocks; if the tube shuts or you hit one, you fall. 40 s, faster and faster | Arrows move along the wall |
| Track cycling | Tap the pedals in turn; keep the cadence in the green, too fast burns the legs | A / L (or Left / Right) in turn |

## Skill and duels

| Event | Phone | Computer |
|---|---|---|
| Speed climbing | Touch the lit circle on your wall (two red ones at once); a miss slips you down. The rival climbs beside you with no lights | A / L; Space for both |
| Balance beam | Swipe where the arrow points before its timer runs out: the sooner, the better the mark. Each hit is performed: leaps, flips, handstands, pirouettes, cartwheels and arabesques | Arrow keys |
| Trap shooting | Move the phone to aim; tap to shoot | Mouse or arrows aim; click or Space |
| Table tennis | Swipe up to drive, down to cut; the faster the swipe the faster the ball, its angle places it. High balls: swipe fast to smash. Too much power with poor timing goes out | Space fast, Up soft, Down cut; Left / Right place it |
| Golf | One par 3 hole against 5 rivals. Drag the ball back for power (sideways against the wind) and let go with the arrow in the green. Putts are played the same way: aim sideways reading the slope. Fewest strokes win; a tie goes to the closer tee shot | Drag the ball back with the mouse |
| Basketball | 5 shots at a hoop that never stops, quicker with each. Hold to jump, point the dotted line where the hoop will be while hanging in the air and let go. Clean basket 3, off the iron 2 | Hold Space or the mouse; arrows or drag aim |
| Skateboarding | 45 s on a half-pipe, which the skater rides alone. Swipe in the air to choose a grab, kickflip, 360 or backflip; time slows down and three arrows have to be repeated before landing (less time for the harder tricks). A miss drops the skater to the knees while the clock runs. Landed tricks build up height; repeats score less | Arrows (or drag) |
| Penalty kicks | Tap one of 8 spots, then tap while the power is in the green; in goal, tap where to dive | Arrows choose; Space confirms and kicks |
| Fencing | Over the shoulder. The rival's sword keeps moving and stops dead as he attacks: swipe across it to block, then tap the spot of his body to hit (not the one his sword covers). The thrust plays in slow motion and he may dodge it, more so if you take long or repeat the spot; first to 5 | Drag the mouse to block and click the spot |

Without a motion sensor (or without permission to use it), dragging a finger tilts instead; trap
shooting aims by tapping. These controls were checked with emulated touches and have yet to be
tuned on real phones.

## Medals

- Individual events: 1st is gold, 2nd silver and 3rd bronze. An athlete without a mark gets none.
- Duels (table tennis, penalties, fencing): winning is gold, losing by 1 silver, by 2 or 3 bronze.
- Boxing: winning is gold, a draw silver, losing on points bronze.
- Any level counts. The best medal of each event shows on its card and on the runner setup.
- Gold in all 26 playable events opens the final: the champion's podium.

## Training and form

The athlete has seven bars, from 0 to 100 (new athletes start at 50). Each event leans on a main
bar (70%) and a second one (30%); the runner setup shows both.

| Bar | Main bar of |
|---|---|
| Speed | 100 m, speed climbing |
| Strength | Shot put, weightlifting, javelin |
| Jump | Long jump, high jump, pole vault |
| Stamina | 400 m hurdles, swimming, rowing, canoe, cycling |
| Aim | Archery, trap, penalty kicks, golf, basketball |
| Balance | Diving, surfing, sailing, balance beam, skateboarding |
| Reflexes | Boxing, table tennis, fencing |

**An event is locked while either of its two bars is below 50.** Its card shows a padlock and the
missing bars; choosing it explains what it needs and leads to training. Athletes saved before this
rule had their lower bars raised to 50 once.

**Competing wears the athlete out:** starting a competition (or retrying) takes points from the
event's main and second bars, even if it is abandoned. Harder levels cost less, as the medal is
further away:

| Level | Main bar | Second bar |
|---|---|---|
| Easy | 10 | 5 |
| Normal | 7 | 4 |
| Hard | 4 | 2 |

 The form of that competition
is taken before paying. The runner setup shows the cost; a tired athlete cannot start and is shown
what to train.

The resulting form changes the strength of the rivals (from 10% stronger with empty bars to 10%
weaker with full ones) and, in most events, how forgiving the controls are. It does not change the
player's own marks. Tables live in `career.js`.

Training is free: run, jump rope, lift weights, box jumps, target shooting, yoga, juggling, eat
and rest. **Doping** fills one random bar and takes 5 points from every other. After any session
the athlete rests, and a see-through window with a countdown covers the buttons. The rest starts
at **5 minutes** and grows by about 2 minutes with every event that has a medal (any colour), up
to **1 hour** with all 26: `5 + 55 × medals / 26`, in whole minutes. Its length is set when
training, so a medal won meanwhile does not extend it. A session that changes nothing (the bar is
already full) needs no rest.

Bars, medals and the time of the last session are stored in the browser (`localStorage`):
clearing it also loses the progress. The rest relies on the clock of the device.

## Debug mode (temporary)

Adding `?debug` to the address (`https://finger-podium.github.io/?debug`) plays any event without
limits: nothing is locked or worn out, rivals and controls are those of a new athlete, and no
medals or records are saved. A `DEBUG` tag shows at the bottom left. **Remove it before launch.**

## Screens

1. **Title**: single player, my athlete, training and the final (multiplayer is not available
   yet). Keys: Enter, A, T and F.
2. **Events**: four groups of six or eight; arrows at the bottom or Page Up / Page Down change group.
3. **Runner setup**: country, name and level, next to an athlete performing the event.
4. **Competition** and results.

To add a discipline in the shared engine: define its rules in a `rules-*.js` file (see
`events.js`), draw it in `scenes.js`, describe its controls in `GUIDES` (`event-ui.js`), add it
to `EVENTS` (`home.js`) and `career.js`, draw its card (`card-art.js`) and its setup movements
(`poses.js`).

To add a discipline with its own screen: write its rules (`<name>.js`, DOM-free) and its screen (`<name>-ui.js`),
register the screen in `screens` (`game.js`), add both scripts to `index.html`, enable the event
in `EVENTS` (`home.js`), draw its card in `card-art.js` and give it movements for the setup screen in
`moves.js` (plus its height in `HEADROOM`, `menu.js`).

An event screen returns `{ lock, start, update, draw, key, click }` and optionally
`keyUp`, `down`, `move`, `up` (raw pointers), `flick` and `wheel` (two-finger movement).

## Sound

All sound is 8-bit. The game asks for it as soon as the page loads. Browsers that do not allow
sound before a gesture (the usual case on phones) show **Tap to start** over the title; that first
tap, click or key press only starts the sound.

- The menu music starts and, 1 s later, an announcer shouts "Finger Podium!" while the music
  goes down to make room. The stadium cheers 1.5 s after the name, over the music turned
  almost off.
- The menu music loops in the title, event and runner screens.
  It stops when a competition starts and plays again back in the menus.
- When the final table of a competition comes up, the crowd cheers if you won and boos if you
  did not (a draw counts as not winning).
- The options screen turns the music off; the announcer, the starter and the crowd are still
  heard. For silence use the volume of the device.
- Sound stops while the page is hidden. On iPhone the silent switch may mute it.

The music (an original tune), the false start beeps and the noises of the events are generated
in the browser by `synth.js`. The other sounds are stored in `sounds.js`.

### Event noises

Every event is heard while it is played: footsteps, strokes, oars and pedals, throws and
landings, hits, bounces, whistles and bells, plus a chime or a buzz for what went right or
wrong. They are not part of the music switch of the options. The demos of "how to play" are
silent.

- `cues.js` watches the state of each event from one frame to the next and names the noises
  of what happened, so the rules know nothing about sound. A few older noises (the shot of the
  trap, basketball and the skate ramp) are still listed by the rules in `state.noise`.
- Repeats closer than a few hundredths of a second are dropped, and the noises that sound all
  the time are played softer (`SOFT` in `audio.js`).
- To add one: synthesize it in `FX` (`synth.js`) and name it in the event's entry in `cues.js`.

### Credits

| Sound | Source | License |
|---|---|---|
| Cheer | [19 Football Crowd - Reaction To Goal](https://freesound.org/s/528799/) by D.jones | CC0; trimmed to seconds 4-8, mono, filtered, limited, faded, 8-bit |
| Boo | [crowd booing](https://freesound.org/s/264378/) by HowardV | CC0; trimmed to seconds 0-4, same processing |
| Announcer and starter | "awb" voice of [CMU Flite](https://github.com/festvox/flite) | Synthesized, then stretched, re-pitched and given echoes |

## Runner setup

| Action | Mouse | Keyboard |
|---|---|---|
| Country | Click a flag | Arrow keys |
| Name (up to 8 characters) | | Type, Backspace |
| Level | Click a button | Tab |
| Start | Start button | Enter |
| Back to events | Back button | Esc |

## Phones

| Device | Orientation |
|---|---|
| Phone | Upright, full screen with no letterboxing and the camera close to the athlete (sideways also works, in 16:9) |
| Tablet | Landscape; the race pauses while held upright |

| Action | Touch |
|---|---|
| Charge speed (hurdles) | Swipe down anywhere; alternate fingers to charge faster |
| Jump (hurdles) | Quick upward flick |
| Name | Tap the name box to open the system keyboard |
| Back to menu | `MENU` button |

Android browsers switch to full screen on start. iPhone Safari does not support it;
use "Add to Home Screen" to hide the browser bars.

## Sense of speed

Field of view and camera height change with speed, plus trackside poles, ground
marks, speed lines and camera shake.

## Run

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## Pause

On a computer, `Esc` pauses any competition and opens a menu with **Resume** (`Enter` or `Esc`)
and **Menu** (`M`). Losing the captured pointer, for instance by switching windows, pauses too.
Pausing lets go of held inputs, so a drawn bow relaxes without shooting. Browsers may need a
second click to capture the pointer again right after `Esc`.

The menu also offers **How to play** (`H`). Phones and tablets pause with the button across
from **Menu** (below it on wide screens and in the 400 m hurdles).

## Intros

Every event opens with 7.6 s of drone shots: its venue from above, a low pass by what is
special about it and a descent to the athlete's back. A tap, click or key skips them; retries
do not show them again.

- The athletics events happen in the stadium of the 400 m hurdles. The jumps and throws add
  their equipment on the infield, with their own middle shot, and their advertising can be
  booked from the intro too.
- The other 19 events have a 3D venue of their own (pool, ring, golf hole, velodrome...).
- `flyover.js` holds the shots; `venues.js` the venues, the infield pieces, their camera and a
  small painter (floor first, then everything else from far to near).

## How to play

Before the start of every event, after its intro, two or three numbered
cards say how to play it: one short word, the gesture or keys, and the game itself in a loop.
The event waits for **I'm ready** (`Enter` or `Space`), and only then does it cost the athlete
form. Retries go straight to the start; the cards can be read again from the pause.

- `guides.js`: the goal of each event and, per card, its word and the gesture to draw.
- `demos.js`: the pictures. A robot plays the event on a screen of its own (the bots of the
  rules, or one written for the events with screens of their own), fast-forwarded to the moment
  of the card. `FOCUS` frames each picture.
- `howto.js`: layout and drawing of the cards.

## Hurdles controls

| Action | Trackpad | Keyboard fallback |
|---|---|---|
| Charge speed | Swipe down repeatedly; alternate two fingers to charge faster | Alternate Left / Right |
| Jump | Quick upward flick, one or two fingers | Space |
| Start / retry | Buttons on screen (the pointer is captured during the race) | Enter |
| Debug panel | | D |
| Invert two-finger direction | | I |
| Back to menu | Results screen button | M after a race, R during it |

## How gesture detection works

Each downward swipe adds 8% to the power bar; the bar leaks continuously and
sets the target speed.

| Gesture | Signal |
|---|---|
| One-finger swipe | Pointer movement (`movementY > 0`) under Pointer Lock |
| Two-finger swipe | `wheel` events; sign depends on the natural scrolling setting |
| New swipe | 55 ms of silence, upward movement, or re-acceleration |
| Jump flick | 60 px of upward travel within 100 ms, once per movement |

An OS momentum tail never adds swipes. All thresholds live in `DEFAULTS` in `input.js`.

## Known limitations

- Motion sensors need HTTPS (or `localhost`); iPhone asks for permission on the first tap.

- Individual fingers are invisible to the browser; overlapping swipes may merge into one.
- Natural scrolling is assumed (Safari auto-detects it). Press `I` if two fingers do not charge.
- Lifting the fingers emits no event, so the jump is an upward flick instead.
- A fast hand repositioning upwards also triggers a jump.
- A physical mouse can also drive the runner.
- Tuned with synthetic events only; it still needs calibration on real hardware.

## Tests

```bash
node --test
```

## Online version

AWS deployment (S3, CloudFront, EC2) is described in [infra/README.md](infra/README.md).
Planned features are listed in [ROADMAP.md](ROADMAP.md).

## Files

| File | Purpose |
|---|---|
| `index.html` | Page and canvas |
| `input.js` | Gesture detector (DOM-free, testable) |
| `home.js` | Title and event selection screens |
| `art.js` | Menu pictures: the podium and the cached event cards |
| `menu.js` | Runner selection screen |
| `venues.js` | Venues and cameras of the intros (data and cameras testable) |
| `howto.js` | "How to play" cards (layout testable) |
| `guides.js` / `demos.js` | Their words and gestures, and the robot that plays their pictures |
| `mobile.js` | Touch gestures, system keyboard and screen changes |
| `layout.js` | Logical size and camera framing per device (testable) |
| `countries.js` | Outfits and pixel flags |
| `avatar.js` | The athlete of every event: a rotatable pixel figure with its poses, equipment and surname on the back |
| `moves.js` | Movements of the athlete on the setup screen (testable) |
| `font.js` | Bitmap font and name sanitizing |
| `track.js` | Oval geometry and coordinate conversions (testable) |
| `starter.js` | Starter's calls and false starts (testable) |
| `race.js` | Hurdles simulation, rival AI and standings (testable) |
| `longjump.js` | Long jump rules, rivals and standings (testable) |
| `longjump-ui.js` | Long jump input, HUD, angle meter and results |
| `contest.js` | Rivals, attempts and standings shared by the field events (testable) |
| `spin.js` | Circle-and-throw gesture detector (testable) |
| `shotput.js` / `shotput-ui.js` | Shot put rules (testable) and screen |
| `archery.js` / `archery-ui.js` | Archery rules (testable) and screen |
| `bow-art.js` | Archery sight art |
| `boxing.js` / `boxing-ui.js` | Boxing rules and opponent (testable), screen and tilt input |
| `weightlifting.js` / `weightlifting-ui.js` | Weightlifting rules (testable), screen and vibration |
| `lift-art.js` | Weightlifting hall and platform |
| `scene3d.js` | Small 3D camera for the infield events |
| `fieldui.js` | HUD and results shared by the events |
| `render.js` | Chase camera, ground, stands, hurdles and sprites |
| `synth.js` | Menu music, event noises and decoding of the recorded sounds (testable) |
| `cues.js` | Which noises each event makes, from the changes of its state (testable) |
| `sounds.js` | Announcer, starter, cheer and boo recordings, with their credits |
| `audio.js` | Sound playback: unlocking, menu music, starter and crowd reactions (testable) |
| `career.js` / `career-ui.js` | Medals, training bars (testable), athlete, training and champion screens |
| `journal.js` | History of competitions and training, kept in the browser for the endings (testable) |
| `events.js` | Matches, attempts and standings of the shared engine (testable) |
| `rules-race.js`, `rules-field.js`, `rules-skill.js`, `rules-golf.js`, `rules-hoops.js`, `rules-skate.js` | Rules and a test bot for 20 events |
| `event-ui.js` | Touch, tilt and keyboard input, HUD and results of those events |
| `scenes.js`, `golf-art.js`, `hoops-art.js`, `skate-art.js`, `surf-art.js` | Their drawings |
| `showcase.js`, `showcase-art.js` | Setup-screen previews with scenery: choreography and drawing |
| `touch.js` / `motion.js` | Gestures and tilt (testable) |
| `poses.js` | Athlete poses of those events |
| `card-art.js`, `card-paint.js` | The picture of every event card and the pixel painter that fits it to any card size |
| `backdrops.js` | The scenery in the look of the cards: skies, city, stands, halls and grounds |
| `game.js` | Input wiring, state machine, HUD and main loop |
| `*.test.js` | Unit tests |
