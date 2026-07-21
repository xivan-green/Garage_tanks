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

    // Снимок условных талантов игрока — считаем один раз при входе в бой,
    // чтобы не пересчитывать дерево каждый выстрел. dodge% — единственный
    // из уже реализованных условных эффектов, который действует всегда
    // (не требует триггера), поэтому суммируем его сразу здесь.
    const conditionalEffects = Engine.activeConditionalEffects(playerTank);
    const dodgeChance = conditionalEffects
      .filter(e => e.node.stat === 'dodge')
      .reduce((sum, e) => sum + e.node.amount * e.totalRanks, 0);
    const vsHeavyPenBonus = sumConditionalStat(conditionalEffects, 'pen', 'vs-heavy');
    const vsLightDamageBonus = sumConditionalStat(conditionalEffects, 'damage', 'vs-light');
    const closeDamageBonus = sumConditionalStat(conditionalEffects, 'damage', 'aggro');
    const closeAccuracyBonus = sumConditionalStat(conditionalEffects, 'accuracy', 'dancer');
    const hasRammingUlt = conditionalEffects.some(e => e.node.id === 'atk_ult');
    const counterDamage = sumConditionalStat(conditionalEffects, 'counterDamage', 'punish');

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
        firedThisRound: false,
        // условные таланты — считаны один раз при старте боя
        dodgeChance, vsHeavyPenBonus, vsLightDamageBonus, closeDamageBonus, closeAccuracyBonus, hasRammingUlt, counterDamage,
        // отслеживание "недавнего сближения" для условных бонусов на сближение:
        // distanceAtLastAdvance хранит дистанцию сразу ПОСЛЕ последнего своего
        // сближения; бонус жив, пока текущая дистанция не стала БОЛЬШЕ этого значения
        distanceAtLastAdvance: null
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
        firedThisRound: false,
        dodgeChance: 0, vsHeavyPenBonus: 0, vsLightDamageBonus: 0, closeDamageBonus: 0, closeAccuracyBonus: 0, hasRammingUlt: false, counterDamage: 0,
        distanceAtLastAdvance: null
      },
      isOver: false,
      winner: null
    };
  }

  /** Суммирует бонус условных эффектов с данным stat и tag (используется
   *  для сборки "против класса" и "при сближении" бонусов при старте боя) */
  function sumConditionalStat(effects, statName, tag) {
    return effects
      .filter(e => e.node.stat === statName && e.node.tag === tag)
      .reduce((sum, e) => sum + e.node.amount * e.totalRanks, 0);
  }

  /** Профиль дистанции по классу: тяжёлый силён вблизи, ПТ силён на
   *  максимальной дистанции (зеркально), средний — нейтрален (гибкий,
   *  одинаково эффективен на любой дистанции — в этом его идентичность). */
  function distanceProfileFor(tankClass) {
    if (tankClass === 'heavy') return HEAVY_DISTANCE_PROFILE;
    if (tankClass === 'td') return TD_DISTANCE_PROFILE;
    if (tankClass === 'medium') return MEDIUM_DISTANCE_PROFILE;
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

  /** Возвращает цену действия для конкретного класса техники — разные
   *  классы платят по-разному за одно и то же действие (см. ACTION_COSTS_BY_CLASS
   *  в battle-data.js). Fallback на medium, если класс не найден. */
  function costFor(tankClass, actionKey) {
    const table = ACTION_COSTS_BY_CLASS[tankClass] || ACTION_COSTS_BY_CLASS.medium;
    return table[actionKey];
  }

  function canAfford(fighter, actionKey) {
    return fighter.ap >= costFor(fighter.tankClass, actionKey);
  }

  /** Активен ли у бойца бонус "при сближении" прямо сейчас: помним дистанцию
   *  сразу после его последнего сближения, бонус жив пока текущая дистанция
   *  не стала больше (см. правило сохранения бонуса при обсуждении). */
  function hasCloseRangeBonus(fighter, currentDistance) {
    return fighter.distanceAtLastAdvance !== null && currentDistance <= fighter.distanceAtLastAdvance;
  }

  /** Резолвит выстрел атакующего по цели. Возвращает {hit, damage, log} */
  function resolveFire(attacker, target, distance) {
    const profile = distanceProfileFor(attacker.tankClass)[distance];
    const closeBonusActive = hasCloseRangeBonus(attacker, distance);

    let effectiveAccuracy = attacker.stats.accuracy * profile.accuracyMult;
    if (closeBonusActive) effectiveAccuracy += (attacker.closeAccuracyBonus || 0);
    effectiveAccuracy = Math.min(100, effectiveAccuracy);

    const roll = Math.random() * 100;
    const hit = roll <= effectiveAccuracy;

    if (!hit) {
      return { hit: false, damage: 0, text: `${attacker.name} промахивается!` };
    }

    // Уклонение (dodge) цели — шанс полностью избежать урона даже при
    // подтверждённом попадании (проверяется до пробития, это отдельный
    // защитный механизм, не связанный с бронёй).
    if (target.dodgeChance > 0 && Math.random() * 100 < target.dodgeChance) {
      return { hit: true, damage: 0, text: `${target.name} уклоняется от удара!` };
    }

    let effectivePen = attacker.stats.pen * profile.penMult;
    if (target.tankClass === 'heavy') effectivePen += (attacker.vsHeavyPenBonus || 0);

    const penChance = penetrationChance(effectivePen, target.stats.armor);
    const penRoll = Math.random();
    const penetrates = penRoll <= penChance;
    if (!penetrates) {
      return { hit: true, damage: 0, text: `${attacker.name} попадает, но не пробивает броню!` };
    }

    let damage = attacker.stats.damage * profile.damageMult;
    if (target.tankClass === 'medium' || target.tankClass === 'td') {
      damage += (attacker.vsLightDamageBonus || 0);
    }
    if (closeBonusActive) damage += (attacker.closeDamageBonus || 0);
    if (attacker.hasRammingUlt && closeBonusActive) damage *= 2; // ×2 урон при сближении (ульта)
    if (target.defending) damage *= 0.5; // защита снижает получаемый урон вдвое (прототип)
    damage = Math.round(damage);

    let counterText = '';
    // Контратака: если цель была в защитной стойке И реально пробита этим
    // выстрелом (не просто попадание), она отвечает фиксированным уроном.
    // Логично только для пробитых попаданий — иначе "ответ" на промах или
    // отскок не имел бы смысла (отвечать нечем, удар не прошёл).
    if (target.defending && target.counterDamage > 0) {
      attacker.hp = Math.max(0, attacker.hp - target.counterDamage);
      counterText = ` ${target.name} отвечает контратакой на ${target.counterDamage} урона!`;
    }

    return { hit: true, damage, text: `${attacker.name} пробивает и наносит ${damage} урона!${counterText}`, counterDamage: target.defending && target.counterDamage > 0 ? target.counterDamage : 0 };
  }

  /** Применяет действие одной стороны. action: 'fire' | 'advance' | 'retreat' | 'defend' */
  function applyAction(state, side, action) {
    const fighter = state[side];
    const opponent = side === 'player' ? state.npc : state.player;
    if (!canAfford(fighter, action)) return { ok: false, reason: 'Недостаточно очков хода' };
    if (action === 'retreat' && fighter.firedThisRound) {
      return { ok: false, reason: 'Нельзя отступить в том же раунде, где уже стрелял' };
    }

    fighter.ap -= costFor(fighter.tankClass, action);

    if (action === 'defend') {
      fighter.defending = true;
      state.log.push(`${fighter.name} занимает защитную стойку.`);
      return { ok: true };
    }

    if (action === 'advance') {
      state.distance = Math.max(DISTANCE_ZONES.MIN, state.distance - 1);
      fighter.distanceAtLastAdvance = state.distance;
      state.log.push(`${fighter.name} сближается. Дистанция: ${state.distance}.`);
      return { ok: true };
    }

    if (action === 'retreat') {
      state.distance = Math.min(DISTANCE_ZONES.MAX, state.distance + 1);
      state.log.push(`${fighter.name} отступает. Дистанция: ${state.distance}.`);
      // если дистанция выросла больше той, что была сразу после сближения
      // (противник успел отойти дальше) — бонус за сближение сгорает у ОБОИХ,
      // потому что дистанция больше не "близкая" ни для кого из них
      [state.player, state.npc].forEach(f => {
        if (f.distanceAtLastAdvance !== null && state.distance > f.distanceAtLastAdvance) {
          f.distanceAtLastAdvance = null;
        }
      });
      return { ok: true };
    }

    if (action === 'fire') {
      fighter.firedThisRound = true;
      const result = resolveFire(fighter, opponent, state.distance);
      state.log.push(result.text);
      if (result.hit && result.damage > 0) {
        opponent.hp = Math.max(0, opponent.hp - result.damage);
      }
      if (result.counterDamage > 0 || (result.hit && result.damage > 0)) {
        checkImmediateDefeat(state);
      }
      return { ok: true, result };
    }

    return { ok: false, reason: 'Неизвестное действие' };
  }

  /** Проверяет поражение сразу после урона — бой не должен ждать конца
   *  раунда, если противник уже уничтожен этим же выстрелом. */
  function checkImmediateDefeat(state) {
    if (state.isOver) return;
    if (state.player.hp <= 0 && state.npc.hp <= 0) {
      state.isOver = true; state.winner = 'draw';
    } else if (state.npc.hp <= 0) {
      state.isOver = true; state.winner = 'player';
    } else if (state.player.hp <= 0) {
      state.isOver = true; state.winner = 'npc';
    }
  }

  /** Шанс на дополнительное действие вне очереди от превосходства в
   *  скорости — та же идея, что и в penetrationChance (соотношение, а не
   *  жёсткие числа конкретных танков), но здесь бонус получает ТОЛЬКО
   *  более быстрая сторона, а при равной скорости шанса нет вообще
   *  (в отличие от пробития, где всегда есть минимум 5%). */
  function extraTurnChance(mySpeed, oppSpeed) {
    if (mySpeed <= oppSpeed) return 0;
    const advantage = (mySpeed - oppSpeed) / oppSpeed;
    return Math.min(0.35, advantage * 0.5);
  }

  /** "Идеальная" зона дистанции по классу — куда ИИ будет стремиться,
   *  если сейчас не в ней. Для heavy/td совпадает с их профилем силы,
   *  для medium — центр его свит-спота (между зонами 2 и 3). */
  const IDEAL_ZONE_BY_CLASS = { heavy: 0, td: 4, medium: 2.5 };

  /** ИИ для NPC: держит выгодную для своего класса дистанцию, а не только
   *  сближается — если уже в идеальной зоне (или близко), предпочитает
   *  стрелять; если далеко от неё, двигается в нужную сторону. */
  function decideNpcAction(state) {
    const npc = state.npc;
    const idealZone = IDEAL_ZONE_BY_CLASS[npc.tankClass] ?? 2;
    const distFromIdeal = state.distance - idealZone;

    // уже в приемлемой близости от своей зоны (в пределах 0.5) — стреляем,
    // если можем; на самом идеальном месте это и есть основное поведение
    if (Math.abs(distFromIdeal) <= 0.5 && canAfford(npc, 'fire')) return 'fire';

    // не в своей зоне — двигаемся в нужную сторону, если это не запрещено
    // (после выстрела в этом раунде отступать нельзя — общее правило для всех)
    if (distFromIdeal > 0.5 && canAfford(npc, 'advance')) return 'advance';
    if (distFromIdeal < -0.5 && canAfford(npc, 'retreat') && !npc.firedThisRound) return 'retreat';

    // не можем сдвинуться туда, куда хотели (либо упёрлись в правило, либо не
    // хватает AP) — стреляем с текущей позиции, если можем, иначе защищаемся
    if (canAfford(npc, 'fire')) return 'fire';
    if (canAfford(npc, 'defend')) return 'defend';
    return null;
  }

  /** Проверяет для одной стороны, срабатывает ли экстра-ход от скорости.
   *  Если да — начисляет 2 AP (хватает на одно действие) сверх обычного
   *  запаса, не дожидаясь начала следующего раунда. Вызывается один раз
   *  за раунд для каждой стороны (UI решает порядок вызова). */
  function rollExtraTurn(state, side) {
    const fighter = state[side];
    const opponent = side === 'player' ? state.npc : state.player;
    const chance = extraTurnChance(fighter.stats.speed, opponent.stats.speed);
    if (chance <= 0) return { granted: false, chance };
    const roll = Math.random();
    const granted = roll < chance;
    if (granted) {
      fighter.ap += 2;
      state.log.push(`${fighter.name} получает внеочередное действие благодаря скорости!`);
    }
    return { granted, chance };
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
    applyAction, decideNpcAction, endRound, penetrationChance,
    extraTurnChance, rollExtraTurn, costFor
  };
})();
