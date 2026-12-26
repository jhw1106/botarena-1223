// Built-in bots. A bot definition is:
//   { id, name, version, style, blurb, create(rng) => (state) => bid | null }
//
// create() is called once per playing with a seeded rng stream, so a bot
// may keep per-duel memory in a closure and may use rng() for randomness —
// both stay deterministic because the stream is derived from the duel
// seed. The returned function receives the visible state (see
// engine.visibleState) and returns one hidden integer bid, or null to pass.
// A bid only counts if cost < bid <= ceiling and capacity >= size.

const clampBid = (bid, state) => {
  if (state.capacity < state.size) return null;
  const b = Math.round(bid);
  if (b <= state.cost || b > state.ceiling) return null;
  return b;
};

/** Sprint — bids cost + 1 on everything: wins volume, earns almost nothing. */
export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  version: '1.0',
  style: 'volume',
  blurb: 'Bids cost + 1 on every order it can carry. Wins almost everything early, earns 1 point a time, and runs out of capacity.',
  create: () => (state) => clampBid(state.cost + 1, state),
};

/** Marge — bids near the ceiling: fat margin, rarely the lowest bid. */
export const margeBot = {
  id: 'marge',
  name: 'Marge',
  version: '1.0',
  style: 'margin',
  blurb: 'Bids just under the price ceiling for maximum margin. Only wins when the opponent passes or cannot carry the order.',
  create: () => (state) => clampBid(state.ceiling - 1, state),
};

/** Sniper — ignores thin orders, bids mid-range only on rich ones. */
export const sniperBot = {
  id: 'sniper',
  name: 'Sniper',
  version: '1.0',
  style: 'selective',
  blurb: 'Passes unless the ceiling leaves at least 8 points over cost, then bids 45% of the way from cost to ceiling.',
  create: () => (state) => {
    const headroom = state.ceiling - state.cost;
    if (headroom < 8) return null;
    return clampBid(state.cost + Math.ceil(headroom * 0.45), state);
  },
};

/**
 * Taktik v1 — adapts its target profit per capacity unit to how much
 * capacity it has left relative to the orders remaining.
 */
export const taktikV1Bot = {
  id: 'taktik-v1',
  name: 'Taktik',
  version: '1.0',
  style: 'adaptive',
  blurb: 'Targets a profit per capacity unit that rises when capacity is scarce relative to orders left. Version 1.0 underprices: it wins plenty of orders but leaves points on the table — see 2.0.',
  create: () => (state) => {
    if (state.capacity < state.size) return null;
    const scarcity = state.ordersLeft / Math.max(1, state.capacity); // orders per unit left
    const profitPerUnit = 0.5 + scarcity * 0.6;
    return clampBid(state.cost + Math.max(1, Math.round(state.size * profitPerUnit)), state);
  },
};

/**
 * Taktik v2 — v1 plus three fixes found by replaying v1's losses:
 *   1. quality gate: once capacity is scarce (more than 1.4 orders left
 *      per unit), skip orders whose ceiling cannot pay even 60% of the
 *      target profit per unit — v1 kept winning thin orders and had no
 *      capacity left for rich ones;
 *   2. endgame spend-down: in the last orders, unused capacity is worth
 *      nothing, so bid cost + 1 to convert it into points;
 *   3. a steeper scarcity curve, so the target rate rises faster as
 *      capacity drains.
 */
export const taktikV2Bot = {
  id: 'taktik-v2',
  name: 'Taktik',
  version: '2.0',
  style: 'adaptive',
  blurb: 'Taktik 2.0: quality gate for thin orders once capacity is scarce, endgame capacity spend-down, steeper scarcity curve. Compare it against 1.0 on the Compare screen.',
  create: () => (state) => {
    if (state.capacity < state.size) return null;
    const headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    const ordersAfter = state.ordersLeft - 1;
    // Capacity that would be stranded if we never won again.
    const stranded = state.capacity - ordersAfter * 3;
    if (ordersAfter <= 4 && stranded > 0) return clampBid(state.cost + 1, state);
    const scarcity = state.ordersLeft / Math.max(1, state.capacity);
    const profitPerUnit = 1.0 + scarcity * 1.1;
    // Quality gate: while capacity is scarce, demand a minimum rate.
    if (scarcity > 1.4 && headroom < state.size * profitPerUnit * 0.6) return null;
    const bid = state.cost + Math.max(1, Math.round(state.size * profitPerUnit));
    return clampBid(Math.min(bid, state.ceiling), state);
  },
};

/** Zufall-fix — seeded pseudo-random baseline. Same seed, same bids. */
export const zufallBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: '1.0',
  style: 'random baseline',
  blurb: 'Seeded pseudo-random bids between cost + 1 and the ceiling, passing 20% of the time. The baseline every real bot must beat.',
  create: (rng) => (state) => {
    if (state.capacity < state.size) return null;
    if (rng() < 0.2) return null;
    const lo = state.cost + 1;
    if (lo > state.ceiling) return null;
    return lo + Math.floor(rng() * (state.ceiling - lo + 1));
  },
};

/** Gambit — all-in early: cost + 1 for the first third, fat margins after. */
export const gambitBot = {
  id: 'gambit',
  name: 'Gambit',
  version: '1.0',
  style: 'front-loaded',
  blurb: 'Bids cost + 1 for the first 10 orders to grab volume before anyone else wakes up, then switches to near-ceiling margin bids with whatever capacity survives.',
  create: () => (state) => {
    if (state.orderIndex < 10) return clampBid(state.cost + 1, state);
    return clampBid(state.ceiling - 2, state);
  },
};

/** Vault — hoards capacity for small, rich orders; dumps it at the end. */
export const vaultBot = {
  id: 'vault',
  name: 'Vault',
  version: '1.0',
  style: 'hoarder',
  blurb: 'Only bids on small orders (size ≤ 2) with at least 6 points of headroom, at cost + 2 per unit. Hoards capacity all duel, then spends it down in the last 5 orders.',
  create: () => (state) => {
    const headroom = state.ceiling - state.cost;
    if (state.ordersLeft <= 5) return clampBid(state.cost + 1, state);
    if (state.size > 2 || headroom < 6) return null;
    return clampBid(state.cost + state.size * 2, state);
  },
};

/** Pulse — metronome rhythm: cheap on even orders, dear on odd ones. */
export const pulseBot = {
  id: 'pulse',
  name: 'Pulse',
  version: '1.0',
  style: 'rhythmic',
  blurb: 'Alternates like a metronome: cost + 1 on even-numbered orders, 70% of the way to the ceiling on odd ones. Predictable — and surprisingly hard to price against.',
  create: () => (state) => {
    const headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    if (state.orderIndex % 2 === 0) return clampBid(state.cost + 1, state);
    return clampBid(state.cost + Math.max(1, Math.ceil(headroom * 0.7)), state);
  },
};

/**
 * Taktik v3 — v2 plus efficiency pricing: the target profit per unit is
 * scaled by how rich the order is per unit (headroom / size), so rich
 * small orders get contested harder (×0.9) and thin big orders are
 * priced up (×1.15) or skipped by the quality gate. Tuned against the
 * full 10-bot league: it tops the table ahead of 2.0.
 */
export const taktikV3Bot = {
  id: 'taktik-v3',
  name: 'Taktik',
  version: '3.0',
  style: 'adaptive · efficiency-priced',
  blurb: 'Taktik 3.0: v2 plus efficiency pricing — contests rich small orders harder, prices thin big ones up. Tops the 10-bot league; dethrone it on the Tournament screen.',
  create: () => (state) => {
    if (state.capacity < state.size) return null;
    const headroom = state.ceiling - state.cost;
    if (headroom < 1) return null;
    const ordersAfter = state.ordersLeft - 1;
    const stranded = state.capacity - ordersAfter * 3;
    if (ordersAfter <= 4 && stranded > 0) return clampBid(state.cost + 1, state);
    const efficiency = headroom / state.size; // max profit per unit on offer
    const scarcity = state.ordersLeft / Math.max(1, state.capacity);
    let ppu = 1.0 + scarcity * 1.1;
    // Rich orders are worth contesting harder; thin ones must pay up.
    if (efficiency >= 4) ppu *= 0.9;
    else if (efficiency < 1.6) ppu *= 1.15;
    if (scarcity > 1.4 && headroom < state.size * ppu * 0.6) return null;
    const bid = state.cost + Math.max(1, Math.round(state.size * ppu));
    return clampBid(Math.min(bid, state.ceiling), state);
  },
};

export const BUILT_IN_BOTS = [
  sprintBot, margeBot, sniperBot, taktikV1Bot, taktikV2Bot, taktikV3Bot,
  gambitBot, vaultBot, pulseBot, zufallBot,
];

export function botById(id, extraBots = []) {
  return [...BUILT_IN_BOTS, ...extraBots].find((b) => b.id === id) ?? null;
}

export function botLabel(bot) {
  return `${bot.name} ${bot.version}`;
}

/**
 * Build a parametric bot from developer-page settings — the no-code way to
 * field your own strategy against the built-ins.
 */
export function makeParametricBot({ name, profitPerUnit, minHeadroom, endgameSpend }) {
  const clean = (name || 'MyBot').trim().slice(0, 24) || 'MyBot';
  return {
    id: `custom-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: clean,
    version: 'custom',
    style: 'parametric',
    blurb: `Your bot: targets ${profitPerUnit} profit per capacity unit, needs ${minHeadroom}+ headroom${endgameSpend ? ', spends capacity down at the end' : ''}.`,
    create: () => (state) => {
      if (state.capacity < state.size) return null;
      const headroom = state.ceiling - state.cost;
      if (headroom < Math.max(1, minHeadroom)) return null;
      if (endgameSpend && state.ordersLeft <= 4) return clampBid(state.cost + 1, state);
      return clampBid(state.cost + Math.max(1, Math.round(state.size * profitPerUnit)), state);
    },
  };
}
