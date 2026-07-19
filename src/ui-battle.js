// ============================================================
// UI LAYER (battle)
// Рисует бой: позиции токенов на поле (из 1D дистанции), HP/AP бары,
// лог, эффекты выстрела. Вся боевая логика — через BattleEngine.
// ============================================================

(() => {
  const tank = TANKS.e100; // прототип: всегда E-100 игрока
  const state = BattleEngine.createBattleState(tank, NPC_OPPONENT);
  let awaitingNpc = false;

  const $ = (sel) => document.querySelector(sel);
  const byId = (id) => document.getElementById(id);

  const CLASS_ICONS = { heavy: '🟩', medium: '🟨', td: '🟥' };

  function fieldX(zone) {
    // zone 0..4 -> percent across the field, 0=center-close, 4=edges
    return zone; // used relative below
  }

  function renderZoneMarkers() {
    const container = byId('zoneMarkers');
    container.innerHTML = '';
    for (let z = DISTANCE_ZONES.MIN; z <= DISTANCE_ZONES.MAX; z++) {
      const pct = 8 + (z / DISTANCE_ZONES.MAX) * 84;
      const marker = document.createElement('div');
      marker.className = 'zone-marker';
      marker.style.left = pct + '%';
      container.appendChild(marker);
      const label = document.createElement('div');
      label.className = 'zone-label';
      label.style.left = pct + '%';
      label.textContent = z;
      container.appendChild(label);
    }
  }

  /** Позиции токенов: игрок слева приближается к центру, NPC справа —
   *  дистанция определяет насколько они близко друг к другу. Небольшое
   *  случайное вертикальное смещение — для ощущения "живого" поля, а не
   *  двух квадратиков на рельсах (иллюзия 2D поверх 1D-логики). */
  function positionTokens() {
    const half = (DISTANCE_ZONES.MAX - state.distance) / DISTANCE_ZONES.MAX; // 0..1, 1=close
    const playerPct = 8 + (0.5 - half * 0.42) * 84;
    const npcPct = 8 + (0.5 + half * 0.42) * 84;

    const playerToken = byId('playerToken');
    const npcToken = byId('npcToken');
    playerToken.style.left = playerPct + '%';
    npcToken.style.left = npcPct + '%';

    // лёгкое случайное вертикальное покачивание при каждом обновлении позиции
    playerToken.style.top = (50 + (Math.random() * 10 - 5)) + '%';
    npcToken.style.top = (50 + (Math.random() * 10 - 5)) + '%';
  }

  function renderHud() {
    byId('playerName').textContent = state.player.name;
    byId('npcName').textContent = state.npc.name;

    const pHpPct = Math.max(0, (state.player.hp / state.player.maxHp) * 100);
    const nHpPct = Math.max(0, (state.npc.hp / state.npc.maxHp) * 100);
    byId('playerHpFill').style.width = pHpPct + '%';
    byId('npcHpFill').style.width = nHpPct + '%';
    byId('playerHpFill').style.background = hpColor(pHpPct);
    byId('npcHpFill').style.background = hpColor(nHpPct);
    byId('playerHpText').textContent = `${state.player.hp} / ${state.player.maxHp}`;
    byId('npcHpText').textContent = `${state.npc.hp} / ${state.npc.maxHp}`;

    renderApDots('playerApDots', state.player);
    renderApDots('npcApDots', state.npc);

    byId('playerTokenLabel').textContent = state.player.name;
    byId('npcTokenLabel').textContent = state.npc.name;
    byId('playerToken').querySelector('.token-icon').textContent = CLASS_ICONS[state.player.tankClass] || '🟩';
    byId('npcToken').querySelector('.token-icon').textContent = CLASS_ICONS[state.npc.tankClass] || '🟥';

    byId('playerToken').classList.toggle('defending', state.player.defending);
    byId('npcToken').classList.toggle('defending', state.npc.defending);

    byId('roundNum').textContent = state.round;
    byId('distanceLabel').textContent = `ДИСТАНЦИЯ: ${state.distance}`;
  }

  function hpColor(pct) {
    if (pct > 50) return 'var(--hp-green)';
    if (pct > 20) return 'var(--hp-yellow)';
    return 'var(--hp-red)';
  }

  function renderApDots(containerId, fighter) {
    const el = byId(containerId);
    el.innerHTML = '';
    for (let i = 0; i < fighter.maxAp; i++) {
      const dot = document.createElement('div');
      dot.className = 'ap-dot' + (i < fighter.ap ? ' filled' : '');
      el.appendChild(dot);
    }
  }

  function renderButtons() {
    const locked = state.isOver || awaitingNpc;
    byId('btnFire').disabled = locked || !BattleEngine.canAfford(state.player, 'fire');
    byId('btnAdvance').disabled = locked || !BattleEngine.canAfford(state.player, 'advance') || state.distance === DISTANCE_ZONES.MIN;
    byId('btnRetreat').disabled = locked || !BattleEngine.canAfford(state.player, 'retreat') || state.distance === DISTANCE_ZONES.MAX || state.player.firedThisRound;
    byId('btnDefend').disabled = locked || !BattleEngine.canAfford(state.player, 'defend');
    byId('btnEndTurn').disabled = locked;
  }

  function pushLog(text, type) {
    const log = byId('battleLog');
    const entry = document.createElement('div');
    entry.className = 'log-entry' + (type ? ' ' + type : '');
    entry.textContent = text;
    log.appendChild(entry);
    log.scrollTop = log.scrollHeight;
  }

  function classifyLogLine(text) {
    if (text.includes('пробивает и наносит')) return 'hit';
    if (text.includes('промахивается') || text.includes('не пробивает')) return 'miss';
    if (text.includes('сближается') || text.includes('отступает')) return 'move';
    return null;
  }

  function flushNewLogLines(previousLength) {
    const newLines = state.log.slice(previousLength);
    newLines.forEach(line => pushLog(line, classifyLogLine(line)));
  }

  /** Анимация выстрела: линия-трасса от атакующего к цели + всплывающая цифра */
  function playFireEffect(side, result) {
    const fx = byId('fxLayer');
    const fromToken = byId(side === 'player' ? 'playerToken' : 'npcToken');
    const toToken = byId(side === 'player' ? 'npcToken' : 'playerToken');

    const fieldRect = byId('fieldWrap').getBoundingClientRect();
    const fromRect = fromToken.getBoundingClientRect();
    const toRect = toToken.getBoundingClientRect();

    const fx1 = fromRect.left + fromRect.width / 2 - fieldRect.left;
    const fy1 = fromRect.top + fromRect.height / 2 - fieldRect.top;
    const fx2 = toRect.left + toRect.width / 2 - fieldRect.left;
    const fy2 = toRect.top + toRect.height / 2 - fieldRect.top;

    const dx = fx2 - fx1, dy = fy2 - fy1;
    const len = Math.sqrt(dx * dx + dy * dy);
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;

    if (result.hit) {
      const line = document.createElement('div');
      line.className = 'shot-line firing';
      line.style.left = fx1 + 'px';
      line.style.top = fy1 + 'px';
      line.style.width = len + 'px';
      line.style.transform = `rotate(${angle}deg)`;
      fx.appendChild(line);
      setTimeout(() => line.remove(), 400);
    }

    const dmgEl = document.createElement('div');
    dmgEl.style.left = fx2 + 'px';
    dmgEl.style.top = fy2 + 'px';
    if (!result.hit) {
      dmgEl.className = 'dmg-number miss';
      dmgEl.textContent = 'мимо';
    } else if (result.damage === 0) {
      dmgEl.className = 'dmg-number noPen';
      dmgEl.textContent = 'нет пробития';
    } else {
      dmgEl.className = 'dmg-number';
      dmgEl.textContent = '-' + result.damage;
      byId('app').classList.add('screen-shake');
      setTimeout(() => byId('app').classList.remove('screen-shake'), 300);
    }
    fx.appendChild(dmgEl);
    requestAnimationFrame(() => dmgEl.classList.add('show'));
    setTimeout(() => dmgEl.remove(), 1000);
  }

  function checkBattleEnd() {
    if (!state.isOver) return false;
    const overlay = byId('endOverlay');
    const title = byId('endTitle');
    const subtitle = byId('endSubtitle');
    if (state.winner === 'player') {
      title.textContent = 'Победа';
      title.className = 'end-title win';
      subtitle.textContent = `${NPC_OPPONENT.name} уничтожен за ${state.round} раундов.`;
    } else if (state.winner === 'npc') {
      title.textContent = 'Поражение';
      title.className = 'end-title lose';
      subtitle.textContent = `${state.player.name} подбит.`;
    } else {
      title.textContent = 'Ничья';
      title.className = 'end-title';
      subtitle.textContent = 'Оба танка выведены из строя.';
    }
    overlay.classList.add('visible');
    return true;
  }

  function handleAction(action) {
    if (state.isOver || awaitingNpc) return;
    const prevLogLen = state.log.length;
    const res = BattleEngine.applyAction(state, 'player', action);
    if (!res.ok) {
      pushLog(res.reason, 'system');
      return;
    }
    flushNewLogLines(prevLogLen);
    if (res.result) playFireEffect('player', res.result);

    positionTokens();
    renderHud();
    renderButtons();

    if (checkBattleEnd()) return;
  }

  /** Игрок явно завершает свой ход — тогда действует NPC (тратит весь
   *  свой доступный AP через простой ИИ), затем раунд завершается. */
  function endPlayerTurn() {
    if (state.isOver || awaitingNpc) return;
    awaitingNpc = true;
    byId('btnEndTurn').disabled = true;
    setDisabledAllActionButtons(true);
    pushLog(`${state.player.name} завершает ход.`, 'system');
    setTimeout(runNpcTurn, 400);
  }

  function setDisabledAllActionButtons(disabled) {
    ['btnFire', 'btnAdvance', 'btnRetreat', 'btnDefend'].forEach(id => {
      byId(id).disabled = disabled;
    });
  }

  /** NPC действует, пока у него хватает AP хотя бы на самое дешёвое
   *  действие (defend, 1 AP) — простой ИИ решает конкретное действие
   *  каждый раз заново. Ограничение по попыткам страхует от зацикливания. */
  function runNpcTurn(attemptsLeft) {
    if (attemptsLeft === undefined) attemptsLeft = 10;
    const npcAction = BattleEngine.decideNpcAction(state);

    if (npcAction && attemptsLeft > 0) {
      const prevLogLen = state.log.length;
      const res = BattleEngine.applyAction(state, 'npc', npcAction);
      if (res.ok) {
        flushNewLogLines(prevLogLen);
        if (res.result) playFireEffect('npc', res.result);
        positionTokens();
        renderHud();
      }
      if (checkBattleEnd()) { awaitingNpc = false; return; }
      setTimeout(() => runNpcTurn(attemptsLeft - 1), 500);
      return;
    }

    finishRound();
  }

  function finishRound() {
    pushLog(`— Раунд ${state.round} завершён —`, 'system');
    BattleEngine.endRound(state);
    awaitingNpc = false;
    setDisabledAllActionButtons(false);
    byId('btnEndTurn').disabled = false;
    renderHud();
    renderButtons();
    if (checkBattleEnd()) return;
    pushLog(`Раунд ${state.round} начинается.`, 'system');
  }

  window.handleAction = handleAction;
  window.endPlayerTurn = endPlayerTurn;

  renderZoneMarkers();
  positionTokens();
  renderHud();
  renderButtons();
  pushLog(`Бой начался. ${state.player.name} против ${state.npc.name}.`, 'system');
})();
