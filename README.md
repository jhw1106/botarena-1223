# botarena-1223

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/jhw1106/botarena-1223/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/jhw1106/botarena-1223/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena — 6 Bots × 30 Orders × 2 Seat Orders: Replayable Sealed-Bid Duels with League & Version Diff**

A complete browser app in which autonomous bot strategies compete in
replayable sealed-bid duels. Watch a duel order by order, replay a loss
move by move with the reason for every outcome, run a round-robin league,
and compare two versions of your own bot on identical opponents and seeds.
Static files only, no network requests, no build step.

## Run it

```sh
node serve.ts          # serves game/ on http://localhost:8080
# or any static server:  python3 -m http.server -d game 8080
```

Open the page in desktop Chrome. Deep links: `?seed=42`,
`?screen=replay`, `?shot=arena|replay|league|compare` (the screenshot states).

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
   the winner, capacity left and running score visible.
2. **Replay** — open any finished duel from its seed and step through every
   order; each step explains why the order was won or lost. Seed and the
   short duel-log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders, seeds 1–12 = 360 duels) with wins, draws, losses, league points
   (3 per win, 1 per draw), average score, and a head-to-head matrix.
4. **Compare versions** — run bot version X and version Y against the same
   three opponents on the same seeds; see the score difference and the list
   of individual orders where the result changed.
5. **Developer** — the bot interface, a no-code parametric bot builder, and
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
| Zufall-fix 1.0 | random baseline | Seeded pseudo-random bids, passes 20% — the bar to beat |

League (seeds 1–12): Taktik 2.0 tops the table (348 pts), then Sniper,
Marge, Taktik 1.0, Zufall-fix, Sprint. Taktik 2.0 outscores 1.0 by +1450
against Sprint/Sniper/Zufall-fix on the same seeds.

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
game/index.html        app shell (5 screens)
game/style.css
game/src/engine.js     deterministic duel engine, bid judging, log hash
game/src/bots.js       6 built-in bots + parametric bot builder
game/src/league.js     round-robin leaderboard + version comparison
game/src/logio.js      duel-log JSON export / import + verification
game/src/ui.js         screen rendering and controls
game/src/main.js       boot + deep links
test/engine.test.mjs   self-tests (node --test test/engine.test.mjs)
main.ts                make.fun hand-in: copies game/ + screenshots/ to
                       /output and writes dossier.json
serve.ts               tiny static server for local play
screenshots/           1-arena, 2-replay, 3-leaderboard, 4-compare
```

## Self-tests

`node --test test/engine.test.mjs` — **10/10 pass**: order-sequence shape
(30 orders, size 1–5, ceiling 8–28); determinism (same seed + bots →
byte-identical log and hash); rules consistency across all bot pairs
(capacity, profit = bid − cost, totals, seat swap); lowest valid bid wins
and seat-A tie priority; invalid-bid rejection with reasons and
throwing-bot handling; unwinnable orders go to nobody; round-robin points
arithmetic (360 duels); version-comparison changed-order list; duel-log
export/import round-trip with tamper detection; all built-in bots
deterministic.

## License

MIT — see `LICENSE`. No external libraries; everything is hand-written
standard-library JavaScript. `vendor/makefun-game.ts` is make.fun's dossier
library, vendored unchanged as the competition requires.

---

<sub>Entered on [make.fun](https://make.fun/?ref=51x3fk71&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
