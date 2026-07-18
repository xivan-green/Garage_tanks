// ============================================================
// DATA LAYER
// Чистые данные: статы танков, узлы дерева талантов.
// Никакой логики подсчёта и никакого DOM здесь быть не должно.
// ============================================================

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

    // Очки, уже потраченные игроком ранее (committed, не pending)
    appliedBonus: {
      armor: 45,
      hp: 0,
      damage: 8,
      pen: 3,
      speed: -2,
      accuracy: 0
    },

    talentPointsAvailable: 3,

    talentTree: {
      attack: [
        { id: "atk1", name: "Усиленный снаряд", desc: "+5 урона", cost: 1, stat: "damage", amount: 5, tierRequired: "green", locked: false, allocated: true },
        { id: "atk2", name: "Заточка ствола", desc: "+3 пробития", cost: 1, stat: "pen", amount: 3, tierRequired: "green", locked: false, allocated: true },
        { id: "atk3", name: "Бронебойный сердечник", desc: "+8 пробития, −1 скорость", cost: 2, stat: "pen", amount: 8, stat2: "speed", amount2: -1, tierRequired: "green", locked: false, allocated: false },
        { id: "atk4", name: "Прицельный расчёт", desc: "+15% урона на сближении", cost: 3, stat: "damage", amount: 12, tierRequired: "blue", locked: true, allocated: false },
        { id: "atk_ult", name: "Таранный удар", desc: "Ульта: ×2 урон при сближении", cost: 10, stat: "damage", amount: 32, tierRequired: "purple", locked: true, allocated: false, isUlt: true }
      ],
      defense: [
        { id: "def1", name: "Литая плита", desc: "+15 брони", cost: 1, stat: "armor", amount: 15, tierRequired: "green", locked: false, allocated: true },
        { id: "def2", name: "Усиленный корпус", desc: "+40 HP", cost: 1, stat: "hp", amount: 40, tierRequired: "green", locked: false, allocated: false },
        { id: "def3", name: "Экранирование", desc: "+20 брони, −1 скорость", cost: 2, stat: "armor", amount: 20, stat2: "speed", amount2: -1, tierRequired: "green", locked: false, allocated: false },
        { id: "def4", name: "Стойкость", desc: "−20% урона в защите", cost: 3, stat: "armor", amount: 25, tierRequired: "blue", locked: true, allocated: false },
        { id: "def_ult", name: "Несокрушимый", desc: "Ульта: иммунитет к крит. урону 2 хода", cost: 10, stat: "hp", amount: 150, tierRequired: "purple", locked: true, allocated: false, isUlt: true }
      ],
      mobility: [
        { id: "mob1", name: "Форсаж двигателя", desc: "+2 скорости", cost: 1, stat: "speed", amount: 2, tierRequired: "green", locked: false, allocated: false },
        { id: "mob2", name: "Стабилизатор", desc: "+2% точности", cost: 1, stat: "accuracy", amount: 2, tierRequired: "green", locked: false, allocated: false },
        { id: "mob3", name: "Облегчённые траки", desc: "+4 скорости, −10 брони", cost: 2, stat: "speed", amount: 4, stat2: "armor", amount2: -10, tierRequired: "blue", locked: true, allocated: false },
        { id: "mob4", name: "Манёвренность", desc: "+3% точности при сближении", cost: 3, stat: "accuracy", amount: 3, tierRequired: "blue", locked: true, allocated: false },
        { id: "mob_ult", name: "Рывок", desc: "Ульта: сближение без потери хода", cost: 10, stat: "speed", amount: 10, tierRequired: "purple", locked: true, allocated: false, isUlt: true }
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
