# Fast 3D vault — short design (2026-12-25)

## Why
Make the app feel premium with real 3D, especially on phones, without making it slower.

## Approaches considered
- **Picked:** one vault model. Computers draw it live with Three.js after the numbers show;
  phones get pre-rendered layers of the same model, moved with CSS.
- Three.js everywhere: can be turned with a finger, but costs phones ~186 KB and battery.
- CSS-only 3D everywhere: lightest, but no real metal or reflections on computers.

## Design
1. Dashboard net-worth card: a safe whose door swings open to show the coins (green = assets,
   red = debt, split by the existing `stackCounts`). Replaces the plain coin stacks.
2. The picture version is added right after the numbers paint and also follows the real split.
3. Live 3D only on screens of 961px or more, once idle, and never with Data Saver, a slow
   connection, reduced motion, a weak device, software WebGL or the Android app.
4. A scene stops drawing once nothing moves, and wakes for the pointer, a resize or a return.
5. The opening plays once per visit; theme changes and new balances start already open.
6. Cards and buttons share one light from above (existing shadow tokens), dark and light.

## Limits
No new packages, no data or balance changes, same page order, no deploy. The numbers never move
when the 3D arrives. New images about 30 KB in total.

## Not included
The sign-in/landing vault keeps its look and its motion. Analytics keeps its 3D bars on phones.
