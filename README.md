# PinDrop

A "pull the pin" physics puzzle. Pins hold back piles of balls: pull them in the right order, and the balls drop into the cup.

**[Play it in your browser](https://scottjahn.github.io/PinDrop/)**, on a phone or a computer.

<p>
  <img src="public/screenshots/phone-1.jpg" width="240" alt="Coloured balls rolling down a pin towards a pile of grey ones">
  <img src="public/screenshots/phone-3.jpg" width="240" alt="A level with a bomb, two portals, and a blue and a red cup">
  <img src="public/screenshots/phone-2.jpg" width="240" alt="The list of levels, in groups of ten">
</p>

- Eighty levels in eight groups, with bombs, lava, locked pins, two colours, bumpers, moving platforms and portals
- No ads, purchases, accounts or tracking. Every level and every hint is free
- Works without a connection once it has been opened, and keeps your progress on your device

## How to play

- Tap a pin, or swipe along it, and it slides out. It does not go back in.
- Fill the cup to the number at the top. Balls of any colour count, unless the cup has a colour of its own.
- Grey balls do not count until a coloured ball touches them. If one gets into the cup while it is still grey, you lose.
- There is no hurry. Every level can be won by letting the balls settle between pulls.

On a computer you can also use the arrow keys to choose a pin and Space to pull it. H gives a hint, R starts again and Esc pauses.

### Install it on Android

Open the game in Chrome, then choose **Add to Home screen** or **Install app** from the menu. It opens full screen and works in airplane mode. When there is a new version, the home screen offers an **Update** button. Your progress stays.

## Working on it

You need [Node](https://nodejs.org) 22.18 or newer, and Chrome for the browser tests.

| Command | What it does |
|---|---|
| `npm install` | Gets everything the project needs |
| `npm run dev` | Runs the game, and reloads it when something changes |
| `npm run editor` | Opens the level editor |
| `npm run levels` | Plays every level in every possible order, and reports problems |
| `npm run levels -- 12` | Shows how each order ends in level 12 |
| `npm run lint`, `npm run typecheck` | Look for mistakes in the code |
| `npm test` | Tests the rules, the levels and the solver |
| `npm run build`, then `npm run test:e2e` | Plays the built game in Chrome, every level included |
| `npm run icons`, `npm run screenshots` | Draw the icons and take the pictures again |

Set `BROWSER` to `msedge` or `firefox` to run the browser tests in another browser. Firefox needs `npx playwright install firefox` first.

Every push to `main` is checked by GitHub Actions, and published if all is well.

### How it is put together

- `src/sim` is the game without a screen: physics, rules and the solver. It gives the same result on every device, so a level that is proven to work here works on a phone too.
- `src/levels` has the levels, and the checks that they must pass.
- `src/render`, `src/sound` and `src/ui` are what you see, hear and touch.
- `tools` has the level editor and the scripts above.

[PLAN.md](PLAN.md) explains the choices behind it.

### Making a level

Run `npm run editor`, place things, press play, and save. The editor plays every order for you. A level is accepted if it can be won with two balls to spare, and if at least one order loses. Give it an `id` that you will never change, because saved progress refers to it.

## Licences

PinDrop is free to use, change and share under the [MIT licence](LICENSE).

The game contains open source parts by others: the [Rapier](https://rapier.rs) physics engine and [Workbox](https://github.com/GoogleChrome/workbox). Their licences are in [licences.txt](public/licences.txt), and in the game under Settings.
