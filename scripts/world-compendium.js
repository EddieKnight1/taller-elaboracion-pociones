import { MODULE_ID, TEMPLATE_PATH } from "./module-id.js";
import { effectivePotions } from "./potion-config.js";
import { findCatalogSource } from "./potion-item.js";
import { normalizeDrinkActivation } from "./potion-automation.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Compendio de pociones del mundo.
 *
 * El módulo no distribuye un compendio ya construido (eso exige construir un
 * pack LevelDB fuera de Foundry). En su lugar, el GM lo genera desde el propio
 * Foundry: se crea un compendio de **mundo** y se llena con las pociones del
 * catálogo clonadas de los compendios de origen, ya corregidas (se beben como
 * acción adicional). El Taller lo usa como primer origen al elaborar.
 *
 * Por qué de mundo y no del módulo:
 *
 * - Su id es `world.taller-pociones`, que no depende del id del módulo. Una
 *   referencia por UUID a sus pociones sobrevive a renombrar o partir módulos.
 * - Lo que el GM edite ahí no se machaca al actualizar el módulo. Es la base
 *   del editor de pociones (1.0.2), que además puede fijar otro origen.
 * - El contenido sale del dnd5e instalado en cada mesa: no redistribuimos nada.
 *
 * Regenerarlo es seguro: cada poción lleva en una bandera su id del catálogo y
 * una huella de su contenido. Si al regenerar la huella no coincide, es que el
 * GM la ha editado, y no se toca salvo que se pida forzar.
 */

export const PACK_NAME = "taller-pociones";
export const PACK_ID = `world.${PACK_NAME}`;
const PACK_LABEL = "Taller: pociones";

/** Solo el rol Gamemaster (no el Asistente) puede generar o regenerar. */
export function isFullGamemaster(user = game.user) {
  return (user?.role ?? 0) >= CONST.USER_ROLES.GAMEMASTER;
}

/** El compendio del mundo, si existe. */
export function worldPotionPack() {
  return game.packs?.get(PACK_ID) ?? null;
}

/**
 * Busca una poción del catálogo en el compendio del mundo, por su bandera.
 * @returns {Promise<Item|null>}
 */
export async function findInWorldCompendium(potion) {
  const pack = worldPotionPack();
  if (!pack || !potion) return null;
  try {
    const index = await pack.getIndex({ fields: [`flags.${MODULE_ID}.catalog`] });
    const entry = index.find((e) => e.flags?.[MODULE_ID]?.catalog?.id === potion.id);
    if (!entry) return null;
    // Si el GM ha fijado en el editor otro objeto de origen y el compendio
    // todavía guarda la copia del anterior, esa copia ya no vale: se usa el
    // origen nuevo hasta que se pulse "Actualizar".
    const storedSource = entry.flags?.[MODULE_ID]?.catalog?.sourceUuid;
    if (potion.sourceUuid && storedSource && storedSource !== potion.sourceUuid) return null;
    return await pack.getDocument(entry._id);
  } catch (err) {
    console.warn("Taller de Pociones | No se pudo leer el compendio del mundo:", err);
    return null;
  }
}

/**
 * Huella del contenido de una poción: nombre, imagen, datos del sistema y
 * efectos (nombre, cambios, condiciones y duración). No incluye las banderas
 * (ahí vive la propia huella) ni las marcas de tiempo. djb2 en 32 bits: no es
 * criptográfica, solo detecta cambios.
 *
 * Desde la 1.0.1 los cambios de los efectos se leen de `system.changes`, que
 * es donde los guarda Foundry 14. La 1.0.0 leía `e.changes`, que en Foundry 14
 * no existe: si el GM solo tocaba los cambios o la duración de un efecto, la
 * huella no cambiaba y "Actualizar" pisaba su edición.
 */
export function contentHash(doc) {
  const data = typeof doc?.toObject === "function" ? doc.toObject() : doc;
  return djb2(JSON.stringify({
    name: data?.name,
    img: data?.img,
    system: data?.system,
    effects: (data?.effects ?? []).map((e) => ({
      name: e.name,
      changes: e.system?.changes ?? e.changes ?? [],
      statuses: e.statuses,
      duration: e.duration ?? null,
    })),
  }));
}

/**
 * Huella tal como la calculaba la 1.0.0. Solo sirve para reconocer las
 * huellas ya guardadas en compendios generados con esa versión: sin ella,
 * todas las pociones parecerían editadas por el GM y no se actualizarían
 * nunca. Ver matchesHash.
 */
function legacyContentHash(doc) {
  const data = typeof doc?.toObject === "function" ? doc.toObject() : doc;
  return djb2(JSON.stringify({
    name: data?.name,
    img: data?.img,
    system: data?.system,
    effects: (data?.effects ?? []).map((e) => ({ name: e.name, changes: e.changes, statuses: e.statuses })),
  }));
}

/** ¿La huella guardada corresponde a este contenido, con la fórmula nueva o la de la 1.0.0? */
function matchesHash(stored, doc) {
  return stored === contentHash(doc) || stored === legacyContentHash(doc);
}

function djb2(payload) {
  let hash = 5381;
  for (let i = 0; i < payload.length; i++) hash = ((hash << 5) + hash + payload.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(16);
}

async function ensurePack() {
  const existing = worldPotionPack();
  if (existing) return { pack: existing, created: false };

  const Collection = foundry.documents?.collections?.CompendiumCollection ?? globalThis.CompendiumCollection;
  if (typeof Collection?.createCompendium !== "function") {
    throw new Error("Esta versión de Foundry no ofrece CompendiumCollection.createCompendium.");
  }
  const pack = await Collection.createCompendium({ type: "Item", label: PACK_LABEL, name: PACK_NAME });

  // Asistentes y jugadores solo pueden mirar. Si la versión de Foundry no deja
  // configurarlo así, el compendio sigue siendo útil; se avisa en la consola.
  try {
    await pack.configure({
      ownership: { PLAYER: "OBSERVER", TRUSTED: "OBSERVER", ASSISTANT: "OBSERVER", GAMEMASTER: "OWNER" },
    });
  } catch (err) {
    console.warn("Taller de Pociones | No se pudieron fijar los permisos del compendio del mundo:", err);
  }
  return { pack, created: true };
}

/**
 * Genera o actualiza el compendio del mundo.
 *
 * @param {object} [options]
 * @param {boolean} [options.force=false] - Sobrescribir también las pociones
 *   que el GM haya editado a mano.
 * @returns {Promise<object|null>} Informe de lo hecho, o null si no se pudo.
 */
export async function generatePotionCompendium({ force = false } = {}) {
  if (!isFullGamemaster()) {
    ui.notifications.warn("Solo un usuario con rol Gamemaster puede generar el compendio de pociones.");
    return null;
  }

  const report = { created: [], updated: [], unchanged: [], keptEdited: [], notFound: [], failed: [], packCreated: false };

  let pack;
  try {
    const result = await ensurePack();
    pack = result.pack;
    report.packCreated = result.created;
  } catch (err) {
    console.error("Taller de Pociones | No se pudo crear el compendio del mundo:", err);
    ui.notifications.error(`No se pudo crear el compendio de pociones: ${err.message}`);
    return null;
  }

  const wasLocked = pack.locked;
  if (wasLocked) await pack.configure({ locked: false });

  try {
    const existing = await pack.getDocuments();
    const byCatalogId = new Map();
    for (const doc of existing) {
      const id = doc.getFlag(MODULE_ID, "catalog")?.id;
      if (id) byCatalogId.set(id, doc);
    }

    // Las pociones activas, con lo editado por el GM: las creadas en el editor
    // también entran, y las desactivadas no se generan (las que ya estén en el
    // compendio se dejan como están).
    for (const potion of effectivePotions({ includeDisabled: false })) {
      try {
        await syncOne(pack, potion, byCatalogId.get(potion.id) ?? null, { force, report });
      } catch (err) {
        console.error(`Taller de Pociones | Falló "${potion.name}" al generar el compendio:`, err);
        report.failed.push(potion.name);
      }
    }
  } finally {
    if (wasLocked) await pack.configure({ locked: true });
  }

  reportGeneration(report);
  return report;
}

async function syncOne(pack, potion, current, { force, report }) {
  const source = await findCatalogSource(potion);
  if (!source) {
    report.notFound.push(potion.name);
    return;
  }

  // Un origen que es el propio compendio del mundo no se clona sobre sí mismo.
  if (source.pack === pack.collection) {
    report.unchanged.push(current?.name ?? potion.name);
    return;
  }

  // El GM ha cambiado el objeto de origen en el editor: la copia que hay
  // se rehace aunque la hubiera editado, porque es de otro objeto.
  const changedSource = !!current && current.getFlag(MODULE_ID, "catalog")?.sourceUuid !== source.uuid && !!potion.sourceUuid;

  if (current && !force && !changedSource) {
    const stored = current.getFlag(MODULE_ID, "catalog")?.hash;
    if (stored && !matchesHash(stored, current)) {
      report.keptEdited.push(current.name);
      return;
    }
    // Huella de la 1.0.0: se pasa a la fórmula nueva para que, a partir de
    // ahora, también se detecten las ediciones en los cambios y la duración de
    // los efectos. Lo que el GM hubiera tocado ahí ANTES de actualizar no se
    // puede distinguir y se toma como contenido de partida.
    if (stored && stored !== contentHash(current)) {
      await current.setFlag(MODULE_ID, "catalog.hash", contentHash(current));
    }
  }

  const data = source.toObject();
  delete data._id;
  normalizeDrinkActivation(data, potion);
  // Huella de lo que sale del origen ya corregido. Si coincide con la de la
  // última generación, el origen no ha cambiado y no hay nada que hacer.
  const sourceHash = contentHash(data);
  const storedSource = current?.getFlag(MODULE_ID, "catalog")?.sourceHash;
  if (current && !force && !changedSource && (storedSource === sourceHash || storedSource === legacyContentHash(data))) {
    report.unchanged.push(current.name);
    return;
  }
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.catalog`, {
    id: potion.id,
    sourceUuid: source.uuid,
    generatedAt: Date.now(),
    sourceHash,
    hash: null,
  });

  let doc;
  if (current) {
    // Se recrea con el mismo _id para que su UUID no cambie: es más fiable que
    // un update, que no sustituye limpiamente actividades ni efectos.
    data._id = current.id;
    await current.delete();
    doc = await Item.implementation.create(data, { pack: pack.collection, keepId: true });
    report.updated.push(doc?.name ?? potion.name);
  } else {
    doc = await Item.implementation.create(data, { pack: pack.collection });
    report.created.push(doc?.name ?? potion.name);
  }

  // La huella se calcula sobre el documento ya guardado: el servidor puede
  // completar campos por defecto y la huella tiene que ser la de lo guardado.
  if (doc) await doc.setFlag(MODULE_ID, "catalog.hash", contentHash(doc));
}

function reportGeneration(report) {
  console.log("Taller de Pociones | compendio del mundo:", report);
  const bits = [];
  if (report.created.length) bits.push(`${report.created.length} creada(s)`);
  if (report.updated.length) bits.push(`${report.updated.length} actualizada(s)`);
  if (report.unchanged.length) bits.push(`${report.unchanged.length} sin cambios`);
  if (report.keptEdited.length) bits.push(`${report.keptEdited.length} editada(s) por el GM y respetada(s)`);
  const head = `Compendio "${PACK_LABEL}": ${bits.join(", ") || "nada que hacer"}.`;
  if (report.notFound.length || report.failed.length) {
    const missing = [...report.notFound, ...report.failed];
    ui.notifications.warn(`${head} No se pudieron generar: ${missing.join(", ")}. Detalle en la consola (F12).`);
  } else {
    ui.notifications.info(head);
  }
}

/* ------------------------------------------------------------------ */
/*  Ventana de ajustes                                                 */
/* ------------------------------------------------------------------ */

export class PotionCompendiumMenu extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "taller-world-compendium",
    tag: "div",
    classes: ["taller-window"],
    window: { title: "Compendio de pociones del mundo", icon: "fa-solid fa-box-archive", resizable: true },
    position: { width: 520, height: "auto" },
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/world-compendium.hbs` },
  };

  async _prepareContext() {
    const pack = worldPotionPack();
    let count = 0;
    if (pack) {
      try {
        count = (await pack.getIndex()).size;
      } catch {
        count = 0;
      }
    }
    return {
      exists: !!pack,
      packId: PACK_ID,
      label: PACK_LABEL,
      count,
      total: effectivePotions({ includeDisabled: false }).length,
      canGenerate: isFullGamemaster(),
      busy: !!this._busy,
    };
  }

  _onRender() {
    this.element.querySelector("[data-action='generate']")?.addEventListener("click", () => this._run(false));
    this.element.querySelector("[data-action='force']")?.addEventListener("click", () => this._run(true));
  }

  async _run(force) {
    if (this._busy) return;
    if (force) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Sobrescribir pociones editadas" },
        content:
          "<p>Se volverán a generar <strong>todas</strong> las pociones del compendio desde sus compendios " +
          "de origen, <strong>incluidas las que hayas editado a mano</strong>. Esos cambios se perderán.</p>" +
          "<p>¿Seguro?</p>",
      });
      if (!ok) return;
    }
    this._busy = true;
    this.render();
    try {
      await generatePotionCompendium({ force });
    } finally {
      this._busy = false;
      this.render();
    }
  }
}
