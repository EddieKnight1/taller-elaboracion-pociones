import { MODULE_ID } from "./module-id.js";

/**
 * Datos de Active Effect en el formato de Foundry 14 / dnd5e 6.
 *
 * Por qué existe este fichero: hasta la 1.0.0 el Taller escribía los efectos
 * al estilo de Foundry 13 (`changes` en la raíz, con `mode` numérico de
 * `CONST.ACTIVE_EFFECT_MODES`, y `duration.seconds`). En Foundry 14 el esquema
 * de ActiveEffect ya no tiene `changes` en la raíz: los cambios viven en
 * `system.changes[]` con `type` ("add", "override", "upgrade"...) y `phase`, y
 * la duración es `{ value, units, expiry }`. Así vienen todos los efectos de
 * los compendios de dnd5e 6.1.2. No hay garantía de que Foundry migre el
 * formato antiguo al crear el efecto; si no lo hace, el efecto aparece en la
 * ficha con su nombre pero sin hacer nada.
 *
 * Dos usos:
 * - `buildEffect` crea efectos nuevos ya en el formato de Foundry 14.
 * - `normalizeEffectData` convierte los efectos guardados en pociones
 *   elaboradas con la 1.0.0 (o con La Taberna) justo antes de crearlos en la
 *   ficha, para que esas pociones también funcionen.
 *
 * No importa nada de Foundry: se puede probar fuera de él.
 */

/** Valores clásicos de CONST.ACTIVE_EFFECT_MODES (Foundry 13 y anteriores). */
const LEGACY_MODE_TO_TYPE = {
  0: "custom",
  1: "multiply",
  2: "add",
  3: "downgrade",
  4: "upgrade",
  5: "override",
};

/**
 * Claves antiguas que dnd5e 6 ha movido. dnd5e todavía redirige la de
 * velocidad con un aviso de compatibilidad (`ActiveEffect5e.SHIM_FIELDS`), pero
 * se escribe ya la nueva para no depender del calce, que tiene fecha de
 * caducidad.
 */
const KEY_REMAP = {
  "system.attributes.movement.walk": "system.attributes.movement.speeds.walk",
};

/**
 * Desventaja en una habilidad. La 1.0.0 usaba `flags.dnd5e.disadvantage.skill.<id>`,
 * que no es una bandera de dnd5e (se parece a las de Midi-QOL) y no hacía
 * nada. En dnd5e 6 la desventaja es `system.skills.<id>.roll.mode` con
 * "add" −1, igual que los efectos de los compendios de dnd5e usan
 * `system.abilities.<id>.save.roll.mode` con +1 para la ventaja.
 */
const LEGACY_SKILL_DISADVANTAGE = /^flags\.dnd5e\.disadvantage\.skill\.(\w+)$/;

/** Ruta de los puntos de golpe temporales (se tratan aparte, ver más abajo). */
export const TEMP_HP_KEY = "system.attributes.hp.temp";

/** Un cambio en formato de Foundry 14. */
export function change(key, type, value, priority = null) {
  return { key, type, value: String(value), phase: "initial", priority };
}

/** Duración en segundos, en formato de Foundry 14. */
export function durationSeconds(seconds) {
  return Number.isFinite(seconds) && seconds > 0 ? { value: seconds, units: "seconds" } : {};
}

/** Cambio de "desventaja en la habilidad X". */
export function skillDisadvantageChange(skill) {
  return change(`system.skills.${skill}.roll.mode`, "add", -1);
}

/**
 * Efecto nuevo, ya en formato de Foundry 14.
 * @param {object} spec
 * @param {string} spec.name
 * @param {string} [spec.img]
 * @param {number} [spec.seconds]
 * @param {string} [spec.description]
 * @param {object[]} [spec.changes] - Creados con change().
 * @param {string[]} [spec.statuses]
 * @param {object} [spec.flags] - Banderas del módulo (se mezclan con fromCrafting).
 */
export function buildEffect({ name, img, seconds, description, changes = [], statuses = [], flags = {} }) {
  return {
    name,
    img: img ?? "icons/svg/aura.svg",
    description: description ?? "",
    disabled: false,
    duration: durationSeconds(seconds),
    system: { changes: [...changes] },
    statuses: [...statuses],
    flags: { [MODULE_ID]: { fromCrafting: true, ...flags } },
  };
}

/**
 * Convierte un cambio de cualquier formato conocido al de Foundry 14.
 * @returns {object|null} null si el cambio no se puede interpretar.
 */
function normalizeChange(raw) {
  if (!raw?.key) return null;
  let key = String(raw.key);
  let type = raw.type ?? LEGACY_MODE_TO_TYPE[Number(raw.mode)] ?? "add";
  let value = raw.value;

  const skill = key.match(LEGACY_SKILL_DISADVANTAGE);
  if (skill) return skillDisadvantageChange(skill[1]);

  key = KEY_REMAP[key] ?? key;
  return {
    key,
    type,
    value: typeof value === "string" ? value : String(value ?? ""),
    phase: raw.phase ?? "initial",
    priority: Number.isFinite(raw.priority) ? raw.priority : null,
  };
}

/**
 * Lleva unos datos de efecto (de cualquier versión del Taller) al formato de
 * Foundry 14, y separa los puntos de golpe temporales.
 *
 * Los PG temporales NO pueden ser un cambio de Active Effect: un efecto que
 * fija `hp.temp` mantiene la cifra aunque el personaje reciba daño, porque se
 * vuelve a aplicar en cada preparación de datos. Así lo hacía la 1.0.0 con
 * *Vigorizante*. Ahora se aplican directamente sobre la ficha al beber (ver
 * potion-consumption.js) y el efecto queda solo como recordatorio con su
 * duración.
 *
 * @param {object} effect - Datos del efecto (no se modifican).
 * @returns {{effect: object, tempHp: number}} El efecto convertido y los PG
 *   temporales que llevaba (0 si ninguno).
 */
export function normalizeEffectData(effect) {
  const data = deepClone(effect ?? {});
  let tempHp = 0;

  const rawChanges = [
    ...(Array.isArray(data.changes) ? data.changes : []),
    ...(Array.isArray(data.system?.changes) ? data.system.changes : []),
  ];
  delete data.changes;

  const changes = [];
  for (const raw of rawChanges) {
    const normalized = normalizeChange(raw);
    if (!normalized) continue;
    if (normalized.key === TEMP_HP_KEY) {
      const value = Number(normalized.value);
      if (Number.isFinite(value)) tempHp = Math.max(tempHp, value);
      continue;
    }
    changes.push(normalized);
  }
  data.system = { ...(data.system ?? {}), changes };

  const duration = data.duration ?? {};
  if (Number.isFinite(duration.seconds) && !Number.isFinite(duration.value)) {
    data.duration = durationSeconds(duration.seconds);
  } else if (duration && "seconds" in duration) {
    const { seconds, rounds, turns, startTime, startRound, startTurn, combat, ...rest } = duration;
    data.duration = rest;
  }

  return { effect: data, tempHp };
}

/** Copia profunda sin depender de foundry.utils (así se puede probar fuera). */
function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}
