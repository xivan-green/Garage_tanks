// ============================================================
// PERSISTENCE LAYER
// Сохраняет/загружает прогресс дерева талантов через localStorage,
// чтобы вложенные очки в гараже реально влияли на характеристики
// в бою (garage.html и battle.html — разные страницы, у каждой
// свой JS-контекст в памяти; без localStorage прогресс терялся бы
// при каждом переходе между ними).
//
// Сохраняем только то, что реально меняется игроком: rarity,
// talentPointsAvailable, и ranks каждого узла дерева по его id.
// Базовые статы и структура дерева остаются в data.js как есть —
// они не сериализуются, только накладываются поверх при загрузке.
// ============================================================

const Persistence = (() => {
  const STORAGE_KEY = 'tankGarageProgress_v1';

  /** Сохраняет текущий прогресс танка (по всем танкам в TANKS) */
  function saveProgress() {
    const snapshot = {};
    Object.keys(TANKS).forEach(tankId => {
      const tank = TANKS[tankId];
      const nodeRanks = {};
      Engine.allNodes(tank).forEach(node => { nodeRanks[node.id] = node.ranks; });
      snapshot[tankId] = {
        rarity: tank.rarity,
        talentPointsAvailable: tank.talentPointsAvailable,
        nodeRanks
      };
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      return true;
    } catch (e) {
      console.error('Persistence save failed:', e);
      return false;
    }
  }

  /** Загружает сохранённый прогресс и накладывает его на TANKS в памяти.
   *  Если сохранённых данных нет — ничего не делает, остаются дефолты из data.js. */
  function loadProgress() {
    let raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      console.error('Persistence load failed:', e);
      return false;
    }
    if (!raw) return false;

    let snapshot;
    try {
      snapshot = JSON.parse(raw);
    } catch (e) {
      console.error('Persistence parse failed:', e);
      return false;
    }

    Object.keys(snapshot).forEach(tankId => {
      const tank = TANKS[tankId];
      if (!tank) return;
      const saved = snapshot[tankId];
      tank.rarity = saved.rarity;
      tank.talentPointsAvailable = saved.talentPointsAvailable;
      Engine.allNodes(tank).forEach(node => {
        if (saved.nodeRanks && saved.nodeRanks[node.id] !== undefined) {
          node.ranks = saved.nodeRanks[node.id];
        }
      });
    });
    return true;
  }

  function clearProgress() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  return { saveProgress, loadProgress, clearProgress };
})();
