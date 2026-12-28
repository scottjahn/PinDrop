# PinDrop: plan

A "pull the pin" physics puzzle game. Pins hold back piles of balls; pull them in the right order and the balls drop into the cup. It runs in a desktop browser and on phones, and installs on Android as a PWA.

**Not in scope, by choice:** ads, purchases, coins, accounts, analytics, app store listings. Every level, retry and hint is free, and the game makes no network calls once it is installed, except to check for updates.

## Rules of the game

- Tap or swipe a pin and it slides out along its own axis. It does not go back in.
- **Coloured** balls count when they land in the cup. **Grey** balls do not count until a coloured ball touches them, which colours them too, and that spreads through a pile.
- You win when the balls settle and the cup holds at least the level's target.
- You lose when a grey ball enters the cup, or when too few balls are left to reach the target.
- Every level can be won by waiting for things to settle between pulls. Fast fingers may help but are never required. This keeps the game fair, and it lets a program check every level (see M3).

## Technical decisions

| Area | Choice | Why |
|---|---|---|
| Language and build | TypeScript, Vite | Fast to work in, plain static output |
| Physics | Rapier 2D, deterministic build (`@dimforge/rapier2d-deterministic-compat`) | Built to give the same result on every device, so a level proven on the PC should play the same on the phone. It can also save and restore a running world, which the level solver needs |
| Drawing | Canvas 2D behind a small renderer interface | Enough for a couple of hundred balls with no extra library. If M1 shows it is too slow on the phone, PixiJS replaces it behind the same interface |
| Menus and HUD | Plain HTML and CSS over the canvas | Sharp text, keyboard and screen reader support, easy to resize |
| Levels | JSON files checked against a schema | Easy to edit, compare and test |
| Saved progress | `localStorage`, with a version number | Small data, works offline |
| PWA | `vite-plugin-pwa` | Manifest, offline cache and update prompt |
| Tests | Vitest for rules and levels, Playwright for the running game | Physics runs without a browser, so level tests are quick |
| Hosting | GitHub Pages, published by GitHub Actions | Free, HTTPS, and the repo is already public |

Two rules shape the code:

1. **The simulation knows nothing about the screen.** `src/sim` takes a level and a list of pulls, and steps at a fixed 60 times a second. The game, the tests, the editor and the solver all use it.
2. **The board has one fixed portrait shape** in its own units, scaled to fit. Phones fill the screen with it. Desktop centres it. A level never plays differently because of window size.

```
src/sim/      physics, pins, balls, rules (no DOM)
src/render/   canvas drawing, effects
src/ui/       menus, HUD, settings
src/audio/    sound and vibration
src/levels/   level JSON, schema, loader
tools/        level editor, solver
tests/        unit, level and browser tests
```

## Milestones

Each one ends with something you can open on your phone. Size is relative effort.

### M0. Installable shell (small)

Get publishing and installing working while there is almost nothing to break.

- Project setup: TypeScript, Vite, lint, Vitest, Playwright
- GitHub Actions: check every push, publish `main` to GitHub Pages
- Manifest, placeholder icons, offline cache, all set for the `/PinDrop/` address
- A placeholder screen that scales the portrait board to any window

**Done when:** you install PinDrop from Chrome on your Android phone, turn on airplane mode, and it still opens full screen.

### M1. Physics that feels right (medium)

The riskiest part, so it comes before any game rules.

- Fixed-step simulation, with drawing smoothed between steps for 90 and 120 Hz screens
- Walls, slopes, cup, balls and sliding pins
- Tap and swipe input with generous touch areas; the nearest pin wins when areas overlap
- A test board with sliders for bounce, friction, ball size and pin speed
- An on-screen frame rate counter

**Done when:** 200 balls hold a steady 60 fps on your phone, balls never pass through walls or pins, the same pulls give identical results on PC and phone, and pulling a pin feels good to you.

### M2. First playable (medium)

- Colouring by touch, cup counting, win and lose detection
- Detecting that the balls have settled, with a time limit so a level can never hang
- HUD: count against target, restart, next level
- Ten hand-written levels using only pins, slopes, coloured balls and grey balls

**Done when:** someone who has never seen the game plays all ten in a row without being told how.

### M3. Level tools (medium)

These come before the content because they decide how quickly good levels can be made.

- Level schema, with clear errors for bad files
- Editor in the browser, in development builds only: place, drag, rotate, play instantly, save JSON
- Solver: tries pull orders from each settled state, and reports whether a level can be won, how many orders win, and the shortest solution
- An automatic check that every level can be won and that at least one order loses

**Done when:** you can build a new level in the editor and play it on your phone after a push, and a deliberately impossible level fails the check.

### M4. More mechanics (large)

Add these one at a time, each with its rules, tests, editor support and two or three teaching levels:

1. **Bombs**: go off when a ball touches them and destroy whatever is nearby
2. **Hazards**: lava or spikes that destroy balls
3. **Blocked pins**: one pin stops another from sliding out
4. **Two cups, two colours**: each cup accepts only its own
5. **Bumpers and moving platforms**: a platform moves each time a pin is pulled, not on a clock, so that waiting always works
6. **Portals**

**Done when:** each one is understandable from its first teaching level alone. Any that is not fun gets cut, and the first four are enough for 1.0.

### M5. The game around the levels (medium)

- Home screen, level select, pause, settings (vibration, reduced motion; the sound setting comes with the sound in M6)
- Saved progress and best result per level, plus reset
- Free hints that show the solver's next pull
- Phone behaviour: the Android back button goes back instead of closing the game, the game pauses when you leave it, and notches and gesture bars are respected
- Desktop behaviour: mouse hover, keyboard control, sensible layout on wide windows
- Colours that also differ by pattern, for colour-blind players

**Done when:** every screen works by touch, by mouse and by keyboard, and closing and reopening the app loses nothing.

### M6. Look, sound and feel (medium)

- One original visual style across balls, pins, boards, menus and icon
- Pin slide, ball clatter, explosion and win effects, with matching sound and vibration
- Clatter limited so 200 balls sound good rather than noisy
- Short transitions that never delay a restart

**Done when:** it still holds 60 fps on your phone, and it looks finished in a screenshot.

### M7. Levels and 1.0 (large)

- Sixty levels in six groups, each group introducing or combining mechanics
- Order them using solver results, then adjust from real play
- A "new version ready" prompt that never interrupts a level
- Final icons and install screenshots, README, licence
- Full pass on your phone and on desktop Chrome, Edge and Firefox

**Done when:** all sixty pass the solver check, a few people have played through them, and an installed older version updates to 1.0 with its progress intact.

### 1.1. More levels

- Twenty more levels in two groups, which makes eighty. They have no new rules: platforms turn out to be lifts, pushers and gates as well
- Each one also has to end the same way however long the player waits between pulls, once the balls have settled

## Order and dependencies

M0 to M3 run strictly in order. After M3, M4 and M5 can swap or overlap. M6 needs both. Level making starts in M3 and continues to M7, so M7 is mostly selecting, ordering and polishing.

## Main risks

| Risk | How the plan handles it |
|---|---|
| Too slow on a phone with many balls | Measured on your phone in M1. Fallbacks in order: fewer and larger balls, freezing balls once they rest in the cup, PixiJS |
| Physics differ between devices | Deterministic engine, fixed steps, and a test that compares results across machines |
| First download is heavy | The physics engine is about 1.3 MB compressed. It is downloaded once and then cached. If that hurts, its separate-file build should be smaller |
| Levels are solvable but dull | The solver only proves a level works. Deciding whether it is fun needs people, so playtesting is part of M2, M4 and M7 |
| Too close to existing games | Original name, art, sound and levels. Nothing is copied from other pin games |

## What only you can do

- **M0:** in the GitHub repo, set Settings > Pages > Source to "GitHub Actions"
- **M1:** judge the feel, and run the frame rate test on your phone
- **M2, M4, M7:** play the levels, and find a few people to try them

## After 1.0, if you want more

- Daily puzzle generated from the date and checked by the solver, still fully offline
- Endless mode using the same generator
- Sharing home-made levels through a link, with the player-facing editor that needs
