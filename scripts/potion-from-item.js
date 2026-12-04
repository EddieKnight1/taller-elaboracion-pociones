/**
 * Lee un objeto de dnd5e (el que el GM arrastra al editor) y saca de él los
 * datos de una poción del Taller. No importa nada de Foundry: recibe los datos
 * del objeto (`toObject()`) y su UUID, y se puede probar con los compendios
 * reales de dnd5e fuera de Foundry.
 *
 * Lo que se deduce es una propuesta: el editor lo enseña y el GM lo corrige
 * antes de guardar. Lo que no se puede deducir con seguridad (la categoría de
 * una poción sin curación ni daño, la CD de una poción legendaria) se marca
 * en `notes` para que el editor lo diga.
 */

import { RARITIES } from "./potions-catalog.js";
import { drinkActivity } from "./potion-automation.js";
import { MODULE_ID } from "./module-id.js";

function activitiesOf(itemData) {
  const activities = itemData?.system?.activities;
  if (!activities || typeof activities !== "object") return [];
  return Object.values(activities).filter(Boolean);
}

/** `Compendium.<paquete>.<nombre>.Item.<id>` → { pack: "<paquete>.<nombre>", id }. */
export function parseCompendiumUuid(uuid) {
  const match = /^Compendium\.([^.]+\.[^.]+)\.(?:Item\.)?([^.]+)$/.exec(String(uuid ?? ""));
  return match ? { pack: match[1], id: match[2] } : null;
}

/**
 * @param {object} itemData - Datos del objeto (toObject()).
 * @param {string} uuid - UUID del objeto.
 * @param {object} [options]
 * @param {(type: string) => string} [options.damageLabel] - Nombre en español
 *   de un tipo de daño de dnd5e ("fire" → "fuego").
 * @returns {{potion: object, notes: string[], isPotion: boolean}}
 */
export function potionFromItem(itemData, uuid, { damageLabel = (t) => t } = {}) {
  const notes = [];
  const system = itemData?.system ?? {};
  const activities = activitiesOf(itemData);
  const isPotion = itemData?.type === "consumable" && system.type?.value === "potion";
  if (!isPotion) notes.push("El objeto no es un consumible de tipo poción. Puedes usarlo igualmente.");

  // Rareza: el Taller solo tiene CD y coste para las cuatro primeras de dnd5e
  // (common, uncommon, rare, veryRare). Legendaria y artefacto se tratan como
  // muy raras y el GM tiene que fijar CD y coste a mano. Un objeto sin rareza
  // (mundano: antitoxina, aceite de lámpara) se propone como común.
  let rarity = system.rarity;
  let sourceRarity = null;
  if (!RARITIES[rarity]) {
    if (rarity && rarity !== "mundane") {
      sourceRarity = rarity;
      rarity = "veryRare";
      notes.push(`El objeto es de rareza "${sourceRarity}", que el Taller no tiene: queda como muy rara y tienes que fijar su CD y su coste.`);
    } else {
      rarity = "common";
      notes.push("El objeto no es mágico (no tiene rareza): se propone como común. Revísalo.");
    }
  }

  // Categoría: curación si cura con dados o sin ellos, ofensiva si hace daño.
  // El resto (mejora, resistencia, utilidad) no se puede saber leyendo el
  // objeto: se propone Utilidad y se avisa.
  const heal = activities.find((a) => a.type === "heal" && a.healing);
  const damagePart = activities.flatMap((a) => a.damage?.parts ?? []).find((p) => p && (p.number || p.custom?.formula));
  let category = "UTL";
  let categoryGuessed = false;
  if (heal) {
    category = "CUR";
    categoryGuessed = true;
    notes.push("Tiene una actividad de curación: se propone Curación. Revísalo (la Poción de heroísmo, por ejemplo, cura PG temporales y en el Taller es de Mejora).");
  } else if (damagePart) {
    category = "OFE";
    categoryGuessed = true;
    notes.push("Hace daño: se propone Ofensiva. Revísalo.");
  } else {
    notes.push("No cura ni hace daño: se propone Utilidad. Elige Mejora o Resistencia si encaja mejor; la categoría decide las tablas.");
  }

  const potion = {
    name: itemData?.name ?? "Poción nueva",
    rarity,
    sourceRarity,
    category,
    dc: null,
    cost: null,
    blurb: "",
    sourceUuid: uuid ?? null,
    identifiers: system.identifier ? [system.identifier] : [],
    srdNames: itemData?.name ? [itemData.name] : [],
    sourceIds: {},
    hasDice: true,
    noDrink: false,
    damageType: null,
    drinkActivity: null,
  };

  const parsed = parseCompendiumUuid(uuid);
  if (parsed) potion.sourceIds[parsed.pack] = parsed.id;

  // Las tablas de curación tienen variantes para pociones sin dados (Elixir
  // de salud): si cura pero no tira dados, se marca.
  if (heal) {
    const h = heal.healing;
    potion.hasDice = !!(Number(h.number) > 0 && h.denomination) || !!h.custom?.formula?.match?.(/d\d/);
  }

  if (damagePart?.types?.length) potion.damageType = damageLabel(damagePart.types[0]);

  // Lo que no se bebe: los aceites (dnd5e los da como poción). No hay un campo
  // que lo diga, así que se mira el identificador y el nombre.
  const identifier = String(system.identifier ?? "");
  if (/^oil-/.test(identifier) || /\b(oil|aceite)\b/i.test(potion.name)) {
    potion.noDrink = true;
    notes.push("Parece un aceite: se marca como \"no se bebe\" y no se pasa a acción adicional.");
  }

  // La actividad de beber, para que *De reflejo* sepa cuál subir a reacción.
  // Solo se guarda si hay más de una actividad: con una no hace falta.
  if (activities.length > 1 && !potion.noDrink) {
    const drink = drinkActivity(itemData);
    if (drink) potion.drinkActivity = drink.value?._id ?? drink.key;
    else notes.push("Tiene varias actividades y no se sabe cuál es la de beber: *De reflejo* quedará como \"aplícalo a mano\".");
  }

  return { potion, notes, isPotion, categoryGuessed };
}

/**
 * ¿Ya hay en el Taller una poción de este objeto? Por la bandera del
 * compendio del mundo, por UUID, por `_id` en su compendio o por
 * identificador de dnd5e, en ese orden.
 * @returns {object|null} la poción encontrada
 */
export function findDuplicate(potions, itemData, uuid) {
  const parsed = parseCompendiumUuid(uuid);
  const identifier = itemData?.system?.identifier;
  const catalogId = itemData?.flags?.[MODULE_ID]?.catalog?.id;
  return (
    (catalogId ? potions.find((p) => p.id === catalogId) : null) ??
    potions.find((p) => p.sourceUuid && p.sourceUuid === uuid) ??
    (parsed ? potions.find((p) => p.sourceIds?.[parsed.pack] === parsed.id) : null) ??
    (identifier ? potions.find((p) => (p.identifiers ?? []).includes(identifier)) : null) ??
    null
  );
}
