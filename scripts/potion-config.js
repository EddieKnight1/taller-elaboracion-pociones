/**
 * Configuración editable de las pociones (editor de la 1.0.2).
 *
 * El catálogo del código (potions-catalog.js) y las tablas del código
 * (potion-tables.js) siguen siendo los valores por defecto. Lo que el GM
 * cambia en el editor se guarda en un ajuste de mundo oculto,
 * `potionConfig`, y se superpone al leer:
 *
 *     {
 *       version: 1,
 *       potions: {
 *         "<id>": { ...campos cambiados, tables?: { effects?, drawbacks? } },
 *         "custom-<id>": { custom: true, ...todos los campos }
 *       },
 *       tables: { CUR: { effects?: [...], drawbacks?: [...] }, ... }
 *     }
 *
 * Por qué un ajuste de mundo y no banderas en el compendio del mundo: se puede
 * deshacer entero (Restablecer) y no fija ningún nombre de compendio nuevo,
 * que sería irreversible. Los jugadores lo leen (los ajustes de mundo son
 * legibles por todos) y solo el GM lo escribe.
 *
 * Las funciones `resolve*` y `tablesFor` son puras (reciben la configuración)
 * para poder probarlas fuera de Foundry.
 */

import { getSetting, MODULE_ID } from "./settings.js";
import { POTIONS, RARITIES, CATEGORIES } from "./potions-catalog.js";
import { EFFECTS, DRAWBACKS } from "./potion-tables.js";
import { sanitizeEntry } from "./outcome-types.js";

export const CONFIG_SETTING = "potionConfig";
export const CONFIG_VERSION = 1;
export const TABLE_KINDS = ["effects", "drawbacks"];

/** Campos de una poción que el editor puede cambiar. */
export const EDITABLE_FIELDS = [
  "enabled", "name", "blurb", "rarity", "category", "dc", "cost",
  "damageType", "hasDice", "noDrink", "sourceUuid", "drinkActivity", "sourceRarity",
];

/** Campos extra que solo tienen las pociones creadas por el GM. */
const CUSTOM_FIELDS = ["identifiers", "srdNames", "sourceIds"];

const DEFAULT_TABLES = { effects: EFFECTS, drawbacks: DRAWBACKS };

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/** Configuración vacía. */
export function emptyConfig() {
  return { version: CONFIG_VERSION, potions: {}, tables: {} };
}

/** Normaliza lo que haya en el ajuste (puede venir vacío o de otra versión). */
export function normalizeConfig(raw) {
  const config = emptyConfig();
  if (!raw || typeof raw !== "object") return config;
  if (raw.potions && typeof raw.potions === "object") config.potions = clone(raw.potions);
  if (raw.tables && typeof raw.tables === "object") config.tables = clone(raw.tables);
  return config;
}

/* ------------------------------------------------------------------ */
/*  Resolución (pura)                                                  */
/* ------------------------------------------------------------------ */

/**
 * Una poción tal como la usa el Taller: la del catálogo con lo editado
 * encima, o la creada por el GM. Siempre lleva `enabled` y `custom`.
 */
function mergePotion(base, override) {
  const potion = { ...clone(base ?? {}), enabled: true, custom: false };
  for (const key of [...EDITABLE_FIELDS, ...CUSTOM_FIELDS]) {
    if (override?.[key] !== undefined) potion[key] = clone(override[key]);
  }
  if (override?.custom) potion.custom = true;
  if (!RARITIES[potion.rarity]) potion.rarity = "veryRare";
  if (!CATEGORIES[potion.category]) potion.category = "UTL";
  if (potion.dc === "" || potion.dc === undefined) potion.dc = null;
  if (potion.cost === "" || potion.cost === undefined) potion.cost = null;
  potion.srdNames ??= potion.name ? [potion.name] : [];
  potion.identifiers ??= [];
  return potion;
}

/**
 * Todas las pociones: las del catálogo en su orden y después las creadas por
 * el GM. Con `includeDisabled: false` solo las activas.
 */
export function resolvePotions(config, { includeDisabled = true } = {}) {
  const cfg = normalizeConfig(config);
  const list = POTIONS.map((p) => mergePotion(p, cfg.potions[p.id]));
  for (const [id, data] of Object.entries(cfg.potions)) {
    if (!data?.custom || POTIONS.some((p) => p.id === id)) continue;
    list.push(mergePotion({ id }, data));
  }
  return includeDisabled ? list : list.filter((p) => p.enabled !== false);
}

export function resolvePotion(config, id) {
  return resolvePotions(config).find((p) => p.id === id) ?? null;
}

/** CD de elaboración: la de la poción si se ha fijado, si no la de su rareza. */
export function potionDc(potion) {
  const own = Number(potion?.dc);
  if (potion?.dc !== null && potion?.dc !== undefined && Number.isFinite(own) && own > 0) return Math.round(own);
  return RARITIES[potion?.rarity]?.dc ?? RARITIES.veryRare.dc;
}

/**
 * Coste de elaboración en PO: el de la poción si se ha fijado, si no el del
 * ajuste de su rareza. `rarityCost` recibe la clave del ajuste y devuelve su
 * valor (en Foundry, getSetting).
 */
export function potionCost(potion, rarityCost = getSetting) {
  const own = Number(potion?.cost);
  if (potion?.cost !== null && potion?.cost !== undefined && Number.isFinite(own) && own >= 0) return own;
  const value = Number(rarityCost(RARITIES[potion?.rarity]?.costSetting));
  return Number.isFinite(value) ? value : 0;
}

/**
 * Tablas de efectos e inconvenientes de una poción, con de dónde salen:
 * "own" (tabla propia de la poción), "category" (la de su categoría editada
 * por el GM) o "default" (la del código).
 */
export function tablesFor(config, potion) {
  const cfg = normalizeConfig(config);
  const own = cfg.potions[potion.id]?.tables ?? {};
  const byCategory = cfg.tables[potion.category] ?? {};
  const result = {};
  for (const kind of TABLE_KINDS) {
    if (Array.isArray(own[kind]) && own[kind].length) {
      result[kind] = { source: "own", entries: own[kind].map(sanitizeEntry) };
    } else if (Array.isArray(byCategory[kind]) && byCategory[kind].length) {
      result[kind] = { source: "category", entries: byCategory[kind].map(sanitizeEntry) };
    } else {
      result[kind] = { source: "default", entries: (DEFAULT_TABLES[kind][potion.category] ?? []).map(sanitizeEntry) };
    }
  }
  return result;
}

/** La tabla de una categoría (editada o la del código), sin tener en cuenta tablas propias. */
export function categoryTable(config, category, kind) {
  const cfg = normalizeConfig(config);
  const edited = cfg.tables[category]?.[kind];
  if (Array.isArray(edited) && edited.length) return edited.map(sanitizeEntry);
  return (DEFAULT_TABLES[kind][category] ?? []).map(sanitizeEntry);
}

/** ¿La tabla de la categoría está editada por el GM? */
export function categoryTableEdited(config, category, kind) {
  const edited = normalizeConfig(config).tables[category]?.[kind];
  return Array.isArray(edited) && edited.length > 0;
}

/**
 * Lo que hay que guardar de una poción del catálogo: solo los campos que
 * difieren del código. Así, si mañana el código cambia un valor por defecto,
 * las pociones que el GM no tocó lo reciben.
 */
export function diffAgainstCatalog(base, edited) {
  const out = {};
  for (const key of EDITABLE_FIELDS) {
    const value = edited[key];
    if (value === undefined) continue;
    if (key === "enabled") {
      if (value === false) out.enabled = false;
      continue;
    }
    if ((key === "dc" || key === "cost") && (value === null || value === "")) continue;
    const baseValue = base[key];
    if (JSON.stringify(value ?? null) === JSON.stringify(baseValue ?? null)) continue;
    // `hasDice` y `noDrink` ausentes en el catálogo equivalen a true/false.
    if (key === "hasDice" && value === true && baseValue === undefined) continue;
    if (key === "noDrink" && value === false && baseValue === undefined) continue;
    out[key] = clone(value);
  }
  return out;
}

/** Id nuevo para una poción creada por el GM. */
export function customPotionId(random) {
  return `custom-${random}`;
}

/* ------------------------------------------------------------------ */
/*  Lectura y escritura del ajuste (Foundry)                           */
/* ------------------------------------------------------------------ */

export function loadConfig() {
  return normalizeConfig(getSetting(CONFIG_SETTING));
}

export async function saveConfig(config) {
  const clean = normalizeConfig(config);
  // Se quitan las entradas vacías para que el ajuste no crezca con restos.
  for (const [id, data] of Object.entries(clean.potions)) {
    if (data?.tables) {
      for (const kind of TABLE_KINDS) if (!data.tables[kind]?.length) delete data.tables[kind];
      if (!Object.keys(data.tables).length) delete data.tables;
    }
    if (!data || !Object.keys(data).length) delete clean.potions[id];
  }
  for (const [cat, tables] of Object.entries(clean.tables)) {
    for (const kind of TABLE_KINDS) if (!tables?.[kind]?.length) delete tables?.[kind];
    if (!tables || !Object.keys(tables).length) delete clean.tables[cat];
  }
  await game.settings.set(MODULE_ID, CONFIG_SETTING, clean);
  return clean;
}

/** Pociones con la configuración del mundo aplicada. */
export function effectivePotions(options) {
  return resolvePotions(loadConfig(), options);
}

export function getEffectivePotion(id) {
  return resolvePotion(loadConfig(), id);
}

/**
 * Opciones para el desplegable del taller: solo las pociones activas,
 * agrupadas por categoría y con su CD y su coste ya resueltos.
 */
export function potionChoices() {
  const potions = effectivePotions({ includeDisabled: false });
  return Object.entries(CATEGORIES)
    .map(([key, label]) => ({
      groupLabel: label,
      options: potions
        .filter((p) => p.category === key)
        .map((p) => ({
          id: p.id,
          label: `${p.name} — ${RARITIES[p.rarity].label} · CD ${potionDc(p)} · ${potionCost(p)} gp`,
        })),
    }))
    .filter((group) => group.options.length);
}

/** Tablas que usa el motor para una poción ya resuelta. */
export function effectiveTables(potion) {
  const tables = tablesFor(loadConfig(), potion);
  return { effects: tables.effects.entries, drawbacks: tables.drawbacks.entries };
}
