// BotArena entry point: wire the UI, then honour ?shot=… for screenshots
// and ?seed=… / ?a=… / ?b=… deep links into a specific duel.

import { initUi, applyShot, showScreen } from './ui.js';

initUi();

const params = new URLSearchParams(location.search);
const seed = params.get('seed');
if (seed) {
  document.getElementById('arena-seed').value = seed;
  document.getElementById('replay-seed').value = seed;
  document.getElementById('arena-new').click();
  document.getElementById('replay-load').click();
}
const shot = params.get('shot');
if (shot) applyShot(shot);
else if (params.get('screen')) showScreen(params.get('screen'));
