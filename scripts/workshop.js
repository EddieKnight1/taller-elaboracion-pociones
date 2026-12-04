import { actorFundsInCp, applyFundsDelta, gpToCp, cpToGpLabel } from "./currency.js";
import { MODULE_ID, TEMPLATE_PATH } from "./module-id.js";
import { getSetting } from "./settings.js";
import { getRemainingCraftsToday, getDailyCraftLimit, registerCraftDone } from "./daily-limit.js";
import { myPlayableActors } from "./actor-access.js";
import { getEffectivePotion, potionChoices, potionDc, potionCost, effectiveTables } from "./potion-config.js";
import { getRoundSkills, craftingSkillBonuses } from "./crafting-skills.js";
import { getSaveBonus } from "./dnd5e-actor.js";
import { grantCraftedPotion } from "./potion-item.js";
import { applyEffectsToActor } from "./potion-consumption.js";
import { buildEffect } from "./effect-data.js";
import { PotionCraftingGame } from "./engine-potions.js";
import { PotionCraftingApp } from "./app-potions.js";
import { craftingAvailable, missingSummary } from "./dependencies.js";
import { editorSummary } from "./potion-editor.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Juegos de elaboración. Hoy solo hay uno, las pociones, pero el portal está
 * pensado para acoger mañana comida, armas o armaduras: cada juego trae su
 * propio desplegable de qué elaborar.
 */
export const CRAFTS = [
  {
    id: "potions",
    label: "Elaboración de Pociones",
    icon: "fa-solid fa-flask",
    description:
      "Elige una poción, paga los ingredientes y supera tres rondas de pruebas de habilidad. " +
      "Lo que salga —y lo que salga mal— acaba en el objeto.",
    EngineClass: PotionCraftingGame,
    AppClass: PotionCraftingApp,
    choiceLabel: "Poción a elaborar",
    choices: potionChoices,
    buildPlayerExtra: (actor) => ({
      skillBonuses: craftingSkillBonuses(actor),
      // Para la salvación de los "Humos tóxicos" durante la elaboración.
      saveBonuses: { con: getSaveBonus(actor, "con") },
    }),
  },
];

export function getCraftDef(id) {
  return CRAFTS.find((c) => c.id === id);
}

/** Los juegos disponibles: ninguno si faltan Midi-QOL o DAE. */
export function availableCrafts() {
  return craftingAvailable() ? CRAFTS : [];
}

/* ------------------------------------------------------------------ */
/*  Portal del Taller                                                  */
/* ------------------------------------------------------------------ */
export class WorkshopApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "taller-portal",
    tag: "div",
    classes: ["taller-window"],
    window: { icon: "fa-solid fa-flask", resizable: true },
    position: { width: 400, height: "auto" },
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/workshop.hbs` },
  };

  constructor({ onlyCraftId, ...options } = {}) {
    super(options);
    this.onlyCraftId = onlyCraftId ?? null;
  }

  get title() {
    if (this.onlyCraftId) return getCraftDef(this.onlyCraftId)?.label ?? "El Taller de Elaboración";
    return game.i18n.localize("TALLER.WorkshopTitle");
  }

  async _prepareContext() {
    const pool = this.onlyCraftId ? CRAFTS.filter((c) => c.id === this.onlyCraftId) : availableCrafts();
    const remaining = getRemainingCraftsToday();
    return {
      actors: myPlayableActors(game.user).map((a) => ({ id: a.id, name: a.name })),
      crafts: pool.map((c) => ({
        id: c.id,
        label: c.label,
        icon: c.icon,
        description: c.description,
        choiceLabel: c.choiceLabel ?? "Qué elaborar",
        choices: typeof c.choices === "function" ? c.choices() : [],
      })),
      craftLimit: getDailyCraftLimit(),
      remainingCrafts: Number.isFinite(remaining) ? remaining : null,
      limitReached: Number.isFinite(remaining) && remaining <= 0,
    };
  }

  _onRender() {
    this.element.querySelectorAll("[data-action='start-craft']").forEach((btn) =>
      btn.addEventListener("click", () => this._start(btn.dataset.craftId))
    );
  }

  _start(craftId) {
    const actorId = this.element.querySelector("select[name='actorId']")?.value;
    if (!actorId) return ui.notifications.warn("Elige primero un personaje.");
    const choiceId = this.element.querySelector(`select[data-choice-for='${craftId}']`)?.value;
    game.tallerPociones.startCraft({ actor: game.actors.get(actorId), craftId, options: { choiceId } });
    this.close();
  }
}

/* ------------------------------------------------------------------ */
/*  Controlador                                                        */
/* ------------------------------------------------------------------ */

/**
 * Controlador del Taller. A diferencia de La Taberna, aquí no hay retos, ni
 * sockets, ni bote: cada elaboración es de un solo jugador y se resuelve en
 * su propio cliente.
 */
export class WorkshopController {
  constructor() {
    this.games = new Map(); // gameId -> { game, type, app, settled, craftResult }
  }

  /** Abre el portal del Taller. */
  openWorkshop(options = {}) {
    if (!craftingAvailable()) {
      ui.notifications.error(`El Taller de Elaboración necesita ${missingSummary()}. Pídele al GM que lo resuelva.`);
      return null;
    }
    const onlyCraftId = options.onlyCraftId ?? options.onlyGameId ?? null;
    if (onlyCraftId && !getCraftDef(onlyCraftId)) {
      ui.notifications.warn(`No existe ninguna elaboración con el id "${onlyCraftId}".`);
      return null;
    }
    try {
      const app = new WorkshopApp({ onlyCraftId });
      Promise.resolve(app.render(true)).catch((err) => reportPortalError(err));
      return app;
    } catch (err) {
      reportPortalError(err);
      return null;
    }
  }

  /** Informe de estado: game.tallerPociones.diagnose() */
  diagnose() {
    const report = {
      version: game.modules.get(MODULE_ID)?.version ?? "?",
      foundry: game.version,
      sistema: `${game.system?.id} ${game.system?.version}`,
      elaboraciones: availableCrafts().map((c) => c.id),
      compendiosConfigurados: getSetting("itemPacks"),
      personajesDisponibles: myPlayableActors(game.user).map((a) => a.name),
      elaboracionesAbiertas: this.games.size,
      ajustes: {},
    };
    try {
      report.editorDePociones = editorSummary();
    } catch (err) {
      report.editorDePociones = `ERROR: ${err.message}`;
    }
    for (const key of ["dailyCraftLimit", "automatePotionEffects", "applyMishapDamage", "legacySettingsImported"]) {
      try {
        report.ajustes[key] = game.settings.get(MODULE_ID, key);
      } catch {
        report.ajustes[key] = "NO REGISTRADO";
      }
    }
    console.log("Taller de Pociones | diagnóstico:", report);
    return report;
  }

  /**
   * Empieza una elaboración: cobra los ingredientes, cuenta el uso del día y
   * abre la mesa.
   */
  async startCraft({ actor, craftId = "potions", options = {} }) {
    if (!craftingAvailable()) {
      return ui.notifications.error(`El Taller de Elaboración necesita ${missingSummary()}. Pídele al GM que lo resuelva.`);
    }
    const def = getCraftDef(craftId);
    if (!def) return ui.notifications.warn(`La elaboración "${craftId}" no está registrada.`);
    if (!actor) return ui.notifications.warn("Elige primero un personaje.");

    // La poción con lo que el GM haya cambiado en el editor (CD, coste,
    // tablas…). Una desactivada no sale en el desplegable, pero una macro
    // antigua podría pedirla por id.
    const potion = getEffectivePotion(options.choiceId ?? options.potionId);
    if (!potion) return ui.notifications.warn("Elige qué poción quieres elaborar.");
    if (potion.enabled === false) return ui.notifications.warn(`${potion.name} no se puede elaborar en este mundo.`);

    const remaining = getRemainingCraftsToday();
    if (Number.isFinite(remaining) && remaining <= 0) {
      return ui.notifications.warn(`Ya has elaborado tus ${getDailyCraftLimit()} poción(es) de hoy. Vuelve mañana.`);
    }

    const costCp = gpToCp(potionCost(potion));
    if (actorFundsInCp(actor) < costCp) {
      return ui.notifications.error(`${actor.name} no tiene los ${cpToGpLabel(costCp)} gp que cuestan los ingredientes.`);
    }

    // Los ingredientes se pagan por adelantado y no se devuelven: es el riesgo
    // que justifica que elaborar salga mucho más barato que comprar.
    try {
      await applyFundsDelta(actor, -costCp);
    } catch (err) {
      return ui.notifications.error(err.message);
    }
    await registerCraftDone(game.user);

    const id = foundry.utils.randomID();
    const g = new def.EngineClass({
      id,
      wagerCp: costCp,
      players: [{ id: game.user.id, name: actor.name, actorId: actor.id, ...def.buildPlayerExtra(actor) }],
      potion,
      dc: potionDc(potion),
      roundSkills: getRoundSkills(),
      tables: effectiveTables(potion),
    });
    g.start();
    const record = { game: g, type: craftId, app: null, settled: false };
    this.games.set(id, record);
    record.app = new def.AppClass(id, { label: def.label });
    record.app.render(true);
  }

  /** Alias para las macros y llamadas de la 1.2.1 (startSoloGame). */
  startSoloGame({ actor, gameType, options }) {
    return this.startCraft({ actor, craftId: gameType, options });
  }

  /** Acción del jugador sobre su mesa (elegir habilidad y tirar). */
  submitAction(gameId, actionType, payload = {}) {
    const record = this.games.get(gameId);
    if (!record) return;
    const g = record.game;
    const logLengthBefore = g.log.length;
    try {
      g.applyAction(0, actionType, payload);
    } catch (err) {
      return ui.notifications.warn(err.message);
    }
    this._announceNewLogEntries(record, logLengthBefore);
    record.app?.render();
    this._afterMove(record);
  }

  _afterMove(record) {
    const g = record.game;
    if (g.status === "reveal") {
      setTimeout(async () => {
        const logLengthBefore = g.log.length;
        g.advanceAfterReveal();
        this._announceNewLogEntries(record, logLengthBefore);
        record.app?.render();
        if (g.status === "ended") await this._settle(record);
      }, 2200);
    } else if (g.status === "ended") {
      this._settle(record);
    }
  }

  _announceNewLogEntries(record, previousLength) {
    if (!getSetting("announceAllRollsInChat")) return;
    const newEntries = record.game.log.slice(previousLength);
    const def = getCraftDef(record.type);
    for (const entry of newEntries) {
      ChatMessage.create({ content: `⚗️ <strong>${def?.label ?? "El Taller"}</strong>: ${entry}` }).catch((e) =>
        console.error("Taller de Pociones | No se pudo publicar la tirada en el chat:", e)
      );
    }
  }

  /**
   * Cierre de la elaboración: percances, objeto resultante y anuncio.
   */
  async _settle(record) {
    if (record.settled) return;
    record.settled = true;

    const g = record.game;
    const def = getCraftDef(record.type);
    const actor = game.actors.get(g.players[0].actorId);

    await applyMishapDamage(actor, g);
    await applyMishapStatuses(actor, g);

    const result = await grantCraftedPotion(actor, g);
    record.craftResult = describeCraftResult(result);
    record.app?.render();

    if (result.created) ui.notifications.info(record.craftResult);
    else ui.notifications.warn(record.craftResult);

    if (getSetting("announceResultsInChat")) {
      const lines = [
        `⚗️ <strong>${def?.label ?? "Elaboración"}</strong>: <strong>${g.players[0].name}</strong> ` +
          `intenta elaborar ${g.potion.name} (CD ${g.dc}) y obtiene <strong>${g.qualityLabel}</strong> ` +
          `con ${g.successes} de 3 éxitos.`,
      ];
      for (const e of g.effects) lines.push(`<em>Efecto adicional — ${e.appliedLabel ?? e.label}:</em> ${e.appliedText ?? e.text}`);
      for (const dw of g.drawbacks) lines.push(`<em>Inconveniente — ${dw.appliedLabel ?? dw.label}:</em> ${dw.appliedText ?? dw.text}`);
      for (const m of g.mishaps) lines.push(`<em>Percance — ${m.label}:</em> ${m.text}`);
      // Lo que pasó con el objeto va también al chat. Hasta la 1.0.0 solo se
      // avisaba con una notificación que desaparece en segundos: si la poción
      // no llegaba a la ficha, el mensaje del chat parecía correcto y nadie se
      // enteraba hasta abrir el inventario.
      if (result.reason !== "failed") lines.push(craftResultChatLine(result, record.craftResult));
      ChatMessage.create({ content: lines.join("<br />") }).catch((e) =>
        console.error("Taller de Pociones | No se pudo publicar el resultado en el chat:", e)
      );
    }
  }
}

/**
 * Aplica a la ficha el daño de los percances (la explosión). La cifra ya viene
 * tirada por el motor; aquí solo se resta.
 */
async function applyMishapDamage(actor, g) {
  if (!getSetting("applyMishapDamage")) return;
  const pending = g.mishapDamage ?? [];
  if (!actor || !pending.length) return;

  for (const damage of pending) {
    if (!(damage.total > 0)) continue;
    try {
      if (typeof actor.applyDamage !== "function") throw new Error("applyDamage no disponible");
      try {
        await actor.applyDamage([{ value: damage.total, type: damage.type }]);
      } catch {
        await actor.applyDamage(damage.total);
      }
      ui.notifications.warn(`${actor.name} sufre ${damage.total} de daño por la explosión.`);
    } catch (err) {
      console.warn("Taller de Pociones | No se pudo aplicar el daño del percance:", err);
      ui.notifications.warn(
        `La explosión hace ${damage.total} de daño de ${damage.type}, pero no se pudo aplicar automáticamente: réstalo a mano.`
      );
    }
  }
}

/** Condiciones de los "Humos tóxicos" cuya salvación ha fallado. */
async function applyMishapStatuses(actor, g) {
  if (!getSetting("applyMishapDamage")) return;
  const pending = g.mishapStatuses ?? [];
  if (!actor || !pending.length) return;

  const effects = pending.map((entry) =>
    buildEffect({
      name: `${entry.label} — ${entry.condition}`,
      img: "icons/svg/poison.svg",
      statuses: entry.statuses,
      seconds: entry.seconds,
      description: `Percance durante la elaboración: ${entry.condition}.`,
    })
  );

  const ok = await applyEffectsToActor(actor, effects);
  if (ok) {
    ui.notifications.warn(`${actor.name} queda ${pending.map((p) => p.condition).join(", ")} por el percance.`);
  } else {
    ui.notifications.warn(
      `El percance deja a ${actor.name} ${pending.map((p) => p.condition).join(", ")}, pero no se pudo aplicar: hazlo a mano.`
    );
  }
}

/** Mensaje para el jugador sobre qué ha pasado con el objeto resultante. */
function describeCraftResult(result) {
  if (result.created) {
    const many = result.quantity > 1 ? ` (x${result.quantity})` : "";
    const manual = result.manual?.length ? ` Aplica a mano: ${result.manual.join(", ")}.` : "";
    return `${result.name}${many} se añade a tu inventario.${manual}`;
  }
  switch (result.reason) {
    case "failed":
      return "La elaboración se echó a perder: no hay ninguna poción que añadir.";
    case "notFound":
      return `No se encontró ${result.potionName ?? `"${result.searched?.[0]}"`} en el compendio del mundo ni en ` +
        `los compendios configurados, así que la poción no se ha creado en la ficha. El GM puede añadirla a mano ` +
        `y revisar "Compendios de origen".`;
    case "noActor":
      return "No se pudo encontrar la ficha del personaje para añadirle la poción.";
    default:
      return `No se pudo crear la poción en la ficha: ${result.error ?? "error desconocido"}.`;
  }
}

/** Línea del mensaje de chat que dice si la poción llegó a la ficha. */
function craftResultChatLine(result, text) {
  const safe = foundry.utils.escapeHTML?.(text) ?? text;
  return result.created
    ? `<strong>En la ficha:</strong> ${safe}`
    : `<strong>⚠ No llegó a la ficha:</strong> ${safe}`;
}

function reportPortalError(err) {
  console.error("Taller de Pociones | No se pudo abrir el portal:", err);
  ui.notifications.error("El Taller no pudo abrir la ventana. Abre la consola (F12) para ver el error.");
}
