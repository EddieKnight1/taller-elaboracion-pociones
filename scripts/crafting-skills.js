import { SKILLS_ES, getSkillBonus } from "./dnd5e-actor.js";
import { getSetting } from "./settings.js";

/**
 * Habilidades de cada ronda de elaboración. Son los valores por defecto del
 * documento de reglas; el GM puede cambiarlas desde
 * "Elaboración: habilidades por ronda" en los ajustes del módulo.
 */
export const DEFAULT_ROUND_SKILLS = [
  ["arc", "nat", "med", "his"], // 1. Preparación
  ["prc", "slt", "inv", "sur"], // 2. Elaboración
  ["rel", "ins", "prf"], // 3. Acabado
];

export const ROUND_LABELS = ["Preparación", "Elaboración", "Acabado"];

const SETTING_KEYS = ["craftSkillsRound1", "craftSkillsRound2", "craftSkillsRound3"];

export function settingKeyForRound(roundIndex) {
  return SETTING_KEYS[roundIndex];
}

/** Convierte la cadena guardada en el ajuste a una lista de claves válidas. */
function parseSkillList(raw, fallback) {
  const keys = String(raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s in SKILLS_ES);
  // Una ronda sin habilidades dejaría al jugador sin poder tirar, así que si
  // el ajuste está vacío o corrupto se vuelve al valor por defecto.
  return keys.length ? keys : [...fallback];
}

/** Las tres listas de habilidades, ya validadas. */
export function getRoundSkills() {
  return SETTING_KEYS.map((key, i) => parseSkillList(getSetting(key), DEFAULT_ROUND_SKILLS[i]));
}

/**
 * Bonos de habilidad del personaje para todas las habilidades que puedan
 * aparecer en alguna ronda. Se calcula UNA vez al empezar la elaboración
 * (buildPlayerExtra), para que el motor siga sin depender de Foundry.
 */
export function craftingSkillBonuses(actor) {
  const needed = new Set(getRoundSkills().flat());
  const bonuses = {};
  for (const key of needed) bonuses[key] = getSkillBonus(actor, key);
  return bonuses;
}

export function skillLabel(key) {
  return SKILLS_ES[key] ?? key;
}
