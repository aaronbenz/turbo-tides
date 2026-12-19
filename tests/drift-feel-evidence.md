Packet DRIFT v1 evidence

Base: `bef3be117f0a90d435d7445153f50d0d72b661b4`. Branch: `levigame-drift`.

The drift now bites into the turn, keeps steering through its hop, and catches a held Easy corner before the shoulder. The chassis eases into a 26.4-degree nose-in slide and unwinds on release. Sparks and flames follow the chassis. Existing original tier dings, hiss, whoosh and camera release kick remain. The three tier thresholds and reward durations are unchanged. The new paths reuse scalar state and existing matrices; anticipation reuses the integrator's curvature sample instead of adding allocating world-frame calls.

`node tests/drift-feel-browser.mjs --before` loads the base JavaScript directly from git. `node tests/drift-feel-browser.mjs` loads the current sources. Both use the current offline HTML shell, with only the guide hint wording differing from the original shell. `--gentle` repeats Palm Bay with Gentle effects. The temporary bundle adds read-only telemetry and actual rail-contact reporting; none of those hooks enter the shipped game. It supplies seed 71 at race creation and never places a car, assigns an item, awards a boost or emits a gameplay event.

Each row is the first lap from the starting grid, with the real six-car field, natural pickups and rival attacks. Both policies use Easy controls, Cruise difficulty and rejoin enabled. The child holds Space and the arrow toward a corner detected from the drawn minimap, releases when it straightens, and corrects when facing over 40 degrees away from the road. The adult holds Space and Shift through those corners and aims toward the centreline with the arrows. Decisions run at 10 Hz. The presentation clock advances 50 ms per frame; the actual game input path subdivides every simulation step to at most 1/120 second. These runs measure driving outcomes, not hardware frame rate.

Values are BEFORE → AFTER. Gentle starts are starts where the measured bend magnitude is below 0.35; explicit Shift is allowed there. Tiers count drift endings at none/Spark/Blaze/ULTRA, including the tier of an unfinished drift at the lap line. Boosts count actual rewarded releases, so cancelled terrain-hop charge and an unfinished last drift do not count as boosts. Off/rough are seconds; rails/rejoins are contact episodes and rejoin transitions; corrections are steering-direction reversals. Body yaw/roll are maximum absolute local chassis angles in degrees during drifting.

| Course / policy     | Drifts (gentle) | Tiers 0/1/2/3      | Boosts | Off/rough s             | Rails/rejoins | Corrections | Lap s         | Body yaw/roll °    |
| ------------------- | --------------- | ------------------ | ------ | ----------------------- | ------------- | ----------- | ------------- | ------------------ |
| Palm Bay kid        | 12 (7) → 5 (0)  | 7/2/2/1 → 0/1/2/2  | 3 → 5  | 6.75/5.55 → 0.00/0.00   | 0/6 → 0/0     | 24 → 23     | 28.05 → 21.45 | 7.4/9.2 → 26.4/3.2 |
| Palm Bay adult      | 13 (9) → 6 (0)  | 6/2/3/2 → 0/0/3/3  | 6 → 5  | 0.50/0.50 → 0.00/0.00   | 0/0 → 0/0     | 25 → 25     | 22.90 → 22.95 | 7.4/9.2 → 26.4/3.1 |
| Copper Canyon kid   | 18 (11) → 5 (0) | 8/9/1/0 → 1/1/1/2  | 8 → 3  | 8.80/6.65 → 0.00/0.00   | 2/7 → 0/0     | 33 → 22     | 30.95 → 23.40 | 7.4/9.2 → 26.4/3.2 |
| Copper Canyon adult | 15 (12) → 6 (1) | 6/5/1/3 → 0/1/3/2  | 7 → 4  | 0.45/0.45 → 0.00/0.00   | 0/0 → 0/0     | 25 → 26     | 24.20 → 24.00 | 7.4/9.2 → 26.4/3.1 |
| Neon Heights kid    | 22 (15) → 7 (0) | 13/7/1/1 → 0/4/2/1 | 8 → 6  | 8.35/7.55 → 0.00/0.00   | 0/6 → 0/0     | 34 → 24     | 31.00 → 25.55 | 7.4/9.2 → 26.4/3.2 |
| Neon Heights adult  | 12 (5) → 7 (0)  | 6/3/2/1 → 1/2/2/2  | 4 → 5  | 0.00/0.00 → 0.00/0.00   | 0/0 → 0/0     | 22 → 30     | 24.80 → 24.70 | 7.4/9.2 → 26.4/3.1 |
| Glacier Run kid     | 25 (19) → 6 (0) | 14/9/2/0 → 0/2/1/3 | 7 → 5  | 12.75/11.85 → 0.00/0.00 | 0/11 → 0/0    | 48 → 26     | 40.65 → 29.40 | 7.4/9.2 → 26.4/3.2 |
| Glacier Run adult   | 17 (13) → 7 (2) | 7/6/2/2 → 1/1/2/3  | 9 → 5  | 0.00/0.00 → 0.00/0.00   | 0/0 → 0/0     | 29 → 40     | 27.50 → 27.80 | 7.4/9.1 → 26.4/3.0 |

All eight AFTER laps have zero off-road time, rough-ground time, rail scrapes and rejoin triggers. Every child lap has zero gentle-bend drift starts. Gentle's final player state, all drift events, rewards, steering corrections and lap metrics exactly equal the normal Palm Bay child run. Gentle's maximum body yaw is 14.9 degrees, roll is zero, and every captured camera punch/bounce/shake value is zero. The normal Palm Bay release capture has 1.41 seconds of earned boost remaining, eight pooled flames visible across the field and a 0.3387 camera punch.

The existing drift timing fixture in `tests/drift.test.mjs` now declares bend 0.7 instead of a straight road. Sustained steering on a straight is intentionally no longer an Easy drift trigger; the isolated timing, release, cancellation and reward assertions are retained. New tests cover false corner starts, tight initial turn authority through the hop, five-second held corners, manual countersteering, terrain-hop continuity, countersteering before a shoulder, and smooth chassis yaw with bounded roll in normal and Gentle effects.

Validation passed:

- `npm run check`: formatting, 257 Node tests, offline build.
- `node tests/guide-browser.mjs`: inputs, settings pairs, persistence, OS motion and phone layouts.
- `node tests/items-browser.mjs`: Easy gas, Up/J shared item, no repeats, K horn, muted Gentle effects.
- `node tests/offline-browser.mjs`: completed a file race, zero HTTP(S) attempts, zero page errors, 37 points.
- `node tests/leap-browser.mjs`: 8 presentation checks passed, 0 failed, including audio and unchanged simulation step size.
- `npm run test:browser`: passed on attempt 1.
- `npm run test:cup`: passed on attempt 1, run after the race test; all four courses, 37 points per round, 148 total.
- Final driving probe: 8 keyboard-driven laps, all assertions passed, zero page errors. One Chrome at a time; temporary fixtures and browsers closed on exit.

Inspected screenshots:

- Palm Bay: [before](/tmp/levi-drift-before-kid-course-0.jpg), [after](/tmp/levi-drift-after-kid-course-0.jpg).
- Copper Canyon: [before](/tmp/levi-drift-before-kid-course-1.jpg), [after](/tmp/levi-drift-after-kid-course-1.jpg).
- Neon Heights: [before](/tmp/levi-drift-before-kid-course-2.jpg), [after](/tmp/levi-drift-after-kid-course-2.jpg).
- Glacier Run: [before](/tmp/levi-drift-before-kid-course-3.jpg), [after](/tmp/levi-drift-after-kid-course-3.jpg).
- [ULTRA](/tmp/levi-drift-after-kid-course-0-ultra.jpg).
- [Release](/tmp/levi-drift-after-kid-course-0-release.jpg).
- [Gentle](/tmp/levi-drift-after-kid-course-0-gentle.jpg).

Raw telemetry: `/tmp/levi-drift-before.json`, `/tmp/levi-drift-after.json`, `/tmp/levi-drift-after-gentle.json`. Check logs: `/tmp/levi-drift-{check,guide,items,offline,leap,browser,cup}.log`.

Remaining tuning observation: the adult minimap pilot uses 30 versus 22 steering reversals on Neon and 40 versus 29 on Glacier. Both remain completely on-road. This is one seeded first-lap comparison per policy/course; human Shift feel still needs a playtest. No checks are failing.
