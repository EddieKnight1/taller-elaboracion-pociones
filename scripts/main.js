import { MODULE_ID } from "./module-id.js";
import { WorkshopController } from "./workshop.js";
import { registerSettings } from "./settings.js";
import { PLAYER_COLORS } from "./player-colors.js";
import { registerConsumptionHooks } from "./potion-consumption.js";
import { syncMacros, seedHotbar, cleanupMacros } from "./macros.js";
import { reportMissingDependencies } from "./dependencies.js";
import { generatePotionCompendium } from "./world-compendium.js";
import { PotionListMenu } from "./potion-editor.js";
import { importLegacySettings, runLegacyConversion, convertLegacyPotions } from "./legacy.js";

Hooks.once("init", () => {
  // El controlador se crea PRIMERO y fuera de cualquier riesgo: si el
  // registro de un ajuste falla, las macros tienen que seguir encontrando
  // `game.tallerPociones` y poder decir qué pasa.
  game.tallerPociones = new WorkshopController();
  game.tallerPociones.cleanupMacros = cleanupMacros;
  game.tallerPociones.generatePotionCompendium = generatePotionCompendium;
  // Editor de pociones (1.0.2). Lo mismo que el botón de los ajustes.
  game.tallerPociones.openPotionEditor = () => new PotionListMenu().render(true);
  // CÓDIGO PUENTE (se retira en la versión siguiente a la 1.0.0).
  game.tallerPociones.convertLegacyPotions = runLegacyConversion;
  game.tallerPociones.scanLegacyPotions = (options = {}) => convertLegacyPotions({ ...options, dryRun: true });

  guard("registrar los ajustes", registerSettings);
  // Los efectos de las pociones elaboradas los aplica el módulo al consumirlas
  // (ver potion-consumption.js para el porqué).
  guard("registrar los hooks de consumo", registerConsumptionHooks);
});

function guard(what, fn) {
  try {
    fn();
    return true;
  } catch (err) {
    console.error(`Taller de Pociones | Error al ${what}:`, err);
    ui.notifications?.error?.(`El Taller de Elaboración no pudo ${what}. Mira la consola (F12) para el detalle.`);
    return false;
  }
}

// Colores del alquimista para Dice So Nice (ver player-colors.js).
Hooks.once("diceSoNiceReady", (dice3d) => {
  for (const color of PLAYER_COLORS) {
    dice3d.addColorset({
      name: color.colorsetId,
      description: `Taller de Pociones — ${color.label}`,
      category: "Taller de Pociones",
      foreground: [color.foreground],
      background: [color.hex],
      outline: "#222222",
      texture: "none",
    });
  }
});

Hooks.once("ready", async () => {
  guard("comprobar las dependencias", reportMissingDependencies);

  // CÓDIGO PUENTE: copia, una vez, los ajustes que el GM tenía en La Taberna.
  try {
    await importLegacySettings();
  } catch (err) {
    console.error("Taller de Pociones | Error al copiar los ajustes de La Taberna:", err);
  }

  try {
    await syncMacros();
    await seedHotbar();
  } catch (err) {
    console.error("Taller de Pociones | Error al sincronizar las macros:", err);
  }

  const version = game.modules.get(MODULE_ID)?.version ?? "?";
  console.log(
    `Taller de Pociones | v${version} listo. ` +
      "game.tallerPociones.openWorkshop() para elaborar, " +
      "game.tallerPociones.generatePotionCompendium() para el compendio del mundo, " +
      "game.tallerPociones.openPotionEditor() para editar las pociones, " +
      "game.tallerPociones.convertLegacyPotions() para convertir las pociones de La Taberna, " +
      "game.tallerPociones.diagnose() si algo no responde."
  );
});
