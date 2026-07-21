// ============================================================
// BATTLE DATA LAYER
// Настройки боя: запас очков хода по классам, стоимости действий,
// NPC-противник для 1v1 прототипа, зоны дистанции.
//
// Использует те же базовые статы танка из data.js (TANKS, Engine),
// не дублирует их — бой добавляет только боевые параметры сверху.
// ============================================================

/** ОБЩИЙ запас очков хода (AP) за раунд — одинаковый для всех классов.
 *  Разница между классами теперь не в количестве AP, а в ЦЕНЕ действий
 *  (см. ACTION_COSTS_BY_CLASS ниже) — так честнее сравнивать танки и
 *  проще балансировать: не два параметра сразу (пул + цены), а один. */
const SHARED_AP_POOL = 5;

/** Оставлено для обратной совместимости мест кода, ещё ссылающихся на
 *  AP_POOL_BY_CLASS — все классы указывают на общий пул. */
const AP_POOL_BY_CLASS = { heavy: SHARED_AP_POOL, medium: SHARED_AP_POOL, td: SHARED_AP_POOL };

/** Стоимость действий в очках хода — теперь по КЛАССАМ, не одна на всех.
 *  Логика цен отражает идентичность класса:
 *    heavy:  сближение дёшево (1 AP) — его стихия идти вперёд;
 *            отступление дорого (3 AP) — не должен легко кайтить/убегать
 *    medium: всё сбалансировано (универсал, ничего явно не дешевле)
 *    td:     отступление дёшево (3 AP как и цена ранее, но выстрел ТОЖЕ дорог —
 *            3+3=6 > 5 AP, значит "отход+выстрел" за раунд больше НЕ помещается,
 *            приходится выбирать одно из двух — это чинит эксплойт, на который
 *            жаловались при тестировании (ПТ отходила и стреляла бесконечно) */
const ACTION_COSTS_BY_CLASS = {
  heavy:  { fire: 2, advance: 1, retreat: 3, defend: 1, skill: 3 },
  medium: { fire: 2, advance: 2, retreat: 2, defend: 1, skill: 3 },
  td:     { fire: 3, advance: 2, retreat: 3, defend: 1, skill: 3 }
};

/** Устаревший единый ACTION_COSTS — оставлен как safe fallback для кода,
 *  который ещё мог бы на него ссылаться напрямую (не должен использоваться
 *  в новом коде, см. ACTION_COSTS_BY_CLASS + costFor() в battle-engine.js). */
const ACTION_COSTS = ACTION_COSTS_BY_CLASS.medium;

/** Дистанция боя — 5 дискретных зон: 0 (вплотную) .. 4 (максимальная дистанция) */
const DISTANCE_ZONES = { MIN: 0, MAX: 4, START: 3 };

/** Модификаторы урона/точности/пробития по зоне дистанции для тяжёлого танка.
 *  Ближе — сильнее и точнее (ближний бой — его стихия). */
const HEAVY_DISTANCE_PROFILE = {
  // zone: { damageMult, accuracyMult, penMult }
  0: { damageMult: 1.5, accuracyMult: 1.15, penMult: 1.3 },
  1: { damageMult: 1.3, accuracyMult: 1.10, penMult: 1.15 },
  2: { damageMult: 1.0, accuracyMult: 1.0,  penMult: 1.0 },
  3: { damageMult: 0.8, accuracyMult: 0.9,  penMult: 0.85 },
  4: { damageMult: 0.6, accuracyMult: 0.8,  penMult: 0.7 }
};

/** ПТ — зеркало тяжёлого: сильнее и точнее на МАКСИМАЛЬНОЙ дистанции, а не
 *  вблизи. Её тактика — отступать не из страха, а чтобы усилить свой урон;
 *  вплотную она, наоборот, ощутимо слабее (нет брони и манёвренности тяжёлого,
 *  чтобы играть в ближний бой). */
const TD_DISTANCE_PROFILE = {
  0: { damageMult: 0.6, accuracyMult: 0.8,  penMult: 0.7 },
  1: { damageMult: 0.8, accuracyMult: 0.9,  penMult: 0.85 },
  2: { damageMult: 1.0, accuracyMult: 1.0,  penMult: 1.0 },
  3: { damageMult: 1.3, accuracyMult: 1.10, penMult: 1.15 },
  4: { damageMult: 1.5, accuracyMult: 1.15, penMult: 1.3 }
};

/** Средний танк — не крайности тяжёлого/ПТ, а явный пик в средней зоне
 *  (2-3): достаточно манёвренности, чтобы держать выгодную дистанцию, но
 *  слабее и на вплотную (нет брони тяжёлого), и на максимуме (нет дальнобойности
 *  ПТ). Это и есть его класс-идентичность — "средняя дистанция боя". */
const MEDIUM_DISTANCE_PROFILE = {
  0: { damageMult: 0.85, accuracyMult: 0.9,  penMult: 0.85 },
  1: { damageMult: 0.95, accuracyMult: 0.97, penMult: 0.95 },
  2: { damageMult: 1.15, accuracyMult: 1.08, penMult: 1.1 },
  3: { damageMult: 1.15, accuracyMult: 1.08, penMult: 1.1 },
  4: { damageMult: 0.85, accuracyMult: 0.9,  penMult: 0.85 }
};

/** NPC-архетипы теперь берут статы напрямую из CLASS_BASE_STATS (data.js) —
 *  раз статы фиксированы по классу для ВСЕХ танков (включая игрока), NPC не
 *  должны иметь свои отдельные подобранные числа. Один источник правды. */
const NPC_ARCHETYPES = {
  medium: {
    id: "npc_medium_1",
    name: "Т-54",
    tankClass: "medium",
    className: "Средний танк",
    stats: { ...CLASS_BASE_STATS.medium },
    apPool: SHARED_AP_POOL
  },
  heavy: {
    id: "npc_heavy_1",
    name: "ИС-7",
    tankClass: "heavy",
    className: "Тяжёлый танк",
    stats: { ...CLASS_BASE_STATS.heavy },
    apPool: SHARED_AP_POOL
  },
  td: {
    id: "npc_td_1",
    name: "Object 268",
    tankClass: "td",
    className: "ПТ-САУ",
    stats: { ...CLASS_BASE_STATS.td },
    apPool: SHARED_AP_POOL
  }
};

/** Обратная совместимость: код, ссылающийся на одиночного NPC_OPPONENT,
 *  продолжает работать (первый противник "лесенки" — средний танк). */
const NPC_OPPONENT = NPC_ARCHETYPES.medium;

/** "Лесенка" протестового режима: после победы над очередным противником
 *  выходит следующий, случайного класса, заметно сильнее предыдущего
 *  (масштаб статов ×1.3 за каждую ступень — не косметическая прибавка,
 *  а ощутимый скачок сложности). HP игрока НЕ восстанавливается между
 *  противниками — повреждения из предыдущего боя переносятся дальше. */
const LADDER_SCALING_PER_TIER = 1.3;

function generateLadderOpponent(tierIndex) {
  const classNames = Object.keys(NPC_ARCHETYPES);
  const randomClass = classNames[Math.floor(Math.random() * classNames.length)];
  const base = NPC_ARCHETYPES[randomClass];
  const scale = Math.pow(LADDER_SCALING_PER_TIER, tierIndex);

  return {
    id: `${base.id}_tier${tierIndex}`,
    name: `${base.name} (ур. ${tierIndex + 1})`,
    tankClass: base.tankClass,
    className: base.className,
    stats: {
      armor: Math.round(base.stats.armor * scale),
      hp: Math.round(base.stats.hp * scale),
      damage: Math.round(base.stats.damage * scale),
      pen: Math.round(base.stats.pen * scale),
      speed: base.stats.speed, // скорость класса не масштабируем — иначе ломается идентичность/AP-экономика
      accuracy: Math.min(95, Math.round(base.stats.accuracy * (1 + (scale - 1) * 0.3))) // точность растёт мягче, чтобы не было гарантированных промахов игрока
    },
    apPool: base.apPool
  };
}

