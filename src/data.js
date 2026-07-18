// ============================================================
// DATA LAYER
// Чистые данные: статы танков, узлы дерева талантов.
// Никакой логики подсчёта и никакого DOM здесь быть не должно.
//
// Узлы теперь ПОВТОРЯЕМЫЕ: каждый узел имеет ranks (сколько раз уже
// вложено) и maxRanks (потолок повторов). Потолок обратно
// пропорционален цене узла — так дешёвые прибавки не дают
// злоупотребить одним параметром до бесконечности:
//   cost 1 → maxRanks 5
//   cost 2 → maxRanks 8
//   cost 3 → maxRanks 10
//   ульта (cost 10) → maxRanks 1 (разовая)
// ============================================================

function maxRanksForCost(cost) {
  if (cost === 1) return 5;
  if (cost === 2) return 8;
  if (cost === 3) return 10;
  return 1; // ульты и прочие тяжёлые узлы — одноразовые
}

const TANKS = {
  "e100": {
    id: "e100",
    name: "E-100",
    tankClass: "heavy", // heavy | medium | td
    className: "Тяжёлый танк",
    rarity: "green", // green | blue | purple
    level: 6,
    xp: 620,
    xpToNext: 1000,
    maxTalentPoints: { green: 50, blue: 100, purple: 200 },

    baseStats: {
      armor: 180,
      hp: 380,
      damage: 32,
      pen: 28,
      speed: 14,
      accuracy: 95
    },

    talentPointsAvailable: 8,

    talentTree: {
      attack: [
        { id: "atk1", name: "Усиленный снаряд", descPerRank: "+5 урона", cost: 1, stat: "damage", amount: 5, tierRequired: "green", locked: false, ranks: 2, maxRanks: maxRanksForCost(1) },
        { id: "atk2", name: "Заточка ствола", descPerRank: "+3 пробития", cost: 1, stat: "pen", amount: 3, tierRequired: "green", locked: false, ranks: 1, maxRanks: maxRanksForCost(1) },
        { id: "atk3", name: "Бронебойный сердечник", descPerRank: "+8 пробития, −1 скорость", cost: 2, stat: "pen", amount: 8, stat2: "speed", amount2: -1, tierRequired: "green", locked: false, ranks: 0, maxRanks: maxRanksForCost(2) },
        { id: "atk4", name: "Прицельный расчёт", descPerRank: "+4 урона на сближении", cost: 3, stat: "damage", amount: 4, tierRequired: "blue", locked: true, ranks: 0, maxRanks: maxRanksForCost(3) },
        { id: "atk_ult", name: "Таранный удар", descPerRank: "Ульта: ×2 урон при сближении", cost: 10, stat: "damage", amount: 32, tierRequired: "purple", locked: true, ranks: 0, maxRanks: 1, isUlt: true }
      ],
      defense: [
        { id: "def1", name: "Литая плита", descPerRank: "+15 брони", cost: 1, stat: "armor", amount: 15, tierRequired: "green", locked: false, ranks: 3, maxRanks: maxRanksForCost(1) },
        { id: "def2", name: "Усиленный корпус", descPerRank: "+40 HP", cost: 1, stat: "hp", amount: 40, tierRequired: "green", locked: false, ranks: 0, maxRanks: maxRanksForCost(1) },
        { id: "def3", name: "Экранирование", descPerRank: "+20 брони, −1 скорость", cost: 2, stat: "armor", amount: 20, stat2: "speed", amount2: -1, tierRequired: "green", locked: false, ranks: 0, maxRanks: maxRanksForCost(2) },
        { id: "def4", name: "Стойкость", descPerRank: "+8 брони, −2% урона получаемого", cost: 3, stat: "armor", amount: 8, tierRequired: "blue", locked: true, ranks: 0, maxRanks: maxRanksForCost(3) },
        { id: "def_ult", name: "Несокрушимый", descPerRank: "Ульта: иммунитет к крит. урону 2 хода", cost: 10, stat: "hp", amount: 150, tierRequired: "purple", locked: true, ranks: 0, maxRanks: 1, isUlt: true }
      ],
      mobility: [
        { id: "mob1", name: "Форсаж двигателя", descPerRank: "+2 скорости", cost: 1, stat: "speed", amount: 2, tierRequired: "green", locked: false, ranks: 0, maxRanks: maxRanksForCost(1) },
        { id: "mob2", name: "Стабилизатор", descPerRank: "+1% точности", cost: 1, stat: "accuracy", amount: 1, tierRequired: "green", locked: false, ranks: 0, maxRanks: maxRanksForCost(1) },
        { id: "mob3", name: "Облегчённые траки", descPerRank: "+4 скорости, −10 брони", cost: 2, stat: "speed", amount: 4, stat2: "armor", amount2: -10, tierRequired: "blue", locked: true, ranks: 0, maxRanks: maxRanksForCost(2) },
        { id: "mob4", name: "Манёвренность", descPerRank: "+1% точности при сближении", cost: 3, stat: "accuracy", amount: 1, tierRequired: "blue", locked: true, ranks: 0, maxRanks: maxRanksForCost(3) },
        { id: "mob_ult", name: "Рывок", descPerRank: "Ульта: сближение без потери хода", cost: 10, stat: "speed", amount: 10, tierRequired: "purple", locked: true, ranks: 0, maxRanks: 1, isUlt: true }
      ]
    }
  }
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
