# Jackpot Club — Arcade Slot Demo

A responsive browser slot machine made with plain HTML, CSS, and JavaScript. It uses the supplied purple Jackpot cabinet and symbol artwork from `assets/slot-machine/`.

## Play

Serve this folder locally so the browser exposes Web Crypto for unbiased random draws:

```powershell
py -m http.server 8000
```

Then open <http://localhost:8000>. No packages or build step are needed. Use **Spin Reels** or press **Space**. The wager can be changed in 5 credit steps from 5 to 100. Progress is saved in the current browser; **Reset Demo Credits** restores 1,000 credits and a 10 credit bet.

## Game rules and payouts

The three center symbols are the single payline. All three must match for a win. The bet is charged once when a paid spin starts, then the payout is added after the reels stop.

| Match | Payout | Draw weight per reel |
| --- | ---: | ---: |
| Cherries | 4× bet | 40% |
| Bells | 8× bet | 30% |
| Three 7s | 35× bet + 2 bonus spins | 20% |
| Three BARs | 60× bet | 10% |

Bonus spins use the current bet for payout calculations, but do not charge credits to start. The wallet and session net are only arcade credits; the game has no real-money wagering.

## Implementation notes

- `index.html` contains the semantic page structure and accessible controls.
- `styles.css` handles the responsive layout, cabinet overlay, lighting, and reel motion.
- `js/game.js` owns game state, credit and bet handling, persistence, RNG, payout rules, and optional synthesized sound.
- Each reel result is sampled independently according to the weights above. The code uses `crypto.getRandomValues()` and rejection sampling to map unsigned 32-bit values to integer ranges without modulo bias. Reel animation uses a long symbol strip and staggered CSS transforms with easing; the result is fixed before animation and displayed at the center payline when each reel stops.
- The four symbol images, cabinet artwork, and background are kept as individual files under `assets/slot-machine/`.

## Scope

This deliverable is the separate HTML/CSS/JavaScript browser game requested. It is not a Unity project and does not contain a Unity WebGL export. The supplied package appears to provide artwork only, so the browser version implements the slot logic and animations directly in the web files.
