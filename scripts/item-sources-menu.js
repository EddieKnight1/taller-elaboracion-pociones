import { availableItemPacks, configuredPackIds, savePackList } from "./item-sources.js";

import { TEMPLATE_PATH } from "./module-id.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Pantalla para elegir en qué compendios se buscan las pociones originales y
 * en qué orden. El orden importa: se usa el primero que contenga la poción,
 * así que sirve para decidir qué versión gana cuando un objeto está en varios
 * compendios a la vez.
 */
export class ItemSourcesMenu extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "taller-item-sources",
    tag: "div",
    classes: ["taller-window"],
    window: { title: "Compendios de origen", icon: "fa-solid fa-book-atlas", resizable: true },
    position: { width: 560, height: "auto" },
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/item-sources-menu.hbs` },
  };

  constructor(options = {}) {
    super(options);
    // Copia de trabajo: no se guarda nada hasta pulsar Guardar.
    this.selected = configuredPackIds();
  }

  async _prepareContext() {
    const available = availableItemPacks();
    const known = new Map(available.map((p) => [p.id, p]));

    // Primero los marcados, en su orden; después el resto, alfabéticamente.
    const chosen = this.selected.map((id, index) => ({
      ...(known.get(id) ?? { id, label: id, origin: "no disponible ahora mismo" }),
      checked: true,
      position: index + 1,
      isFirst: index === 0,
      isLast: index === this.selected.length - 1,
      missing: !known.has(id),
    }));
    const rest = available
      .filter((p) => !this.selected.includes(p.id))
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((p) => ({ ...p, checked: false }));

    return { chosen, rest, hasChosen: chosen.length > 0 };
  }

  _onRender() {
    this.element.querySelectorAll("[data-action='toggle']").forEach((input) =>
      input.addEventListener("change", () => this._toggle(input.dataset.packId, input.checked))
    );
    this.element.querySelectorAll("[data-action='move']").forEach((btn) =>
      btn.addEventListener("click", () => this._move(btn.dataset.packId, Number(btn.dataset.delta)))
    );
    this.element.querySelector("[data-action='save']")?.addEventListener("click", () => this._save());
  }

  _toggle(packId, checked) {
    if (checked && !this.selected.includes(packId)) this.selected.push(packId);
    if (!checked) this.selected = this.selected.filter((id) => id !== packId);
    this.render();
  }

  _move(packId, delta) {
    const from = this.selected.indexOf(packId);
    const to = from + delta;
    if (from === -1 || to < 0 || to >= this.selected.length) return;
    const [item] = this.selected.splice(from, 1);
    this.selected.splice(to, 0, item);
    this.render();
  }

  async _save() {
    if (!this.selected.length) {
      return ui.notifications.warn("Marca al menos un compendio: sin ninguno no se puede crear ninguna poción.");
    }
    await savePackList(this.selected);
    ui.notifications.info("Compendios de origen guardados.");
    this.close();
  }
}
