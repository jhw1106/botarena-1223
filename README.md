# botarena-1223

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/jhw1106/botarena-1223/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/jhw1106/botarena-1223/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena — 10 Bots × 30 Orders × 2 Seat Orders: Replayable Sealed-Bid Duels with League, Knockout Cup & Version Diff**

A complete browser app in which autonomous bot strategies compete in
replayable sealed-bid duels. Watch a duel order by order with a live
momentum chart, auto-play a replay move by move with the reason for every
outcome, run a 1,080-duel round-robin league with a full stats panel,
crown a champion in a seeded single-elimination cup, and compare two
versions of your own bot on identical opponents and seeds.
Static files only, no network requests, no build step.

## Run it

```sh
node serve.ts          # serves game/ on http://localhost:8080
# or any static server:  python3 -m http.server -d game 8080
```

Open the page in desktop Chrome. Deep links: `?seed=42`,
`?screen=tournament`, `?shot=arena|replay|league|tournament` (the screenshot states).

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each order needs **1–5 capacity
  units** and pays at most **8–28 points** (its price ceiling).
- Each bot starts with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity. Each bot submits one **hidden integer bid**, or passes.
- A bid is valid only if it is **above the bot's cost (3 points per capacity
  unit)**, **not above the price ceiling**, and the bot has enough capacity left.
- The **lowest valid bid wins** the order. On equal bids a fixed seat
  priority decides: **seat A wins ties** (shown in the UI).
- The winner spends the capacity and earns **its own bid minus its cost**.
- Every order sequence is **played twice with the seats swapped** (each bot
  starts each playing with 24 capacity). The higher total score wins the
  duel; equal totals are a draw.
- An order with no valid bid (e.g. cost ≥ ceiling) goes to nobody.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward and back through all 60 orders (30 × 2 playings) with both bids,
   the winner, capacity left, running score and a **momentum chart**
   (running score difference, order by order) visible.
2. **Replay** — open any finished duel from its seed, scrub the slider or
   **auto-play** it at three speeds; each step explains why the order was
   won or lost. Seed and the short duel-log hash are shown large.
3. **Leaderboard** — round-robin of all 10 built-in bots (each pair, both
   seat orders, seeds 1–12 = **1,080 duels**) with wins/draws/losses,
   league points (3 per win, 1 per draw), win %, average score/diff,
   profit per order won, capacity utilisation, pass rate, and a
   head-to-head matrix.
4. **🏆 Tournament** — single-elimination cup: the top 8 bots by league
   position, each match a best-of-5 duels on deterministic seeds derived
   from one cup seed. Quarterfinals → semifinals → final, champion
   banner, and every match links straight into its replay.
5. **Compare versions** — run bot version X and version Y against the same
   three opponents on the same seeds; see the score difference and the list
   of individual orders where the result changed.
6. **Developer** — the bot interface, a no-code parametric bot builder, and
   JSON export/import of a full duel log (import replays from the seed and
   verifies the log hash, so tampering is caught).

## Built-in bots (deterministic)

| Bot | Style | Behaviour |
|---|---|---|
| Sprint 1.0 | volume | Bids cost + 1 on everything; wins early, earns 1 pt at a time, runs dry |
| Marge 1.0 | margin | Bids just under the ceiling; only wins when the opponent passes |
| Sniper 1.0 | selective | Passes unless headroom ≥ 8, then bids 45% from cost to ceiling |
| Taktik 1.0 | adaptive | Profit-per-unit target rises with scarcity — but underprices |
| Taktik 2.0 | adaptive | 1.0 + quality gate, endgame spend-down, steeper scarcity curve |
| Taktik 3.0 | adaptive · efficiency-priced | 2.0 + prices by headroom-per-unit: contests rich small orders harder, prices thin big ones up |
| Gambit 1.0 | front-loaded | Cost + 1 for the first 10 orders, near-ceiling margin bids after |
| Vault 1.0 | hoarder | Only small rich orders (size ≤ 2, headroom ≥ 6); dumps capacity at the end |
| Pulse 1.0 | rhythmic | Metronome: cost + 1 on even orders, 70% to ceiling on odd ones |
| Zufall-fix 1.0 | random baseline | Seeded pseudo-random bids, passes 20% — the bar to beat |

League (seeds 1–12, 1,080 duels) — actual output:

```
🏆 1. Taktik 3.0   610 pts  W202 D4  L10   avg 106.1  profit/order 5.07
   2. Taktik 2.0   584 pts  W194 D2  L20   avg 110.2  profit/order 5.41
   3. Taktik 1.0   436 pts  W144 D4  L68   avg  75.6
   4. Marge 1.0    417 pts  W139 D0  L77   avg 140.6  profit/order 8.60
   5. Sniper 1.0   416 pts  W138 D2  L76   avg 113.3
   6. Vault 1.0    258 pts  W86  D0  L130  (cup semifinalist!)
   7. Zufall-fix   244 pts  W81  D1  L134
   8. Pulse 1.0    159 pts  W52  D3  L161
   9. Gambit 1.0   107 pts  W35  D2  L179
  10. Sprint 1.0     0 pts  W0   D0  L216  profit/order 1.00
```

Cup (seed `cup`, top 8, best-of-5): Taktik 3.0 beat Taktik 2.0 3–2 in the
quarterfinal (490–477), Marge 4–1 in the semifinal, and surprise finalist
Vault 4–0 (534–278) to take the trophy. Taktik 3.0 outscores 1.0 by
**+1,276** against Sprint/Sniper/Zufall-fix on the same seeds (Compare
screen, seeds 1–12).

## Determinism

The order sequence comes from a seeded PRNG (mulberry32 over a hashed seed)
and each bot receives its own seeded random stream derived from the duel
seed. The same seed and the same two bots always produce exactly the same
duel log, byte for byte. Every log carries a 12-hex-char hash shown on the
arena and replay screens.

## Bot interface — add your own bot

A bot is a JavaScript definition in `game/src/bots.js`. `create(rng)` runs
once per playing with a seeded stream; the returned function receives the
visible state and returns one hidden integer bid, or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: '1.0',
  style: 'adaptive', blurb: 'What it does.',
  create(rng) {
    return (state) => {
      // state: { orderIndex, ordersTotal: 30, ordersLeft,
      //          size, ceiling, cost, capacity, score, seat }
      if (state.capacity < state.size) return null;
      const bid = state.cost + state.size; // +1 profit per unit
      return bid <= state.ceiling ? bid : null;
    };
  },
};
```

Add it to `BUILT_IN_BOTS` and it appears in every screen. Use the supplied
`rng()`, never `Math.random()`, or replays break. A throwing bot simply
passes. Or use the Developer tab's parametric builder to field a bot with
no code at all.

## Layout

```
game/index.html        app shell (6 screens)
game/style.css
game/src/engine.js     deterministic duel engine, bid judging, log hash
game/src/bots.js       10 built-in bots + parametric bot builder
game/src/league.js     round-robin + stats, knockout cup, version comparison
game/src/logio.js      duel-log JSON export / import + verification
game/src/ui.js         screen rendering, momentum chart, controls
game/src/main.js       boot + deep links
test/engine.test.mjs   self-tests (node --test test/engine.test.mjs)
main.ts                make.fun hand-in: copies game/ + screenshots/ to
                       /output and writes dossier.json
serve.ts               tiny static server for local play
screenshots/           1-arena, 2-replay, 3-leaderboard, 4-tournament
```

## Self-tests

`node --test test/engine.test.mjs` — **12/12 pass**: order-sequence shape
(30 orders, size 1–5, ceiling 8–28); determinism (same seed + bots →
byte-identical log and hash); rules consistency across all bot pairs
(capacity, profit = bid − cost, totals, seat swap); lowest valid bid wins
and seat-A tie priority; invalid-bid rejection with reasons and
throwing-bot handling; unwinnable orders go to nobody; round-robin points
arithmetic + stats ranges (1,080 duels); deterministic knockout bracket
with one champion; Taktik 3.0 outscores 1.0 and tops the league;
version-comparison changed-order list; duel-log export/import round-trip
with tamper detection; all 10 built-in bots deterministic.

## License

MIT — see `LICENSE`. No external libraries; everything is hand-written
standard-library JavaScript. `vendor/makefun-game.ts` is make.fun's dossier
library, vendored unchanged as the competition requires.

---

<sub>Entered on [make.fun](https://make.fun/?ref=51x3fk71&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
