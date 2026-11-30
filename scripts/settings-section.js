import { MODULE_ID, TEMPLATE_PATH } from "./module-id.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Ventana de ajustes para un bloque del módulo.
 *
 * Foundry no tiene cabeceras de sección en la pestaña de módulos: o un ajuste
 * sale suelto en la lista general, o se mete en una ventana propia. Para
 * separar con claridad "La Taberna" de "El Taller" se usa esto: los ajustes de
 * cada bloque se registran con `config: false` y se editan aquí.
 *
 * La clase no sabe nada de los ajustes concretos. Lee la definición de cada
 * uno del registro de Foundry (`game.settings.settings`) y pinta el control
 * que toca. Así, el día que el módulo se parta en dos, cada mitad se lleva su
 * lista de claves y esta clase se va con las dos sin tocar nada.
 */
export class SettingsSectionApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    tag: "div",
    // Altura máxima y scroll en el CSS (taller-window / taller-settings-window):
    // antes la ventana crecía con el contenido y en pantallas pequeñas no se
    // veía el final ni el botón de Guardar.
    classes: ["taller-window", "taller-settings-window"],
    position: { width: 620, height: "auto" },
    window: { icon: "fa-solid fa-sliders", resizable: true },
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/settings-section.hbs` },
  };

  /** Las subclases definen estas dos cosas. */
  static SECTION_TITLE = "Ajustes";
  static SECTION_KEYS = [];
  static SECTION_INTRO = null;

  get title() {
    return this.constructor.SECTION_TITLE;
  }

  async _prepareContext() {
    return {
      intro: this.constructor.SECTION_INTRO,
      fields: this.constructor.SECTION_KEYS.map((key) => describeSetting(key)).filter(Boolean),
    };
  }

  _onRender() {
    this.element.querySelector("[data-action='save']")?.addEventListener("click", () => this._save());
    this.element.querySelector("[data-action='reset']")?.addEventListener("click", () => this._reset());
    // El número junto a cada deslizador sigue al control.
    this.element.querySelectorAll("input[type='range']").forEach((input) => {
      input.addEventListener("input", () => {
        const echo = this.element.querySelector(`[data-echo='${input.name}']`);
        if (echo) echo.textContent = input.value;
      });
    });
  }

  _readValue(field) {
    const input = this.element.querySelector(`[name='${field.key}']`);
    if (!input) return undefined;
    if (field.kind === "boolean") return input.checked;
    if (field.kind === "number" || field.kind === "range") {
      const n = Number(input.value);
      return Number.isFinite(n) ? n : field.default;
    }
    return input.value;
  }

  async _save() {
    const fields = this.constructor.SECTION_KEYS.map((key) => describeSetting(key)).filter(Boolean);
    let failures = 0;
    for (const field of fields) {
      const value = this._readValue(field);
      if (value === undefined) continue;
      try {
        await game.settings.set(MODULE_ID, field.key, value);
      } catch (err) {
        failures += 1;
        console.error(`Taller de Pociones | No se pudo guardar el ajuste "${field.key}":`, err);
      }
    }
    if (failures) {
      ui.notifications.warn(`Se guardaron los ajustes, pero ${failures} fallaron. Detalle en la consola (F12).`);
    } else {
      ui.notifications.info(`${this.constructor.SECTION_TITLE}: ajustes guardados.`);
    }
    this.close();
  }

  async _reset() {
    const fields = this.constructor.SECTION_KEYS.map((key) => describeSetting(key)).filter(Boolean);
    for (const field of fields) {
      try {
        await game.settings.set(MODULE_ID, field.key, field.default);
      } catch (err) {
        console.error(`Taller de Pociones | No se pudo restaurar el ajuste "${field.key}":`, err);
      }
    }
    ui.notifications.info(`${this.constructor.SECTION_TITLE}: valores por defecto restaurados.`);
    this.render();
  }
}

/** Traduce la definición registrada de un ajuste a lo que necesita la plantilla. */
function describeSetting(key) {
  const def = game.settings.settings.get(`${MODULE_ID}.${key}`);
  if (!def) {
    console.warn(`Taller de Pociones | El ajuste "${key}" no está registrado; no se muestra.`);
    return null;
  }

  let value;
  try {
    value = game.settings.get(MODULE_ID, key);
  } catch {
    value = def.default;
  }

  const base = {
    key,
    name: def.name ?? key,
    hint: def.hint ?? null,
    value,
    default: def.default,
  };

  // El tipo se resuelve aquí y la plantilla solo mira banderas booleanas: así
  // no depende de que Foundry tenga registrado un helper de comparación.
  const shaped = (kind, extra = {}) => ({
    ...base,
    kind,
    isBoolean: kind === "boolean",
    isSelect: kind === "select",
    isRange: kind === "range",
    isNumber: kind === "number",
    isText: kind === "text",
    ...extra,
  });

  if (def.type === Boolean) return shaped("boolean", { checked: !!value });
  if (def.choices) {
    return shaped("select", {
      options: Object.entries(def.choices).map(([v, label]) => ({
        value: v,
        label,
        selected: String(v) === String(value),
      })),
    });
  }
  if (def.type === Number) {
    if (def.range) {
      return shaped("range", { min: def.range.min, max: def.range.max, step: def.range.step });
    }
    return shaped("number");
  }
  return shaped("text");
}
