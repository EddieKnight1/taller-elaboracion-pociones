import { MODULE_ID as MODULE_FLAG } from "./module-id.js";
import { buildEffect, change, skillDisadvantageChange } from "./effect-data.js";

/**
 * Convierte los resultados de las tablas en cambios reales sobre el objeto
 * clonado, para que al consumir la poción pase algo y no haya que leerse la
 * descripción y aplicarlo a mano.
 *
 * Dos mecanismos:
 *
 * 1. **Parches sobre el objeto**: cambiar el coste de activación a acción
 *    adicional, añadir o quitar un dado de curación o de daño, escalar la
 *    duración. Esto vive en `system.activities`, que es la parte de dnd5e que
 *    más ha cambiado entre versiones, así que cada parche comprueba primero
 *    que encuentra lo que espera y, si no, se rinde y devuelve `false`. Un
 *    parche que falla NO rompe la elaboración: el efecto se queda escrito en
 *    la descripción marcado como "aplícalo a mano".
 *
 * 2. **Efectos que la poción aplica a quien la bebe**: puntos de golpe
 *    temporales, condiciones como Envenenado, penalizadores de velocidad, o
 *    retirar una condición. NO se guardan como ActiveEffect del objeto
 *    enganchado a la actividad: se guardan como datos en una bandera del
 *    objeto y los aplica el módulo al consumirlo (ver potion-consumption.js).
 *
 *    El motivo es que la vía "oficial" no funciona de forma fiable. Al crear
 *    el objeto en la ficha, Foundry regenera los `_id` de los efectos
 *    embebidos, con lo que las referencias que guarda la actividad apuntan a
 *    efectos que ya no existen y no se aplica nada. Y aunque el enlace
 *    sobreviva, dnd5e ofrece los efectos contra el objetivo seleccionado: sin
 *    un token objetivo, beberse la propia poción no aplica nada. Aplicarlos
 *    nosotros sobre quien consume evita las dos cosas y no depende de
 *    Midi-QOL ni de ningún otro módulo.
 *
 * Los dados de estos efectos (los 1d6 de puntos temporales, por ejemplo) se
 * tiran AL ELABORAR, no al beber: así el objeto lleva una cifra concreta
 * ("+4 puntos de golpe temporales") en vez de una fórmula que nadie tira.
 */


/* ------------------------------------------------------------------ */
/*  Utilidades sobre las actividades de dnd5e                          */
/* ------------------------------------------------------------------ */

function activitiesOf(itemData) {
  const activities = itemData.system?.activities;
  if (!activities || typeof activities !== "object") return [];
  return Object.entries(activities).map(([key, value]) => ({ key, value }));
}

function firstActivity(itemData, predicate) {
  return activitiesOf(itemData).find(({ value }) => predicate(value)) ?? null;
}

/* ------------------------------------------------------------------ */
/*  Parches sobre el objeto                                            */
/* ------------------------------------------------------------------ */

/**
 * Tipo de activación de reacción que conviene usar.
 *
 * Midi-QOL añade tipos propios al CONFIG de dnd5e para distinguir el
 * disparador: uno que salta al ser impactado y otro que salta al recibir daño.
 * Para una poción el bueno es el de recibir daño, que es el momento en que uno
 * se la bebe. El nombre de esos tipos se lee del CONFIG en tiempo de ejecución
 * y nunca se quema en el código: cambian entre versiones de Midi, y un nombre
 * inventado dejaría la poción con una activación que dnd5e no entiende.
 */
function reactionActivationType() {
  const types = CONFIG?.DND5E?.activityActivationTypes ?? CONFIG?.DND5E?.abilityActivationTypes ?? {};
  for (const candidate of ["reactiondamage", "reactionDamage", "reactiontaken"]) {
    if (candidate in types) return candidate;
  }
  return "reaction";
}

/**
 * Beber una poción es una acción adicional (SRD 5.2.1, *Using a Potion*: regla
 * general de la categoría, ninguna poción del catálogo la cambia).
 *
 * El objeto clonado hereda la activación de su compendio, y ahí no siempre es
 * así: en el SRD de 2014 (`dnd5e.items`) todas las pociones son `action`, y
 * en el de 2024 (`dnd5e.equipment24`) el Elixir de salud y la Poción de
 * resistencia también. Hasta la 1.2.1 de La Taberna el módulo no lo
 * corregía y las pociones elaboradas gastaban la acción del jugador.
 *
 * Toda actividad en `action` pasa a `bonus`. Lo que no se bebe (`noDrink`, el
 * Aceite de resbalar: aplicarlo lleva 10 minutos y verterlo es una acción) no
 * se toca. Es idempotente: aplicarla dos veces no cambia nada.
 *
 * @param {object} itemData - Datos del objeto (se modifican in situ).
 * @param {object|null} potion - Entrada del catálogo, para saber si se bebe.
 * @returns {number} Cuántas actividades se han cambiado.
 */
export function normalizeDrinkActivation(itemData, potion) {
  if (potion?.noDrink === true) return 0;
  let changed = 0;
  for (const { value } of activitiesOf(itemData)) {
    if (value.activation?.type === "action") {
      value.activation.type = "bonus";
      changed += 1;
    }
  }
  return changed;
}

/**
 * La actividad de BEBER la poción.
 *
 * Casi todas las pociones tienen una sola actividad, pero alguna tiene más:
 * la Poción de aliento de fuego tiene la de beber y la de exhalar. *De
 * reflejo* solo debe subir a reacción la de beber; hasta la 1.0.0 subía todas
 * y la de exhalar también acababa en reacción.
 *
 * Criterio, de más fiable a menos:
 * 1. `potion.drinkActivity`: el id de la actividad, si el catálogo lo da (los
 *    ids de actividad se conservan al clonar el objeto).
 * 2. Si solo hay una actividad en acción o acción adicional, esa.
 * 3. Si hay varias, la única que gasta usos o cantidad del propio objeto
 *    (beberla la consume; exhalar gasta otra cosa o nada).
 * 4. Si sigue sin estar claro, ninguna: el resultado queda como "aplícalo a
 *    mano" en vez de tocar la actividad equivocada.
 *
 * @returns {{key: string, value: object}|null}
 */
export function drinkActivity(itemData, potion = null) {
  const all = activitiesOf(itemData);
  if (potion?.drinkActivity) {
    const explicit = all.find(({ key, value }) => key === potion.drinkActivity || value?._id === potion.drinkActivity);
    if (explicit) return explicit;
  }
  const candidates = all.filter(({ value }) => ["action", "bonus"].includes(value.activation?.type));
  if (candidates.length === 1) return candidates[0];
  if (candidates.length > 1) {
    const consuming = candidates.filter(({ value }) => consumesOwnItem(value));
    if (consuming.length === 1) return consuming[0];
  }
  return null;
}

/** ¿La actividad gasta usos o cantidad del propio objeto? */
function consumesOwnItem(activity) {
  const targets = activity?.consumption?.targets;
  if (!Array.isArray(targets)) return false;
  return targets.some((t) => ["itemUses", "material"].includes(t?.type) && !t?.target);
}

/** ¿La curación o el daño usan una fórmula personalizada? Entonces los dados no cuentan. */
function usesCustomFormula(part) {
  return part?.custom?.enabled === true;
}

const PATCHERS = {
  /**
   * "De reflejo": sube la poción de acción adicional a reacción.
   *
   * Desde la 1.0.0 del Taller la poción ya llega como acción adicional
   * (normalizeDrinkActivation, regla general del SRD 5.2.1), así que lo normal
   * es el salto a reacción. Si aun así alguna actividad llega como acción (un
   * compendio raro, una poción editada a mano), se baja a acción adicional y
   * el texto del resultado lo dice, para no prometer una reacción que no hay.
   */
  bonusActivation(itemData, _auto, outcome, potion) {
    let toBonus = false;
    let toReaction = false;

    // Solo la actividad de beber (ver drinkActivity). Si no se sabe cuál es,
    // no se toca nada y el resultado queda como manual.
    const drink = drinkActivity(itemData, potion);
    if (!drink) return false;
    const value = drink.value;
    const type = value.activation?.type;
    if (type === "action") {
      value.activation.type = "bonus";
      toBonus = true;
    } else if (type === "bonus") {
      value.activation.type = reactionActivationType();
      toReaction = true;
    }

    if (toBonus && !toReaction && outcome) {
      outcome.appliedLabel = "De trago rápido";
      outcome.appliedText = "Beberla cuesta una acción adicional en lugar de una acción.";
    }
    return toBonus || toReaction;
  },

  /** Un dado más (o menos) de curación, mínimo uno. */
  healingDice(itemData, auto) {
    const activity = firstActivity(itemData, (a) => a.type === "heal" && a.healing);
    if (!activity) return false;
    const healing = activity.value.healing;
    if (usesCustomFormula(healing) || !Number.isFinite(healing.number)) return false;
    healing.number = Math.max(1, healing.number + auto.delta);
    return true;
  },

  /** Un dado más (o menos) en la primera parte de daño. */
  damageDice(itemData, auto) {
    const activity = firstActivity(itemData, (a) => Array.isArray(a.damage?.parts) && a.damage.parts.length);
    if (!activity) return false;
    const part = activity.value.damage.parts[0];
    if (usesCustomFormula(part) || !Number.isFinite(part.number)) return false;
    part.number = Math.max(1, part.number + auto.delta);
    return true;
  },

  /** La curación no se tira: se aplica el máximo posible. */
  maximizeHealing(itemData) {
    const activity = firstActivity(itemData, (a) => a.type === "heal" && a.healing);
    if (!activity) return false;
    const healing = activity.value.healing;
    const sides = Number(String(healing.denomination ?? "").replace(/\D/g, ""));
    if (usesCustomFormula(healing) || !Number.isFinite(healing.number) || !sides) return false;
    // Se sustituyen los dados por su valor máximo, conservando el bono fijo.
    const flat = healing.number * sides;
    healing.number = 0;
    healing.denomination = null;
    healing.bonus = String(Number(healing.bonus || 0) + flat);
    return true;
  },

  /** El daño no se tira: se aplica el máximo posible. */
  maximizeDamage(itemData) {
    const activity = firstActivity(itemData, (a) => Array.isArray(a.damage?.parts) && a.damage.parts.length);
    if (!activity) return false;
    const part = activity.value.damage.parts[0];
    const sides = Number(String(part.denomination ?? "").replace(/\D/g, ""));
    if (usesCustomFormula(part) || !Number.isFinite(part.number) || !sides) return false;
    const flat = part.number * sides;
    part.number = 0;
    part.denomination = null;
    part.bonus = String(Number(part.bonus || 0) + flat);
    return true;
  },

  /**
   * Duplica o reduce a la mitad la duración.
   *
   * Hay que tocar dos sitios. dnd5e 6.1.2 (`getAppliedEffectChanges`, en
   * module/documents/activity/mixin.mjs) solo usa la duración de la actividad
   * para el efecto que aplica si el propio Active Effect no trae duración, y
   * todas las pociones de 2024 la traen (3600 s). Hasta la 1.0.0 solo se
   * cambiaba la de la actividad, así que *Persistente* y *Fugaz* se
   * anunciaban como aplicados y el efecto seguía durando 1 hora.
   */
  durationScale(itemData, auto) {
    let changed = false;
    const scale = (current) => Math.max(1, Math.round(current * auto.factor));
    for (const { value } of activitiesOf(itemData)) {
      const duration = value.duration;
      const current = Number(duration?.value);
      if (!Number.isFinite(current) || current <= 0) continue;
      duration.value = String(scale(current));
      changed = true;
    }
    for (const effect of Array.isArray(itemData.effects) ? itemData.effects : []) {
      const duration = effect?.duration;
      const current = Number(duration?.value);
      if (Number.isFinite(current) && current > 0) {
        duration.value = scale(current);
        changed = true;
      } else if (Number.isFinite(duration?.seconds) && duration.seconds > 0) {
        duration.seconds = scale(duration.seconds);
        changed = true;
      }
    }
    return changed;
  },
};

/* ------------------------------------------------------------------ */
/*  Efectos activos que aplica la poción a quien la consume            */
/* ------------------------------------------------------------------ */

const EFFECT_BUILDERS = {
  /**
   * Puntos de golpe temporales, con la cifra ya tirada al elaborar.
   *
   * No llevan un cambio sobre `hp.temp`: un Active Effect que fija esa cifra
   * la vuelve a poner en cada preparación de datos y los PG temporales no
   * bajan al recibir daño (así pasaba en la 1.0.0). La cifra va en
   * `onConsume.tempHp` y se suma a la ficha al beber; el efecto queda como
   * recordatorio con su duración.
   */
  tempHp(auto, ctx) {
    const value = ctx.rolledValue;
    if (!Number.isFinite(value)) return null;
    return buildEffect({
      name: `${ctx.label} (+${value} PG temporales)`,
      img: "icons/svg/heal.svg",
      seconds: auto.seconds,
      description: `Otorga ${value} puntos de golpe temporales. Al terminar, si quedan, retíralos a mano.`,
      flags: { tempHp: value },
    });
  },

  /** Una condición estándar (Envenenado, Cegado…). */
  status(auto, ctx) {
    return buildEffect({
      name: ctx.label,
      img: "icons/svg/poison.svg",
      seconds: auto.seconds,
      description: ctx.text,
      statuses: auto.statuses,
    });
  },

  /** Penalizador de velocidad. */
  speedPenalty(auto, ctx) {
    return buildEffect({
      name: ctx.label,
      img: "icons/svg/downgrade.svg",
      seconds: auto.seconds,
      description: ctx.text,
      changes: [change("system.attributes.movement.speeds.walk", "add", -auto.feet, 20)],
    });
  },

  /** Desventaja en una habilidad concreta (modo de tirada de dnd5e 6). */
  skillDisadvantage(auto, ctx) {
    return buildEffect({
      name: ctx.label,
      img: "icons/svg/downgrade.svg",
      seconds: auto.seconds,
      description: ctx.text,
      changes: [skillDisadvantageChange(auto.skill)],
    });
  },

  /**
   * Recordatorio sin efecto mecánico: casos que dependen del criterio del DM
   * ("desventaja en tu SIGUIENTE tirada", "agotamiento al TERMINAR el efecto")
   * y que ninguna automatización puede decidir por él. Al menos queda visible
   * en la ficha y con un cronómetro, en vez de olvidarse.
   */
  marker(auto, ctx) {
    return buildEffect({
      name: `${ctx.label} (recordatorio)`,
      img: auto.icon,
      seconds: auto.seconds,
      description: ctx.text,
    });
  },
};

/** Tipos que no crean un ActiveEffect, sino que actúan sobre la ficha al beber. */
const REMOVES_STATUS = "removeStatus";
const EXHAUSTION = "exhaustion";

/* ------------------------------------------------------------------ */
/*  Entrada principal                                                  */
/* ------------------------------------------------------------------ */

/**
 * Aplica al objeto clonado todo lo que se pueda automatizar.
 *
 * @param {object} itemData - Datos del objeto clonado (se modifican in situ).
 * @param {object[]} outcomes - Efectos e inconvenientes ya resueltos.
 * @returns {{applied: string[], manual: string[], effects: object[]}}
 */
export function automateOutcomes(itemData, outcomes, potion = null) {
  const applied = [];
  const manual = [];
  const effects = [];
  const removeStatuses = [];
  let exhaustion = 0;
  let tempHp = 0;

  for (const outcome of outcomes) {
    const auto = outcome.auto;
    if (!auto) {
      manual.push(outcome.label);
      continue;
    }

    // La cantidad ya la aplica potion-item.js sobre system.quantity.
    if (auto.type === "quantity") {
      applied.push(outcome.label);
      continue;
    }

    if (auto.type === REMOVES_STATUS) {
      removeStatuses.push(...auto.statuses);
      applied.push(outcome.label);
      continue;
    }

    if (auto.type === EXHAUSTION) {
      exhaustion += auto.levels ?? 1;
      applied.push(outcome.label);
      continue;
    }

    const ctx = {
      label: outcome.label,
      text: outcome.text,
      rolledValue: outcome.rolledValue ?? null,
    };

    try {
      if (PATCHERS[auto.type]) {
        if (PATCHERS[auto.type](itemData, auto, outcome, potion)) applied.push(outcome.label);
        else manual.push(outcome.label);
        continue;
      }

      if (EFFECT_BUILDERS[auto.type]) {
        const effect = EFFECT_BUILDERS[auto.type](auto, ctx);
        if (effect) {
          // Los PG temporales se aplican directamente al beber (ver tempHp).
          const temp = effect.flags?.[MODULE_FLAG]?.tempHp;
          if (Number.isFinite(temp)) tempHp = Math.max(tempHp, temp);
          effects.push(effect);
          applied.push(outcome.label);
        } else {
          manual.push(outcome.label);
        }
        continue;
      }

      manual.push(outcome.label);
    } catch (err) {
      console.warn(`Taller de Pociones | No se pudo automatizar "${outcome.label}":`, err);
      manual.push(outcome.label);
    }
  }

  // Todo lo que debe pasarle a quien beba la poción se guarda como datos en
  // el propio objeto. potion-consumption.js lo lee y lo aplica al usarlo.
  // Los PG temporales no se acumulan (SRD 5.2.1): si salen dos resultados que
  // los dan, cuenta el mayor.
  const onConsume = {
    effects,
    removeStatuses: [...new Set(removeStatuses)],
    exhaustion,
    tempHp,
  };
  if (effects.length || onConsume.removeStatuses.length || exhaustion || tempHp) {
    foundry.utils.setProperty(itemData, `flags.${MODULE_FLAG}.onConsume`, onConsume);
  }

  return { applied, manual, effects, onConsume };
}

