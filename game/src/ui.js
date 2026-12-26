// Screen rendering and controls. Every screen is driven by the real
// engine (engine.js) through runDuel / runRoundRobin / compareVersions —
// there is no hard-coded result anywhere in the UI.

import { runDuel, START_CAPACITY } from './engine.js';
import { BUILT_IN_BOTS, botById, botLabel, makeParametricBot } from './bots.js';
import { runRoundRobin, compareVersions, runTournament } from './league.js';
import { exportDuelLog, downloadDuelLog, importDuelLog } from './logio.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const state = {
  extraBots: [],
  arena: { log: null, pos: 0, timer: null },
  replay: { log: null, pos: 0 },
};

const allBots = () => [...BUILT_IN_BOTS, ...state.extraBots];
const findBot = (id) => botById(id, state.extraBots);

function fillBotSelect(select, selectedId) {
  select.innerHTML = allBots()
    .map((b) => `<option value="${esc(b.id)}"${b.id === selectedId ? ' selected' : ''}>${esc(botLabel(b))}</option>`)
    .join('');
}

function refreshBotSelects() {
  const keep = (id, fallback) => {
    const el = $(id);
    fillBotSelect(el, el.value || fallback);
  };
  keep('arena-bot-a', 'taktik-v3');
  keep('arena-bot-b', 'taktik-v2');
  keep('replay-bot-a', 'taktik-v3');
  keep('replay-bot-b', 'sprint');
  keep('compare-x', 'taktik-v1');
  keep('compare-y', 'taktik-v2');
  keep('compare-opp-1', 'sprint');
  keep('compare-opp-2', 'sniper');
  keep('compare-opp-3', 'zufall-fix');
}

/** Flatten a duel log into 60 steps (30 orders × 2 playings). */
function stepsOf(log) {
  const steps = [];
  for (const playing of log.playings) {
    for (const round of playing.rounds) steps.push({ playing: playing.playing, round });
  }
  return steps;
}

/** Duel totals and capacities after `pos` revealed orders. */
function snapshotAt(log, pos) {
  const steps = stepsOf(log);
  const totals = { A: 0, B: 0 }; // by bot: A = log.bots.A
  let capacity = { A: START_CAPACITY, B: START_CAPACITY }; // by seat, current playing
  let playing = 1;
  for (let i = 0; i < pos; i++) {
    const { playing: p, round } = steps[i];
    if (p !== playing) {
      playing = p;
      capacity = { A: START_CAPACITY, B: START_CAPACITY };
    }
    capacity = { ...round.capacityAfter };
    if (round.winnerBot === log.bots.A) totals.A += round.profit;
    else if (round.winnerBot === log.bots.B) totals.B += round.profit;
  }
  if (pos > 30) playing = 2;
  return { totals, capacity, playing, steps };
}

function bidChip(round, seat) {
  if (!round) return '<span class="bidchip">sealed bid…</span>';
  const bid = round.bids[seat];
  if (bid === null || bid === undefined || bid === 0) return '<span class="bidchip">pass</span>';
  if (!round.valid[seat]) return `<span class="bidchip bad">bid ${bid} · invalid</span>`;
  const won = round.winnerSeat === seat;
  return `<span class="bidchip${won ? ' win' : ''}">bid ${bid}${won ? ` · +${round.profit}` : ''}</span>`;
}

function stripHtml(log, pos) {
  const steps = stepsOf(log);
  const cell = (i) => {
    const { round } = steps[i];
    const cls = i >= pos ? '' : round.winnerSeat === 'A' ? 'a' : round.winnerSeat === 'B' ? 'b' : 'none';
    const now = i === pos - 1 ? ' now' : '';
    const label = i < pos ? (round.winnerSeat ?? '·') : round.order + 1;
    return `<div class="cell ${cls}${now}" title="order ${round.order + 1}: size ${round.size}, ceiling ${round.ceiling}">${label}</div>`;
  };
  const row = (from) => `<div class="strip">${Array.from({ length: 30 }, (_, k) => cell(from + k)).join('')}</div>`;
  return `
    <div class="striplabel">Playing 1 — ${esc(log.names.A)} in seat A, ${esc(log.names.B)} in seat B (teal = seat A won, amber = seat B won)</div>
    ${row(0)}
    <div class="striplabel">Playing 2 — seats swapped: ${esc(log.names.B)} in seat A, ${esc(log.names.A)} in seat B</div>
    ${row(30)}`;
}

/** Momentum chart: running score difference (bot A − bot B) over 60 orders. */
function momentumHtml(log, pos) {
  const steps = stepsOf(log);
  const diffs = [0];
  let d = 0;
  for (const { round } of steps) {
    if (round.winnerBot === log.bots.A) d += round.profit;
    else if (round.winnerBot === log.bots.B) d -= round.profit;
    diffs.push(d);
  }
  const max = Math.max(10, ...diffs.map(Math.abs));
  const W = 720, H = 90, mid = H / 2;
  const pt = (i) => `${(i / 60) * W},${mid - (diffs[i] / max) * (mid - 6)}`;
  const shown = diffs.slice(0, pos + 1).map((_, i) => pt(i)).join(' ');
  const ghost = diffs.map((_, i) => pt(i)).join(' ');
  return `<div class="card momentum">
    <div class="striplabel">Momentum — running score difference (${esc(log.names.A)} − ${esc(log.names.B)}), order by order</div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="momentum chart">
      <line x1="0" y1="${mid}" x2="${W}" y2="${mid}" class="zero"/>
      <line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" class="swap"/>
      <polyline points="${ghost}" class="ghost"/>
      <polyline points="${shown}" class="line"/>
      <circle cx="${(pos / 60) * W}" cy="${mid - (diffs[pos] / max) * (mid - 6)}" r="4" class="dot"/>
    </svg>
    <div class="striplabel">▲ ${esc(log.names.A)} ahead · ▼ ${esc(log.names.B)} ahead · dashed line = seats swap · now ${diffs[pos] >= 0 ? '+' : ''}${diffs[pos]}</div>
  </div>`;
}

/** Shared stage for arena + replay: seed/hash banner, versus panels, why. */
export function renderStage(el, log, pos, { bigSeed = false } = {}) {
  const { totals, capacity, playing, steps } = snapshotAt(log, pos);
  const current = pos > 0 ? steps[pos - 1] : null;
  const round = current?.round ?? null;
  const nextOrder = pos < 60 ? steps[pos].round : null;
  const shownOrder = round ?? nextOrder;
  const seatBotId = playing === 1 ? { A: log.bots.A, B: log.bots.B } : { A: log.bots.B, B: log.bots.A };
  const seatBot = { A: findBot(seatBotId.A), B: findBot(seatBotId.B) };
  const seatTotal = {
    A: seatBotId.A === log.bots.A ? totals.A : totals.B,
    B: seatBotId.B === log.bots.A ? totals.A : totals.B,
  };
  const finished = pos >= 60;
  const winnerText = finished
    ? log.winner === 'draw'
      ? `Draw ${log.totals.A} – ${log.totals.B}`
      : `${esc(log.names[log.winner])} wins the duel ${log.totals.A} – ${log.totals.B}`
    : `Playing ${playing} of 2 · order ${Math.min(30, (pos % 30) + (pos === 30 ? 30 : 1))} of 30`;

  const panel = (seat) => `
    <div class="card botpanel ${seat.toLowerCase()}${round && round.winnerSeat === seat ? ' winner' : ''}">
      <div class="seat">Seat ${seat}${seat === 'A' ? ' · wins ties' : ''}</div>
      <h2>${esc(seatBot[seat] ? botLabel(seatBot[seat]) : seatBotId[seat])}</h2>
      <div class="style">${esc(seatBot[seat]?.blurb ?? '')}</div>
      <div class="score">${seatTotal[seat]}<small> pts</small></div>
      ${bidChip(round, seat)}
      <div class="capbar"><div style="width:${(capacity[seat] / START_CAPACITY) * 100}%"></div></div>
      <div class="caplabel">capacity ${capacity[seat]} / ${START_CAPACITY} units</div>
    </div>`;

  el.innerHTML = `
    <div class="seedline">
      <span class="big">Seed <b>${esc(log.seed)}</b></span>
      <span class="big hash">Log hash <b>${esc(log.hash)}</b></span>
      <span class="muted">${winnerText}</span>
    </div>
    <div class="versus">
      ${panel('A')}
      <div class="card ordercard">
        <div class="of">${finished ? 'Duel complete' : round ? `Order ${round.order + 1} revealed` : 'Next order'}</div>
        <div class="num">${shownOrder ? `#${shownOrder.order + 1}` : '—'}</div>
        <div class="units">${shownOrder ? '▦'.repeat(shownOrder.size) : ''}</div>
        <div class="orderfacts">
          <div><b>${shownOrder?.size ?? '–'}</b><span>capacity units</span></div>
          <div><b>${shownOrder?.ceiling ?? '–'}</b><span>price ceiling</span></div>
          <div><b>${shownOrder?.cost ?? '–'}</b><span>cost (3/unit)</span></div>
        </div>
        <p class="muted">Valid bid: above cost, at or below ceiling.<br>Lowest valid bid wins; seat A wins ties.</p>
      </div>
      ${panel('B')}
    </div>
    <div class="card why">${round ? `<b>Why:</b> ${esc(round.why)}${round.winnerSeat ? ` — profit ${round.bids[round.winnerSeat]} − cost ${round.cost} = <b>+${round.profit}</b>.` : ''}` : 'Press Play or Step: both bots submit a hidden bid, then the bids are revealed.'}</div>
    ${momentumHtml(log, pos)}
    ${stripHtml(log, pos)}`;
  void bigSeed;
}

// ---------- Arena ----------
function arenaNewDuel() {
  stopArena();
  const botA = findBot($('arena-bot-a').value);
  const botB = findBot($('arena-bot-b').value);
  state.arena.log = runDuel(botA, botB, $('arena-seed').value.trim() || '42');
  state.arena.pos = 0;
  renderStage($('arena-stage'), state.arena.log, 0);
}
function arenaStep(delta) {
  const log = state.arena.log;
  if (!log) return;
  state.arena.pos = Math.max(0, Math.min(60, state.arena.pos + delta));
  renderStage($('arena-stage'), log, state.arena.pos);
  if (state.arena.pos >= 60) stopArena();
}
function stopArena() {
  if (state.arena.timer) clearInterval(state.arena.timer);
  state.arena.timer = null;
  $('arena-play').textContent = '▶ Play';
}
function arenaPlay() {
  if (state.arena.timer) return stopArena();
  if (!state.arena.log || state.arena.pos >= 60) arenaNewDuel();
  $('arena-play').textContent = '⏸ Pause';
  state.arena.timer = setInterval(() => arenaStep(1), Number($('arena-speed').value));
}

// ---------- Replay ----------
function replayLoad(log) {
  state.replay.log = log;
  state.replay.pos = 0;
  $('replay-slider').value = '0';
  renderReplay();
}
function renderReplay() {
  const { log, pos } = state.replay;
  if (!log) return;
  $('replay-position').textContent = `order ${pos} / 60 revealed`;
  renderStage($('replay-stage'), log, pos, { bigSeed: true });
}
let replayTimer = null;
function stopReplay() {
  if (replayTimer) clearInterval(replayTimer);
  replayTimer = null;
  const btn = $('replay-play');
  if (btn) btn.textContent = '▶ Auto-play';
}
function replayPlay() {
  if (replayTimer) return stopReplay();
  if (!state.replay.log || state.replay.pos >= 60) { state.replay.pos = 0; }
  $('replay-play').textContent = '⏸ Pause';
  replayTimer = setInterval(() => {
    state.replay.pos = Math.min(60, state.replay.pos + 1);
    $('replay-slider').value = String(state.replay.pos);
    renderReplay();
    if (state.replay.pos >= 60) stopReplay();
  }, Number($('replay-speed').value));
}
function replayOpenFromControls() {
  stopReplay();
  const botA = findBot($('replay-bot-a').value);
  const botB = findBot($('replay-bot-b').value);
  replayLoad(runDuel(botA, botB, $('replay-seed').value.trim() || '42'));
}

// ---------- Leaderboard ----------
function leagueRun() {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
  const { rows, matrix, duels } = runRoundRobin(allBots(), seeds);
  $('league-meta').textContent = `${duels} duels · ${allBots().length} bots · 3 pts per win, 1 per draw`;
  const head = allBots().map((b) => `<th title="${esc(botLabel(b))}">${esc(b.name)}<br>${esc(b.version)}</th>`).join('');
  const matrixRows = allBots().map((a) => {
    const cells = allBots().map((b) => {
      if (a.id === b.id) return '<td class="muted">—</td>';
      const c = matrix.get(`${a.id}|${b.id}`);
      return `<td>${c.wins}–${c.draws}–${c.losses}</td>`;
    }).join('');
    return `<tr><td>${esc(botLabel(a))}</td>${cells}</tr>`;
  }).join('');
  $('league-stage').innerHTML = `
    <div class="card">
      <table>
        <tr><th># Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Win %</th><th>Avg score</th><th>Avg diff</th><th>Profit / order won</th><th>Capacity used</th><th>Pass %</th></tr>
        ${rows.map((r, i) => `<tr class="${i === 0 ? 'champion' : ''}"><td>${i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : i === 0 ? '🏆 ' : ''}${i + 1}. ${esc(botLabel(r.bot))} <span class="muted">(${esc(r.bot.style)})</span></td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><b>${r.points}</b></td><td>${(r.winRate * 100).toFixed(0)}%</td><td>${r.avgScore.toFixed(1)}</td><td class="${r.avgDiff >= 0 ? 'pos' : 'neg'}">${r.avgDiff >= 0 ? '+' : ''}${r.avgDiff.toFixed(1)}</td><td>${r.profitPerOrderWon.toFixed(2)}</td><td>${(r.capacityUse * 100).toFixed(0)}%</td><td>${(r.passRate * 100).toFixed(0)}%</td></tr>`).join('')}
      </table>
    </div>
    <div class="card" style="margin-top:14px">
      <h3 style="margin-top:0">Head-to-head (wins–draws–losses, row vs column)</h3>
      <table><tr><th></th>${head}</tr>${matrixRows}</table>
      <p class="muted">Bot interface: <code>create(rng) =&gt; (state) =&gt; bid | null</code> — see the Developer tab to field your own bot and export/import duel logs as JSON.</p>
    </div>`;
}

// ---------- Tournament ----------
function cupRun() {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
  const { rows } = runRoundRobin(allBots(), seeds);
  const entrants = rows.slice(0, 8).map((r) => r.bot);
  const baseSeed = $('cup-seed').value.trim() || 'cup';
  const cup = runTournament(entrants, { baseSeed, matchSeeds: 5 });
  const roundName = (n, total) => n === total ? 'Final' : n === total - 1 ? 'Semifinals' : n === total - 2 ? 'Quarterfinals' : `Round ${n}`;
  $('cup-meta').textContent = `seed “${baseSeed}” · same seed, same bracket, byte for byte`;
  $('cup-stage').innerHTML = `
    <div class="seedline"><span class="big">🏆 Champion: <b>${esc(botLabel(cup.champion.bot))}</b></span>
    <span class="muted">seeded #${cup.champion.seed} by league position · every match best-of-5 deterministic duels — click a match seed to replay duel 1</span></div>
    <div class="bracket">
    ${cup.rounds.map((rd) => `
      <div class="bracket-round">
        <h3>${roundName(rd.round, cup.rounds.length)}</h3>
        ${rd.matches.map((m) => `
          <div class="card match">
            ${[m.a, m.b].map((side) => side ? `
              <div class="match-side${m.winner === side ? ' won' : ''}">
                <span>#${side.seed} ${esc(botLabel(side.bot))}</span>
                <b>${side === m.a ? m.aWins : m.bWins}</b>
              </div>` : '<div class="match-side muted"><span>bye</span></div>').join('')}
            ${m.b ? `<div class="match-meta">total score ${m.aScore} – ${m.bScore} ·
              <button class="linklike" data-replay-a="${esc(m.a.bot.id)}" data-replay-b="${esc(m.b.bot.id)}" data-replay-seed="${esc(m.duels[0].seed)}">replay seed ${esc(m.duels[0].seed)}</button>
              · hash ${esc(m.duels[0].hash)}</div>` : ''}
          </div>`).join('')}
      </div>`).join('')}
    </div>`;
  $('cup-stage').querySelectorAll('[data-replay-seed]').forEach((btn) => {
    btn.onclick = () => {
      $('replay-bot-a').value = btn.dataset.replayA;
      $('replay-bot-b').value = btn.dataset.replayB;
      $('replay-seed').value = btn.dataset.replaySeed;
      replayOpenFromControls();
      showScreen('replay');
    };
  });
}

// ---------- Compare ----------
function parseSeeds(text) {
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(text.trim());
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return Array.from({ length: Math.max(1, Math.min(60, b - a + 1)) }, (_, i) => a + i);
  }
  const list = text.split(/[,\s]+/).filter(Boolean).slice(0, 60);
  return list.length ? list : [1];
}
function compareRun() {
  const botX = findBot($('compare-x').value);
  const botY = findBot($('compare-y').value);
  const opponents = [$('compare-opp-1').value, $('compare-opp-2').value, $('compare-opp-3').value].map(findBot);
  const seeds = parseSeeds($('compare-seeds').value);
  const result = compareVersions(botX, botY, opponents, seeds);
  const changed = result.changedOrders.slice(0, 14);
  $('compare-stage').innerHTML = `
    <div class="seedline">
      <span class="big">${esc(botLabel(botX))} → ${esc(botLabel(botY))}</span>
      <span class="big">Score diff <b class="${result.totalDiff >= 0 ? 'pos' : 'neg'}">${result.totalDiff >= 0 ? '+' : ''}${result.totalDiff}</b></span>
      <span class="muted">same ${opponents.length} opponents, same seeds (${esc(seeds.join(', '))}) · ${result.changedOrders.length} orders changed outcome</span>
    </div>
    <div class="card">
      <table>
        <tr><th>Opponent</th><th>${esc(botLabel(botX))} score</th><th>${esc(botLabel(botY))} score</th><th>Diff (Y − X)</th><th>X duel wins</th><th>Y duel wins</th></tr>
        ${result.perOpponent.map((p) => `<tr><td>${esc(botLabel(p.opponent))}</td><td>${p.xScore}</td><td>${p.yScore}</td><td class="${p.scoreDiff >= 0 ? 'pos' : 'neg'}"><b>${p.scoreDiff >= 0 ? '+' : ''}${p.scoreDiff}</b></td><td>${p.xWins}</td><td>${p.yWins}</td></tr>`).join('')}
      </table>
    </div>
    <div class="card" style="margin-top:14px">
      <h3 style="margin-top:0">Orders where the result changed (first ${changed.length} of ${result.changedOrders.length})</h3>
      <div class="scrollbox"><table>
        <tr><th>Seed</th><th>Vs</th><th>Playing</th><th>Order</th><th>Size</th><th>Ceiling</th><th>X bid → outcome</th><th>Y bid → outcome</th></tr>
        ${changed.map((c) => `<tr><td>${esc(c.seed)}</td><td>${esc(c.opponentName)}</td><td>${c.playing}</td><td>#${c.order}</td><td>${c.size}</td><td>${c.ceiling}</td><td>${c.xBid ?? 'pass'} → ${c.xOutcome}${c.xProfit ? ` (+${c.xProfit})` : ''}</td><td>${c.yBid ?? 'pass'} → ${c.yOutcome}${c.yProfit ? ` (+${c.yProfit})` : ''}</td></tr>`).join('')}
      </table></div>
    </div>`;
}

// ---------- Developer ----------
function developerRender() {
  $('developer-stage').innerHTML = `
    <div class="grid2">
      <div class="card">
        <h3 style="margin-top:0">The bot interface</h3>
        <p>A bot is a JavaScript module exporting a definition. <code>create(rng)</code> is
        called once per playing with a seeded random stream; the returned function
        receives the visible state and returns one hidden integer bid, or
        <code>null</code> to pass.</p>
        <pre><code>// my-bot.js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: '1.0',
  style: 'adaptive', blurb: 'What it does.',
  create(rng) {
    return (state) =&gt; {
      // state: { orderIndex, ordersTotal: 30, ordersLeft,
      //   size, ceiling, cost, capacity, score, seat }
      if (state.capacity &lt; state.size) return null;
      const bid = state.cost + state.size; // +1 profit/unit
      return bid &lt;= state.ceiling ? bid : null;
    };
  },
};</code></pre>
        <p class="muted">Add it to <code>BUILT_IN_BOTS</code> in <code>game/src/bots.js</code> and it
        appears in every screen. Valid bid: <code>cost &lt; bid ≤ ceiling</code> and
        <code>capacity ≥ size</code>; lowest valid bid wins; seat A wins ties.
        Use the supplied <code>rng()</code>, never <code>Math.random()</code>, or replays break.</p>
        <h3>Field a parametric bot now (no code)</h3>
        <div class="controls" style="margin:0">
          <label>Name <input id="dev-bot-name" type="text" value="MyBot" size="10"></label>
          <label>Profit/unit <input id="dev-bot-ppu" type="text" value="1.6" size="5"></label>
          <label>Min headroom <input id="dev-bot-head" type="text" value="3" size="4"></label>
          <label><input id="dev-bot-endgame" type="checkbox" checked> endgame spend-down</label>
          <button id="dev-bot-add" class="primary">Add bot</button>
        </div>
        <p id="dev-bot-status" class="muted"></p>
      </div>
      <div class="card">
        <h3 style="margin-top:0">Duel log export / import (JSON)</h3>
        <p>Export the current arena duel, or paste a log to import it. Import
        replays the duel from its seed and verifies the log hash.</p>
        <textarea id="dev-log-text" placeholder='{"format":"botarena-duel/v1", …}'></textarea>
        <div class="controls" style="margin:10px 0 0">
          <button id="dev-log-export">Export arena duel</button>
          <button id="dev-log-download">Download .json</button>
          <button id="dev-log-import" class="primary">Import &amp; verify</button>
          <label>or file <input id="dev-log-file" type="file" accept=".json,application/json"></label>
        </div>
        <p id="dev-log-status" class="muted"></p>
        <h3>Built-in bots</h3>
        <div class="botcards">
          ${allBots().map((b) => `<div class="botcard"><h3>${esc(botLabel(b))}</h3><p><b>${esc(b.style)}</b> — ${esc(b.blurb)}</p></div>`).join('')}
        </div>
      </div>
    </div>`;

  $('dev-bot-add').onclick = () => {
    const bot = makeParametricBot({
      name: $('dev-bot-name').value,
      profitPerUnit: Number($('dev-bot-ppu').value) || 1.6,
      minHeadroom: Number($('dev-bot-head').value) || 0,
      endgameSpend: $('dev-bot-endgame').checked,
    });
    state.extraBots = state.extraBots.filter((b) => b.id !== bot.id).concat(bot);
    refreshBotSelects();
    developerRender();
    $('dev-bot-status').textContent = `${botLabel(bot)} added — it is now selectable in Arena, Replay, Leaderboard and Compare.`;
  };
  $('dev-log-export').onclick = () => {
    if (!state.arena.log) arenaNewDuel();
    $('dev-log-text').value = exportDuelLog(state.arena.log);
    $('dev-log-status').textContent = `Exported seed ${state.arena.log.seed}, hash ${state.arena.log.hash}.`;
  };
  $('dev-log-download').onclick = () => {
    if (!state.arena.log) arenaNewDuel();
    downloadDuelLog(state.arena.log);
  };
  const doImport = (text) => {
    try {
      const { log, verification } = importDuelLog(text, state.extraBots);
      $('dev-log-status').textContent = verification.ok
        ? `Imported and verified: ${verification.reason}. Opening it in Replay…`
        : `Imported but NOT verified: ${verification.reason}`;
      if (verification.ok) {
        replayLoad(log);
        state.replay.pos = 60;
        $('replay-slider').value = '60';
        renderReplay();
        showScreen('replay');
      }
    } catch (err) {
      $('dev-log-status').textContent = `Import failed: ${err.message}`;
    }
  };
  $('dev-log-import').onclick = () => doImport($('dev-log-text').value);
  $('dev-log-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (file) doImport(await file.text());
  };
}

// ---------- Wiring ----------
export function showScreen(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
}

export function initUi() {
  refreshBotSelects();
  document.querySelectorAll('.tab').forEach((t) => {
    t.onclick = () => showScreen(t.dataset.screen);
  });
  $('arena-new').onclick = arenaNewDuel;
  $('arena-play').onclick = arenaPlay;
  $('arena-step').onclick = () => { stopArena(); arenaStep(1); };
  $('arena-back').onclick = () => { stopArena(); arenaStep(-1); };
  $('arena-export').onclick = () => { if (state.arena.log) downloadDuelLog(state.arena.log); };
  $('replay-load').onclick = replayOpenFromControls;
  $('replay-forward').onclick = () => {
    state.replay.pos = Math.min(60, state.replay.pos + 1);
    $('replay-slider').value = String(state.replay.pos);
    renderReplay();
  };
  $('replay-back').onclick = () => {
    state.replay.pos = Math.max(0, state.replay.pos - 1);
    $('replay-slider').value = String(state.replay.pos);
    renderReplay();
  };
  $('replay-slider').oninput = (e) => {
    state.replay.pos = Number(e.target.value);
    renderReplay();
  };
  $('league-run').onclick = leagueRun;
  $('cup-run').onclick = cupRun;
  $('replay-play').onclick = replayPlay;
  $('compare-run').onclick = compareRun;

  arenaNewDuel();
  replayOpenFromControls();
  leagueRun();
  cupRun();
  compareRun();
  developerRender();
}

/** Deterministic screenshot states: ?shot=arena|replay|league|compare */
export function applyShot(shot) {
  if (shot === 'arena') {
    showScreen('arena');
    state.arena.pos = 13;
    renderStage($('arena-stage'), state.arena.log, 13);
  } else if (shot === 'replay') {
    showScreen('replay');
    state.replay.pos = 23;
    $('replay-slider').value = '23';
    renderReplay();
  } else if (shot === 'league') {
    showScreen('league');
  } else if (shot === 'tournament') {
    showScreen('tournament');
  } else if (shot === 'compare') {
    showScreen('compare');
  }
}
