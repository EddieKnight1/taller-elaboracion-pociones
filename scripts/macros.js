import { MODULE_ID, LEGACY_MODULE_ID } from "./module-id.js";
import { availableCrafts } from "./workshop.js";

const FOLDER_NAME = "El Taller de Elaboración";
const HOTBAR_DONE_FLAG = "hotbarSeeded";

/**
 * Macros del Taller: creación, carpeta propia y limpieza.
 *
 * Mismas reglas que tenía La Taberna 1.2.1 (y por las mismas razones):
 * - Solo el GM crea, una sola copia compartida con permiso de observador.
 * - Cada macro se identifica por un flag con su clave, no por el nombre.
 * - Van en una carpeta propia.
 * - El hotbar se siembra una sola vez por usuario.
 *
 * Y una nueva, del split: las macros del Taller que creó La Taberna 1.2.1
 * (`game.tabernaApuestas.openWorkshop()`) se **adoptan** en vez de crear otras
 * nuevas. Así no cambian de hueco en el hotbar de nadie. La Taberna 1.3.0 las
 * deja en paz para que el Taller pueda adoptarlas.
 */

const OWNERSHIP = () => CONST.DOCUMENT_OWNERSHIP_LEVELS;

function macroPlan() {
  const plan = [];
  const crafts = availableCrafts();
  if (crafts.length) {
    plan.push({
      key: "portal:crafting",
      name: "Taller de Elaboración",
      icon: "icons/svg/lightning.svg",
      command: "game.tallerPociones.openWorkshop();",
      ownership: "OBSERVER",
    });
    // Una macro por elaboración solo si hay más de una.
    if (crafts.length > 1) {
      for (const c of crafts) {
        plan.push({
          key: `craft:${c.id}`,
          name: `Taller: ${c.label}`,
          icon: "icons/svg/lightning.svg",
          command: `game.tallerPociones.openWorkshop({ onlyCraftId: "${c.id}" });`,
          ownership: "OBSERVER",
        });
      }
    }
  }

  // CÓDIGO PUENTE: la conversión de pociones de La Taberna. Solo para el GM.
  plan.push({
    key: "legacy:convert",
    name: "Taller: convertir pociones de La Taberna",
    icon: "icons/svg/upgrade.svg",
    command: "game.tallerPociones.convertLegacyPotions();",
    ownership: "NONE",
  });
  return plan;
}

/** ¿Es una macro nuestra? Por flag, o por el comando si no lo tiene. */
function isOurMacro(macro) {
  if (macro.getFlag?.(MODULE_ID, "key")) return true;
  return typeof macro.command === "string" && macro.command.includes("game.tallerPociones.");
}

/**
 * ¿Es una macro del Taller creada por La Taberna 1.2.1? Se leen las flags en
 * bruto porque La Taberna puede no estar activa.
 */
function isLegacyWorkshopMacro(macro) {
  const legacyKey = macro.flags?.[LEGACY_MODULE_ID]?.key;
  if (legacyKey === "portal:crafting" || legacyKey === "game:potions") return true;
  return typeof macro.command === "string" && macro.command.includes("game.tabernaApuestas.openWorkshop");
}

async function ensureFolder() {
  const folder = game.folders?.find((f) => f.type === "Macro" && f.name === FOLDER_NAME);
  if (folder) return folder;
  try {
    return await Folder.create({
      name: FOLDER_NAME,
      type: "Macro",
      color: "#3e6b7a",
      ownership: { default: OWNERSHIP().OBSERVER },
    });
  } catch (err) {
    console.warn("Taller de Pociones | No se pudo crear la carpeta de macros:", err);
    return null;
  }
}

/**
 * Deja las macros del Taller como deben estar. Solo en el cliente del GM.
 */
export async function syncMacros({ verbose = false } = {}) {
  const report = { created: [], renamed: [], deleted: [], moved: [], adopted: [] };
  if (!game.user?.isGM) return report;

  const folder = await ensureFolder();
  const plan = macroPlan();
  const planned = new Set(plan.map((p) => p.key));

  // 1. Adoptar las del Taller que dejó La Taberna 1.2.1. La del portal pasa a
  //    ser nuestra "portal:crafting"; la directa de pociones también, porque
  //    con una sola elaboración no hay macro por elaboración.
  const portal = plan.find((p) => p.key === "portal:crafting");
  if (portal) {
    const legacy = game.macros.filter((m) => !isOurMacro(m) && isLegacyWorkshopMacro(m));
    for (const macro of legacy) {
      // Todas se apuntan al portal, para que nadie pierda su hueco del
      // hotbar. Si quedan varias, la limpieza de duplicadas de más abajo
      // conserva la que esté en algún hotbar y borra el resto.
      try {
        await macro.update({
          name: portal.name,
          command: portal.command,
          folder: folder?.id ?? null,
          [`flags.${MODULE_ID}.key`]: portal.key,
          [`flags.-=${LEGACY_MODULE_ID}`]: null,
        });
        report.adopted.push(macro.name);
      } catch (err) {
        console.warn(`Taller de Pociones | No se pudo adoptar la macro "${macro.name}" de La Taberna:`, err);
      }
    }
  }

  const ours = game.macros.filter((m) => isOurMacro(m));

  for (const entry of plan) {
    const byFlag = ours.filter((m) => m.getFlag(MODULE_ID, "key") === entry.key);
    const byCommand = ours.filter((m) => !m.getFlag(MODULE_ID, "key") && m.command?.trim() === entry.command.trim());
    const candidates = [...byFlag, ...byCommand];
    // Si hay varias, se conserva la que esté en algún hotbar.
    candidates.sort((a, b) => Number(inSomeHotbar(b)) - Number(inSomeHotbar(a)));
    const keep = candidates[0];

    if (!keep) {
      try {
        const macro = await Macro.create({
          name: entry.name,
          type: "script",
          img: entry.icon,
          scope: "global",
          command: entry.command,
          folder: folder?.id ?? null,
          ownership: { default: OWNERSHIP()[entry.ownership] },
          flags: { [MODULE_ID]: { key: entry.key } },
        });
        if (macro) report.created.push(macro.name);
      } catch (err) {
        console.error(`Taller de Pociones | No se pudo crear la macro "${entry.name}":`, err);
      }
      continue;
    }

    const update = {};
    if (keep.name !== entry.name) update.name = entry.name;
    if (keep.command !== entry.command) update.command = entry.command;
    const currentFolderId = keep.folder?.id ?? (typeof keep.folder === "string" ? keep.folder : null);
    if (currentFolderId !== (folder?.id ?? null)) update.folder = folder?.id ?? null;
    if (keep.getFlag(MODULE_ID, "key") !== entry.key) update[`flags.${MODULE_ID}.key`] = entry.key;
    if (Object.keys(update).length) {
      const oldName = keep.name;
      try {
        await keep.update(update);
        if (update.name) report.renamed.push(`${oldName} → ${entry.name}`);
        else if (update.folder !== undefined) report.moved.push(keep.name);
      } catch (err) {
        console.warn(`Taller de Pociones | No se pudo actualizar la macro "${oldName}":`, err);
      }
    }

    for (const extra of candidates.slice(1)) {
      try {
        report.deleted.push(extra.name);
        await extra.delete();
      } catch (err) {
        console.warn(`Taller de Pociones | No se pudo borrar la macro duplicada "${extra.name}":`, err);
      }
    }
  }

  // Obsoletas: nuestras, pero fuera del plan.
  for (const macro of game.macros.filter((m) => isOurMacro(m))) {
    const key = macro.getFlag(MODULE_ID, "key");
    if (key && planned.has(key)) continue;
    if (!key && plan.some((e) => macro.command?.trim() === e.command.trim())) continue;
    try {
      report.deleted.push(macro.name);
      await macro.delete();
    } catch (err) {
      console.warn(`Taller de Pociones | No se pudo borrar la macro obsoleta "${macro.name}":`, err);
    }
  }

  reportToUser(report, verbose);
  return report;
}

function inSomeHotbar(macro) {
  return game.users?.some?.((u) => Object.values(u.hotbar ?? {}).includes(macro.id)) ?? false;
}

function reportToUser(report, verbose) {
  const touched =
    report.created.length + report.renamed.length + report.deleted.length + report.moved.length + report.adopted.length;
  if (!touched && !verbose) return;

  console.log("Taller de Pociones | macros:", report);

  const bits = [];
  if (report.adopted.length) bits.push(`${report.adopted.length} adoptada(s) de La Taberna`);
  if (report.created.length) bits.push(`${report.created.length} creada(s)`);
  if (report.renamed.length) bits.push(`${report.renamed.length} renombrada(s)`);
  if (report.moved.length) bits.push(`${report.moved.length} movida(s) a la carpeta`);
  if (report.deleted.length) bits.push(`${report.deleted.length} borrada(s)`);

  if (!bits.length) {
    if (verbose) ui.notifications?.info?.("Macros del Taller: nada que limpiar, ya estaban en orden.");
    return;
  }
  const detail = report.deleted.length ? ` Borradas: ${report.deleted.join(", ")}.` : "";
  ui.notifications?.info?.(`Macros del Taller: ${bits.join(", ")}.${detail} Detalle en la consola (F12).`);
}

/**
 * Coloca la macro del portal en el hotbar del usuario, una sola vez. Si ya la
 * tenía (porque se adoptó la de La Taberna), no se duplica.
 */
export async function seedHotbar() {
  if (game.user.getFlag(MODULE_ID, HOTBAR_DONE_FLAG)) return;

  const macro = game.macros.find((m) => m.getFlag(MODULE_ID, "key") === "portal:crafting");
  if (macro && macro.testUserPermission?.(game.user, "OBSERVER") !== false) {
    const hotbar = game.user.hotbar ?? {};
    if (!Object.values(hotbar).includes(macro.id)) {
      const free = Array.from({ length: 50 }, (_, i) => i + 1).find((slot) => !hotbar[slot]);
      if (free) {
        try {
          await game.user.assignHotbarMacro(macro, free);
        } catch (err) {
          console.warn("Taller de Pociones | No se pudo asignar la macro al hotbar:", err);
        }
      }
    }
  }
  await game.user.setFlag(MODULE_ID, HOTBAR_DONE_FLAG, true);
}

/** Limpieza a mano, desde la consola: game.tallerPociones.cleanupMacros() */
export async function cleanupMacros() {
  if (!game.user?.isGM) {
    ui.notifications?.warn?.("Solo el GM puede limpiar las macros del módulo.");
    return null;
  }
  return syncMacros({ verbose: true });
}
