// BotArena self-tests: node --test test/
// Covers determinism, rules fidelity, invalid bids, the round-robin
// league, version comparison and duel-log export/import round-trip.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateOrders, judgeBid, runDuel, verifyDuelLog,
  ORDERS_PER_DUEL, START_CAPACITY, COST_PER_UNIT,
} from '../game/src/engine.js';
import { BUILT_IN_BOTS, botById, taktikV1Bot, taktikV2Bot, taktikV3Bot, sprintBot } from '../game/src/bots.js';
import { runRoundRobin, compareVersions, runTournament } from '../game/src/league.js';
import { exportDuelLog, importDuelLog } from '../game/src/logio.js';

test('order sequence: exactly 30 orders, size 1-5, ceiling 8-28', () => {
  for (const seed of [1, 42, 'hello', 20261223]) {
    const orders = generateOrders(seed);
    assert.equal(orders.length, ORDERS_PER_DUEL);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5, `size ${o.size}`);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28, `ceiling ${o.ceiling}`);
    }
  }
});

test('determinism: same seed + same bots = byte-identical log and hash', () => {
  const a = runDuel(taktikV2Bot, sprintBot, 42);
  const b = runDuel(taktikV2Bot, sprintBot, 42);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.hash, b.hash);
  const c = runDuel(taktikV2Bot, sprintBot, 43);
  assert.notEqual(c.hash, a.hash);
});

test('rules: capacity, profit and totals are internally consistent', () => {
  for (const botA of BUILT_IN_BOTS) {
    for (const botB of BUILT_IN_BOTS) {
      if (botA.id === botB.id) continue;
      const log = runDuel(botA, botB, 7);
      assert.equal(log.playings.length, 2);
      assert.equal(log.playings[0].seatA, botA.id);
      assert.equal(log.playings[1].seatA, botB.id, 'seats swapped in playing 2');
      let totalA = 0;
      let totalB = 0;
      for (const playing of log.playings) {
        assert.equal(playing.rounds.length, 30);
        let spentA = 0;
        let spentB = 0;
        for (const r of playing.rounds) {
          assert.equal(r.cost, r.size * COST_PER_UNIT);
          if (r.winnerSeat) {
            assert.equal(r.profit, r.bids[r.winnerSeat] - r.cost);
            assert.ok(r.bids[r.winnerSeat] > r.cost && r.bids[r.winnerSeat] <= r.ceiling);
            if (r.winnerSeat === 'A') spentA += r.size; else spentB += r.size;
            if (r.winnerBot === botA.id) totalA += r.profit; else totalB += r.profit;
          } else {
            assert.equal(r.profit, 0);
          }
          assert.ok(r.capacityAfter.A >= 0 && r.capacityAfter.B >= 0);
        }
        assert.equal(playing.capacityLeftA, START_CAPACITY - spentA);
        assert.equal(playing.capacityLeftB, START_CAPACITY - spentB);
      }
      assert.equal(log.totals.A, totalA);
      assert.equal(log.totals.B, totalB);
      assert.equal(log.winner, totalA === totalB ? 'draw' : totalA > totalB ? 'A' : 'B');
    }
  }
});

test('lowest valid bid wins; equal bids go to seat A (fixed priority)', () => {
  const always = (bid) => ({ id: `b${bid}`, name: `B${bid}`, version: '1', style: 't', blurb: '', create: () => () => bid });
  const tie = runDuel(always(20), always(20), 5);
  for (const playing of tie.playings) {
    for (const r of playing.rounds) {
      if (r.valid.A && r.valid.B) assert.equal(r.winnerSeat, 'A');
    }
  }
  const low = runDuel(always(25), always(9), 5);
  for (const playing of low.playings) {
    for (const r of playing.rounds) {
      if (r.valid.A && r.valid.B) assert.equal(r.winnerSeat, playing.playing === 1 ? 'B' : 'A');
    }
  }
});

test('invalid bids are rejected with reasons; passes are not wins', () => {
  const order = { index: 0, size: 2, ceiling: 10 }; // cost 6
  assert.equal(judgeBid(null, order, 24).passed, true);
  assert.equal(judgeBid(6, order, 24).valid, false, 'bid at cost is invalid');
  assert.equal(judgeBid(11, order, 24).valid, false, 'bid above ceiling');
  assert.equal(judgeBid(8, order, 1).valid, false, 'not enough capacity');
  assert.equal(judgeBid(8.5, order, 24).valid, false, 'non-integer');
  assert.equal(judgeBid(7, order, 24).valid, true);
  const broken = { id: 'broken', name: 'Broken', version: '1', style: 't', blurb: '', create: () => () => { throw new Error('boom'); } };
  const log = runDuel(broken, sprintBot, 3);
  assert.equal(log.totals.A, 0, 'a throwing bot passes every order');
});

test('unwinnable orders (cost >= ceiling) go to nobody', () => {
  let sawUnwinnable = false;
  for (let seed = 1; seed <= 40 && !sawUnwinnable; seed++) {
    const log = runDuel(sprintBot, taktikV2Bot, seed);
    for (const playing of log.playings) {
      for (const r of playing.rounds) {
        if (r.cost >= r.ceiling) {
          sawUnwinnable = true;
          assert.equal(r.winnerSeat, null);
        }
      }
    }
  }
  assert.ok(sawUnwinnable, 'expected some cost>=ceiling orders in 40 seeds');
});

test('round-robin: all pairs, both seat orders, points add up', () => {
  const seeds = [1, 2, 3];
  const { rows, duels } = runRoundRobin(BUILT_IN_BOTS, seeds);
  const n = BUILT_IN_BOTS.length;
  assert.equal(duels, n * (n - 1) * seeds.length);
  for (const r of rows) {
    assert.equal(r.played, (n - 1) * 2 * seeds.length);
    assert.ok(r.winRate >= 0 && r.winRate <= 1);
    assert.ok(r.capacityUse >= 0 && r.capacityUse <= 1);
    assert.ok(r.passRate >= 0 && r.passRate <= 1);
    assert.ok(r.profitPerOrderWon >= 0);
    assert.equal(r.wins + r.draws + r.losses, r.played);
    assert.equal(r.points, r.wins * 3 + r.draws);
  }
  const totalPoints = rows.reduce((s, r) => s + r.points, 0);
  const draws = rows.reduce((s, r) => s + r.draws, 0) / 2;
  assert.equal(totalPoints, (duels - draws) * 3 + draws * 2);
});

test('version comparison: same opponents/seeds, changed orders listed', () => {
  const opponents = BUILT_IN_BOTS.filter((b) => ['sprint', 'sniper', 'zufall-fix'].includes(b.id));
  const result = compareVersions(taktikV1Bot, taktikV2Bot, opponents, [1, 2, 3, 4, 5, 6]);
  assert.equal(result.perOpponent.length, 3);
  assert.ok(result.changedOrders.length > 0);
  assert.equal(result.totalDiff, result.perOpponent.reduce((s, p) => s + p.scoreDiff, 0));
});

test('duel log export/import round-trip verifies; tampering is caught', () => {
  const log = runDuel(taktikV2Bot, taktikV1Bot, 'round-trip');
  const { log: imported, verification } = importDuelLog(exportDuelLog(log));
  assert.equal(verification.ok, true);
  assert.equal(imported.hash, log.hash);
  const tampered = JSON.parse(exportDuelLog(log));
  tampered.totals.A += 100;
  assert.equal(verifyDuelLog(tampered, (id) => botById(id)).ok, false);
  assert.throws(() => importDuelLog('not json'));
  assert.throws(() => importDuelLog('{"format":"other"}'));
});

test('tournament: deterministic bracket, one champion, best-of-5 matches', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
  const { rows } = runRoundRobin(BUILT_IN_BOTS, seeds);
  const entrants = rows.slice(0, 8).map((r) => r.bot);
  const cupA = runTournament(entrants, { baseSeed: 'cup' });
  const cupB = runTournament(entrants, { baseSeed: 'cup' });
  assert.equal(JSON.stringify(cupA.rounds.map((r) => r.matches.map((m) => [m.winner.bot.id, m.aScore, m.bScore]))),
    JSON.stringify(cupB.rounds.map((r) => r.matches.map((m) => [m.winner.bot.id, m.aScore, m.bScore]))));
  assert.equal(cupA.rounds.length, 3); // QF, SF, F
  assert.equal(cupA.rounds[0].matches.length, 4);
  assert.ok(cupA.champion.bot.id);
  for (const rd of cupA.rounds) {
    for (const m of rd.matches) {
      assert.equal(m.duels.length, 5);
      assert.ok(m.winner === m.a || m.winner === m.b);
    }
  }
  const other = runTournament(entrants, { baseSeed: 'other-cup' });
  assert.notEqual(other.rounds[0].matches[0].duels[0].hash, cupA.rounds[0].matches[0].duels[0].hash);
});

test('taktik 3.0 outscores 1.0 and tops the league table', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
  const opponents = BUILT_IN_BOTS.filter((b) => ['sprint', 'sniper', 'zufall-fix'].includes(b.id));
  assert.ok(compareVersions(taktikV1Bot, taktikV3Bot, opponents, seeds).totalDiff > 0);
  const { rows } = runRoundRobin(BUILT_IN_BOTS, seeds);
  assert.equal(rows[0].bot.id, 'taktik-v3');
});

test('at least four built-in bots, all deterministic', () => {
  assert.ok(BUILT_IN_BOTS.length >= 10);
  for (const bot of BUILT_IN_BOTS) {
    const a = runDuel(bot, sprintBot, 99);
    const b = runDuel(bot, sprintBot, 99);
    assert.equal(a.hash, b.hash, bot.id);
  }
});
