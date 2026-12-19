# Turbo Tides • Levi’s World Cup

Build with `npm ci && npm run build` on Node 22.23.4 or newer, then open `dist/Turbo-Tides.html` in Chrome. Graphics, fonts, synthesized sound and code are embedded in that single file. No internet or server is needed. `npm run dev` starts local development.

The graphics are integrated: chunky cars wobble on the grid, flip through jumps, flatten into pancakes and celebrate at the finish. The giant countdown fills the sky while the camera flies toward the starting grid. Any key or touch returns to the driving view. All four islands have their own landmark moment, with birds, fish, clouds, flags and snow around the road.

## Drive with small hands

Easy driving is the default. Hold Space for gas, steer with ← and →, and tap ↑ for your item. Gas still needs to be held. Switch off “Easy driving” in the question-mark guide or a pit stop to use Classic: ↑ for gas and Space for items. Your choice and the key-and-finger guide are remembered.

| Key                                          | Action                                                |
| -------------------------------------------- | ----------------------------------------------------- |
| Enter                                        | Start, or go straight to the next race                |
| ← → or A D                                   | Steer                                                 |
| Space in Easy, ↑ in Classic, or W            | Hold for gas; press on countdown 1 for a launch boost |
| ↓ or S                                       | Brake; cancels the current boost                      |
| ↑ in Easy, Space in Classic, or tap the slot | Use one item charge                                   |
| Shift + steering                             | Drift; release Shift to boost                         |
| P or Escape                                  | Pause or resume                                       |
| J / K with Pit Crew enabled                  | Shared item / cosmetic horn                           |

On touchscreens, hold Gas with one finger and steer with another. Release gas to coast. Draft behind a rival, then pass. Rough shoulders slow the car; steer back to the road after a spin. No steering button is added for jumps.

## Mystery boxes

All six racers share physical boxes. The first car breaks a box for three seconds. A full slot keeps its item. The pictures shuffle, slow and settle onto the prize already chosen at collection. Press during the shuffle to reveal and use it immediately. Gold means ready. Three large dots mean three fresh presses; holding a key never spends another charge. Solo ↑ and Pit Crew J share one slot and cooldown.

| Item             | What it does                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reef Wrap        | Blocks one hit, for up to five seconds                                                                                                                                               |
| Skid Seed        | Tosses a coral seed toward a rival up to 60 m ahead, or drops one behind. The marked landing patch locks halfway through its 0.8-second flight, giving racers time to dodge.         |
| Echo Drum        | Spins nearby racers within 22 m. Jumping, protection or mist can dodge it.                                                                                                           |
| Tide Kick        | Gives 1.5 seconds of speed while gas is held                                                                                                                                         |
| Triple Tide Kick | Three separate Tide Kicks, at least 0.3 seconds apart. Overlapping boosts do not stack extra time.                                                                                   |
| Ember Sail       | Gives 2.2 seconds of speed and one-hit protection; clears spin                                                                                                                       |
| Star Kite        | Pulls distant stars toward the car for seven seconds                                                                                                                                 |
| Spring Fin       | Launches the car over traffic and ground hazards                                                                                                                                     |
| Mist Fold        | Passes through cars, attacks and rough-ground slowdown for four seconds                                                                                                              |
| Rumble Bloom     | Warns for 1.2 seconds, then shrinks and slows racers ahead for 2.5 seconds. Drive over a tiny car to squash it into a pancake! It keeps steering and springs back after 1.8 seconds. |
| Tempest Ray      | Warns the leading racer for 1.8 seconds, then slows that racer for two seconds. You get an immediate protected Ember Sail boost.                                                     |

Leading the race? Expect more protection. Chasing someone? Expect more speed. Far behind? A rare storm can help. The badge on the slot shows the current kind of prizes. Storms start after 12 seconds, need a real gap, share one field-wide reservation and cooldown, and stop being awarded when the leader has less than 120 m left. A held storm used inside that margin becomes Ember Sail. A shield or Mist Fold at impact beats a storm; jumping does not. Held storms expire into Ember Sail after ten racing seconds.

Five stars add 1.7 seconds of boost, even during another boost. Brake cancels active boost and preserves unused triple dots. Ordinary spins are short, and successful hits grant protection against repeated attacks.

## Race together and choose the feel

Enable “Pit Crew” in the guide or pit stop. A grown-up taps J to time the shared item and K for a two-note horn while Levi drives. Solo controls still work. There is one car and one camera for the family.

“Help me rejoin” starts on. Held gas resumes driving after recovery returns the car to the road. It does not steer ordinary corners. Switch it off for manual recovery. Cruise and Sport also offer a bounded tailwind to an actively driving child far behind; Pro and Legend retain their competitive pace.

“Gentle effects” removes camera kick, FOV pulses, body bounce, speed lines, flying tokens and confetti, and reduces ambient particles. The OS reduced-motion preference enables the same reductions. Static item pictures, charge dots, warning rings and countdowns remain. Sound has its own remembered mute button. Original synthesized stings use at most eight effect voices; threats take priority and briefly soften the engine.

The three-second countdown doubles as a track flyover. Any fresh key or touch skips the camera move; gas, steering and items keep their normal controls. GO dives into the chase view. Rumble Bloom punches the camera toward the tiny pack with a brief cool light pulse. A full-size car can flatten a tiny car. SPLAT splashes above the road, the camera bounces, and the pancake springs back with a BOING. Rivals can squash Levi too, at most once every six seconds; Reef Wrap and Mist Fold protect him. A landing has a low thump. At the finish, the actual winner coasts and the camera orbits in presentation time only; scoring and simulation timing remain unchanged. Next and Enter work throughout. Gentle effects skips all camera choreography and lighting pulses.

One optional render pass adds a small glow around bright surfaces, a soft vignette and a turquoise boost edge. Sustained frames over 22 ms drop this pass and halve local decorative particles first; further pressure caps pixel ratio at 1. Quality returns slowly after sustained frames below 18 ms. Gentle effects bypasses the pass. Geometry, materials, render targets and the synthesized noise buffer are reused.

## Four islands, one cup

| Track         | What to look for                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Palm Bay      | A huge smiling whale breaches and sprays over Whale Wake Causeway. Ride its green wake or stay in the safe centre lane.        |
| Copper Canyon | Drumstone Leap launches the car through giant hanging copper rings, with solid road beneath the jump.                          |
| Neon Heights  | Tunnel Orchestra plays original notes as you drive through its arches. Outside lanes boost; the centre stays steady.           |
| Glacier Run   | Aurora Slide has a star trail on the slippery left ribbon. Stay right for grip, beneath glowing curtains and cheering snowmen. |

Choose any starting postcard. A cup visits all four islands for three laps each. Every finish banks stars and earns that island’s passport stamp, whatever your place. The finish card tells one factual story: places regained, a completed jump, or stars collected. Next and Enter work immediately.

Open the passport inside the guide to see stamps and preview earned extras on the live car. Four stamps unlock a wind fin. Fifty and one hundred lifetime stars unlock wake and spark trails. Extras are cosmetic. Paint unlocks at 10, 20 and 30 banked stars; paint, records and Easy/Classic settings are preserved.

Races award 12, 9, 7, 5, 3 and 1 points, totaling 37 per round. Racers still on track when Levi finishes score in current order. Cup ties use wins, then the better final result.

## Verification

`npm run check` runs formatting, all Node tests and the offline build. Simulation steps stay at or below 1/120 second. Fixtures inject seeded random generators and explicitly disable recovery help when testing manual recovery.

`node tests/guide-browser.mjs` checks controls, settings pairs, persistence and six layouts. `node tests/items-browser.mjs` checks shared inputs and muted Gentle effects. `node tests/offline-browser.mjs` completes a keyboard-driven `file://` race with HTTP(S) blocked and asserts zero page errors or network attempts. `npm run test:browser` drives a real-time race; `npm run test:cup` drives all four courses and verifies cup scoring. These driving tests read the minimap and send real keyboard events.

`node tests/scenes-browser.mjs` builds a separate, temporary instrumented fixture for deterministic screenshot and presenter/effect assertions. Its simulation controls are absent from the shipped game. Screenshots go to `/tmp/levi-w2-*.jpg`. Browser automation uses Chrome/SwiftShader and does not establish hardware frame-rate performance.

`node tests/graphics-browser.mjs` uses one headed, hardware-accelerated Chrome and closes it afterward. It checks camera skipping, live GO controls, storms, squash/pop-up event wiring, finish ranking and immediate Next, reduced motion, stable GPU resource counts and seven synthesized audio waveforms. It writes `/tmp/levi-gfx-int-*.jpg` and `/tmp/levi-gfx-int-performance.json`. It also checks the integrated car animator. Node course-feature tests check landmark pools and adaptive particle density. The shipped HTML contains none of the fixture controls.

Every course now has a curved 3.6 m mega ramp with rails, chevrons, bunting and launch bulbs, an automatic Star Roll, Nose Wiggle or Wheel Fan, a landing boost and a breakaway foam arch. The foam arch stands 8.5 m tall under a 12.5 m winking star crest. Rings span about 13 m, and the dotted flight guide fades to 6% of its approach opacity in flight. Rings stay full-size and bright through the pass, then fade behind Levi so a nearby rim cannot cover the chase view. Incidental terrain is cleared from the ramp corridor. The camera eases back by up to 8 m to show the flight and landing, then kicks on the landing or a drift release. Easy driving starts a drift after a sustained hard turn at speed; straightening releases it. Shift still drifts manually in both layouts. Spark, Blaze and purple ULTRA charge for 0.35, 0.85 and 1.5 seconds and release boosts lasting 0.6, 1.0 and 1.6 seconds. One card and one pooled spark system show each tier, followed by a flame burst on release.

`game.js` sends all five stunt events to the car effects and world spectacle before filtering player feedback. The world owns the single intact foam arch and its star crest; car effects use `archDebrisOnly` to render the single pooled burst, plus tricks, drift sparks, flames and landing reactions. Broken foam stays gone for that lap. The screen receives earned drift tiers, and the finish tracker receives completed trick distances. Braking away a landing reward shows “Clean landing!” without promising a boost. Gentle effects and OS reduced motion keep a steady chase view with no kick and calmer effects, with identical physics and rewards. The simulation step remains 1/120 second.

`AUDIO_CUES` in `audio.js` exposes the event cue table: `takeoff` (roar and trick whistle), `trickLanded` (thump), `driftTier` (three rising dings), `driftRelease` (tiered whoosh), and `archBroken` (foam crunch). `updateEngine(speed, {active, boosted, drifting, driftTier})` controls the continuous drift hiss. Its source, filter, gain and shared noise buffer are created once on unlock; updates allocate no nodes. The audible hiss counts toward the existing eight-effect-voice cap, yields to threat cues, and stops on pause, mute and disposal.

`node tests/leap-browser.mjs --baseline` and then `node tests/leap-browser.mjs` compare packet base `85ec3e4` with the integrated presentation in one Chrome at a time. The temporary fixture stages flight/event state and checks Easy/Classic/Shift inputs, unchanged step size, player-only camera kicks, desktop/phone framing, Gentle effects, rendered audio, single drift callouts, cancelled landing captions and stable GPU resources across repeated flights. Its screenshots and measurements use `/tmp/levi-leap-final-presentation-*`.

`node tests/leap-driven-browser.mjs --drift` and `node tests/leap-driven-browser.mjs --course N` (0–3) drive from the starting grid with keyboard events and naturally collected items. A temporary read-only probe supplies steering telemetry; it never moves cars, assigns items, awards boosts or emits race events. Earned frames are held for screenshots of ULTRA/release and each ramp’s lip, apex over rivals, landing boost and player arch smash. Screenshots and event evidence use `/tmp/levi-leap-final-*`. Add `--gentle --course 0` for earned calm climb/apex captures. The probe checks car lift on the deck, flight-guide and passed-ring fading, exclusive intact/debris rendering and absence of credited arches after the burst. The keyboard pilot saves Mist Fold until after a ramp so the photographed trick stays visible. The harness uses Cruise difficulty and Easy controls. It closes Chrome and deletes its fixture on exit; no probe enters the shipped HTML. These checks do not establish Mac mini frame rate.

Pre-leap graphics measurement on 2026-12-19: Chrome 159, Apple M5 Max / ANGLE Metal, 1280×720. The fixed six-car Palm Bay comparison grew from 50 calls / 220,868 triangles on base `c8c394b` to 60 / 239,537 with all four graphics packets. Crowded landmark scenes with six cars, stars and a Bloom warning rendered 76 / 256,041 on Palm Bay, 71 / 205,755 on Copper Canyon, 73 / 233,797 on Neon Heights and 76 / 174,539 on Glacier Run. The glow adds one call and one triangle. Eighty alternating on/off pairs with GPU timer queries measured median added GPU time of about 0.4 ms at DPR 1 and 0.9 ms at DPR 1.6, under the 2 ms budget. Synchronized one-pixel readback also checks completed frames rather than JS submission alone. These are laptop measurements; the Mac mini remains the coordinator's performance gate.

Before the MEGA visual merge, the integrated next-leap crowded scenes measured 76 calls / 258,493 triangles on Palm Bay, 73 / 207,111 on Copper Canyon, 75 / 235,101 on Neon Heights and 79 / 177,495 on Glacier Run with the same graphics harness. Actual keyboard-driven screenshots measured apex heights of 12.57–12.58 m and completed boosted jumps of 77.9–92.1 m. Boosts collected during a flight can carry the car farther than the roughly 77 m flight at 35 m/s.

After the MEGA visual merge, the same crowded scenes measure 78 calls / 280,467 triangles on Palm Bay, 74 / 217,599 on Copper Canyon, 76 / 257,063 on Neon Heights and 80 / 199,017 on Glacier Run. The glow adds about 0.38 ms GPU time at DPR 1 and 0.85 ms at DPR 1.6 on the M5 Max. The intact arch and crest disappear together; C alone renders up to 24 foam chunks for 0.6 seconds. Both renderers share the once-per-lap break lifecycle.

`node tests/integration-browser.mjs` drives the shipped offline HTML with keyboard events and reads the minimap. It captures all four landmarks and the finish. `--squash` searches ordinary races and real box awards for both squash directions; it never injects an item, moves a car or assigns simulation state. Captures use `/tmp/levi-gfx-int-*.jpg`. The render benchmark remains a separate deterministic fixture, so its draw-call counts can be compared reliably.

## Play it anywhere

Open **https://aaronbenz.github.io/turbo-tides/** in Chrome or Edge and press **Install** in the address bar (Safari: Share, then Add to Dock). The game opens as its own app with a desktop icon.

- **Offline:** after one online launch it plays with no internet.
- **Updates:** every push to `main` rebuilds the site. An installed copy loads the new version the next time it opens online, with no reinstall. Saves stay put.
- **Single file:** `npm run build` also writes `dist/Turbo-Tides.html`, a self-contained copy that runs straight from disk.

`node tests/compat-browser.mjs` covers older browsers. It forces the CSS `:has()` fallback on and checks it against native `:has()` through a real race. It also checks that a browser without WebGL 2 gets a card naming what to use instead. The game supports Safari 15 or newer and current Chrome, Edge and Firefox. Safari 15.0–15.3 get small fill-ins for dialogs, `.at()`, `Object.hasOwn` and `randomUUID`.

`npm run site` assembles the web version in `site/`. `node tests/web-browser.mjs` (after `npm run site`) checks the install manifest, the offline cache, that a new version reaches an installed copy, and that saves carried over from the single-file copy never overwrite newer ones.

## Publishing updates

This game is developed inside a private workspace and published to the public repo `aaronbenz/turbo-tides`. From the private copy, `npm run publish:public` copies only the game to the public repo and pushes, which republishes the site. `npm run ship` does that and refreshes the Mac mini's offline copy (see the private install-mini skill). The Mac mini's launcher plays the web version and hands old saves to it on its first online launch.
