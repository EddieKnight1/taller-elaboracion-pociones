import { cpToGpLabel } from "./currency.js";
import { animateDice } from "./dice3d.js";
import { colorForPlayerIndex } from "./player-colors.js";
import { getSetting } from "./settings.js";
import { skillLabel, ROUND_LABELS } from "./crafting-skills.js";
import { RARITIES } from "./potions-catalog.js";

import { TEMPLATE_PATH } from "./module-id.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Mesa de elaboración de pociones. A diferencia de las otras mesas del
 * módulo, aquí solo hay un jugador y ningún rival, así que no se espera a
 * nadie: cada ronda el jugador elige una habilidad de la lista y tira.
 *
 * Es un juego público de un solo jugador, así que la tirada se anima siempre
 * (no hay información que ocultar a nadie).
 */
export class PotionCraftingApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "taller-potions",
    tag: "div",
    classes: ["taller-window"],
    window: { icon: "fa-solid fa-flask" },
    position: { width: 420, height: "auto" },
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/potions.hbs` },
  };

  constructor(gameId, { label, ...options } = {}) {
    super(options);
    this.gameId = gameId;
    this.label = label ?? "Elaboración de Pociones";
    this._animatedRolls = 0;
  }

  get record() {
    return game.tallerPociones.games.get(this.gameId);
  }

  get title() {
    return this.label;
  }

  async _prepareContext() {
    const rec = this.record;
    if (!rec) return {};
    const g = rec.game;
    const player = g.players[0];
    const showColors = !getSetting("sameDiceColorForAll");
    const lastRoll = g.rolls[g.rolls.length - 1] ?? null;

    return {
      potionName: g.potion.name,
      potionBlurb: g.potion.blurb,
      rarityLabel: RARITIES[g.potion.rarity]?.label ?? "",
      dc: g.dc,
      costGp: cpToGpLabel(g.wagerCp),
      playerName: player.name,
      colorHex: showColors ? colorForPlayerIndex(0).hex : null,

      round: g.round,
      roundLabel: ROUND_LABELS[g.round - 1],
      successes: g.successes,
      fails: g.fails,
      progressDots: [1, 2, 3].map((n) => ({
        done: g.rolls.length >= n,
        success: g.rolls[n - 1]?.success ?? false,
      })),

      carriedModifier: g.nextRollModifier,
      carriedIsPenalty: g.nextRollModifier < 0,
      carriedLabel: formatBonus(g.nextRollModifier),

      choosing: g.status === "choosing",
      skills: g.allowedSkills.map((key) => ({
        key,
        label: skillLabel(key),
        bonus: player.skillBonuses[key] ?? 0,
        bonusLabel: formatBonus((player.skillBonuses[key] ?? 0) + g.nextRollModifier),
      })),

      lastRoll,
      revealing: g.status === "reveal",

      log: g.log.slice(-8),
      ended: g.status === "ended",
      qualityLabel: g.qualityLabel,
      failed: g.quality === "failed",
      effects: g.effects,
      drawbacks: g.drawbacks,
      mishaps: g.mishaps,
      itemNotice: rec.craftResult ?? null,
    };
  }

  _onRender() {
    this.element.querySelectorAll("[data-action='craft']").forEach((btn) =>
      btn.addEventListener("click", () =>
        game.tallerPociones.submitAction(this.gameId, "craft", { skillKey: btn.dataset.skill })
      )
    );
    this.element.querySelectorAll("[data-action='close-game']").forEach((btn) =>
      btn.addEventListener("click", () => {
        this.close();
        game.tallerPociones.games.delete(this.gameId);
      })
    );
    this._maybeAnimateDice();
  }

  /** Anima cada tirada nueva una sola vez (las tiradas ya resueltas no se repiten). */
  _maybeAnimateDice() {
    const g = this.record?.game;
    if (!g) return;
    if (g.rolls.length > this._animatedRolls) {
      this._animatedRolls = g.rolls.length;
      const last = g.rolls[g.rolls.length - 1];
      animateDice([last.natural], 20, { colorsetId: colorForPlayerIndex(0).colorsetId });
    }
  }
}

function formatBonus(value) {
  return value >= 0 ? `+${value}` : `${value}`;
}
