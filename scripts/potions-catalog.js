/**
 * Catálogo de pociones elaborables.
 *
 * El módulo NO redistribuye las pociones: cada entrada de aquí se busca en el
 * compendio de objetos del sistema dnd5e (SRD) y se clona desde allí a la
 * ficha del jugador. Para encontrarla, cada entrada lleva tres pistas, que se
 * prueban en este orden dentro de cada compendio (ver findSourceInPacks en
 * potion-item.js):
 *
 * 1. `sourceIds`: el `_id` del objeto en cada compendio de dnd5e 6.1.2. Es lo
 *    más fiable: no cambia con las traducciones (Babele y compañía traducen el
 *    NOMBRE del índice, nunca el `_id`) y distingue homónimos, como las dos
 *    "Potion of Healing" de `equipment24`.
 * 2. `identifiers`: el `system.identifier` de dnd5e, que tampoco se traduce y
 *    sirve también para compendios de terceros que lo rellenen igual.
 * 3. `srdNames`: los nombres, en inglés y en las traducciones vistas en mesa.
 *    Es el último recurso. Hasta la 1.0.1 era el único, y con los compendios
 *    traducidos la Poción de leer la mente no se encontraba ("Poción de
 *    lectura de mentes" en una mesa real, no "Poción de lectura mental").
 *
 * `category` decide qué tablas de Efectos Adicionales e Inconvenientes se
 * usan al terminar la elaboración (ver potion-tables.js).
 * `hasDice: false` marca las pociones cuyo efecto no se tira con dados (el
 * Elixir de salud y la Poción de vitalidad): en ellas, los resultados de tabla
 * del tipo "un dado más de curación" no significan nada y se sustituyen por su
 * variante alternativa (ver resolveEntry en potion-tables.js).
 *
 * `noDrink: true` marca lo que no se bebe: el Aceite de resbalar se aplica
 * durante 10 minutos o se vierte en el suelo. En él, los resultados de tabla
 * que hablan de "beberla" no tienen sentido y se sustituyen por su variante
 * (ver resolveEntry en potion-tables.js).
 *
 * `damageType` solo lo usan las pociones que tienen un tipo de daño asociado:
 * es el tipo que usa el percance "Explosión". Si es null, el percance hace
 * daño contundente.
 */

import { getSetting } from "./settings.js";

export const CATEGORIES = {
  CUR: "Curación",
  MEJ: "Mejora",
  RES: "Resistencia",
  UTL: "Utilidad",
  OFE: "Ofensiva",
};

/**
 * Rarezas, con su CD de elaboración y el ajuste del mundo que guarda su
 * coste. La CD es fija (es la dificultad intrínseca de la receta); el coste
 * lo puede cambiar el GM en los ajustes del módulo.
 */
export const RARITIES = {
  common: { label: "Común", dc: 10, costSetting: "potionCostCommon" },
  uncommon: { label: "Poco común", dc: 12, costSetting: "potionCostUncommon" },
  rare: { label: "Rara", dc: 14, costSetting: "potionCostRare" },
  veryRare: { label: "Muy rara", dc: 16, costSetting: "potionCostVeryRare" },
};

export const POTIONS = [
  /* ---------------- Curación ---------------- */
  {
    id: "healing", name: "Poción de curación", rarity: "common", category: "CUR",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfHeali", "dnd5e.items": "ytlsBjYsZ7OBSEBs" },
    identifiers: ["potion-of-healing"],
    srdNames: ["Potion of Healing", "Poción de curación"],
    blurb: "Recupera 2d4+2 puntos de golpe.",
  },
  {
    id: "greater-healing", name: "Poción de curación mayor", rarity: "uncommon", category: "CUR",
    sourceIds: { "dnd5e.equipment24": "dmgGreaterPotion", "dnd5e.items": "L887NdWEP5NqHCrQ" },
    identifiers: ["greater-potion-of-healing", "potion-of-greater-healing"],
    srdNames: ["Potion of Healing (Greater)", "Potion of Greater Healing", "Poción de curación mayor"],
    blurb: "Recupera 4d4+4 puntos de golpe.",
  },
  {
    id: "superior-healing", name: "Poción de curación superior", rarity: "rare", category: "CUR",
    sourceIds: { "dnd5e.equipment24": "dmgSuperiorPotio", "dnd5e.items": "5m9ErO9In8Uc5yyf" },
    identifiers: ["superior-potion-of-healing", "potion-of-superior-healing"],
    srdNames: ["Potion of Healing (Superior)", "Potion of Superior Healing", "Poción de curación superior"],
    blurb: "Recupera 8d4+8 puntos de golpe.",
  },
  {
    id: "elixir-health", name: "Elixir de salud", rarity: "rare", category: "CUR",
    sourceIds: { "dnd5e.equipment24": "dmgElixirOfHealt" },
    identifiers: ["elixir-of-health"],
    srdNames: ["Elixir of Health", "Elixir de salud"],
    blurb: "Cura todas las enfermedades mágicas y termina las condiciones Cegado, Ensordecido, Paralizado y Envenenado.",
    hasDice: false,
  },
  {
    id: "supreme-healing", name: "Poción de curación suprema", rarity: "veryRare", category: "CUR",
    sourceIds: { "dnd5e.equipment24": "dmgSupremePotion", "dnd5e.items": "JFiSlgcm3uSSBM5t" },
    identifiers: ["supreme-potion-of-healing", "potion-of-supreme-healing"],
    srdNames: ["Potion of Healing (Supreme)", "Potion of Supreme Healing", "Poción de curación suprema"],
    blurb: "Recupera 10d4+20 puntos de golpe.",
  },
  {
    id: "vitality", name: "Poción de vitalidad", rarity: "veryRare", category: "CUR",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfVital" },
    identifiers: ["potion-of-vitality"],
    srdNames: ["Potion of Vitality", "Poción de vitalidad"],
    blurb: "Elimina tus niveles de agotamiento y la condición Envenenado. Durante 24 horas, cada Dado de Golpe que gastes recupera su máximo.",
    hasDice: false,
  },

  /* ---------------- Mejora ---------------- */
  {
    id: "climbing", name: "Poción de escalada", rarity: "common", category: "MEJ",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfClimb", "dnd5e.items": "aMnWi1WXWpxRHq4r" },
    identifiers: ["potion-of-climbing"],
    srdNames: ["Potion of Climbing", "Poción de escalada"],
    blurb: "Velocidad de escalada durante 1 hora.",
  },
  {
    id: "growth", name: "Poción de crecimiento", rarity: "uncommon", category: "MEJ",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfGrowt", "dnd5e.items": "gTRFQLdVD1gsKtPi" },
    identifiers: ["potion-of-growth"],
    srdNames: ["Potion of Growth", "Poción de crecimiento"],
    blurb: "Como el conjuro agrandar, durante 1d4 horas.",
  },
  {
    id: "hill-giant-strength", name: "Poción de fuerza de gigante (colina)", rarity: "uncommon", category: "MEJ",
    sourceIds: { "dnd5e.equipment24": "dmgHillPotionOfG", "dnd5e.items": "mhFBTY0egW8AeCHe" },
    identifiers: ["hill-potion-of-giant-strength", "potion-of-hill-giant-strength"],
    srdNames: ["Potion of Giant Strength (Hill)", "Potion of Hill Giant Strength", "Poción de fuerza de gigante de las colinas"],
    blurb: "Tu Fuerza pasa a 21 durante 1 hora.",
  },
  {
    id: "stone-giant-strength", name: "Poción de fuerza de gigante (piedra)", rarity: "rare", category: "MEJ",
    sourceIds: { "dnd5e.equipment24": "dmgStonePotionOf", "dnd5e.items": "4ZiJsDTRA1GgcWKP" },
    identifiers: ["stone-potion-of-giant-strength", "potion-of-stone-giant-strength"],
    srdNames: ["Potion of Giant Strength (Stone)", "Potion of Stone Giant Strength", "Poción de fuerza de gigante de piedra"],
    blurb: "Tu Fuerza pasa a 23 durante 1 hora.",
  },
  {
    id: "heroism", name: "Poción de heroísmo", rarity: "rare", category: "MEJ",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfHeroi", "dnd5e.items": "wNKYbKYwOHbA7SH8" },
    identifiers: ["potion-of-heroism"],
    srdNames: ["Potion of Heroism", "Poción de heroísmo"],
    blurb: "10 puntos de golpe temporales y bendición durante 1 hora.",
  },
  {
    id: "speed", name: "Poción de velocidad", rarity: "veryRare", category: "MEJ",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfSpeed", "dnd5e.items": "ctKfjHjk9gs9UtZI" },
    identifiers: ["potion-of-speed"],
    srdNames: ["Potion of Speed", "Poción de velocidad"],
    blurb: "Como el conjuro celeridad, durante 1 minuto.",
  },

  /* ---------------- Resistencia ---------------- */
  {
    id: "resistance", name: "Poción de resistencia", rarity: "uncommon", category: "RES",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfResis" },
    identifiers: ["potion-of-resistance"],
    srdNames: ["Potion of Resistance", "Poción de resistencia"],
    blurb: "Resistencia a un tipo de daño durante 1 hora.",
  },
  {
    id: "invulnerability", name: "Poción de invulnerabilidad", rarity: "rare", category: "RES",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfInvul" },
    identifiers: ["potion-of-invulnerability"],
    srdNames: ["Potion of Invulnerability", "Poción de invulnerabilidad"],
    blurb: "Resistencia a todo el daño durante 1 minuto.",
  },

  /* ---------------- Utilidad ---------------- */
  {
    id: "water-breathing", name: "Poción de respirar bajo el agua", rarity: "uncommon", category: "UTL",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfWater", "dnd5e.items": "CAZMwFBWp9VC0ZCg" },
    identifiers: ["potion-of-water-breathing"],
    srdNames: ["Potion of Water Breathing", "Poción de respiración acuática"],
    blurb: "Respiras bajo el agua durante 1 hora.",
  },
  {
    id: "animal-friendship", name: "Poción de amistad animal", rarity: "uncommon", category: "UTL",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfAnima", "dnd5e.items": "nXWevqtV6p484N59" },
    identifiers: ["potion-of-animal-friendship"],
    srdNames: ["Potion of Animal Friendship", "Poción de amistad con los animales"],
    blurb: "Como el conjuro amistad con las bestias, durante 1 hora.",
  },
  {
    id: "oil-slipperiness", name: "Aceite de resbalar", rarity: "uncommon", category: "UTL",
    sourceIds: { "dnd5e.equipment24": "dmgOilOfSlipperi", "dnd5e.items": "FIDyR0kZnxGy7bj8" },
    identifiers: ["oil-of-slipperiness"],
    srdNames: ["Oil of Slipperiness", "Aceite de resbalamiento"],
    blurb: "Aplicarlo lleva 10 minutos y da libertad de movimiento 8 horas; vertido en el suelo, hace de grasa.",
    noDrink: true,
  },
  {
    id: "mind-reading", name: "Poción de leer la mente", rarity: "rare", category: "UTL",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfMindR", "dnd5e.items": "Ct9LR9Ft1FG4a6Y1" },
    identifiers: ["potion-of-mind-reading"],
    srdNames: ["Potion of Mind Reading", "Poción de lectura mental", "Poción de lectura de mentes", "Poción de leer mentes", "Poción de leer la mente"],
    blurb: "Como el conjuro detectar pensamientos.",
  },
  {
    id: "gaseous-form", name: "Poción de forma gaseosa", rarity: "rare", category: "UTL",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfGaseo", "dnd5e.items": "bqZ6NTLDCUB98YjV" },
    identifiers: ["potion-of-gaseous-form"],
    srdNames: ["Potion of Gaseous Form", "Poción de forma gaseosa"],
    blurb: "Como el conjuro forma gaseosa, durante 1 hora.",
  },
  {
    id: "diminution", name: "Poción de disminución", rarity: "rare", category: "UTL",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfDimin", "dnd5e.items": "HY8duCwmvlXOruTG" },
    identifiers: ["potion-of-diminution"],
    srdNames: ["Potion of Diminution", "Poción de disminución"],
    blurb: "Como el conjuro reducir, durante 1d4 horas.",
  },
  {
    // Rara, como en el SRD 5.2.1 (dnd5e.equipment24). Hasta la 1.0.0 estaba
    // como muy rara, que es la rareza del SRD de 2014 (dnd5e.items).
    id: "invisibility", name: "Poción de invisibilidad", rarity: "rare", category: "UTL",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfInvis", "dnd5e.items": "rTn4p9nJr4Aq2GPB" },
    identifiers: ["potion-of-invisibility"],
    srdNames: ["Potion of Invisibility", "Poción de invisibilidad"],
    blurb: "Invisible durante 1 hora, o hasta que ataques o lances un conjuro.",
  },
  {
    id: "flying", name: "Poción de vuelo", rarity: "veryRare", category: "UTL",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfFlyin", "dnd5e.items": "eTNc8XPtvZNe3yQs" },
    identifiers: ["potion-of-flying"],
    srdNames: ["Potion of Flying", "Poción de vuelo"],
    blurb: "Velocidad de vuelo durante 1 hora.",
  },

  /* ---------------- Ofensiva ---------------- */
  {
    id: "fire-breath", name: "Poción de aliento de fuego", rarity: "uncommon", category: "OFE",
    identifiers: ["potion-of-fire-breath"],
    srdNames: ["Potion of Fire Breath", "Poción de aliento de fuego"],
    blurb: "Exhalas fuego (4d6) hasta 3 veces durante 1 hora.",
    damageType: "fuego",
  },
  {
    id: "poison", name: "Poción de veneno", rarity: "uncommon", category: "OFE",
    sourceIds: { "dnd5e.equipment24": "dmgPotionOfPoiso", "dnd5e.items": "qBSEGJyHxdKIlBfj" },
    identifiers: ["potion-of-poison"],
    srdNames: ["Potion of Poison", "Poción de veneno"],
    blurb: "Parece beneficiosa: 4d6 de daño de veneno y salvación de Constitución o quedar Envenenado.",
    damageType: "veneno",
  },
];

/**
 * Opciones para el desplegable del taller, agrupadas por categoría y con el
 * coste ya resuelto desde los ajustes. Cualquier juego de elaboración futuro
 * (comida, armas, armaduras) expondrá una función equivalente.
 */
export function potionChoices() {
  return potionsGrouped().map((group) => ({
    groupLabel: group.categoryLabel,
    options: group.potions.map((p) => {
      const rarity = RARITIES[p.rarity];
      return {
        id: p.id,
        label: `${p.name} — ${rarity.label} · CD ${rarity.dc} · ${getSetting(rarity.costSetting)} gp`,
      };
    }),
  }));
}

export function getPotion(id) {
  return POTIONS.find((p) => p.id === id);
}

/** Pociones agrupadas por categoría, para pintar el desplegable del portal. */
export function potionsGrouped() {
  return Object.entries(CATEGORIES).map(([key, label]) => ({
    category: key,
    categoryLabel: label,
    potions: POTIONS.filter((p) => p.category === key),
  }));
}
