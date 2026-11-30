import { MODULE_ID, LEGACY_MODULE_ID } from "./module-id.js";
import { IMPORTABLE_SETTINGS } from "./settings.js";
import { getPotion } from "./potions-catalog.js";
import { normalizeDrinkActivation } from "./potion-automation.js";

/**
 * CÓDIGO PUENTE entre La Taberna de las Apuestas 1.2.1 y el Taller 1.0.0.
 *
 * Hasta la 1.2.1 el Taller vivía dentro de La Taberna: sus ajustes estaban
 * guardados bajo `taberna-apuestas.*` y las pociones elaboradas llevaban sus
 * datos en `flags.taberna-apuestas`. Este fichero hace la transición:
 *
 * 1. Copia, una sola vez, los ajustes del Taller que el GM tenía en La Taberna.
 * 2. Convierte las pociones de las fichas de los jugadores al espacio de flags
 *    del Taller, y de paso les corrige la activación a acción adicional.
 *
 * TODO lo de aquí se retira en la versión siguiente a la 1.0.0, junto con la
 * lectura de flags antiguos de potion-consumption.js y la macro de conversión.
 */

const DEFAULT_PLAYERS_FOLDER = "Jugadores";

/** Escapa texto para meterlo en el HTML de los diálogos (nombres de fichas). */
function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/* ------------------------------------------------------------------ */
/*  1. Ajustes                                                         */
/* ------------------------------------------------------------------ */

/**
 * Lee un ajuste de mundo de otro módulo directamente del almacén, sin que
 * ese módulo tenga que estar activo ni haberlo registrado.
 * @returns {{found: boolean, value?: any}}
 */
function readRawWorldSetting(moduleId, key) {
  const storage = game.settings?.storage?.get?.("world");
  const fullKey = `${moduleId}.${key}`;
  const doc =
    (typeof storage?.getSetting === "function" ? storage.getSetting(fullKey) : null) ??
    storage?.find?.((s) => s.key === fullKey);
  if (!doc) return { found: false };
  const raw = doc.value ?? doc._source?.value;
  if (typeof raw !== "string") return { found: true, value: raw };
  try {
    return { found: true, value: JSON.parse(raw) };
  } catch {
    return { found: true, value: raw };
  }
}

/**
 * Copia al Taller los ajustes que el GM tenía en La Taberna 1.2.1. Solo una
 * vez por mundo y solo en el cliente de un GM. Los ajustes que el GM no tocó
 * no existen en el almacén y se quedan con el valor por defecto del Taller.
 */
export async function importLegacySettings() {
  if (!game.user?.isGM) return null;
  if (game.settings.get(MODULE_ID, "legacySettingsImported")) return null;

  const imported = [];
  for (const key of IMPORTABLE_SETTINGS) {
    const { found, value } = readRawWorldSetting(LEGACY_MODULE_ID, key);
    if (!found || value === undefined || value === null) continue;
    try {
      await game.settings.set(MODULE_ID, key, value);
      imported.push(key);
    } catch (err) {
      console.warn(`Taller de Pociones | No se pudo copiar el ajuste "${key}" de La Taberna:`, err);
    }
  }
  await game.settings.set(MODULE_ID, "legacySettingsImported", true);

  if (imported.length) {
    console.log("Taller de Pociones | Ajustes copiados de La Taberna de las Apuestas:", imported);
    ui.notifications.info(
      `Taller de Pociones: se han copiado ${imported.length} ajuste(s) que tenías en La Taberna de las Apuestas.`
    );
    // Quien tuviera guardado el compendio de origen antiguo (solo el SRD de
    // 2014) se queda con él. Se avisa una vez: cambiarlo es decisión del GM.
    if (imported.includes("itemPacks")) {
      const packs = String(game.settings.get(MODULE_ID, "itemPacks") ?? "");
      if (!packs.split(",").map((p) => p.trim()).includes("dnd5e.equipment24")) {
        ui.notifications.warn(
          'Taller de Pociones: tus compendios de origen no incluyen el de reglas de 2024 ("Equipment", ' +
            "dnd5e.equipment24). Puedes añadirlo en los ajustes del módulo → Compendios de origen.",
          { permanent: true }
        );
      }
    }
  }
  return imported;
}

/* ------------------------------------------------------------------ */
/*  2. Conversión de pociones                                          */
/* ------------------------------------------------------------------ */

/** La carpeta de actores de los jugadores: "Jugadores", o la que elija el GM. */
async function resolvePlayersFolder(folderId) {
  const actorFolders = game.folders.filter((f) => f.type === "Actor");
  if (folderId) return actorFolders.find((f) => f.id === folderId) ?? null;

  const byName = actorFolders.find((f) => f.name === DEFAULT_PLAYERS_FOLDER);
  if (byName) return byName;

  // Buscar por nombre falla si alguien la renombra: entonces se pregunta.
  if (!actorFolders.length) {
    ui.notifications.warn("No hay ninguna carpeta de actores en este mundo: no hay nada que convertir.");
    return null;
  }
  const options = actorFolders
    .map((f) => `<option value="${f.id}">${esc(f.name)}</option>`)
    .join("");
  const chosen = await foundry.applications.api.DialogV2.prompt({
    window: { title: "¿Dónde están las fichas de los jugadores?" },
    content:
      `<p>No encuentro la carpeta de actores <strong>"${DEFAULT_PLAYERS_FOLDER}"</strong>. ` +
      "Elige la carpeta que contiene las fichas de los jugadores (se recorren también sus subcarpetas).</p>" +
      `<div class="form-group"><select name="folderId">${options}</select></div>`,
    ok: { label: "Usar esta carpeta", callback: (_event, button) => button.form.elements.folderId.value },
    rejectClose: false,
  });
  return chosen ? actorFolders.find((f) => f.id === chosen) ?? null : null;
}

/** Actores de la carpeta y de todas sus subcarpetas. */
function actorsInFolder(folder) {
  const ids = new Set([folder.id]);
  const subfolders =
    typeof folder.getSubfolders === "function"
      ? folder.getSubfolders(true)
      : game.folders.filter((f) => f.type === "Actor" && f.ancestors?.some?.((a) => a.id === folder.id));
  for (const sub of subfolders) ids.add(sub.id);
  return game.actors.filter((a) => ids.has(a.folder?.id ?? a.folder));
}

/** ¿Lleva datos de una poción elaborada con La Taberna? (lectura en bruto) */
function legacyItemData(item) {
  const legacy = item.flags?.[LEGACY_MODULE_ID];
  if (!legacy || (!legacy.crafted && !legacy.onConsume)) return null;
  // Ya convertida en una pasada en la que Foundry no dejó borrar las flags
  // antiguas (ver safeUpdate): no se vuelve a contar.
  const current = item.flags?.[MODULE_ID];
  if (current?.crafted || current?.onConsume) return null;
  return legacy;
}

/** Cambios de activación (acción → acción adicional) que necesita un objeto. */
function activationChanges(item, potion) {
  const data = item.toObject();
  const before = new Map(
    Object.entries(data.system?.activities ?? {}).map(([k, v]) => [k, v?.activation?.type])
  );
  normalizeDrinkActivation(data, potion);
  const changes = {};
  for (const [key, value] of Object.entries(data.system?.activities ?? {})) {
    if (before.get(key) !== value?.activation?.type) {
      changes[`system.activities.${key}.activation.type`] = value.activation.type;
    }
  }
  return changes;
}

/**
 * Recorre las fichas y prepara (o aplica) la conversión.
 *
 * @param {object} [options]
 * @param {boolean} [options.dryRun=true] - Solo informar, sin tocar nada.
 * @param {string} [options.folderId] - Carpeta concreta en vez de "Jugadores".
 */
export async function convertLegacyPotions({ dryRun = true, folderId = null } = {}) {
  if (!game.user?.isGM) {
    ui.notifications.warn("Solo el GM puede convertir las pociones de La Taberna.");
    return null;
  }
  const folder = await resolvePlayersFolder(folderId);
  if (!folder) return null;

  const report = {
    dryRun,
    folder: folder.name,
    folderId: folder.id,
    actors: [],
    totals: { potions: 0, activations: 0, effects: 0, quickDrink: 0, failed: 0 },
  };

  for (const actor of actorsInFolder(folder)) {
    const entry = { actor: actor.name, potions: [], effects: 0, quickDrink: [], failed: [] };
    const itemUpdates = [];

    for (const item of actor.items) {
      const legacy = legacyItemData(item);
      if (!legacy) continue;
      const potion = getPotion(legacy.crafted?.potionId) ?? null;
      const current = item.flags?.[MODULE_ID] ?? {};
      const update = {
        _id: item.id,
        [`flags.${MODULE_ID}`]: {
          ...(legacy.crafted ? { crafted: { ...legacy.crafted, convertedFrom: LEGACY_MODULE_ID } } : {}),
          ...(legacy.onConsume ? { onConsume: legacy.onConsume } : {}),
          ...current,
        },
        [`flags.-=${LEGACY_MODULE_ID}`]: null,
        ...activationChanges(item, potion),
      };
      const activationCount = Object.keys(update).filter((k) => k.startsWith("system.activities.")).length;
      itemUpdates.push(update);
      entry.potions.push(activationCount ? `${item.name} (→ acción adicional)` : item.name);
      report.totals.activations += activationCount;

      // Pendiente de decidir: las que sacaron "De trago rápido" sobre una
      // poción de 2014 quedaron en acción adicional y no subieron a reacción.
      // No se suben solas; se listan para que el GM decida.
      if ((legacy.crafted?.effects ?? []).includes("De trago rápido")) entry.quickDrink.push(item.name);
    }

    const effectUpdates = actor.effects
      .filter((e) => e.flags?.[LEGACY_MODULE_ID]?.fromCrafting && !e.flags?.[MODULE_ID]?.fromCrafting)
      .map((e) => ({
        _id: e.id,
        [`flags.${MODULE_ID}.fromCrafting`]: true,
        [`flags.-=${LEGACY_MODULE_ID}`]: null,
      }));
    entry.effects = effectUpdates.length;

    if (!itemUpdates.length && !effectUpdates.length) continue;

    if (!dryRun) {
      if (itemUpdates.length && !(await safeUpdate(actor, "Item", itemUpdates))) {
        entry.failed.push("pociones");
      }
      if (effectUpdates.length && !(await safeUpdate(actor, "ActiveEffect", effectUpdates))) {
        entry.failed.push("efectos activos");
      }
    }

    report.actors.push(entry);
    report.totals.potions += entry.potions.length;
    report.totals.effects += entry.effects;
    report.totals.quickDrink += entry.quickDrink.length;
    report.totals.failed += entry.failed.length;
  }

  console.log(`Taller de Pociones | conversión${dryRun ? " (prueba)" : ""}:`, report);
  return report;
}

/**
 * Actualiza documentos incrustados. Si la versión de Foundry no acepta la
 * sintaxis de borrado `-=` para las flags antiguas, se reintenta sin borrar:
 * la poción queda convertida igual (el Taller lee primero sus propias flags)
 * y las antiguas se quedan como restos inofensivos.
 */
async function safeUpdate(actor, documentName, updates) {
  try {
    await actor.updateEmbeddedDocuments(documentName, updates);
    return true;
  } catch (err) {
    console.warn(`Taller de Pociones | Reintento sin borrar las flags antiguas en ${actor.name}:`, err);
    const withoutDeletion = updates.map((u) => {
      const copy = { ...u };
      delete copy[`flags.-=${LEGACY_MODULE_ID}`];
      return copy;
    });
    try {
      await actor.updateEmbeddedDocuments(documentName, withoutDeletion);
      return true;
    } catch (err2) {
      console.error(`Taller de Pociones | No se pudo convertir ${documentName} de ${actor.name}:`, err2);
      return false;
    }
  }
}

/** HTML del informe, para los diálogos de la macro. */
function reportHtml(report) {
  const t = report.totals;
  if (!report.actors.length) {
    return `<p>No hay pociones de La Taberna que convertir en la carpeta <strong>${esc(report.folder)}</strong>.</p>`;
  }
  const rows = report.actors
    .map((a) => {
      const bits = [];
      if (a.potions.length) bits.push(`${a.potions.length} poción(es): ${a.potions.map(esc).join(", ")}`);
      if (a.effects) bits.push(`${a.effects} efecto(s) activo(s)`);
      if (a.quickDrink.length) bits.push(`<em>con "De trago rápido": ${a.quickDrink.map(esc).join(", ")}</em>`);
      if (a.failed.length) bits.push(`<strong>falló: ${a.failed.join(", ")}</strong>`);
      return `<li><strong>${esc(a.actor)}</strong> — ${bits.join(" · ")}</li>`;
    })
    .join("");
  const quick = t.quickDrink
    ? `<p class="hint">${t.quickDrink} poción(es) sacaron "De trago rápido" sobre el compendio antiguo y se quedaron ` +
      "en acción adicional en vez de subir a reacción. La conversión <strong>no</strong> las sube: si quieres, " +
      "cambia su activación a mano.</p>"
    : "";
  return (
    `<p>Carpeta: <strong>${esc(report.folder)}</strong> (y subcarpetas). ` +
    `${t.potions} poción(es), ${t.activations} activación(es) a acción adicional, ${t.effects} efecto(s) activo(s).</p>` +
    `<ul>${rows}</ul>${quick}`
  );
}

/**
 * Lo que ejecuta la macro: pasada de prueba, confirmación y conversión real.
 */
export async function runLegacyConversion({ folderId = null } = {}) {
  const preview = await convertLegacyPotions({ dryRun: true, folderId });
  if (!preview) return null;

  if (!preview.actors.length) {
    await foundry.applications.api.DialogV2.prompt({
      window: { title: "Convertir pociones de La Taberna" },
      content: reportHtml(preview),
      rejectClose: false,
    });
    return preview;
  }

  const go = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Convertir pociones de La Taberna — prueba" },
    content:
      "<p><strong>Esto es una pasada de prueba: todavía no se ha cambiado nada.</strong></p>" +
      reportHtml(preview) +
      "<p>Antes de convertir, haz una <strong>copia de seguridad del mundo</strong>. ¿Convierto ahora?</p>",
    rejectClose: false,
  });
  if (!go) return preview;

  const done = await convertLegacyPotions({ dryRun: false, folderId: preview.folderId });
  await foundry.applications.api.DialogV2.prompt({
    window: { title: "Convertir pociones de La Taberna — hecho" },
    content: reportHtml(done),
    rejectClose: false,
  });
  if (done?.totals.failed) {
    ui.notifications.warn("Algunas fichas no se pudieron convertir. Detalle en la consola (F12).");
  } else {
    ui.notifications.info(`Conversión terminada: ${done?.totals.potions ?? 0} poción(es).`);
  }
  return done;
}
