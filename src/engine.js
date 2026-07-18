// ============================================================
// LOGIC LAYER (engine)
// Чистые функции: считают статы, применяют таланты.
// Не трогает DOM, не знает про HTML — можно переиспользовать
// и в гараже, и в бою.
// ============================================================

const Engine = (() => {

  /** Все узлы дерева танка одним плоским списком */
  function allNodes(tank) {
    return Object.values(tank.talentTree).flat();
  }

  /** Сколько очков уже потрачено на allocated-узлы */
  function spentPoints(tank) {
    return allNodes(tank)
      .filter(n => n.allocated)
      .reduce((sum, n) => sum + n.cost, 0);
  }

  /** Суммарный бонус от списка узлов (pending или allocated) */
  function sumBonus(nodes) {
    const bonus = { armor: 0, hp: 0, damage: 0, pen: 0, speed: 0, accuracy: 0 };
    nodes.forEach(node => {
      if (node.stat) bonus[node.stat] += node.amount;
      if (node.stat2) bonus[node.stat2] += node.amount2;
    });
    return bonus;
  }

  /** Итоговое значение статов = база + committed bonus (+ опционально pending) */
  function computeStats(tank, pendingNodes = []) {
    const committed = sumBonus(allNodes(tank).filter(n => n.allocated));
    const pending = sumBonus(pendingNodes);
    const result = {};
    Object.keys(tank.baseStats).forEach(key => {
      result[key] = {
        committed: tank.baseStats[key] + committed[key],
        preview: tank.baseStats[key] + committed[key] + pending[key],
        hasPending: pending[key] !== 0
      };
    });
    return result;
  }

  /** Можно ли позволить себе узел (хватает очков и не заблокирован) */
  function canAllocate(tank, node, pendingCostSoFar) {
    if (node.locked || node.allocated) return false;
    return (tank.talentPointsAvailable - pendingCostSoFar) >= node.cost;
  }

  /** Фиксирует pending-узлы как allocated и списывает очки насовсем */
  function commitPending(tank, pendingNodes) {
    const totalCost = pendingNodes.reduce((s, n) => s + n.cost, 0);
    pendingNodes.forEach(n => { n.allocated = true; });
    tank.talentPointsAvailable -= totalCost;
    return tank;
  }

  /** Тир, требуемый узлом, разблокирован ли он на данном тире танка */
  function isUnlockedForTier(node, tankRarity) {
    const order = ["green", "blue", "purple"];
    return order.indexOf(tankRarity) >= order.indexOf(node.tierRequired);
  }

  return { allNodes, spentPoints, sumBonus, computeStats, canAllocate, commitPending, isUnlockedForTier };
})();
