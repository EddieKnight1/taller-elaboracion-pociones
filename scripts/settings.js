import { DEFAULT_ROUND_SKILLS } from "./crafting-skills.js";
import { CraftingSkillsMenu } from "./crafting-skills-menu.js";
import { ItemSourcesMenu } from "./item-sources-menu.js";
import { PotionCompendiumMenu } from "./world-compendium.js";
import { PotionListMenu } from "./potion-editor.js";
import { CONFIG_SETTING } from "./potion-config.js";
import { DEFAULT_ITEM_PACKS } from "./item-sources.js";
import { SettingsSectionApp } from "./settings-section.js";
import { craftingAvailable, missingSummary } from "./dependencies.js";

export { MODULE_ID } from "./module-id.js";
import { MODULE_ID } from "./module-id.js";

/**
 * Ajustes del Taller de Elaboración de Pociones.
 *
 * Son los mismos que tenía el Taller dentro de La Taberna de las Apuestas
 * hasta la 1.2.1, con las mismas claves, para que la copia de los valores
 * antiguos (legacy.js) sea directa. Los cuatro "comunes" (dados y chat) se
 * registran aquí también: cada módulo tiene los suyos y no se pisan.
 */
export function registerSettings() {
  /* ---------------- Comunes (sueltos en la pestaña de módulos) ---------------- */

  game.settings.register(MODULE_ID, "announceResultsInChat", {
    name: "Anunciar resultados en el chat",
    hint: "Publica un mensaje en el chat del mundo cuando termina una elaboración, con la calidad obtenida y lo que ha salido en las tablas.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, "announceAllRollsInChat", {
    name: "Mostrar todas las tiradas en el chat",
    hint: "Si está marcada, cada tirada de la elaboración (no solo el resultado final) se publica en el chat del mundo.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings.register(MODULE_ID, "useDiceSoNice", {
    name: "Usar Dice So Nice",
    hint: "Si está marcada y 'Dice So Nice' está instalado y activo, las tiradas de elaboración se animan en pantalla.",
    scope: "world",
    config: true,
    type: Boolean,
    default: game.modules?.get?.("dice-so-nice")?.active ?? false,
  });

  game.settings.register(MODULE_ID, "sameDiceColorForAll", {
    name: "Mismo color de dados para todos",
    hint: "Por defecto el alquimista tira con su color de jugador. Marca esta casilla para usar el color de dados normal.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });

  /* ---------------- El Taller (en su ventana) ---------------- */

  game.settings.register(MODULE_ID, "dailyCraftLimit", {
    name: "Elaboraciones por jugador al día",
    hint: "Cuántas pociones puede intentar elaborar cada jugador por día. 0 = sin límite.",
    scope: "world",
    config: false,
    type: Number,
    default: 1,
    range: { min: 0, max: 20, step: 1 },
  });

  game.settings.register(MODULE_ID, "gmExemptFromDailyLimit", {
    name: "El GM no cuenta para el límite diario",
    hint: "Si está activado, el límite de elaboraciones diarias no se aplica a usuarios con rol de Game Master.",
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
  });

  const potionCosts = {
    potionCostCommon: { label: "común", def: 12, shop: 50 },
    potionCostUncommon: { label: "poco común", def: 50, shop: 200 },
    potionCostRare: { label: "rara", def: 250, shop: 1000 },
    potionCostVeryRare: { label: "muy rara", def: 1250, shop: 5000 },
  };
  for (const [key, { label, def, shop }] of Object.entries(potionCosts)) {
    game.settings.register(MODULE_ID, key, {
      name: `Coste de elaborar una ${label} (gp)`,
      hint: `Lo que cuesta intentar elaborar una poción ${label}, ingredientes incluidos. Se cobra al empezar y no se devuelve aunque la elaboración fracase. Por defecto ${def} gp, un 25% del precio de referencia en tienda (${shop} gp).`,
      scope: "world",
      config: false,
      type: Number,
      default: def,
      range: { min: 0, max: 20000, step: 1 },
    });
  }

  const sourcesMenuOk = registerMenuSafely("itemSourcesMenu", {
    name: "Compendios de origen",
    label: "Configurar compendios",
    hint: "Elige de qué compendios se clonan las pociones y en qué orden se consultan. Por defecto, primero el de reglas de 2024 de dnd5e (\"Equipment\") y después el SRD de 2014.",
    icon: "fa-solid fa-book-atlas",
    type: ItemSourcesMenu,
    restricted: true,
  });

  game.settings.register(MODULE_ID, "itemPacks", {
    // Normalmente se edita desde el menú de arriba. Si ese menú no se pudo
    // registrar, se muestra como campo de texto para no perder la función.
    name: "Compendios de origen (separados por comas)",
    hint: "Colecciones de compendio, en orden de preferencia. Ejemplo: dnd5e.equipment24,dnd5e.items",
    scope: "world",
    config: !sourcesMenuOk,
    type: String,
    default: DEFAULT_ITEM_PACKS.join(","),
  });

  game.settings.register(MODULE_ID, "searchAllItemPacks", {
    name: "Buscar también en el resto de compendios",
    hint: "Si la poción no aparece en ninguno de los compendios configurados, buscarla en cualquier otro compendio de objetos disponible antes de darse por vencido. Útil como red de seguridad, pero puede clonar una versión del objeto que no esperabas.",
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, "craftedResaleFactor", {
    name: "Multiplicador del precio de la poción elaborada",
    hint: "El precio del objeto creado se calcula como coste de elaboración × calidad (×0,5 débil, ×1 estándar, ×2,5 perfecta) × este multiplicador, en vez de heredar el precio del compendio de origen. 0 = no tocar el precio y conservar el del compendio.",
    scope: "world",
    config: false,
    type: Number,
    default: 2,
    range: { min: 0, max: 10, step: 0.5 },
  });

  game.settings.register(MODULE_ID, "automatePotionEffects", {
    name: "Aplicar los efectos automáticamente",
    hint: "Intenta que la poción elaborada HAGA lo que dicen las tablas al consumirla (coste de activación, dados de curación o daño, duración, puntos de golpe temporales, condiciones) en vez de dejarlo solo escrito en la descripción. Lo que no se pueda automatizar queda marcado como 'aplícalo a mano'.",
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, "applyMishapDamage", {
    name: "Aplicar el daño de los percances",
    hint: "Si un percance hace estallar el preparado, restar el daño directamente de los puntos de golpe del personaje. Si se desactiva, el daño se anuncia pero lo aplica el DM.",
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
  });

  const skillsMenuOk = registerMenuSafely("craftingSkillsMenu", {
    name: "Habilidades por ronda",
    label: "Configurar habilidades",
    hint: "Elige con casillas qué habilidades puede usar el jugador en cada una de las tres rondas de elaboración.",
    icon: "fa-solid fa-flask",
    type: CraftingSkillsMenu,
    restricted: true,
  });

  const roundNames = ["Preparación", "Elaboración", "Acabado"];
  DEFAULT_ROUND_SKILLS.forEach((defaults, i) => {
    game.settings.register(MODULE_ID, `craftSkillsRound${i + 1}`, {
      name: `Habilidades de la ronda ${i + 1} (${roundNames[i]})`,
      hint: "Claves de habilidad de dnd5e separadas por comas. Ejemplo: arc,nat,med,his",
      scope: "world",
      config: !skillsMenuOk,
      type: String,
      default: defaults.join(","),
    });
  });

  // Editor de pociones (1.0.2). El menú "restricted" deja entrar también al
  // Asistente: la ventana se lo enseña en solo lectura (solo guarda el rol
  // Gamemaster, decisión 7 del backlog).
  registerMenuSafely("potionEditorMenu", {
    name: "Pociones y resultados",
    label: "Editar pociones",
    hint: "Tabla de pociones con su CD y su coste, y editor de cada una: propiedades, resultados según los aciertos y tablas de efectos e inconvenientes. Se pueden crear pociones nuevas soltando un objeto de un compendio. Solo el Gamemaster.",
    icon: "fa-solid fa-flask-vial",
    type: PotionListMenu,
    restricted: true,
  });

  // Lo que se edita en esa ventana (ver potion-config.js). Oculto: solo se
  // cambia desde el editor.
  game.settings.register(MODULE_ID, CONFIG_SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: {},
  });

  registerMenuSafely("potionCompendiumMenu", {
    name: "Compendio de pociones del mundo",
    label: "Generar o actualizar",
    hint: "Crea en este mundo un compendio con las pociones del catálogo, ya corregidas (se beben como acción adicional). El Taller lo usa como primer origen. Solo el Gamemaster.",
    icon: "fa-solid fa-box-archive",
    type: PotionCompendiumMenu,
    restricted: true,
  });

  registerMenuSafely("craftingSettingsMenu", {
    name: "El Taller: elaboración de pociones",
    label: "Configurar El Taller",
    hint: "Límite diario de elaboraciones, costes por rareza y automatización de los efectos.",
    icon: "fa-solid fa-flask",
    type: CraftingSettingsMenu,
    restricted: true,
  });

  /* ---------------- Internos (no se muestran) ---------------- */

  // Código puente: marca de que ya se copiaron, una vez, los ajustes que el
  // GM tenía en La Taberna 1.2.1. Ver legacy.js.
  game.settings.register(MODULE_ID, "legacySettingsImported", {
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });
}

/** Bloque de ajustes del Taller de Elaboración. */
export class CraftingSettingsMenu extends SettingsSectionApp {
  static DEFAULT_OPTIONS = { id: "taller-settings-crafting" };
  static SECTION_TITLE = "El Taller: elaboración de pociones";
  static SECTION_KEYS = [
    "dailyCraftLimit",
    "gmExemptFromDailyLimit",
    "potionCostCommon",
    "potionCostUncommon",
    "potionCostRare",
    "potionCostVeryRare",
    "craftedResaleFactor",
    "searchAllItemPacks",
    "automatePotionEffects",
    "applyMishapDamage",
  ];

  static get SECTION_INTRO() {
    const base =
      "Los costes por rareza son los que usa cada poción si no tiene uno propio " +
      "(«Editar pociones»). Las habilidades de cada ronda, los compendios de origen, " +
      "el editor de pociones y el compendio del mundo tienen su propia pantalla en " +
      "la lista de ajustes del módulo.";
    return craftingAvailable()
      ? base
      : `El Taller está desactivado ahora mismo: ${missingSummary()}. Estos ajustes se guardan igual. ${base}`;
  }
}

/**
 * Registra una pantalla de ajustes sin que su fallo arrastre al resto.
 */
function registerMenuSafely(key, data) {
  try {
    game.settings.registerMenu(MODULE_ID, key, data);
    return true;
  } catch (err) {
    console.error(
      `Taller de Pociones | No se pudo registrar la pantalla de ajustes "${key}". ` +
        "Se usarán campos de texto en su lugar.",
      err
    );
    return false;
  }
}

/**
 * Atajo para leer un ajuste. Nunca lanza: si un ajuste no llegó a
 * registrarse, devuelve un valor de reserva.
 */
export function getSetting(key) {
  try {
    return game.settings.get(MODULE_ID, key);
  } catch (err) {
    console.warn(`Taller de Pociones | El ajuste "${key}" no está disponible; se usa el valor por defecto.`, err);
    return FALLBACKS[key] ?? null;
  }
}

const FALLBACKS = {
  announceResultsInChat: true,
  announceAllRollsInChat: false,
  useDiceSoNice: false,
  sameDiceColorForAll: false,
  dailyCraftLimit: 1,
  gmExemptFromDailyLimit: true,
  potionCostCommon: 12,
  potionCostUncommon: 50,
  potionCostRare: 250,
  potionCostVeryRare: 1250,
  itemPacks: DEFAULT_ITEM_PACKS.join(","),
  searchAllItemPacks: true,
  craftedResaleFactor: 2,
  automatePotionEffects: true,
  applyMishapDamage: true,
  potionConfig: {},
};

/** Claves que se copian desde La Taberna 1.2.1 (ver legacy.js). */
export const IMPORTABLE_SETTINGS = [
  "announceResultsInChat",
  "announceAllRollsInChat",
  "useDiceSoNice",
  "sameDiceColorForAll",
  "dailyCraftLimit",
  "gmExemptFromDailyLimit",
  "potionCostCommon",
  "potionCostUncommon",
  "potionCostRare",
  "potionCostVeryRare",
  "itemPacks",
  "searchAllItemPacks",
  "craftedResaleFactor",
  "automatePotionEffects",
  "applyMishapDamage",
  "craftSkillsRound1",
  "craftSkillsRound2",
  "craftSkillsRound3",
];
