import { getSetting } from "./settings.js";
import { RARITIES } from "./potions-catalog.js";
import { searchPacks } from "./item-sources.js";
import { automateOutcomes, normalizeDrinkActivation } from "./potion-automation.js";
import { MODULE_ID } from "./module-id.js";
import { findInWorldCompendium } from "./world-compendium.js";
import { applyCraftedPrice } from "./potion-price.js";

/**
 * Crea en la ficha del jugador la poción resultante de una elaboración.
 *
 * El módulo NO distribuye pociones propias: clona el objeto original del
 * compendio del sistema dnd5e y le añade lo que haya salido en las tablas. Así
 * el objeto siempre coincide con la versión de dnd5e que tenga cada mesa, y no
 * hay que mantener copias nuestras que se queden viejas. El compendio de
 * pociones del mundo (world-compendium.js) también se genera a partir de
 * dnd5e, en la propia mesa.
 *
 * Del clon se modifican el nombre, la descripción, la cantidad y la
 * activación (siempre acción adicional, ver normalizeDrinkActivation), y además se
 * intenta aplicar de verdad lo que haya salido en las tablas (ver
 * potion-automation.js): coste de activación, dados de curación o daño,
 * duración, y efectos activos para los puntos de golpe temporales o las
 * condiciones. Lo que no se puede automatizar queda escrito y marcado como
 * "aplícalo a mano", para que se vea de un vistazo qué hace el objeto solo y
 * qué no.
 */

function normalize(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Busca la poción del catálogo.
 *
 * 1. Primero en el compendio de pociones del mundo, si el GM lo ha generado
 *    (ver world-compendium.js). Ahí se busca por la bandera del catálogo y no
 *    por nombre, para que el GM pueda renombrar la poción sin romper nada.
 * 2. Después en los compendios configurados, en orden: gana el primero que la
 *    tenga (ver findSourceInPacks).
 * @returns {Promise<Item|null>}
 */
export async function findSourceItem(potion) {
  const fromWorld = await findInWorldCompendium(potion);
  if (fromWorld) return fromWorld;
  return findCatalogSource(potion);
}

/**
 * El objeto de origen de una poción SIN mirar el compendio del mundo: el que
 * el GM haya fijado en el editor (arrastrándolo, `sourceUuid`) y, si no hay o
 * ya no existe, la búsqueda en los compendios configurados. Lo usan también
 * la generación del compendio del mundo y el editor.
 * @returns {Promise<Item|null>}
 */
export async function findCatalogSource(potion) {
  if (potion?.sourceUuid) {
    try {
      const doc = await fromUuid(potion.sourceUuid);
      if (doc?.documentName === "Item" || doc instanceof Item) return doc;
    } catch (err) {
      console.warn(`Taller de Pociones | No se pudo cargar el origen fijado de ${potion.name} (${potion.sourceUuid}):`, err);
    }
    console.warn(
      `Taller de Pociones | El objeto de origen fijado para ${potion.name} ya no existe ` +
        `(${potion.sourceUuid}); se busca en los compendios configurados.`
    );
  }
  return findSourceInPacks(potion);
}

/**
 * Paso 2 de findSourceItem: solo los compendios configurados.
 *
 * Dentro de cada compendio se prueba, por este orden, el `_id` conocido
 * (`sourceIds`), el `system.identifier` (`identifiers`) y por último el nombre
 * (`srdNames`). El nombre va el último porque es lo único que cambian las
 * traducciones de compendios: con una traducción activa, el índice de
 * `dnd5e.equipment24` llama a la Poción de leer la mente "Poción de lectura de
 * mentes", y la búsqueda solo por nombre no la encontraba (bug de la 1.0.0).
 *
 * El orden de los compendios se respeta: no se mira el segundo hasta haber
 * probado las tres pistas en el primero, porque el orden es lo que decide el
 * GM en "Compendios de origen".
 *
 * Si un mismo compendio tiene dos objetos que encajan (dnd5e 6 trae dos
 * "Potion of Healing" en `equipment24`, la del DMG y la del equipo de
 * aventurero del PHB, y las dos con el mismo identificador), se prefiere la
 * que sea una poción mágica con rareza, y a igualdad la de `_id` menor, para
 * que la elección no dependa del orden en que llegue el índice.
 * @returns {Promise<Item|null>}
 */
export async function findSourceInPacks(potion) {
  for (const pack of searchPacks()) {
    let index;
    try {
      index = await pack.getIndex({ fields: ["system.rarity", "system.type.value", "system.identifier"] });
    } catch (err) {
      console.warn(`Taller de Pociones | No se pudo leer el índice de ${pack.collection}:`, err);
      continue;
    }
    for (const entry of candidateEntries(potion, pack.collection, index)) {
      try {
        const doc = await pack.getDocument(entry._id);
        if (doc) return doc;
      } catch (err) {
        console.warn(`Taller de Pociones | No se pudo cargar ${entry.name} de ${pack.collection}:`, err);
      }
    }
  }
  return null;
}

/**
 * Entradas del índice que encajan con la poción, de la pista más fiable a la
 * menos. Función pura (sin Foundry) para poder probarla con índices reales.
 * @param {object} potion - Entrada del catálogo.
 * @param {string} collection - Id del compendio (p. ej. "dnd5e.equipment24").
 * @param {Iterable<object>} index - Entradas del índice del compendio.
 * @returns {object[]}
 */
export function candidateEntries(potion, collection, index) {
  const entries = [...(index ?? [])];
  const found = [];
  const push = (entry) => {
    if (entry && !found.includes(entry)) found.push(entry);
  };

  // 1. Por `_id`.
  const knownId = potion.sourceIds?.[collection];
  if (knownId) push(entries.find((e) => e._id === knownId));

  // 2. Por `system.identifier`.
  for (const identifier of potion.identifiers ?? []) {
    entries
      .filter((e) => e.system?.identifier === identifier)
      .sort(preferMagicPotion)
      .forEach(push);
  }

  // 3. Por nombre. El orden de srdNames es el de preferencia.
  for (const name of (potion.srdNames ?? []).map(normalize)) {
    entries
      .filter((e) => normalize(e.name) === name)
      .sort(preferMagicPotion)
      .forEach(push);
  }

  return found;
}

/** Orden de preferencia entre homónimos de un mismo compendio. */
function preferMagicPotion(a, b) {
  const score = (e) =>
    (e.system?.type?.value === "potion" ? 2 : 0) + (e.system?.rarity && e.system.rarity !== "mundane" ? 1 : 0);
  return score(b) - score(a) || String(a._id).localeCompare(String(b._id));
}

/** Bloque HTML con lo que ha salido en las tablas, para añadir a la descripción. */
function craftingBlock(game_, automation, price) {
  const potion = game_.potion;
  const rarity = RARITIES[potion.rarity];
  const rows = [];

  rows.push(
    `<p><em>Elaborada artesanalmente — ${game_.qualityLabel} ` +
      `(${game_.successes} de 3 éxitos, CD ${game_.dc}, ${rarity.label}).</em></p>`
  );

  if (price) {
    rows.push(
      `<p><em>Valorada en ${price.value} gp: una pieza casera de esta calidad vale ` +
        `${formatMultiplier(price.quality)} lo que costó elaborarla (${price.cost} gp).</em></p>`
    );
  }

  const manual = new Set(automation?.manual ?? []);
  const mark = (entry) =>
    manual.has(entry.label)
      ? ` <em class="taller-manual">(aplícalo a mano)</em>`
      : "";

  // La automatización puede haber reescrito el texto (y la etiqueta) de un
  // resultado al saber qué pudo aplicar de verdad sobre este objeto concreto.
  const shown = (e) => ({ label: e.appliedLabel ?? e.label, text: e.appliedText ?? e.text });

  if (game_.effects.length) {
    rows.push("<p><strong>Efectos adicionales</strong></p><ul>");
    for (const e of game_.effects) {
      const v = shown(e);
      rows.push(`<li><strong>${v.label}:</strong> ${v.text}${mark(e)}</li>`);
    }
    rows.push("</ul>");
  }
  if (game_.drawbacks.length) {
    rows.push("<p><strong>Inconvenientes</strong></p><ul>");
    for (const dw of game_.drawbacks) {
      const v = shown(dw);
      rows.push(`<li><strong>${v.label}:</strong> ${v.text}${mark(dw)}</li>`);
    }
    rows.push("</ul>");
  }
  if (game_.mishaps.length) {
    rows.push("<p><strong>Percances durante la elaboración</strong></p><ul>");
    for (const m of game_.mishaps) rows.push(`<li><strong>${m.label}:</strong> ${m.text}</li>`);
    rows.push("</ul>");
  }

  return `<hr /><div class="taller-craft-note">${rows.join("")}</div>`;
}

function formatMultiplier(multiplier) {
  if (multiplier === 1) return "exactamente";
  const text = String(multiplier).replace(".", ",");
  return `${text} veces`;
}

const QUALITY_SUFFIX = {
  perfect: "perfecta",
  standard: null, // una poción estándar es la poción de siempre: no se le cambia el nombre
  weak: "débil",
};

/**
 * Crea el objeto en la ficha. Devuelve un resumen de lo ocurrido para que la
 * ventana del juego y el mensaje de chat sepan qué contar.
 */
export async function grantCraftedPotion(actor, craftGame) {
  const potion = craftGame.potion;
  if (craftGame.quality === "failed") return { created: false, reason: "failed" };
  if (!actor) return { created: false, reason: "noActor" };

  const source = await findSourceItem(potion);
  if (!source) {
    return { created: false, reason: "notFound", searched: potion.srdNames, potionName: potion.name };
  }

  const data = source.toObject();
  delete data._id;
  // Lo que viene del compendio del mundo lleva su bandera de catálogo: la
  // poción elaborada no es una entrada del catálogo, así que no se la queda.
  if (data.flags?.[MODULE_ID]) delete data.flags[MODULE_ID].catalog;

  const suffix = QUALITY_SUFFIX[craftGame.quality];
  data.name = suffix ? `${source.name} (${suffix})` : source.name;

  // Beber una poción es una acción adicional (regla general del SRD 5.2.1),
  // venga como venga del compendio. Va ANTES de las tablas: "De reflejo" sube
  // de acción adicional a reacción, y necesita partir de acción adicional.
  // No depende del ajuste de automatización: no es un efecto de las tablas,
  // es la regla base de la poción.
  normalizeDrinkActivation(data, potion);

  // Primero se intenta que el objeto HAGA lo que dicen las tablas; después se
  // escribe la descripción, que ya sabe qué quedó automatizado y qué no.
  const outcomes = [...craftGame.effects, ...craftGame.drawbacks];
  const automation = getSetting("automatePotionEffects")
    ? automateOutcomes(data, outcomes, potion)
    : { applied: [], manual: outcomes.map((o) => o.label), effects: [] };

  // El precio se fija a partir del coste de elaboración, NO se hereda del
  // compendio de origen (ver potion-price.js para el porqué).
  const price = applyCraftedPrice(data, craftGame);

  const description = data.system?.description?.value ?? "";
  foundry.utils.setProperty(
    data,
    "system.description.value",
    description + craftingBlock(craftGame, automation, price)
  );
  foundry.utils.setProperty(data, "system.quantity", craftGame.resultQuantity);

  // Rastro de dónde salió este objeto, por si el DM quiere auditarlo después.
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.crafted`, {
    potionId: potion.id,
    quality: craftGame.quality,
    successes: craftGame.successes,
    dc: craftGame.dc,
    effects: craftGame.effects.map((e) => e.label),
    drawbacks: craftGame.drawbacks.map((dw) => dw.label),
    automated: automation.applied,
    manual: automation.manual,
    price: price?.value ?? null,
    sourceUuid: source.uuid,
    craftedAt: Date.now(),
  });

  try {
    const [created] = await actor.createEmbeddedDocuments("Item", [data]);
    return {
      created: true, item: created, name: data.name,
      quantity: craftGame.resultQuantity,
      source: source.pack ?? null,
      automated: automation.applied,
      manual: automation.manual,
      price: price?.value ?? null,
    };
  } catch (err) {
    console.error("Taller de Pociones | No se pudo crear la poción en la ficha:", err);
    return { created: false, reason: "error", error: err.message };
  }
}
