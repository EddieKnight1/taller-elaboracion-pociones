import { SKILLS_ES } from "./dnd5e-actor.js";
import { MODULE_ID } from "./settings.js";
import { DEFAULT_ROUND_SKILLS, ROUND_LABELS, getRoundSkills, settingKeyForRound } from "./crafting-skills.js";

import { TEMPLATE_PATH } from "./module-id.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Pantalla de ajustes para elegir qué habilidades se pueden usar en cada una
 * de las tres rondas de elaboración.
 *
 * Va en una ventana propia y no como tres ajustes de texto porque son 18
 * habilidades por ronda: con un campo de texto, una errata dejaría la ronda
 * sin opciones y al jugador sin poder tirar. Con casillas eso no puede pasar,
 * y además se valida que ninguna ronda se quede vacía antes de guardar.
 */
export class CraftingSkillsMenu extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "taller-crafting-skills",
    tag: "div",
    classes: ["taller-window"],
    window: { title: "Habilidades por ronda", icon: "fa-solid fa-flask", resizable: true },
    position: { width: 560, height: "auto" },
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/crafting-skills-menu.hbs` },
  };

  async _prepareContext() {
    const current = getRoundSkills();
    return {
      rounds: ROUND_LABELS.map((label, i) => ({
        index: i,
        number: i + 1,
        label,
        skills: Object.entries(SKILLS_ES).map(([key, name]) => ({
          key,
          name,
          checked: current[i].includes(key),
        })),
      })),
    };
  }

  _onRender() {
    this.element.querySelector("[data-action='save']")?.addEventListener("click", () => this._save());
    this.element.querySelector("[data-action='reset']")?.addEventListener("click", () => this._reset());
  }

  _readRound(index) {
    return Array.from(this.element.querySelectorAll(`input[data-round='${index}']:checked`)).map(
      (input) => input.value
    );
  }

  async _save() {
    const selections = [0, 1, 2].map((i) => this._readRound(i));
    const empty = selections.findIndex((list) => list.length === 0);
    if (empty !== -1) {
      return ui.notifications.warn(
        `La ronda ${empty + 1} (${ROUND_LABELS[empty]}) se quedaría sin ninguna habilidad. Marca al menos una.`
      );
    }
    for (let i = 0; i < selections.length; i++) {
      await game.settings.set(MODULE_ID, settingKeyForRound(i), selections[i].join(","));
    }
    ui.notifications.info("Habilidades de elaboración guardadas.");
    this.close();
  }

  async _reset() {
    for (let i = 0; i < DEFAULT_ROUND_SKILLS.length; i++) {
      await game.settings.set(MODULE_ID, settingKeyForRound(i), DEFAULT_ROUND_SKILLS[i].join(","));
    }
    ui.notifications.info("Habilidades de elaboración restauradas a los valores por defecto.");
    this.render();
  }
}
