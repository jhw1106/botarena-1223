// League and version comparison — both are thin loops over runDuel, so
// every number on those screens comes from the same deterministic engine
// as the live arena. Nothing here is hard-coded.

import { runDuel } from './engine.js';

/**
 * Round-robin leaderboard: every pair of bots, both seat orders, over a
 * fixed seed list. Each duel already plays the sequence twice with seats
 * swapped; running the pair in both assignments as well makes the table
 * exactly symmetric. League points: 3 per duel win, 1 per draw.
 */
export function runRoundRobin(bots, seeds) {
  const table = new Map(
    bots.map((b) => [
      b.id,
      { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 },
    ]),
  );
  const matrix = new Map(); // "aId|bId" -> { wins, draws, losses } from a's view
  let duels = 0;

  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        duels += 1;
        const rowA = table.get(bots[i].id);
        const rowB = table.get(bots[j].id);
        rowA.played += 1;
        rowB.played += 1;
        rowA.scoreFor += log.totals.A;
        rowA.scoreAgainst += log.totals.B;
        rowB.scoreFor += log.totals.B;
        rowB.scoreAgainst += log.totals.A;
        const key = `${bots[i].id}|${bots[j].id}`;
        if (!matrix.has(key)) matrix.set(key, { wins: 0, draws: 0, losses: 0 });
        const cell = matrix.get(key);
        if (log.winner === 'draw') {
          rowA.draws += 1; rowB.draws += 1;
          rowA.points += 1; rowB.points += 1;
          cell.draws += 1;
        } else if (log.winner === 'A') {
          rowA.wins += 1; rowB.losses += 1; rowA.points += 3; cell.wins += 1;
        } else {
          rowB.wins += 1; rowA.losses += 1; rowB.points += 3; cell.losses += 1;
        }
      }
    }
  }

  const rows = [...table.values()].map((r) => ({
    ...r,
    avgScore: r.played ? r.scoreFor / r.played : 0,
    avgDiff: r.played ? (r.scoreFor - r.scoreAgainst) / r.played : 0,
  }));
  rows.sort((x, y) => y.points - x.points || y.avgDiff - x.avgDiff || x.bot.name.localeCompare(y.bot.name));
  return { rows, matrix, duels, seeds: [...seeds] };
}

/**
 * Version comparison: bot X and bot Y each face the same opponents on the
 * same seeds. Reports per-opponent records, the score difference, and the
 * individual orders whose outcome changed between the two versions — the
 * list a developer reads to see what the new version actually did.
 */
export function compareVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalDiff = 0;

  for (const opponent of opponents) {
    const record = { opponent, xWins: 0, yWins: 0, draws: 0, xScore: 0, yScore: 0, oppScoreVsX: 0, oppScoreVsY: 0 };
    for (const seed of seeds) {
      const logX = runDuel(botX, opponent, seed);
      const logY = runDuel(botY, opponent, seed);
      record.xScore += logX.totals.A;
      record.yScore += logY.totals.A;
      record.oppScoreVsX += logX.totals.B;
      record.oppScoreVsY += logY.totals.B;
      if (logX.winner === 'A') record.xWins += 1;
      else if (logX.winner === 'draw') record.draws += 1;
      if (logY.winner === 'A') record.yWins += 1;
      else if (logY.winner === 'draw') record.draws += 1;

      // Order-by-order diff: same seed, same opponent, same seat layout.
      for (let p = 0; p < 2; p++) {
        const roundsX = logX.playings[p].rounds;
        const roundsY = logY.playings[p].rounds;
        for (let r = 0; r < roundsX.length; r++) {
          const a = roundsX[r];
          const b = roundsY[r];
          const winnerX = a.winnerBot === botX.id ? 'version' : a.winnerBot === opponent.id ? 'opponent' : 'nobody';
          const winnerY = b.winnerBot === botY.id ? 'version' : b.winnerBot === opponent.id ? 'opponent' : 'nobody';
          if (winnerX !== winnerY || a.profit !== b.profit) {
            changedOrders.push({
              seed: String(seed),
              opponent: opponent.id,
              opponentName: opponent.name,
              playing: p + 1,
              order: a.order + 1,
              size: a.size,
              ceiling: a.ceiling,
              xBid: p === 0 ? a.bids.A : a.bids.B,
              yBid: p === 0 ? b.bids.A : b.bids.B,
              xOutcome: winnerX,
              yOutcome: winnerY,
              xProfit: winnerX === 'version' ? a.profit : 0,
              yProfit: winnerY === 'version' ? b.profit : 0,
            });
          }
        }
      }
    }
    record.scoreDiff = record.yScore - record.xScore;
    totalDiff += record.scoreDiff;
    perOpponent.push(record);
  }

  return { botX, botY, opponents, seeds: [...seeds], perOpponent, changedOrders, totalDiff };
}
