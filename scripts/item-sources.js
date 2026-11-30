import { MODULE_ID, getSetting } from "./settings.js";
import { worldPotionPack } from "./world-compendium.js";

/**
 * De dónde se clonan las pociones originales.
 *
 * No basta con un solo compendio: el del sistema dnd5e no trae todas las
 * pociones del catálogo (la Poción de escalada, por ejemplo, falta), y mucha
 * gente tiene módulos de objetos con las que faltan. Por eso esto es una
 * LISTA ORDENADA de compendios: se busca en el primero, luego en el segundo,
 * y así. El primero que tenga la poción gana, de modo que el orden sirve
 * también para decidir qué versión de un objeto duplicado se prefiere.
 *
 * La lista se guarda como una cadena de colecciones separadas por comas
 * (p.ej. "dnd5e.equipment24,dnd5e.items,dnd-item-compendium-by-gwill.items") y se edita desde
 * la pantalla "Pociones: compendios de origen" de los ajustes.
 */

/**
 * Por defecto, primero el compendio de reglas de 2024 de dnd5e ("Equipment",
 * `dnd5e.equipment24`) y después el SRD de 2014 (`dnd5e.items`), que tiene
 * alguna poción que el de 2024 no trae. Da igual de cuál salga: la activación
 * se corrige siempre a acción adicional (normalizeDrinkActivation).
 */
export const DEFAULT_ITEM_PACKS = ["dnd5e.equipment24", "dnd5e.items"];

export function parsePackList(raw) {
  return String(raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Las colecciones configuradas, en orden, tal cual están guardadas. */
export function configuredPackIds() {
  const list = parsePackList(getSetting("itemPacks"));
  return list.length ? list : [...DEFAULT_ITEM_PACKS];
}

/** Todos los compendios de objetos del mundo, para pintarlos en el menú. */
export function availableItemPacks() {
  return game.packs
    .filter((p) => p.documentName === "Item")
    .map((p) => ({
      id: p.collection,
      label: p.metadata.label,
      origin: originLabel(p),
    }));
}

function originLabel(pack) {
  switch (pack.metadata.packageType) {
    case "system": return "Sistema";
    case "module": return `Módulo: ${pack.metadata.packageName}`;
    case "world": return "Mundo";
    default: return pack.metadata.packageType ?? "";
  }
}

/**
 * Compendios en los que buscar, en orden de preferencia. Los configurados
 * primero; después, si el ajuste lo permite, el resto de compendios de
 * objetos disponibles como red de seguridad.
 */
export function searchPacks() {
  const ordered = [];
  for (const id of configuredPackIds()) {
    const pack = game.packs.get(id);
    if (pack?.documentName === "Item") ordered.push(pack);
  }
  if (getSetting("searchAllItemPacks")) {
    const own = worldPotionPack();
    for (const pack of game.packs) {
      // El compendio del mundo ya se ha consultado antes, por bandera.
      if (pack === own) continue;
      if (pack.documentName === "Item" && !ordered.includes(pack)) ordered.push(pack);
    }
  }
  return ordered;
}

export async function savePackList(ids) {
  await game.settings.set(MODULE_ID, "itemPacks", ids.join(","));
}
