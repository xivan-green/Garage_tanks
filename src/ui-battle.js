// ============================================================
// UI LAYER (battle)
// Рисует бой: позиции токенов на поле (из 1D дистанции), HP/AP бары,
// лог, эффекты выстрела. Вся боевая логика — через BattleEngine.
// ============================================================

(() => {
  Persistence.loadProgress(); // подтягиваем прогресс дерева талантов из гаража
  const tank = TANKS.e100; // прототип: всегда E-100 игрока
  let ladderTier = 0; // 0 = первый противник; растёт с каждой победой
  let state = BattleEngine.createBattleState(tank, generateLadderOpponent(ladderTier));
  let awaitingNpc = false;

  const $ = (sel) => document.querySelector(sel);
  const byId = (id) => document.getElementById(id);

  /** WoT-style символы класса: тяжёлый — три горизонтальные полосы,
   *  средний — две полосы, ПТ — треугольник (узнаваемо, лаконично). */
  const CLASS_ICONS_SVG = {
    heavy: `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4" y="7" width="32" height="7" rx="1.5" fill="currentColor"/>
      <rect x="4" y="16.5" width="32" height="7" rx="1.5" fill="currentColor"/>
      <rect x="4" y="26" width="32" height="7" rx="1.5" fill="currentColor"/>
    </svg>`,
    medium: `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4" y="12" width="32" height="7" rx="1.5" fill="currentColor"/>
      <rect x="4" y="21" width="32" height="7" rx="1.5" fill="currentColor"/>
    </svg>`,
    td: `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M20 6 L35 32 L5 32 Z" fill="currentColor"/>
    </svg>`
  };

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
    // closeness: 0 = дальняя дистанция (max), 1 = вплотную (0)
    const closeness = (DISTANCE_ZONES.MAX - state.distance) / DISTANCE_ZONES.MAX;
    // при closeness=0 (далеко) токены у краёв поля; при closeness=1 (вплотную) — сближаются,
    // но minSpread не даёт им слиться в одну точку — сохраняется небольшой зазор
    const minSpread = 0.06;
    const spread = minSpread + (0.42 - minSpread) * (1 - closeness);
    const playerPct = 8 + (0.5 - spread) * 84;
    const npcPct = 8 + (0.5 + spread) * 84;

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
    renderActiveBuffs();

    byId('playerTokenLabel').textContent = state.player.name;
    byId('npcTokenLabel').textContent = state.npc.name;
    const playerIconEl = byId('playerToken').querySelector('.token-icon');
    const npcIconEl = byId('npcToken').querySelector('.token-icon');
    playerIconEl.innerHTML = CLASS_ICONS_SVG[state.player.tankClass] || CLASS_ICONS_SVG.heavy;
    npcIconEl.innerHTML = CLASS_ICONS_SVG[state.npc.tankClass] || CLASS_ICONS_SVG.medium;

    byId('playerToken').classList.toggle('defending', state.player.defending);
    byId('npcToken').classList.toggle('defending', state.npc.defending);

    byId('roundNum').textContent = state.round;
    byId('distanceValue').textContent = state.distance;
  }

  /** Показывает игроку короткие "чипы" активных условных талантов — что
   *  у него вообще вложено (постоянные: против класса, dodge, ульта) и
   *  горит ли прямо сейчас бонус сближения. Это на случай, когда игрок
   *  не помнит, что вкладывал в гараже, и хочет свериться прямо в бою. */
  function renderActiveBuffs() {
    const container = byId('playerBuffs');
    const chips = [];
    const p = state.player;

    if (p.vsHeavyPenBonus > 0) chips.push(`+${p.vsHeavyPenBonus} проб. vs тяжёлых`);
    if (p.vsLightDamageBonus > 0) chips.push(`+${p.vsLightDamageBonus} урона vs средних/ПТ`);
    if (p.dodgeChance > 0) chips.push(`${p.dodgeChance}% уклонение`);
    if (p.hasRammingUlt) chips.push(`★ ×2 урон при сближении`);

    const closeBonusActive = p.distanceAtLastAdvance !== null && state.distance <= p.distanceAtLastAdvance;
    if (closeBonusActive && (p.closeDamageBonus > 0 || p.closeAccuracyBonus > 0)) {
      chips.push(`⚡ бонус сближения активен`);
    }

    container.innerHTML = chips.map(c => `<span class="buff-chip">${c}</span>`).join('');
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

    renderFireChanceHint();
    scheduleAutoEndTurn(locked);
  }

  let autoEndTimer = null;

  /** Если у игрока не осталось ни одного доступного действия (не может
   *  позволить себе даже самое дешёвое — защиту), автоматически завершает
   *  ход через 1 секунду — чтобы не заставлять лишний раз тапать "Закончить
   *  ход" в ситуации, где выбора всё равно уже нет. */
  function scheduleAutoEndTurn(locked) {
    if (autoEndTimer) { clearTimeout(autoEndTimer); autoEndTimer = null; }
    if (locked) return;

    const noActionsLeft = byId('btnFire').disabled && byId('btnAdvance').disabled &&
      byId('btnRetreat').disabled && byId('btnDefend').disabled;
    if (!noActionsLeft) return;

    pushLog('Очки хода закончились — ход завершится автоматически…', 'system');
    autoEndTimer = setTimeout(() => {
      autoEndTimer = null;
      endPlayerTurn();
    }, 1000);
  }

  /** Показывает игроку оценочный шанс попадания И пробития на кнопке
   *  "Огонь", с учётом текущей дистанции и активных условных бонусов —
   *  чтобы цифра на кнопке честно совпадала с тем, что реально считает
   *  движок при выстреле (а не только пассивные статы). */
  function renderFireChanceHint() {
    const profile = BattleEngine.distanceProfileFor(state.player.tankClass)[state.distance];
    const closeBonusActive = state.player.distanceAtLastAdvance !== null &&
      state.distance <= state.player.distanceAtLastAdvance;

    let effAccuracy = state.player.stats.accuracy * profile.accuracyMult;
    if (closeBonusActive) effAccuracy += (state.player.closeAccuracyBonus || 0);
    effAccuracy = Math.min(100, effAccuracy);

    let effPen = state.player.stats.pen * profile.penMult;
    if (state.npc.tankClass === 'heavy') effPen += (state.player.vsHeavyPenBonus || 0);
    const penChance = BattleEngine.penetrationChance(effPen, state.npc.stats.armor) * 100;

    let hint = `${effAccuracy.toFixed(0)}% попасть · ${penChance.toFixed(0)}% пробить`;
    if (closeBonusActive && (state.player.closeDamageBonus || state.player.hasRammingUlt)) {
      hint += ' · бонус сближения';
    }
    byId('fireChanceLabel').textContent = hint;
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
      dmgEl.textContent = 'МИМО';
    } else if (result.damage === 0) {
      dmgEl.className = 'dmg-number noPen';
      dmgEl.textContent = 'НЕ ПРОБИЛ';
    } else {
      dmgEl.className = 'dmg-number';
      dmgEl.textContent = '-' + result.damage;

      // явная вспышка попадания на месте цели — отдельно от цифры урона,
      // чтобы момент пробития читался мгновенно, даже если цифру не успел разглядеть
      const flash = document.createElement('div');
      flash.className = 'hit-flash';
      flash.style.left = fx2 + 'px';
      flash.style.top = fy2 + 'px';
      fx.appendChild(flash);
      requestAnimationFrame(() => flash.classList.add('show'));
      setTimeout(() => flash.remove(), 550);

      byId('app').classList.add('screen-shake');
      setTimeout(() => byId('app').classList.remove('screen-shake'), 300);
    }
    fx.appendChild(dmgEl);
    requestAnimationFrame(() => dmgEl.classList.add('show'));
    setTimeout(() => dmgEl.remove(), 1100);
  }

  function checkBattleEnd() {
    if (!state.isOver) return false;
    // задержка, чтобы игрок успел увидеть эффект выстрела/урона перед тем,
    // как экран победы/поражения перекроет поле боя
    setTimeout(showEndOverlay, 1500);
    return true;
  }

  function showEndOverlay() {
    const overlay = byId('endOverlay');
    const title = byId('endTitle');
    const subtitle = byId('endSubtitle');
    const nextBtn = byId('btnNextOpponent');
    if (state.winner === 'player') {
      title.textContent = 'Победа';
      title.className = 'end-title win';
      subtitle.textContent = `${state.npc.name} уничтожен за ${state.round} раундов. Ваше HP: ${state.player.hp}/${state.player.maxHp}.`;
      nextBtn.style.display = 'block';
    } else if (state.winner === 'npc') {
      title.textContent = 'Поражение';
      title.className = 'end-title lose';
      subtitle.textContent = `${state.player.name} подбит на ступени ${ladderTier + 1}.`;
      nextBtn.style.display = 'none';
    } else {
      title.textContent = 'Ничья';
      title.className = 'end-title';
      subtitle.textContent = 'Оба танка выведены из строя.';
      nextBtn.style.display = 'none';
    }
    overlay.classList.add('visible');
  }

  /** Тестовый режим "лесенки": после победы генерирует следующего
   *  противника случайного класса, заметно сильнее (см. LADDER_SCALING_PER_TIER),
   *  HP игрока переносится как есть — повреждения не восстанавливаются. */
  function fightNextOpponent() {
    if (state.winner !== 'player') return;
    ladderTier += 1;
    const carriedOverHp = state.player.hp;
    const carriedOverAp = state.player.ap; // на всякий случай, хотя обычно 0 после победы
    state = BattleEngine.createBattleState(tank, generateLadderOpponent(ladderTier));
    state.player.hp = Math.min(carriedOverHp, state.player.maxHp);

    byId('endOverlay').classList.remove('visible');
    awaitingNpc = false;
    playerInBonusTurn = false;
    byId('battleLog').innerHTML = '';
    positionTokens();
    renderHud();
    renderButtons();
    pushLog(`Ступень ${ladderTier + 1}: против вас ${state.npc.name} (${state.npc.className}).`, 'system');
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
   *  свой доступный AP через простой ИИ), затем раунд завершается.
   *  Исключение: если это был бонусный внеочередной ход от скорости —
   *  NPC уже отходил в этом раунде, сразу переходим к завершению раунда. */
  function endPlayerTurn() {
    if (state.isOver || awaitingNpc) return;
    awaitingNpc = true;
    byId('btnEndTurn').disabled = true;
    setDisabledAllActionButtons(true);

    if (playerInBonusTurn) {
      playerInBonusTurn = false;
      pushLog(`${state.player.name} завершает внеочередной ход.`, 'system');
      setTimeout(finishRound, 400);
      return;
    }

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

    resolveExtraTurns();
  }

  /** Перед завершением раунда проверяем экстра-ход от скорости — сначала
   *  у NPC (если он быстрее игрока, может получить ещё одно действие),
   *  затем у игрока (если он быстрее NPC). При срабатывании начисляется
   *  AP и даётся ещё один мини-ход соответствующей стороне. */
  let playerInBonusTurn = false;

  function resolveExtraTurns() {
    const npcRoll = BattleEngine.rollExtraTurn(state, 'npc');
    if (npcRoll.granted) {
      pushLog(`— Скорость даёт ${state.npc.name} внеочередной ход —`, 'system');
      renderHud();
      setTimeout(() => runNpcExtraAction(), 500);
      return;
    }

    const playerRoll = BattleEngine.rollExtraTurn(state, 'player');
    if (playerRoll.granted) {
      pushLog(`— Скорость даёт вам внеочередной ход —`, 'system');
      playerInBonusTurn = true;
      awaitingNpc = false;
      setDisabledAllActionButtons(false);
      renderHud();
      renderButtons();
      return; // игрок сам использует бонусный AP кнопками, затем снова endPlayerTurn
    }

    finishRound();
  }

  /** NPC использует свой внеочередной AP (обычно на выстрел, если может) */
  function runNpcExtraAction() {
    const npcAction = BattleEngine.decideNpcAction(state);
    if (npcAction) {
      const prevLogLen = state.log.length;
      const res = BattleEngine.applyAction(state, 'npc', npcAction);
      if (res.ok) {
        flushNewLogLines(prevLogLen);
        if (res.result) playFireEffect('npc', res.result);
        positionTokens();
        renderHud();
      }
    }
    if (checkBattleEnd()) { awaitingNpc = false; return; }

    const playerRoll = BattleEngine.rollExtraTurn(state, 'player');
    if (playerRoll.granted) {
      pushLog(`— Скорость даёт вам внеочередной ход —`, 'system');
      playerInBonusTurn = true;
      awaitingNpc = false;
      setDisabledAllActionButtons(false);
      renderHud();
      renderButtons();
      return;
    }

    finishRound();
  }

  function finishRound() {
    pushLog(`— Раунд ${state.round} завершён —`, 'system');
    BattleEngine.endRound(state);
    awaitingNpc = false;
    playerInBonusTurn = false;
    setDisabledAllActionButtons(false);
    byId('btnEndTurn').disabled = false;
    renderHud();
    renderButtons();
    if (checkBattleEnd()) return;
    pushLog(`Раунд ${state.round} начинается.`, 'system');
  }

  function exitBattle() {
    if (!confirm('Выйти из боя без завершения? Прогресс боя (не таланты) будет потерян.')) return;
    window.location.href = 'garage.html';
  }

  /** Показывает актуальную цену действий под класс игрока — теперь цены
   *  разные по классам (heavy: дешёвое сближение, td: дорогое отступление
   *  вместе с выстрелом), так что статичный "2 AP" в разметке был бы враньём. */
  function renderActionCosts() {
    byId('advanceCostLabel').textContent = `${BattleEngine.costFor(state.player.tankClass, 'advance')} AP`;
    byId('retreatCostLabel').textContent = `${BattleEngine.costFor(state.player.tankClass, 'retreat')} AP`;
    byId('defendCostLabel').textContent = `${BattleEngine.costFor(state.player.tankClass, 'defend')} AP`;
  }

  window.handleAction = handleAction;
  window.endPlayerTurn = endPlayerTurn;
  window.exitBattle = exitBattle;
  window.fightNextOpponent = fightNextOpponent;

  renderZoneMarkers();
  positionTokens();
  renderHud();
  renderButtons();
  renderActionCosts();
  pushLog(`Бой начался. ${state.player.name} против ${state.npc.name}.`, 'system');
})();
