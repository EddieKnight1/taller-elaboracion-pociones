/**
 * Tipos de automatización de los resultados de las tablas, tal como los
 * entiende potion-automation.js, descritos para el editor de pociones.
 *
 * No importa nada de Foundry: el editor lo usa para pintar los campos de cada
 * tipo, y las pruebas fuera de Foundry para validar lo que se guarda.
 *
 * Por qué campos y no la hoja nativa de Active Effect: los resultados de las
 * tablas no son solo efectos. "Un dado más de curación", "dosis doble" o
 * "beber como reacción" cambian el OBJETO al elaborarlo, y eso lo hace
 * potion-automation.js con estos tipos. El editor de la 1.0.2 edita sus
 * parámetros; pasar a Active Effects nativos para los que sí son efectos está
 * apuntado en el backlog (opción C, compendio `taller-efectos`).
 */

/** Condiciones que pueden poner o quitar los resultados. Ids de dnd5e 6. */
export const CONDITIONS = {
  blinded: "Cegado",
  charmed: "Hechizado",
  deafened: "Ensordecido",
  frightened: "Asustado",
  grappled: "Agarrado",
  incapacitated: "Incapacitado",
  invisible: "Invisible",
  paralyzed: "Paralizado",
  petrified: "Petrificado",
  poisoned: "Envenenado",
  prone: "Derribado",
  restrained: "Apresado",
  stunned: "Aturdido",
  unconscious: "Inconsciente",
};

/** Las 18 habilidades de dnd5e (copia local para no depender de dnd5e-actor.js). */
export const SKILLS = {
  acr: "Acrobacias", ani: "Trato con animales", arc: "Conocimiento arcano", ath: "Atletismo",
  dec: "Engaño", his: "Historia", ins: "Perspicacia", itm: "Intimidación", inv: "Investigación",
  med: "Medicina", nat: "Naturaleza", prc: "Percepción", prf: "Interpretación", per: "Persuasión",
  rel: "Religión", slt: "Juego de manos", ste: "Sigilo", sur: "Supervivencia",
};

/**
 * Cada tipo: etiqueta para el desplegable y sus parámetros.
 * Tipos de parámetro:
 *   - number: número (con min y step opcionales).
 *   - formula: "NdM", "NdM+K" o un número fijo.
 *   - minutes: duración. Se edita en minutos y se guarda en segundos (`seconds`).
 *   - condition: una condición de CONDITIONS. Se guarda como lista (`statuses`).
 *   - skill: una habilidad de SKILLS.
 *   - text: texto libre (la ruta de un icono).
 */
export const AUTO_TYPES = {
  "": { label: "Solo texto (se aplica a mano)", params: [] },
  healingDice: { label: "Dados de curación (+/−)", params: [{ key: "delta", label: "Dados", kind: "number", default: 1, step: 1 }] },
  damageDice: { label: "Dados de daño (+/−)", params: [{ key: "delta", label: "Dados", kind: "number", default: 1, step: 1 }] },
  maximizeHealing: { label: "Curación al máximo", params: [] },
  maximizeDamage: { label: "Daño al máximo", params: [] },
  quantity: { label: "Varias pociones", params: [{ key: "value", label: "Unidades", kind: "number", default: 2, min: 2, step: 1 }] },
  bonusActivation: { label: "Beber como reacción", params: [] },
  durationScale: { label: "Multiplicar la duración", params: [{ key: "factor", label: "Factor", kind: "number", default: 2, min: 0.1, step: 0.5 }] },
  tempHp: {
    label: "Puntos de golpe temporales",
    params: [
      { key: "formula", label: "Fórmula", kind: "formula", default: "1d6" },
      { key: "seconds", label: "Minutos", kind: "minutes", default: 3600 },
    ],
  },
  status: {
    label: "Poner una condición",
    params: [
      { key: "statuses", label: "Condición", kind: "condition", default: ["poisoned"] },
      { key: "seconds", label: "Minutos", kind: "minutes", default: 60 },
    ],
  },
  removeStatus: { label: "Quitar una condición", params: [{ key: "statuses", label: "Condición", kind: "condition", default: ["poisoned"] }] },
  speedPenalty: {
    label: "Menos velocidad",
    params: [
      { key: "feet", label: "Pies", kind: "number", default: 10, min: 5, step: 5 },
      { key: "seconds", label: "Minutos", kind: "minutes", default: 3600 },
    ],
  },
  skillDisadvantage: {
    label: "Desventaja en una habilidad",
    params: [
      { key: "skill", label: "Habilidad", kind: "skill", default: "ste" },
      { key: "seconds", label: "Minutos", kind: "minutes", default: 3600 },
    ],
  },
  exhaustion: { label: "Niveles de agotamiento", params: [{ key: "levels", label: "Niveles", kind: "number", default: 1, min: 1, step: 1 }] },
  marker: {
    label: "Recordatorio en la ficha",
    params: [
      { key: "seconds", label: "Minutos", kind: "minutes", default: 60 },
      { key: "icon", label: "Icono", kind: "text", default: "icons/svg/degen.svg" },
    ],
  },
};

/** Las tres variantes que resuelve resolveEntry (potion-tables.js). */
export const VARIANTS = {
  highRarity: "Si la poción es rara o muy rara",
  noDice: "Si su efecto no se tira con dados",
  noDrink: "Si no se bebe (aceites)",
};

const FORMULA = /^\s*(\d+\s*d\s*\d+(\s*[+-]\s*\d+)?|\d+)\s*$/i;

export function isValidFormula(formula) {
  return FORMULA.test(String(formula ?? ""));
}

function secondsLabel(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return "";
  if (s % 3600 === 0) return `${s / 3600} h`;
  if (s % 60 === 0) return `${s / 60} min`;
  return `${s} s`;
}

/** Resumen corto de una automatización, para la lista del editor. */
export function describeAuto(auto) {
  if (!auto?.type) return null;
  const def = AUTO_TYPES[auto.type];
  if (!def) return `Tipo desconocido: ${auto.type}`;
  const condition = (auto.statuses ?? []).map((s) => CONDITIONS[s] ?? s).join(", ");
  const time = secondsLabel(auto.seconds);
  const signed = (n) => (Number(n) > 0 ? `+${n}` : `${n}`);
  switch (auto.type) {
    case "healingDice": return `${signed(auto.delta)} dado de curación`;
    case "damageDice": return `${signed(auto.delta)} dado de daño`;
    case "quantity": return `Cantidad ×${auto.value}`;
    case "durationScale": return `Duración ×${String(auto.factor).replace(".", ",")}`;
    case "tempHp": return `PG temporales ${auto.formula}${time ? ` · ${time}` : ""}`;
    case "status": return `${condition}${time ? ` · ${time}` : ""}`;
    case "removeStatus": return `Quita ${condition}`;
    case "speedPenalty": return `−${auto.feet} pies${time ? ` · ${time}` : ""}`;
    case "skillDisadvantage": return `Desventaja en ${SKILLS[auto.skill] ?? auto.skill}${time ? ` · ${time}` : ""}`;
    case "exhaustion": return `${auto.levels} de agotamiento`;
    case "marker": return `Recordatorio${time ? ` · ${time}` : ""}`;
    default: return def.label;
  }
}

/** Automatización por defecto de un tipo (al cambiarlo en el desplegable). */
export function defaultAuto(type) {
  const def = AUTO_TYPES[type];
  if (!type || !def) return null;
  const auto = { type };
  for (const p of def.params) auto[p.key] = structuredCloneSafe(p.default);
  return auto;
}

function structuredCloneSafe(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

/**
 * Comprueba una automatización. Devuelve un texto con el problema, o null.
 * Un tipo que esta versión no conoce se deja pasar: puede venir de una versión
 * posterior y no hay que borrárselo al GM.
 */
export function validateAuto(auto) {
  if (!auto?.type) return null;
  const def = AUTO_TYPES[auto.type];
  if (!def) return null;
  for (const p of def.params) {
    const v = auto[p.key];
    if (p.kind === "number" && (!Number.isFinite(Number(v)) || (p.min != null && Number(v) < p.min))) {
      return `${def.label}: "${p.label}" no es válido.`;
    }
    if (p.kind === "formula" && !isValidFormula(v)) return `${def.label}: la fórmula "${v}" no se entiende (usa 1d6, 2d4+2 o un número).`;
    if (p.kind === "minutes" && !(Number(v) > 0)) return `${def.label}: la duración tiene que ser mayor que cero.`;
    if (p.kind === "condition" && !(Array.isArray(v) && v.length)) return `${def.label}: elige una condición.`;
    if (p.kind === "skill" && !v) return `${def.label}: elige una habilidad.`;
  }
  return null;
}

/**
 * Deja una entrada de tabla con la forma que esperan resolveEntry y el motor:
 * etiqueta y texto como cadenas, automatización o null, y las variantes que
 * tengan algo. Copia profunda: lo que devuelve se puede guardar o editar sin
 * tocar el catálogo del código.
 *
 * Las variantes pueden llevar a su vez variantes: en las tablas del código,
 * la variante "rareza alta" de *Dosis doble* de Curación trae dentro su propia
 * variante "sin dados" (Poción de vitalidad, que es muy rara y no tira
 * dados). resolveEntry las aplica en cadena, así que se conservan.
 */
export function sanitizeEntry(entry) {
  return {
    label: String(entry?.label ?? "").trim(),
    text: String(entry?.text ?? "").trim(),
    auto: entry?.auto?.type ? structuredCloneSafe(entry.auto) : null,
    ...sanitizeVariants(entry, 0),
  };
}

function sanitizeVariants(source, depth) {
  const out = {};
  if (depth > 2) return out;
  for (const key of Object.keys(VARIANTS)) {
    const v = source?.[key];
    if (!v || typeof v !== "object") continue;
    const variant = {};
    if (v.label) variant.label = String(v.label).trim();
    if (v.text) variant.text = String(v.text).trim();
    // En una variante, `auto` ausente o null significa "sin automatización"
    // (resolveEntry no hereda la de la entrada base, a propósito).
    variant.auto = v.auto?.type ? structuredCloneSafe(v.auto) : null;
    Object.assign(variant, sanitizeVariants(v, depth + 1));
    const nested = Object.keys(VARIANTS).some((k) => variant[k]);
    if (variant.label || variant.text || variant.auto || nested) out[key] = variant;
  }
  return out;
}

/** Variantes anidadas dentro de una variante (para avisar en el editor). */
export function nestedVariantLabels(variant) {
  return Object.entries(VARIANTS)
    .filter(([key]) => variant?.[key])
    .map(([, label]) => label.toLowerCase());
}
