// ============================================================
// LOGIC LAYER (engine)
// Чистые функции: считают статы, применяют таланты.
// Не трогает DOM, не знает про HTML — можно переиспользовать
// и в гараже, и в бою.
//
// Поддерживает два типа рядов дерева:
//   single: один узел, обычные ranks/maxRanks
//   choice: 2 взаимоисключающих узла — если один имеет ranks > 0,
//           второй не может получать новые ranks, пока первый не
//           сброшен до 0.
// ============================================================

const Engine = (() => {

  /** Все узлы дерева одним плоским списком (разворачивает choice-ряды) */
  function allNodes(tank) {
    const result = [];
    Object.values(tank.talentTree).forEach(rows => {
      rows.forEach(row => {
        if (row.type === 'single') result.push(row.node);
        else if (row.type === 'choice') row.options.forEach(o => result.push(o));
      });
    });
    return result;
  }

  /** Найти ряд (row), которому принадлежит узел с данным id */
  function findRow(tank, nodeId) {
    for (const rows of Object.values(tank.talentTree)) {
      for (const row of rows) {
        if (row.type === 'single' && row.node.id === nodeId) return row;
        if (row.type === 'choice' && row.options.some(o => o.id === nodeId)) return row;
      }
    }
    return null;
  }

  function spentPoints(tank) {
    return allNodes(tank).reduce((sum, n) => sum + n.cost * n.ranks, 0);
  }

  /** Бонус одного узла при заданном кол-ве committed ranks + pending extra */
  function nodeBonusAtRanks(node, totalRanks) {
    const bonus = {};
    if (node.amountPerRank) {
      // падающая отдача: суммируем по таблице, сверх длины таблицы — последнее значение
      let sum = 0;
      for (let i = 0; i < totalRanks; i++) {
        sum += node.amountPerRank[Math.min(i, node.amountPerRank.length - 1)];
      }
      if (node.stat) bonus[node.stat] = sum;
    } else {
      if (node.stat) bonus[node.stat] = node.amount * totalRanks;
      if (node.stat2) bonus[node.stat2] = node.amount2 * totalRanks;
    }
    return bonus;
  }

  /** Бонус к ОСНОВНЫМ статам — только пассивные узлы (conditional: false).
   *  Условные узлы (сближение, против класса и т.д.) сюда не попадают. */
  function sumBonus(tank, pendingDeltas = {}) {
    const bonus = { armor: 0, hp: 0, damage: 0, pen: 0, speed: 0, accuracy: 0,
                     dodge: 0, damageReduction: 0, counterDamage: 0, initiative: 0,
                     retreatPenaltyReduction: 0 };
    allNodes(tank).forEach(node => {
      if (node.conditional) return; // условные бонусы не входят в основные статы
      const extra = pendingDeltas[node.id] || 0;
      const totalRanks = node.ranks + extra;
      const nb = nodeBonusAtRanks(node, totalRanks);
      Object.keys(nb).forEach(k => { bonus[k] = (bonus[k] || 0) + nb[k]; });
    });
    return bonus;
  }

  /** Список условных эффектов, в которые уже вложены очки — для отдельного блока в UI */
  function activeConditionalEffects(tank, pendingDeltas = {}) {
    return allNodes(tank)
      .filter(n => n.conditional)
      .map(node => {
        const extra = pendingDeltas[node.id] || 0;
        const totalRanks = node.ranks + extra;
        return { node, totalRanks, hasPending: extra !== 0 };
      })
      .filter(entry => entry.totalRanks > 0);
  }

  function committedBonus(tank) {
    return sumBonus(tank, {});
  }

  const STAT_CLAMPS = {
    accuracy: { min: 0, max: 100 }
  };

  function clampStat(key, value) {
    const clamp = STAT_CLAMPS[key];
    if (clamp) return Math.max(clamp.min, Math.min(clamp.max, value));
    return Math.max(0, value);
  }

  /** Проверяет, даст ли следующий ранг узла реальный эффект (не упрётся в клампу).
   *  Только для непассивных статов с ограничением сверху (пока — accuracy). */
  function wouldHaveEffect(tank, node, pendingDeltas) {
    if (node.conditional) return true; // условные не клампятся здесь
    const clamp = STAT_CLAMPS[node.stat];
    if (!clamp) return true; // нет ограничения — всегда есть эффект
    const committed = committedBonus(tank);
    const withPending = sumBonus(tank, pendingDeltas);
    const currentVal = clampStat(node.stat, tank.baseStats[node.stat] + (withPending[node.stat] || 0));
    return currentVal < clamp.max;
  }

  function computeStats(tank, pendingDeltas = {}) {
    const committed = committedBonus(tank);
    const withPending = sumBonus(tank, pendingDeltas);
    const result = {};
    Object.keys(tank.baseStats).forEach(key => {
      const committedVal = clampStat(key, tank.baseStats[key] + (committed[key] || 0));
      const previewVal = clampStat(key, tank.baseStats[key] + (withPending[key] || 0));
      result[key] = {
        committed: committedVal,
        preview: previewVal,
        hasPending: previewVal !== committedVal
      };
    });
    return result;
  }

  /** Есть ли у выбора-ряда уже "запертый" вариант (committed ranks > 0 у другого option) */
  function choiceLockedOption(row, node, pendingDeltas) {
    if (row.type !== 'choice') return null;
    const other = row.options.find(o => o.id !== node.id);
    if (!other) return null;
    const otherExtra = pendingDeltas[other.id] || 0;
    if (other.ranks + otherExtra > 0) return other;
    return null;
  }

  function canIncrement(tank, node, pendingDeltas, pendingCostSoFar) {
    if (!isUnlockedForTier(node, tank.rarity)) return false;
    const row = findRow(tank, node.id);
    if (row && choiceLockedOption(row, node, pendingDeltas)) return false;
    const currentExtra = pendingDeltas[node.id] || 0;
    if (node.ranks + currentExtra >= node.maxRanks) return false;
    if (!wouldHaveEffect(tank, node, pendingDeltas)) return false;
    return (tank.talentPointsAvailable - pendingCostSoFar) >= node.cost;
  }

  function canDecrement(node, pendingDeltas) {
    const currentExtra = pendingDeltas[node.id] || 0;
    return currentExtra > 0;
  }

  function commitPending(tank, pendingDeltas) {
    let totalCost = 0;
    allNodes(tank).forEach(node => {
      const extra = pendingDeltas[node.id] || 0;
      if (extra > 0) {
        node.ranks += extra;
        totalCost += extra * node.cost;
      }
    });
    tank.talentPointsAvailable -= totalCost;
    return tank;
  }

  function isUnlockedForTier(node, tankRarity) {
    const order = ["green", "blue", "purple"];
    return order.indexOf(tankRarity) >= order.indexOf(node.tierRequired);
  }

  /** Полный сброс дерева — все ranks в 0, очки возвращаются */
  function resetAllTalents(tank) {
    let refunded = 0;
    allNodes(tank).forEach(node => {
      refunded += node.ranks * node.cost;
      node.ranks = 0;
    });
    tank.talentPointsAvailable += refunded;
    return tank;
  }

  /** DEV-режим: максимальный тир + куча очков, для тестирования на прототипе */
  function enableDevMode(tank) {
    tank.rarity = 'purple';
    tank.talentPointsAvailable = 999;
  }

  return {
    allNodes, findRow, spentPoints, sumBonus, committedBonus, computeStats,
    activeConditionalEffects, choiceLockedOption, canIncrement, canDecrement,
    commitPending, isUnlockedForTier, resetAllTalents, enableDevMode, wouldHaveEffect
  };
})();
