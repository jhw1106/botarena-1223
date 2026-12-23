// Duel-log export and import. A duel log is plain JSON: seed, both bot
// ids, the 30 orders, both playings order by order, totals and a short
// hash. Importing a log replays it from its seed and checks the hash, so
// a tampered or truncated log is caught instead of trusted.

import { verifyDuelLog } from './engine.js';
import { botById } from './bots.js';

export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLog(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `botarena-duel-seed-${log.seed}-${log.hash}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Parse and verify an imported duel log. Returns { log, verification } or
 * throws an Error with a human-readable reason.
 */
export function importDuelLog(text, extraBots = []) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('That is not valid JSON.');
  }
  if (!log || typeof log !== 'object') throw new Error('That JSON is not a duel log object.');
  if (log.format !== 'botarena-duel/v1') {
    throw new Error(`Expected format "botarena-duel/v1", got ${JSON.stringify(log.format ?? null)}.`);
  }
  if (!Array.isArray(log.orders) || log.orders.length !== 30) {
    throw new Error('A duel log must carry exactly 30 orders.');
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2) {
    throw new Error('A duel log must carry exactly 2 playings (seats swapped).');
  }
  const verification = verifyDuelLog(log, (id) => botById(id, extraBots));
  return { log, verification };
}
