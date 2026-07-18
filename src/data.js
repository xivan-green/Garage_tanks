// ============================================================
// DATA LAYER
// Чистые данные: статы танков, узлы дерева талантов.
// Никакой логики подсчёта и никакого DOM здесь быть не должно.
//
// СТРУКТУРА ДЕРЕВА (v4):
// Каждая ветка — список "рядов" (rows). Ряд бывает двух типов:
//   - type: "single" → один повторяемый узел (ranks/maxRanks)
//   - type: "choice"  → 2 взаимоисключающих узла (options)
//
// КЛЮЧЕВОЕ ПОЛЕ v4: conditional
//   conditional: false (или отсутствует) → пассивный бонус, ВСЕГДА
//     активен, попадает в основные статы наверху карточки.
//   conditional: true → бонус срабатывает только при определённом
//     условии боя (сближение, против конкретного класса цели,
//     при отступлении и т.д.). НЕ попадает в основные статы —
//     показывается отдельным списком "условных эффектов" под
//     карточкой, чтобы игрок не путал потенциальный бонус с
//     гарантированным.
//   condition: текстовое описание условия (для отображения в UI)
//
// Узлы с amountPerRank (массив) вместо amount — падающая отдача:
// 1-й ранг даёт amountPerRank[0], 2-й — amountPerRank[1] и т.д.
//
// Потолок повторов (maxRanks) по цене узла:
//   cost 1 → maxRanks 5, cost 2 → maxRanks 8, cost 3 → maxRanks 10
//   ульта (cost 10) → maxRanks 1 (разовая, всегда conditional)
// ============================================================

function maxRanksForCost(cost) {
  if (cost === 1) return 5;
  if (cost === 2) return 8;
  if (cost === 3) return 10;
  return 1;
}

const TANKS = {
  "e100": {
    id: "e100",
    name: "E-100",
    tankClass: "heavy",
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

    talentPointsAvailable: 20,

    talentTree: {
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
        { type: "single",
          node: { id: "atk_ult", name: "Таранный удар", descPerRank: "Ульта: ×2 урон при сближении", cost: 10, stat: "damage", amount: 32, tierRequired: "purple", ranks: 0, maxRanks: 1, isUlt: true, conditional: true, condition: "×2 урон при сближении" }
        }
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
        { type: "single",
          node: { id: "def_ult", name: "Несокрушимый", descPerRank: "Ульта: иммунитет к крит. урону 2 хода", cost: 10, stat: "hp", amount: 150, tierRequired: "purple", ranks: 0, maxRanks: 1, isUlt: true, conditional: true, condition: "иммунитет к криту на 2 хода" }
        }
      ],
      mobility: [
        { type: "single",
          node: { id: "mob1", name: "Форсаж двигателя", descPerRank: "+2 скорости", cost: 1, stat: "speed", amount: 2, tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(1), conditional: false }
        },
        { type: "single",
          node: { id: "mob2", name: "Стабилизатор", descPerRank: "точность (падающая отдача)", cost: 1, stat: "accuracy", amountPerRank: [3, 2, 1, 1, 1], tierRequired: "green", ranks: 0, maxRanks: maxRanksForCost(1), conditional: false }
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
        { type: "single",
          node: { id: "mob_ult", name: "Рывок", descPerRank: "Ульта: сближение без потери хода", cost: 10, stat: "speed", amount: 10, tierRequired: "purple", ranks: 0, maxRanks: 1, isUlt: true, conditional: true, condition: "сближение без потери хода" }
        }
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
