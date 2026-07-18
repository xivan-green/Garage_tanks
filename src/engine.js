// ============================================================
// LOGIC LAYER (engine)
// Чистые функции: считают статы, применяют таланты.
// Не трогает DOM, не знает про HTML — можно переиспользовать
// и в гараже, и в бою.
//
// Узлы теперь повторяемые: node.ranks = сколько раз уже вложено
// (committed), node.maxRanks = потолок. Бонус узла = amount * ranks.
// ============================================================

const Engine = (() => {

  /** Все узлы дерева танка одним плоским списком */
  function allNodes(tank) {
    return Object.values(tank.talentTree).flat();
  }

  /** Сколько очков уже потрачено на committed ranks */
  function spentPoints(tank) {
    return allNodes(tank).reduce((sum, n) => sum + n.cost * n.ranks, 0);
  }

  /**
   * Суммарный бонус от committed ranks + опциональных pending-дельт.
   * pendingDeltas: Map(nodeId -> дополнительное кол-во рангов, ещё не committed)
   */
  function sumBonus(tank, pendingDeltas = {}) {
    const bonus = { armor: 0, hp: 0, damage: 0, pen: 0, speed: 0, accuracy: 0 };
    allNodes(tank).forEach(node => {
      const extra = pendingDeltas[node.id] || 0;
      const totalRanks = node.ranks + extra;
      if (node.stat) bonus[node.stat] += node.amount * totalRanks;
      if (node.stat2) bonus[node.stat2] += node.amount2 * totalRanks;
    });
    return bonus;
  }

  /** Committed-only бонус (без pending) — используется как база для preview */
  function committedBonus(tank) {
    return sumBonus(tank, {});
  }

  /** Итоговые статы: committed и preview (committed + pending) */
  function computeStats(tank, pendingDeltas = {}) {
    const committed = committedBonus(tank);
    const withPending = sumBonus(tank, pendingDeltas);
    const result = {};
    Object.keys(tank.baseStats).forEach(key => {
      const committedVal = tank.baseStats[key] + committed[key];
      const previewVal = tank.baseStats[key] + withPending[key];
      result[key] = {
        committed: committedVal,
        preview: previewVal,
        hasPending: previewVal !== committedVal
      };
    });
    return result;
  }

  /** Можно ли добавить ещё один ранг узлу с учётом уже отложенных (pending) очков */
  function canIncrement(tank, node, pendingDeltas, pendingCostSoFar) {
    if (!isUnlockedForTier(node, tank.rarity)) return false;
    const currentExtra = pendingDeltas[node.id] || 0;
    if (node.ranks + currentExtra >= node.maxRanks) return false;
    return (tank.talentPointsAvailable - pendingCostSoFar) >= node.cost;
  }

  /** Можно ли снять ранг (либо из pending, либо это просто отменяет pending-клик) */
  function canDecrement(node, pendingDeltas) {
    const currentExtra = pendingDeltas[node.id] || 0;
    return currentExtra > 0;
  }

  /** Фиксирует pending-дельты как committed ranks и списывает очки насовсем */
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

  /** Тир, требуемый узлом, разблокирован ли он на данном тире танка */
  function isUnlockedForTier(node, tankRarity) {
    const order = ["green", "blue", "purple"];
    return order.indexOf(tankRarity) >= order.indexOf(node.tierRequired);
  }

  return {
    allNodes, spentPoints, sumBonus, committedBonus, computeStats,
    canIncrement, canDecrement, commitPending, isUnlockedForTier
  };
})();
