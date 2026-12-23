// BotArena duel engine — sealed-bid delivery orders, fully deterministic.
//
// The rules, exactly as the brief states them:
//   * A duel has exactly 30 delivery orders. Each order needs 1–5 capacity
//     units and pays at most 8–28 points (its price ceiling).
//   * Each bot starts with 24 capacity units.
//   * On every order both bots see the order size, the price ceiling and
//     their own remaining capacity. Each bot submits one hidden integer
//     bid, or passes.
//   * A bid is valid only if it is above the bot's cost (3 points per
//     capacity unit) and not above the price ceiling, and the bot has
//     enough capacity left.
//   * The lowest valid bid wins the order. On equal bids a fixed seat
//     priority decides: SEAT A (the first seat) wins ties — shown in the UI.
//   * The winner spends the capacity and earns its own bid minus its cost.
//   * Every order sequence is played twice with the seats swapped. Each
//     bot starts each playing with 24 capacity units. The higher total
//     score wins the duel; equal totals are a draw.
//
// Determinism: the order sequence comes from a seeded PRNG (mulberry32 over
// a hashed seed) and every bot that wants randomness receives its own
// seeded stream. The same seed and the same two bots always produce
// exactly the same duel log, byte for byte.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 'A'; // fixed: seat A wins equal bids

/** Hash any seed (number or string) to a uint32. cyrb53-style mixing. */
export function hashSeed(seed) {
  const text = String(seed);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) * 4294967296 + (h1 >>> 0);
}

/** mulberry32: small, fast, deterministic PRNG. Returns floats in [0, 1). */
export function makeRng(seed) {
  let a = hashSeed(seed) % 4294967296;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel: size 1–5 units, ceiling 8–28 points. */
export function generateOrders(seed) {
  const rng = makeRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rng() * 5),
      ceiling: 8 + Math.floor(rng() * 21),
    });
  }
  return orders;
}

export function orderCost(order) {
  return order.size * COST_PER_UNIT;
}

/**
 * Judge one submitted bid. Returns { valid, reason } where reason explains
 * a pass or an invalid bid in plain words (used by the replay screen).
 */
export function judgeBid(bid, order, capacityLeft) {
  const cost = orderCost(order);
  if (bid === null || bid === undefined || bid === 0) {
    return { valid: false, passed: true, reason: 'passed' };
  }
  if (!Number.isInteger(bid)) {
    return { valid: false, passed: false, reason: `bid ${bid} is not an integer` };
  }
  if (capacityLeft < order.size) {
    return {
      valid: false,
      passed: false,
      reason: `needs ${order.size} capacity, only ${capacityLeft} left`,
    };
  }
  if (bid <= cost) {
    return { valid: false, passed: false, reason: `bid ${bid} is not above cost ${cost}` };
  }
  if (bid > order.ceiling) {
    return { valid: false, passed: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  }
  return { valid: true, passed: false, reason: 'valid' };
}

/**
 * The visible state a bot receives for one order. This is the whole bot
 * interface: a bot is a function (state) => integer bid | null (pass).
 * It sees the order size, the price ceiling and its own remaining
 * capacity — never the opponent's bid, capacity or score.
 */
export function visibleState({ order, seat, capacity, score }) {
  return Object.freeze({
    orderIndex: order.index,
    ordersTotal: ORDERS_PER_DUEL,
    ordersLeft: ORDERS_PER_DUEL - order.index, // including this order
    size: order.size,
    ceiling: order.ceiling,
    cost: orderCost(order),
    capacity,
    score,
    seat,
  });
}

function safeBid(botFn, state) {
  try {
    return botFn(state);
  } catch {
    return null; // a throwing bot passes; the duel never crashes
  }
}

/**
 * Play one 30-order sequence. seatABot / seatBBot are bot definitions
 * ({ id, name, create(rng) => (state) => bid|null }). Returns the full
 * per-order record of this playing.
 */
export function playSequence(seed, playing, seatABot, seatBBot, orders) {
  const seats = [
    { seat: 'A', bot: seatABot, capacity: START_CAPACITY, score: 0, won: 0 },
    { seat: 'B', bot: seatBBot, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  // Each bot gets its own seeded random stream, derived from the duel
  // seed, the playing and the bot id — never from Math.random.
  const fns = seats.map((s) => s.bot.create(makeRng(`bot:${seed}:${playing}:${s.bot.id}`)));
  const rounds = [];

  for (const order of orders) {
    const bids = seats.map((s, i) =>
      safeBid(fns[i], visibleState({ order, seat: s.seat, capacity: s.capacity, score: s.score })),
    );
    const judged = bids.map((bid, i) => judgeBid(bid, order, seats[i].capacity));
    const cost = orderCost(order);

    let winner = null;
    let why;
    const validIdx = [0, 1].filter((i) => judged[i].valid);
    if (validIdx.length === 0) {
      why =
        cost >= order.ceiling
          ? `no valid bid — cost ${cost} leaves no bid above cost and at or below ceiling ${order.ceiling}; the order goes to nobody`
          : 'no valid bid — the order goes to nobody';
    } else if (validIdx.length === 1) {
      winner = validIdx[0];
      const loser = 1 - winner;
      why = judged[loser].passed
        ? `${seats[winner].bot.name} is the only valid bid (${bids[winner]}); ${seats[loser].bot.name} passed`
        : `${seats[winner].bot.name} is the only valid bid (${bids[winner]}); ${seats[loser].bot.name}'s bid was invalid (${judged[loser].reason})`;
    } else if (bids[0] === bids[1]) {
      winner = TIE_PRIORITY_SEAT === 'A' ? 0 : 1;
      why = `equal bids ${bids[0]} — fixed seat priority: seat ${TIE_PRIORITY_SEAT} (${seats[winner].bot.name}) wins the tie`;
    } else {
      winner = bids[0] < bids[1] ? 0 : 1;
      why = `${seats[winner].bot.name} bid ${bids[winner]}, lower than ${seats[1 - winner].bot.name}'s ${bids[1 - winner]}`;
    }

    let profit = 0;
    if (winner !== null) {
      profit = bids[winner] - cost;
      seats[winner].capacity -= order.size;
      seats[winner].score += profit;
      seats[winner].won += 1;
    }

    rounds.push({
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost,
      bids: { A: bids[0] ?? null, B: bids[1] ?? null },
      valid: { A: judged[0].valid, B: judged[1].valid },
      notes: { A: judged[0].reason, B: judged[1].reason },
      winnerSeat: winner === null ? null : seats[winner].seat,
      winnerBot: winner === null ? null : seats[winner].bot.id,
      profit,
      capacityAfter: { A: seats[0].capacity, B: seats[1].capacity },
      scoreAfter: { A: seats[0].score, B: seats[1].score },
      why,
    });
  }

  return {
    playing,
    seatA: seatABot.id,
    seatB: seatBBot.id,
    rounds,
    scoreA: seats[0].score,
    scoreB: seats[1].score,
    capacityLeftA: seats[0].capacity,
    capacityLeftB: seats[1].capacity,
    ordersWonA: seats[0].won,
    ordersWonB: seats[1].won,
  };
}

/**
 * A full duel: the same 30-order sequence played twice, seats swapped.
 * Returns the complete duel log — the object that is hashed, exported,
 * imported and replayed.
 */
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const first = playSequence(seed, 1, botA, botB, orders);
  const second = playSequence(seed, 2, botB, botA, orders);
  const totalA = first.scoreA + second.scoreB; // botA sits in seat B in playing 2
  const totalB = first.scoreB + second.scoreA;
  const log = {
    format: 'botarena-duel/v1',
    seed: String(seed),
    bots: { A: botA.id, B: botB.id },
    names: { A: botA.name, B: botB.name },
    rules: {
      orders: ORDERS_PER_DUEL,
      startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT,
      tiePrioritySeat: TIE_PRIORITY_SEAT,
    },
    orders,
    playings: [first, second],
    totals: { A: totalA, B: totalB },
    winner: totalA === totalB ? 'draw' : totalA > totalB ? 'A' : 'B',
  };
  log.hash = duelLogHash(log);
  return log;
}

/** Short stable hash of a duel log (the log's own `hash` field excluded). */
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  // Two independent 32-bit mixes, rendered as 12 hex chars — short enough
  // to read in a screenshot, stable across runs and machines.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 2654435761);
    h2 ^= h2 >>> 13;
  }
  const a = (h1 >>> 0).toString(16).padStart(8, '0');
  const b = (h2 >>> 0).toString(16).padStart(8, '0');
  return (a + b).slice(0, 12);
}

/** Re-run a duel from its log's seed and bots; true iff the log matches. */
export function verifyDuelLog(log, botById) {
  if (!log || log.format !== 'botarena-duel/v1') return { ok: false, reason: 'not a botarena-duel/v1 log' };
  const botA = botById(log.bots?.A);
  const botB = botById(log.bots?.B);
  if (!botA || !botB) return { ok: false, reason: 'unknown bot id in log' };
  const rerun = runDuel(botA, botB, log.seed);
  const ok = rerun.hash === log.hash && JSON.stringify(rerun) === JSON.stringify(log);
  return ok
    ? { ok: true, reason: `replayed from seed ${log.seed}: hash ${log.hash} matches` }
    : { ok: false, reason: `replay hash ${rerun.hash} does not match log hash ${log.hash}` };
}
