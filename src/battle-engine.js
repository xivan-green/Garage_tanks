// ============================================================
// BATTLE ENGINE
// Чистые функции боя: создание состояния боя, применение действий,
// расчёт урона. Не трогает DOM — используется UI-слоем боя.
//
// Модель хода: раунд состоит из выбора действий обеими сторонами
// (в 1v1-прототипе игрок выбирает, NPC решает простым ИИ), затем
// оба действия резолвятся одновременно (кто быстрее — по initiative/speed
// ходит первым при конфликте, например оба стреляют).
// ============================================================

const BattleEngine = (() => {

  /** Создаёт свежее состояние боя между танком игрока и NPC */
  function createBattleState(playerTank, npc) {
    const playerStats = Engine.computeStats(playerTank);
    const flatPlayerStats = {};
    Object.keys(playerStats).forEach(k => { flatPlayerStats[k] = playerStats[k].committed; });

    return {
      distance: DISTANCE_ZONES.START,
      round: 1,
      log: [],
      player: {
        name: playerTank.name,
        tankClass: playerTank.tankClass,
        stats: flatPlayerStats,
        hp: flatPlayerStats.hp,
        maxHp: flatPlayerStats.hp,
        ap: AP_POOL_BY_CLASS[playerTank.tankClass],
        maxAp: AP_POOL_BY_CLASS[playerTank.tankClass],
        defending: false,
        firedThisRound: false
      },
      npc: {
        name: npc.name,
        tankClass: npc.tankClass,
        stats: { ...npc.stats },
        hp: npc.stats.hp,
        maxHp: npc.stats.hp,
        ap: npc.apPool,
        maxAp: npc.apPool,
        defending: false,
        firedThisRound: false
      },
      isOver: false,
      winner: null
    };
  }

  /** Профиль дистанции по классу: тяжёлый силён вблизи, ПТ силён на
   *  максимальной дистанции (зеркально), средний — нейтрален (гибкий,
   *  одинаково эффективен на любой дистанции — в этом его идентичность). */
  function distanceProfileFor(tankClass) {
    if (tankClass === 'heavy') return HEAVY_DISTANCE_PROFILE;
    if (tankClass === 'td') return TD_DISTANCE_PROFILE;
    const flat = {};
    for (let z = DISTANCE_ZONES.MIN; z <= DISTANCE_ZONES.MAX; z++) {
      flat[z] = { damageMult: 1, accuracyMult: 1, penMult: 1 };
    }
    return flat;
  }

  /** Шанс пробития вычисляется из СООТНОШЕНИЯ пробитие/броня, а не от
   *  жёстких порогов конкретных танков. Это значит, что любой новый танк
   *  (свой или NPC) с любыми базовыми статами автоматически вписывается
   *  в баланс — не нужно вручную подгонять формулу под каждую пару чисел.
   *
   *  Формула: ratio = пробитие / броня.
   *    ratio = 1 (пробитие точно равно броне)   → 50% шанс пробить
   *    ratio > 1 (пробитие выше брони)           → шанс растёт к 100%
   *    ratio < 1 (пробитие ниже брони)           → шанс падает к 0%
   *  Используем плавную (логистическую) кривую — шанс не обрывается резко
   *  на границе, а плавно приближается к минимуму/максимуму. */
  function penetrationChance(pen, armor) {
    if (armor <= 0) return 1;
    const ratio = pen / armor;
    const k = 4; // крутизна кривой — подобрана так, что ratio=0.5 даёт ~12%, ratio=2 даёт ~88%
    const chance = 1 / (1 + Math.exp(-k * (ratio - 1)));
    return Math.max(0.05, Math.min(0.95, chance)); // всегда оставляем 5-95%, не намертво 0/100
  }

  function canAfford(fighter, actionKey) {
    return fighter.ap >= ACTION_COSTS[actionKey];
  }

  /** Резолвит выстрел атакующего по цели. Возвращает {hit, damage, log} */
  function resolveFire(attacker, target, distance) {
    const profile = distanceProfileFor(attacker.tankClass)[distance];
    const effectiveAccuracy = Math.min(100, attacker.stats.accuracy * profile.accuracyMult);
    const roll = Math.random() * 100;
    const hit = roll <= effectiveAccuracy;

    if (!hit) {
      return { hit: false, damage: 0, text: `${attacker.name} промахивается!` };
    }

    const effectivePen = attacker.stats.pen * profile.penMult;
    const penChance = penetrationChance(effectivePen, target.stats.armor);
    const penRoll = Math.random();
    const penetrates = penRoll <= penChance;
    if (!penetrates) {
      return { hit: true, damage: 0, text: `${attacker.name} попадает, но не пробивает броню!` };
    }

    let damage = attacker.stats.damage * profile.damageMult;
    if (target.defending) damage *= 0.5; // защита снижает получаемый урон вдвое (прототип)
    damage = Math.round(damage);

    return { hit: true, damage, text: `${attacker.name} пробивает и наносит ${damage} урона!` };
  }

  /** Применяет действие одной стороны. action: 'fire' | 'advance' | 'retreat' | 'defend' */
  function applyAction(state, side, action) {
    const fighter = state[side];
    const opponent = side === 'player' ? state.npc : state.player;
    if (!canAfford(fighter, action)) return { ok: false, reason: 'Недостаточно очков хода' };
    if (action === 'retreat' && fighter.firedThisRound) {
      return { ok: false, reason: 'Нельзя отступить в том же раунде, где уже стрелял' };
    }

    fighter.ap -= ACTION_COSTS[action];

    if (action === 'defend') {
      fighter.defending = true;
      state.log.push(`${fighter.name} занимает защитную стойку.`);
      return { ok: true };
    }

    if (action === 'advance') {
      state.distance = Math.max(DISTANCE_ZONES.MIN, state.distance - 1);
      state.log.push(`${fighter.name} сближается. Дистанция: ${state.distance}.`);
      return { ok: true };
    }

    if (action === 'retreat') {
      state.distance = Math.min(DISTANCE_ZONES.MAX, state.distance + 1);
      state.log.push(`${fighter.name} отступает. Дистанция: ${state.distance}.`);
      return { ok: true };
    }

    if (action === 'fire') {
      fighter.firedThisRound = true;
      const result = resolveFire(fighter, opponent, state.distance);
      state.log.push(result.text);
      if (result.hit && result.damage > 0) {
        opponent.hp = Math.max(0, opponent.hp - result.damage);
      }
      return { ok: true, result };
    }

    return { ok: false, reason: 'Неизвестное действие' };
  }

  /** Очень простой ИИ для NPC — прототип поведения:
   *  стреляет, если хватает AP и дистанция <= 2, иначе сближается. */
  function decideNpcAction(state) {
    const npc = state.npc;
    if (state.distance <= 2 && canAfford(npc, 'fire')) return 'fire';
    if (canAfford(npc, 'advance')) return 'advance';
    if (canAfford(npc, 'defend')) return 'defend';
    return null;
  }

  /** Завершает раунд: сброс AP, снятие защитной стойки, проверка победы */
  function endRound(state) {
    [state.player, state.npc].forEach(f => {
      f.ap = f.maxAp;
      f.defending = false;
      f.firedThisRound = false;
    });
    state.round += 1;

    if (state.player.hp <= 0 && state.npc.hp <= 0) {
      state.isOver = true; state.winner = 'draw';
    } else if (state.npc.hp <= 0) {
      state.isOver = true; state.winner = 'player';
    } else if (state.player.hp <= 0) {
      state.isOver = true; state.winner = 'npc';
    }
  }

  return {
    createBattleState, distanceProfileFor, canAfford, resolveFire,
    applyAction, decideNpcAction, endRound, penetrationChance
  };
})();
