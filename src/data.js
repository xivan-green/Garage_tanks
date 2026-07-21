// ============================================================
// DATA LAYER (v5)
// Чистые данные: статы, дерево талантов, конкретные танки.
//
// АРХИТЕКТУРНЫЙ СДВИГ v5: базовые статы и дерево талантов теперь
// принадлежат КЛАССУ (heavy/medium/td), а не отдельному танку.
// Все тяжёлые танки одинаковы по базовым статам и дереву — их
// единственное различие — уникальная ульта в конце каждой ветки.
// Это устраняет "борьбу характеристик" (кто прокачал больше цифр,
// тот выиграл) и переносит разницу между конкретными танками на
// осмысленные уникальные способности.
//
// СТРУКТУРА ДЕРЕВА (не изменилась с v4):
// Каждая ветка — список "рядов" (rows). Ряд бывает двух типов:
//   - type: "single" → один повторяемый узел (ranks/maxRanks)
//   - type: "choice"  → 2 взаимоисключающих узла (options)
//
// conditional: false → пассивный бонус, всегда активен, в основных статах.
// conditional: true  → срабатывает по условию боя, отдельный список эффектов.
//
// Потолок повторов (maxRanks) по цене узла:
//   cost 1 → maxRanks 5, cost 2 → maxRanks 8, cost 3 → maxRanks 10
//   ульта (cost 10) → maxRanks 1
// ============================================================

function maxRanksForCost(cost) {
  if (cost === 1) return 5;
  if (cost === 2) return 8;
  if (cost === 3) return 10;
  return 1;
}

/** Базовые статы по классу — ОДИНАКОВЫ для всех танков этого класса.
 *  Подобраны так, чтобы формула пробития (соотношение pen/armor, см.
 *  battle-engine.js) давала играбельные шансы во всех матчапах:
 *    heavy vs heavy: ~13% (было ~5% при старом pen=28 — зеркальные бои
 *      тяжёлых были нерешаемой лотереей, теперь редкие, но реальные пробития)
 *    heavy vs medium/td: ~95% (тяжёлый почти гарантированно пробивает лёгкую броню)
 *    medium vs heavy: ~6% (правильно — средний не должен легко пробивать тяжёлого в лоб)
 *    td vs heavy: ~12-22% с бонусом дистанции (ПТ — контра тяжёлых, как и задумано) */
const CLASS_BASE_STATS = {
  heavy:  { armor: 180, hp: 400, damage: 30, pen: 95, speed: 13, accuracy: 68 },
  medium: { armor: 40,  hp: 320, damage: 26, pen: 55, speed: 22, accuracy: 82 },
  td:     { armor: 55,  hp: 280, damage: 45, pen: 90, speed: 16, accuracy: 76 }
};

const CLASS_NAMES = {
  heavy: "Тяжёлый танк",
  medium: "Средний танк",
  td: "ПТ-САУ"
};

/** Дерево талантов ОБЩЕЕ для класса (см. заголовок файла) — ульта
 *  каждой ветки не входит сюда, она задаётся отдельно на уровне
 *  конкретного танка через ultOverrides (см. buildTank ниже). */
const CLASS_TALENT_TREES = {
  heavy: {
    attack: [
      { type: "single",
        node: { id: "atk1", name: "Усиленный снаряд", descPerRank: "+5 урона", cost: 1, stat: "damage", amount: 5, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(1), conditional: false }
      },
      { type: "single",
        node: { id: "atk2", name: "Заточка ствола", descPerRank: "+3 пробития", cost: 1, stat: "pen", amount: 3, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(1), conditional: false }
      },
      { type: "choice",
        options: [
          { id: "atk3a", name: "Бронебойный сердечник", descPerRank: "+6 пробития против тяжёлых танков, −1 скорость", cost: 2, stat: "pen", amount: 6, stat2: "speed", amount2: -1, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(2), tag: "vs-heavy", conditional: true, condition: "против тяжёлых танков" },
          { id: "atk3b", name: "Осколочный заряд", descPerRank: "+7 урона против средних танков и ПТ", cost: 2, stat: "damage", amount: 7, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(2), tag: "vs-light", conditional: true, condition: "против средних танков и ПТ" }
        ]
      },
      { type: "choice",
        options: [
          { id: "atk4a", name: "Прицельный расчёт", descPerRank: "+4 урона на сближении", cost: 3, stat: "damage", amount: 4, tierRequired: "blue", ranks: 0, maxRanks: maxRanksForCost(3), tag: "aggro", conditional: true, condition: "при сближении" },
          { id: "atk4b", name: "Разрывной снаряд", descPerRank: "+3 урона, шанс задеть второй ход", cost: 3, stat: "damage", amount: 3, tierRequired: "blue", ranks: 0, maxRanks: maxRanksForCost(3), tag: "sustain", conditional: true, condition: "шанс на доп. попадание" }
        ]
      },
      { type: "single", node: null } // ульта — подставляется из tank.ult при сборке (см. buildTank)
    ],
    defense: [
      { type: "single",
        node: { id: "def1", name: "Литая плита", descPerRank: "+15 брони", cost: 1, stat: "armor", amount: 15, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(1), conditional: false }
      },
      { type: "single",
        node: { id: "def2", name: "Усиленный корпус", descPerRank: "+40 HP", cost: 1, stat: "hp", amount: 40, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(1), conditional: false }
      },
      { type: "choice",
        options: [
          { id: "def3a", name: "Экранирование", descPerRank: "+20 брони, −1 скорость", cost: 2, stat: "armor", amount: 20, stat2: "speed", amount2: -1, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(2), tag: "stalwart", conditional: false },
          { id: "def3b", name: "Рикошет", descPerRank: "+4% шанс полностью избежать урона", cost: 2, stat: "dodge", amount: 4, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(2), tag: "gambler", conditional: true, condition: "шанс избежать урона" }
        ]
      },
      { type: "choice",
        options: [
          { id: "def4a", name: "Стойкость", descPerRank: "−2% получаемого урона", cost: 3, stat: "damageReduction", amount: 2, tierRequired: "blue", ranks: 0, maxRanks: maxRanksForCost(3), tag: "stalwart", conditional: false },
          { id: "def4b", name: "Контратака", descPerRank: "+3 урона ответным огнём при получении удара в защите", cost: 3, stat: "counterDamage", amount: 3, tierRequired: "blue", ranks: 0, maxRanks: maxRanksForCost(3), tag: "punish", conditional: true, condition: "в ответ на удар в защите" }
        ]
      },
      { type: "single", node: null }
    ],
    mobility: [
      { type: "single",
        node: { id: "mob1", name: "Форсаж двигателя", descPerRank: "+2 скорости", cost: 1, stat: "speed", amount: 2, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(1), conditional: false }
      },
      { type: "single",
        node: { id: "mob2", name: "Стабилизатор", descPerRank: "точность (падающая отдача)", cost: 2, stat: "accuracy", amountPerRank: [3, 2, 1, 1, 1], tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(2), conditional: false }
      },
      { type: "choice",
        options: [
          { id: "mob3a", name: "Облегчённые траки", descPerRank: "+4 скорости, −10 брони", cost: 2, stat: "speed", amount: 4, stat2: "armor", amount2: -10, tierRequired: "blue", ranks: 0, maxRanks: maxRanksForCost(2), tag: "kiter", conditional: false },
          { id: "mob3b", name: "Разведка", descPerRank: "+3 к инициативе (доп. бонус сверх скорости в бою)", cost: 2, stat: "initiative", amount: 3, tierRequired: "blue", ranks: 0, maxRanks: maxRanksForCost(2), tag: "scout", conditional: false }
        ]
      },
      { type: "choice",
        options: [
          { id: "mob4a", name: "Манёвренность", descPerRank: "+1% точности при сближении", cost: 3, stat: "accuracy", amount: 1, tierRequired: "blue", ranks: 0, maxRanks: maxRanksForCost(3), tag: "dancer", conditional: true, condition: "при сближении" },
          { id: "mob4b", name: "Форсированный отход", descPerRank: "Убирает дебаф урона при отступлении (25% за ранг)", cost: 3, stat: "retreatPenaltyReduction", amount: 25, tierRequired: "blue", ranks: 0, maxRanks: 4, tag: "kiter", conditional: true, condition: "при отступлении" }
        ]
      },
      { type: "single", node: null }
    ]
  }
};

// Средний и ПТ пока используют то же дерево, что и тяжёлый (структура
// одинаковая для всех классов по нашему решению) — в будущем можно
// дать им свои уникальные наборы промежуточных талантов, если понадобится.
CLASS_TALENT_TREES.medium = CLASS_TALENT_TREES.heavy;
CLASS_TALENT_TREES.td = CLASS_TALENT_TREES.heavy;

/** Уникальные ульты по конкретному танку (не по классу!) — это и есть
 *  единственное задуманное отличие одного тяжёлого танка от другого. */
const TANK_ULTS = {
  e100: {
    attack: { id: "e100_ult_atk", name: "Таранный удар", descPerRank: "Ульта: ×2 урон при сближении", cost: 10, stat: "damage", amount: 32, tierRequired: "purple", ranks: 0, maxRanks: 1, isUlt: true, conditional: true, condition: "×2 урон при сближении" },
    defense: { id: "e100_ult_def", name: "Несокрушимый", descPerRank: "Ульта: иммунитет к крит. урону 2 хода", cost: 10, stat: "hp", amount: 150, tierRequired: "purple", ranks: 0, maxRanks: 1, isUlt: true, conditional: true, condition: "иммунитет к криту на 2 хода" },
    mobility: { id: "e100_ult_mob", name: "Рывок", descPerRank: "Ульта: сближение без потери хода", cost: 10, stat: "speed", amount: 10, tierRequired: "purple", ranks: 0, maxRanks: 1, isUlt: true, conditional: true, condition: "сближение без потери хода" }
  }
};

/** Собирает готовый танк: класс даёт базовые статы + общую структуру
 *  дерева, а уникальные ульты конкретного танка подставляются в те
 *  места дерева, где было заглушкой node: null. Глубокая копия дерева
 *  обязательна — иначе несколько танков одного класса делили бы один
 *  и тот же объект ranks в памяти. */
function buildTank(config) {
  const classStats = CLASS_BASE_STATS[config.tankClass];
  const treeTemplate = CLASS_TALENT_TREES[config.tankClass];
  const ults = TANK_ULTS[config.id] || {};

  const talentTree = {};
  Object.keys(treeTemplate).forEach(branchKey => {
    talentTree[branchKey] = treeTemplate[branchKey].map(row => {
      if (row.type === 'single' && row.node === null) {
        // это слот ульты — подставляем уникальную ульту танка (глубокая копия)
        return { type: 'single', node: { ...ults[branchKey] } };
      }
      if (row.type === 'single') {
        return { type: 'single', node: { ...row.node } };
      }
      return { type: 'choice', options: row.options.map(o => ({ ...o })) };
    });
  });

  return {
    id: config.id,
    name: config.name,
    tankClass: config.tankClass,
    className: CLASS_NAMES[config.tankClass],
    rarity: config.rarity || "green",
    level: config.level || 1,
    xp: config.xp || 0,
    xpToNext: config.xpToNext || 1000,
    maxTalentPoints: { green: 50, blue: 100, purple: 200 },
    baseStats: { ...classStats },
    talentPointsAvailable: config.talentPointsAvailable ?? 20,
    talentTree
  };
}

const TANKS = {
  e100: buildTank({
    id: "e100",
    name: "E-100",
    tankClass: "heavy",
    rarity: "green",
    level: 6,
    xp: 620,
    xpToNext: 1000,
    talentPointsAvailable: 20
  })
};

const RARITY_META = {
  green:  { label: "Зелёный тир",  color: "#7cd342", corner: "MK1" },
  blue:   { label: "Синий тир",    color: "#4aa8f0", corner: "MK2" },
  purple: { label: "Фиолетовый тир", color: "#b56ee0", corner: "MK3" }
};

const BRANCH_META = {
  attack:   { title: "Атака",       sub: "урон · пробитие",     icon: "⚔" },
  defense:  { title: "Защита",      sub: "броня · HP",          icon: "⛨" },
  mobility: { title: "Мобильность", sub: "скорость · точность", icon: "➤" }
};

const STAT_META = {
  armor:    { label: "Броня",     icon: "⛨", unit: "" },
  hp:       { label: "HP",        icon: "✚", unit: "" },
  damage:   { label: "Урон",      icon: "⚔", unit: "" },
  pen:      { label: "Пробитие",  icon: "◎", unit: "" },
  speed:    { label: "Скорость",  icon: "➤", unit: "" },
  accuracy: { label: "Точность",  icon: "◉", unit: "%" }
};
