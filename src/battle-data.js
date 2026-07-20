// ============================================================
// BATTLE DATA LAYER
// Настройки боя: запас очков хода по классам, стоимости действий,
// NPC-противник для 1v1 прототипа, зоны дистанции.
//
// Использует те же базовые статы танка из data.js (TANKS, Engine),
// не дублирует их — бой добавляет только боевые параметры сверху.
// ============================================================

/** Запас очков хода (AP) за раунд по классам техники */
const AP_POOL_BY_CLASS = {
  heavy: 3,
  medium: 6,
  td: 4
};

/** Стоимость действий в очках хода. base — стоимость по умолчанию,
 *  можно переопределить per-class если нужно (пока не требуется). */
const ACTION_COSTS = {
  fire: 2,        // выстрел
  advance: 2,      // сблизиться на одну зону
  retreat: 2,       // отступить на одну зону
  defend: 1,        // занять защитную стойку
  skill: 3          // классовый скилл (заглушка на будущее)
};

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

/** NPC-противник для 1v1 тестового боя — заготовка среднего танка.
 *  Броня подобрана так, чтобы формула penetrationChance() (см. battle-engine.js)
 *  давала играбельный шанс пробития для E-100 (пробитие 28): ~43% на средней
 *  дистанции, растёт на близкой благодаря бонусу профиля тяжёлого класса.
 *  Средний танк по дизайну слабо бронирован (это его класс-фишка — скорость
 *  и манёвренность вместо брони), поэтому 30 — осознанный выбор, не случайный.
 *
 *  Пробитие NPC (110) подобрано так, чтобы у него был реальный, но нечастый
 *  шанс пробить тяжёлого игрока (~15-20% против брони 180) — тяжёлый должен
 *  быть трудной целью, а не абсолютно неуязвимой стеной. Это временный баланс
 *  для тестирования; полноценная балансировка всех классов ещё впереди. */
const NPC_ARCHETYPES = {
  medium: {
    id: "npc_medium_1",
    name: "Т-54",
    tankClass: "medium",
    className: "Средний танк",
    stats: { armor: 30, hp: 320, damage: 26, pen: 110, speed: 22, accuracy: 82 },
    apPool: AP_POOL_BY_CLASS.medium
  },
  heavy: {
    id: "npc_heavy_1",
    name: "ИС-7",
    tankClass: "heavy",
    className: "Тяжёлый танк",
    // Броня подобрана в том же духе: игрок (пробитие ~28-40 в зависимости от
    // прокачки) должен иметь реальный, но не гарантированный шанс пробить.
    stats: { armor: 170, hp: 420, damage: 30, pen: 45, speed: 13, accuracy: 68 },
    apPool: AP_POOL_BY_CLASS.heavy
  },
  td: {
    id: "npc_td_1",
    name: "Object 268",
    tankClass: "td",
    className: "ПТ-САУ",
    stats: { armor: 60, hp: 280, damage: 42, pen: 160, speed: 16, accuracy: 78 },
    apPool: AP_POOL_BY_CLASS.td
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

