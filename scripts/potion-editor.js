import { MODULE_ID, TEMPLATE_PATH } from "./module-id.js";
import { getSetting } from "./settings.js";
import { POTIONS, RARITIES, CATEGORIES, getPotion } from "./potions-catalog.js";
import { MISHAPS, resolveEntry } from "./potion-tables.js";
import { outcomeMatrix } from "./engine-potions.js";
import { QUALITY_MULTIPLIER } from "./potion-price.js";
import {
  TABLE_KINDS, loadConfig, saveConfig, emptyConfig, resolvePotions, resolvePotion, potionDc, potionCost,
  tablesFor, categoryTable, diffAgainstCatalog, customPotionId,
} from "./potion-config.js";
import { AUTO_TYPES, CONDITIONS, SKILLS, VARIANTS, describeAuto, defaultAuto, validateAuto, sanitizeEntry, nestedVariantLabels } from "./outcome-types.js";
import { potionFromItem, findDuplicate } from "./potion-from-item.js";
import { isFullGamemaster } from "./world-compendium.js";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

/**
 * Editor de pociones (1.0.2).
 *
 * Dos ventanas:
 *
 * 1. **PotionListMenu** ("El Taller: pociones"): tabla de todas las pociones
 *    con su rareza, CD y coste, casilla para activarlas y botón para abrir su
 *    editor. Acepta que se le suelte un objeto de un compendio para crear una
 *    poción nueva a partir de él.
 * 2. **PotionEditorApp** ("Editar poción"): propiedades de la poción, lo que
 *    da cada combinación de aciertos y fallos, y las tablas de efectos
 *    adicionales e inconvenientes, con sus automatizaciones.
 *
 * Todo se guarda en el ajuste de mundo `potionConfig` (ver potion-config.js).
 * Solo el rol Gamemaster puede guardar (decisión 7 del backlog): el menú de
 * ajustes "restricted" deja entrar también al Asistente, así que se comprueba
 * aquí y al Asistente se le enseña en solo lectura.
 */

const TABLE_LABELS = { effects: "Efectos adicionales", drawbacks: "Inconvenientes" };
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/** Datos del arrastre, con la API de Foundry 14 y una alternativa por si cambia. */
function dragData(event) {
  try {
    const TextEditor = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TextEditor?.getDragEventData?.(event);
    if (data && Object.keys(data).length) return data;
  } catch {
    /* se prueba abajo */
  }
  try {
    return JSON.parse(event.dataTransfer?.getData("text/plain") || "{}");
  } catch {
    return {};
  }
}

/** Objeto soltado en una ventana del editor, o null con aviso. */
async function droppedItem(event) {
  event.preventDefault();
  const data = dragData(event);
  if (data?.type !== "Item" || !data.uuid) {
    ui.notifications.warn("Suelta aquí un objeto (de un compendio, del directorio de objetos o de una ficha).");
    return null;
  }
  const item = await fromUuid(data.uuid);
  if (!item) {
    ui.notifications.warn("No se pudo cargar el objeto soltado.");
    return null;
  }
  return item;
}

/** Nombre en español de un tipo de daño de dnd5e. */
function damageLabel(type) {
  const label = CONFIG.DND5E?.damageTypes?.[type]?.label;
  return label ? game.i18n.localize(label).toLowerCase() : type;
}

/** Conserva el scroll de la ventana entre renderizados (si no, vuelve arriba en cada cambio). */
function rememberScroll(app) {
  app._scrollTop = app.element?.querySelector(".section-scroll")?.scrollTop ?? 0;
}
function restoreScroll(app) {
  const box = app.element?.querySelector(".section-scroll");
  if (box && app._scrollTop) box.scrollTop = app._scrollTop;
}

function openList() {
  return foundry.applications.instances?.get?.("taller-potion-list") ?? null;
}

/* ------------------------------------------------------------------ */
/*  Ventana 1: la tabla de pociones                                    */
/* ------------------------------------------------------------------ */

export class PotionListMenu extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "taller-potion-list",
    tag: "div",
    classes: ["taller-window", "taller-settings-window"],
    window: { title: "El Taller: pociones", icon: "fa-solid fa-flask-vial", resizable: true },
    position: { width: 760, height: 720 },
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/potion-list.hbs` },
  };

  constructor(options) {
    super(options);
    // Cambios de la tabla (activa, CD, coste) que aún no se han guardado. Se
    // guardan aparte para que sobrevivan a un renderizado (al guardar otra
    // poción en el editor, esta ventana se repinta).
    this._pending = {};
  }

  async _prepareContext() {
    const config = loadConfig();
    const canEdit = isFullGamemaster();
    const potions = resolvePotions(config);
    const rarityCosts = Object.fromEntries(
      Object.entries(RARITIES).map(([key, r]) => [key, Number(getSetting(r.costSetting)) || 0])
    );
    const groups = Object.entries(CATEGORIES).map(([key, label]) => {
      const rows = potions
        .filter((p) => p.category === key)
        .map((p) => {
          const pending = this._pending[p.id] ?? {};
          const enabled = pending.enabled ?? p.enabled !== false;
          const dc = pending.dc !== undefined ? pending.dc : p.dc;
          const cost = pending.cost !== undefined ? pending.cost : p.cost;
          return {
            id: p.id,
            name: p.name,
            custom: p.custom,
            rarityLabel: RARITIES[p.rarity].label,
            enabled,
            dc: dc ?? "",
            dcPlaceholder: RARITIES[p.rarity].dc,
            dcOverridden: dc !== null && dc !== "" && dc !== undefined,
            cost: cost ?? "",
            costPlaceholder: rarityCosts[p.rarity],
            costOverridden: cost !== null && cost !== "" && cost !== undefined,
            needsValues: !!p.sourceRarity && (dc === null || dc === "" || cost === null || cost === ""),
            tablesEdited: !!config.potions[p.id]?.tables,
            dirty: !!this._pending[p.id],
          };
        });
      return { key, label, count: rows.length, rows };
    }).filter((g) => g.rows.length);

    const total = potions.length;
    const active = groups.reduce((n, g) => n + g.rows.filter((r) => r.enabled).length, 0);
    return {
      canEdit,
      groups,
      total,
      active,
      dirty: Object.keys(this._pending).length > 0,
      rarities: Object.entries(RARITIES).map(([key, r]) => ({ label: r.label, dc: r.dc, cost: rarityCosts[key] })),
      editedCategories: Object.keys(config.tables).map((c) => CATEGORIES[c]).filter(Boolean),
    };
  }

  async _preRender(context, options) {
    rememberScroll(this);
    return super._preRender(context, options);
  }

  _onRender() {
    restoreScroll(this);
    const el = this.element;
    el.querySelectorAll("[data-action='edit']").forEach((btn) =>
      btn.addEventListener("click", () => PotionEditorApp.openFor(btn.dataset.potionId))
    );
    if (!isFullGamemaster()) return;

    el.querySelectorAll("input[data-row]").forEach((input) =>
      input.addEventListener("change", () => this._readRow(input.dataset.row))
    );
    el.querySelectorAll("[data-action='revert']").forEach((btn) =>
      btn.addEventListener("click", () => {
        const id = btn.dataset.potionId;
        this._pending[id] = { ...(this._pending[id] ?? {}), [btn.dataset.field]: null };
        this.render();
      })
    );
    el.querySelector("[data-action='new']")?.addEventListener("click", () => PotionEditorApp.openNew());
    el.querySelector("[data-action='save']")?.addEventListener("click", () => this._save());
    el.querySelector("[data-action='reset-all']")?.addEventListener("click", () => this._resetAll());

    // Soltar un objeto en cualquier parte de la ventana crea una poción nueva.
    el.addEventListener("dragover", (event) => event.preventDefault());
    el.addEventListener("drop", (event) => this._onDrop(event));
  }

  _readRow(id) {
    const row = this.element.querySelector(`tr[data-potion-id='${id}']`);
    if (!row) return;
    const number = (field) => {
      const raw = row.querySelector(`input[data-field='${field}']`)?.value?.trim();
      return raw === "" || raw === undefined ? null : Number(raw);
    };
    this._pending[id] = {
      enabled: row.querySelector("input[data-field='enabled']")?.checked ?? true,
      dc: number("dc"),
      cost: number("cost"),
    };
    this.render();
  }

  async _save() {
    const ids = Object.keys(this._pending);
    if (!ids.length) return ui.notifications.info("No hay cambios que guardar.");
    for (const id of ids) {
      const { dc, cost } = this._pending[id];
      if (dc !== null && dc !== undefined && !(Number.isInteger(dc) && dc >= 1 && dc <= 40)) {
        return ui.notifications.warn(`La CD de "${resolvePotion(loadConfig(), id)?.name ?? id}" tiene que ser un número entero entre 1 y 40.`);
      }
      if (cost !== null && cost !== undefined && !(Number.isFinite(cost) && cost >= 0)) {
        return ui.notifications.warn(`El coste de "${resolvePotion(loadConfig(), id)?.name ?? id}" no puede ser negativo.`);
      }
    }
    const config = loadConfig();
    for (const id of ids) {
      const change = this._pending[id];
      const current = config.potions[id] ?? {};
      const next = { ...current, enabled: change.enabled, dc: change.dc, cost: change.cost };
      if (current.custom) {
        config.potions[id] = { ...next, enabled: change.enabled !== false };
      } else {
        const base = getPotion(id) ?? {};
        const { tables } = current;
        // Se rehace la diferencia con el catálogo: lo que vuelve al valor por
        // defecto deja de guardarse y vuelve a heredar.
        const merged = { ...resolvePotion(config, id), ...next };
        config.potions[id] = { ...diffAgainstCatalog(base, merged), ...(tables ? { tables } : {}) };
      }
    }
    await saveConfig(config);
    this._pending = {};
    ui.notifications.info("Pociones guardadas.");
    this.render();
  }

  async _resetAll() {
    const ok = await DialogV2.confirm({
      window: { title: "Restablecer las pociones" },
      content:
        "<p>Se deshace <strong>todo</strong> lo hecho en el editor: CD y costes propios, pociones desactivadas, " +
        "tablas editadas y <strong>las pociones que hayas creado</strong>. El catálogo vuelve a ser el del módulo.</p>" +
        "<p>Las pociones ya elaboradas en las fichas no cambian. ¿Seguro?</p>",
    });
    if (!ok) return;
    await saveConfig(emptyConfig());
    this._pending = {};
    ui.notifications.info("Pociones restablecidas a las del módulo.");
    this.render();
  }

  async _onDrop(event) {
    const item = await droppedItem(event);
    if (!item) return;
    const data = item.toObject();
    const duplicate = findDuplicate(resolvePotions(loadConfig()), data, item.uuid);
    if (duplicate) {
      ui.notifications.info(`"${item.name}" ya está en el Taller como "${duplicate.name}": se abre su editor.`);
      return PotionEditorApp.openFor(duplicate.id);
    }
    PotionEditorApp.openNew({ item, data });
  }
}

/* ------------------------------------------------------------------ */
/*  Ventana 2: el editor de una poción                                 */
/* ------------------------------------------------------------------ */

export class PotionEditorApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    tag: "div",
    classes: ["taller-window", "taller-settings-window", "taller-potion-editor-window"],
    window: { icon: "fa-solid fa-flask", resizable: true },
    position: { width: 820, height: 760 },
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/potion-editor.hbs` },
  };

  /** Abre (o trae al frente) el editor de una poción existente. */
  static openFor(potionId) {
    const existing = foundry.applications.instances?.get?.(`taller-potion-editor-${potionId}`);
    if (existing) return existing.bringToFront?.() ?? existing.render(true);
    const potion = resolvePotion(loadConfig(), potionId);
    if (!potion) return ui.notifications.warn("Esa poción ya no existe.");
    const app = new PotionEditorApp({ id: `taller-potion-editor-${potionId}`, potion });
    return app.render(true);
  }

  /** Editor de una poción nueva, vacía o leída de un objeto soltado. */
  static openNew({ item = null, data = null } = {}) {
    const id = customPotionId(foundry.utils.randomID(10));
    let potion = {
      id, custom: true, enabled: true, name: "Poción nueva", blurb: "", rarity: "common", category: "UTL",
      dc: null, cost: null, sourceUuid: null, identifiers: [], srdNames: [], sourceIds: {},
      hasDice: true, noDrink: false, damageType: null, drinkActivity: null, sourceRarity: null,
    };
    let notes = [];
    if (item) {
      const read = potionFromItem(data ?? item.toObject(), item.uuid, { damageLabel });
      potion = { ...potion, ...read.potion, id, custom: true, enabled: true };
      notes = read.notes;
    }
    const app = new PotionEditorApp({ id: `taller-potion-editor-${id}`, potion, isNew: true, notes });
    return app.render(true);
  }

  constructor({ potion, isNew = false, notes = [], ...options }) {
    super(options);
    this.isNew = isNew;
    this.notes = notes;
    this.potionId = potion.id;
    const config = loadConfig();
    const tables = tablesFor(config, potion);
    this.draft = {
      props: clone(potion),
      mode: Object.fromEntries(TABLE_KINDS.map((k) => [k, tables[k].source === "own" ? "own" : "category"])),
      own: Object.fromEntries(TABLE_KINDS.map((k) => [k, tables[k].source === "own" ? clone(tables[k].entries) : null])),
      // Copias de las tablas de categoría que se van tocando (por categoría,
      // porque el GM puede cambiar la categoría de la poción mientras edita).
      category: {},
    };
    this.editing = null; // { kind, index }
  }

  get title() {
    return `${this.isNew ? "Nueva poción" : "Editar poción"}: ${this.draft.props.name || "(sin nombre)"}`;
  }

  /** La tabla de un tipo que se ve ahora mismo (propia o de la categoría). */
  _table(kind) {
    if (this.draft.mode[kind] === "own") return (this.draft.own[kind] ??= []);
    const cat = this.draft.props.category;
    return this.draft.category[cat]?.[kind] ?? categoryTable(loadConfig(), cat, kind);
  }

  /** La misma tabla, pero lista para modificarla (copia la de categoría si hace falta). */
  _mutableTable(kind) {
    if (this.draft.mode[kind] === "own") return (this.draft.own[kind] ??= []);
    const cat = this.draft.props.category;
    this.draft.category[cat] ??= {};
    this.draft.category[cat][kind] ??= categoryTable(loadConfig(), cat, kind);
    return this.draft.category[cat][kind];
  }

  async _prepareContext() {
    const canEdit = isFullGamemaster();
    const p = this.draft.props;
    const config = loadConfig();
    const factor = Number(getSetting("craftedResaleFactor"));
    const cost = potionCost(p);
    const sameCategory = resolvePotions(config).filter((x) => x.category === p.category && x.id !== p.id).length;

    const matrix = outcomeMatrix().map((row) => ({
      ...row,
      marks: row.rounds.map((ok) => ({ ok })),
      failed: row.quality === "failed",
      price: row.quality === "failed"
        ? "—"
        : factor > 0 ? `${Math.round(cost * (QUALITY_MULTIPLIER[row.quality] ?? 1) * factor)} gp` : "del compendio",
    }));

    const tables = TABLE_KINDS.map((kind) => {
      const entries = this._table(kind);
      const own = this.draft.mode[kind] === "own";
      return {
        kind,
        title: TABLE_LABELS[kind],
        die: entries.length,
        own,
        sharedWith: sameCategory,
        categoryLabel: CATEGORIES[p.category],
        rows: entries.map((entry, index) => {
          const resolved = resolveEntry(sanitizeEntry(entry), p);
          const variantUsed = resolved.label !== entry.label || resolved.text !== entry.text;
          return {
            index,
            roll: index + 1,
            label: resolved.label || "(sin nombre)",
            text: resolved.text,
            auto: describeAuto(resolved.auto),
            variantUsed,
            editing: this.editing?.kind === kind && this.editing?.index === index,
            form: this.editing?.kind === kind && this.editing?.index === index ? this._entryForm(entry) : null,
          };
        }),
      };
    });

    const select = (options, current) =>
      Object.entries(options).map(([value, label]) => ({ value, label, selected: value === current }));

    return {
      canEdit,
      isNew: this.isNew,
      custom: !!p.custom,
      notes: this.notes,
      p,
      dcPlaceholder: RARITIES[p.rarity].dc,
      costPlaceholder: Number(getSetting(RARITIES[p.rarity].costSetting)) || 0,
      effectiveDc: potionDc(p),
      effectiveCost: cost,
      rarityOptions: select(Object.fromEntries(Object.entries(RARITIES).map(([k, r]) => [k, r.label])), p.rarity),
      categoryOptions: select(CATEGORIES, p.category),
      sourceRarityNote: p.sourceRarity
        ? `El objeto de origen es de rareza "${p.sourceRarity}": fija la CD y el coste de esta poción.`
        : null,
      matrix,
      resaleFactor: factor,
      tables,
      mishaps: MISHAPS.map((m) => m.label).join(" · "),
    };
  }

  /** Formulario de edición de una entrada: la principal y sus tres variantes. */
  _entryForm(entry) {
    const block = (key, title, data, optional) => {
      const auto = data?.auto ?? null;
      const type = auto?.type ?? "";
      const params = (AUTO_TYPES[type]?.params ?? []).map((param) => {
        let value = auto?.[param.key];
        if (param.kind === "minutes") value = Number(value) > 0 ? Math.round((Number(value) / 60) * 100) / 100 : "";
        if (param.kind === "condition") value = Array.isArray(value) ? value[0] : value;
        const options =
          param.kind === "condition" ? CONDITIONS : param.kind === "skill" ? SKILLS : null;
        return {
          key: param.key,
          label: param.label,
          kind: param.kind,
          isSelect: !!options,
          isNumber: param.kind === "number" || param.kind === "minutes",
          step: param.kind === "minutes" ? "any" : (param.step ?? "any"),
          value: value ?? "",
          options: options
            ? Object.entries(options).map(([v, l]) => ({ value: v, label: l, selected: v === value }))
            : null,
        };
      });
      return {
        key,
        title,
        optional,
        enabled: !optional || !!data,
        // Variantes dentro de esta variante (ver sanitizeEntry): no se editan
        // aquí, pero se conservan al guardar.
        nested: optional ? nestedVariantLabels(data).join(", ") : "",
        label: data?.label ?? "",
        text: data?.text ?? "",
        typeOptions: Object.entries(AUTO_TYPES).map(([v, def]) => ({ value: v, label: def.label, selected: v === type })),
        params,
      };
    };
    return {
      blocks: [
        block("main", "Resultado", entry, false),
        ...Object.entries(VARIANTS).map(([key, title]) => block(key, title, entry[key], true)),
      ],
    };
  }

  async _preRender(context, options) {
    rememberScroll(this);
    return super._preRender(context, options);
  }

  _onRender() {
    restoreScroll(this);
    const el = this.element;
    if (!isFullGamemaster()) return;

    // Propiedades: se copian al borrador al cambiar. Las que cambian lo que
    // se ve (rareza, categoría, dados, aceite, CD, coste) repintan.
    el.querySelectorAll("[data-prop]").forEach((input) =>
      input.addEventListener("change", () => {
        this._readProp(input);
        if (input.dataset.rerender !== undefined) this.render();
        else if (input.dataset.prop === "name") {
          // El título de la ventana no se repinta con el contenido: se cambia a mano.
          const titleEl = this.window?.title;
          if (titleEl) titleEl.textContent = this.title;
        }
      })
    );

    el.querySelector("[data-action='save']")?.addEventListener("click", () => this._save());
    el.querySelector("[data-action='cancel']")?.addEventListener("click", () => this.close());
    el.querySelector("[data-action='reset']")?.addEventListener("click", () => this._resetPotion());
    el.querySelector("[data-action='delete']")?.addEventListener("click", () => this._deletePotion());
    el.querySelector("[data-action='open-source']")?.addEventListener("click", async () => {
      const doc = this.draft.props.sourceUuid ? await fromUuid(this.draft.props.sourceUuid) : null;
      if (doc) doc.sheet.render(true);
      else ui.notifications.warn("No se encuentra el objeto de origen.");
    });

    const drop = el.querySelector("[data-drop='source']");
    drop?.addEventListener("dragover", (event) => event.preventDefault());
    drop?.addEventListener("drop", (event) => this._onDropSource(event));

    el.querySelectorAll("[data-action='table-mode']").forEach((select) =>
      select.addEventListener("change", () => this._setMode(select.dataset.kind, select.value))
    );
    el.querySelectorAll("[data-action='edit-entry']").forEach((btn) =>
      btn.addEventListener("click", () => this._toggleEdit(btn.dataset.kind, Number(btn.dataset.index)))
    );
    el.querySelectorAll("[data-action='remove-entry']").forEach((btn) =>
      btn.addEventListener("click", () => this._removeEntry(btn.dataset.kind, Number(btn.dataset.index)))
    );
    el.querySelectorAll("[data-action='move-entry']").forEach((btn) =>
      btn.addEventListener("click", () => this._moveEntry(btn.dataset.kind, Number(btn.dataset.index), Number(btn.dataset.dir)))
    );
    el.querySelectorAll("[data-action='add-entry']").forEach((btn) =>
      btn.addEventListener("click", () => this._addEntry(btn.dataset.kind))
    );
    el.querySelectorAll("[data-action='restore-table']").forEach((btn) =>
      btn.addEventListener("click", () => this._restoreCategoryTable(btn.dataset.kind))
    );

    // Formulario de la entrada abierta: cada cambio se copia al borrador; el
    // tipo de automatización y las variantes repintan (cambian los campos).
    el.querySelectorAll("[data-entry-field]").forEach((input) =>
      input.addEventListener("change", () => {
        this._readEntryForm();
        if (input.dataset.rerender !== undefined) this.render();
      })
    );
    el.querySelector("[data-action='done-entry']")?.addEventListener("click", () => {
      this._readEntryForm();
      this.editing = null;
      this.render();
    });
  }

  _readProp(input) {
    const key = input.dataset.prop;
    const p = this.draft.props;
    if (input.type === "checkbox") p[key] = input.checked;
    else if (key === "dc" || key === "cost") p[key] = input.value.trim() === "" ? null : Number(input.value);
    else if (key === "damageType") p[key] = input.value.trim() || null;
    else p[key] = input.value;
    // Al cambiar de categoría, la entrada abierta deja de existir en la tabla nueva.
    if (key === "category") this.editing = null;
  }

  _readEntryForm() {
    if (!this.editing) return;
    const { kind, index } = this.editing;
    const table = this._mutableTable(kind);
    const entry = table[index];
    if (!entry) return;
    const form = this.element.querySelector(".taller-entry-form");
    if (!form) return;

    for (const blockEl of form.querySelectorAll("[data-block]")) {
      const key = blockEl.dataset.block;
      const field = (name) => blockEl.querySelector(`[data-entry-field='${name}']`);
      if (key !== "main" && !field("enabled")?.checked) {
        delete entry[key];
        continue;
      }
      const target = key === "main" ? entry : (entry[key] ??= {});
      target.label = field("label")?.value ?? "";
      target.text = field("text")?.value ?? "";
      const type = field("type")?.value ?? "";
      const previous = target.auto?.type === type ? target.auto : null;
      if (!type) {
        target.auto = null;
        continue;
      }
      // Tipo nuevo: valores por defecto; mismo tipo: lo que haya en los campos.
      const auto = previous ? { ...previous } : defaultAuto(type);
      if (previous) {
        for (const param of AUTO_TYPES[type].params) {
          const input = blockEl.querySelector(`[data-entry-field='param'][data-param='${param.key}']`);
          if (!input) continue;
          const raw = input.value;
          if (param.kind === "number") auto[param.key] = raw === "" ? null : Number(raw);
          else if (param.kind === "minutes") auto[param.key] = raw === "" ? null : Math.round(Number(raw) * 60);
          else if (param.kind === "condition") auto[param.key] = raw ? [raw] : [];
          else auto[param.key] = raw.trim();
        }
      }
      target.auto = auto;
    }
  }

  _toggleEdit(kind, index) {
    this._readEntryForm();
    const same = this.editing?.kind === kind && this.editing?.index === index;
    this.editing = same ? null : { kind, index };
    this.render();
  }

  _addEntry(kind) {
    this._readEntryForm();
    const table = this._mutableTable(kind);
    table.push({ label: "Resultado nuevo", text: "", auto: null });
    this.editing = { kind, index: table.length - 1 };
    this.render();
  }

  async _removeEntry(kind, index) {
    this._readEntryForm();
    const table = this._mutableTable(kind);
    if (table.length <= 1) return ui.notifications.warn("La tabla necesita al menos un resultado.");
    table.splice(index, 1);
    this.editing = null;
    this.render();
  }

  _moveEntry(kind, index, dir) {
    this._readEntryForm();
    const table = this._mutableTable(kind);
    const to = index + dir;
    if (to < 0 || to >= table.length) return;
    [table[index], table[to]] = [table[to], table[index]];
    if (this.editing?.kind === kind && this.editing.index === index) this.editing.index = to;
    this.render();
  }

  _setMode(kind, mode) {
    this._readEntryForm();
    if (mode === "own" && this.draft.mode[kind] !== "own") {
      // La tabla propia empieza como copia de la de la categoría.
      this.draft.own[kind] = clone(this._table(kind));
    }
    if (mode === "category") this.draft.own[kind] = null;
    this.draft.mode[kind] = mode;
    this.editing = null;
    this.render();
  }

  async _restoreCategoryTable(kind) {
    const cat = this.draft.props.category;
    const ok = await DialogV2.confirm({
      window: { title: "Restablecer tabla" },
      content: `<p>La tabla de <strong>${TABLE_LABELS[kind].toLowerCase()}</strong> de ${CATEGORIES[cat]} vuelve a ser la del módulo para todas sus pociones al guardar.</p>`,
    });
    if (!ok) return;
    this.draft.category[cat] ??= {};
    this.draft.category[cat][kind] = categoryTable(emptyConfig(), cat, kind);
    this.editing = null;
    this.render();
  }

  async _onDropSource(event) {
    event.stopPropagation();
    const item = await droppedItem(event);
    if (!item) return;
    const read = potionFromItem(item.toObject(), item.uuid, { damageLabel });
    const p = this.draft.props;
    // Cambiar el origen no toca lo que el GM ya haya editado (nombre,
    // categoría, CD…): solo lo que identifica el objeto.
    p.sourceUuid = item.uuid;
    p.drinkActivity = read.potion.drinkActivity;
    p.sourceRarity = read.potion.sourceRarity;
    if (p.custom) {
      p.identifiers = read.potion.identifiers;
      p.srdNames = read.potion.srdNames;
      p.sourceIds = read.potion.sourceIds;
    }
    this.notes = read.notes;
    this.render();
  }

  /** Comprueba el borrador. Devuelve el primer problema, o null. */
  _validate() {
    const p = this.draft.props;
    if (!String(p.name ?? "").trim()) return "La poción necesita un nombre.";
    if (p.custom && !p.sourceUuid) return "Arrastra el objeto de origen: el Taller clona la poción de él.";
    if (p.dc !== null && !(Number.isInteger(p.dc) && p.dc >= 1 && p.dc <= 40)) return "La CD tiene que ser un número entero entre 1 y 40.";
    if (p.cost !== null && !(Number.isFinite(p.cost) && p.cost >= 0)) return "El coste no puede ser negativo.";
    if (p.sourceRarity && (p.dc === null || p.cost === null)) {
      return `El objeto de origen es de rareza "${p.sourceRarity}": fija la CD y el coste de la poción.`;
    }
    for (const kind of TABLE_KINDS) {
      const table = this._table(kind);
      if (!table.length) return `La tabla de ${TABLE_LABELS[kind].toLowerCase()} necesita al menos un resultado.`;
      for (const [i, entry] of table.entries()) {
        const where = `${TABLE_LABELS[kind]}, resultado ${i + 1}`;
        if (!String(entry.label ?? "").trim()) return `${where}: falta el nombre.`;
        if (!String(entry.text ?? "").trim()) return `${where}: falta el texto.`;
        for (const auto of [entry.auto, ...Object.keys(VARIANTS).map((k) => entry[k]?.auto)]) {
          const problem = validateAuto(auto);
          if (problem) return `${where}: ${problem}`;
        }
      }
    }
    return null;
  }

  async _save() {
    this._readEntryForm();
    const problem = this._validate();
    if (problem) return ui.notifications.warn(problem);

    const config = loadConfig();
    const p = clone(this.draft.props);
    p.name = p.name.trim();
    const ownTables = {};
    for (const kind of TABLE_KINDS) {
      if (this.draft.mode[kind] === "own") ownTables[kind] = this.draft.own[kind].map(sanitizeEntry);
    }

    if (p.custom) {
      const { id: _id, ...rest } = p;
      config.potions[this.potionId] = { ...rest, custom: true, ...(Object.keys(ownTables).length ? { tables: ownTables } : {}) };
    } else {
      const base = getPotion(this.potionId) ?? {};
      const diff = diffAgainstCatalog(base, p);
      config.potions[this.potionId] = { ...diff, ...(Object.keys(ownTables).length ? { tables: ownTables } : {}) };
    }

    // Tablas de categoría tocadas. Si quedan iguales a las del módulo no se
    // guardan, para que sigan recibiendo los cambios de versiones futuras.
    for (const [cat, kinds] of Object.entries(this.draft.category)) {
      for (const [kind, entries] of Object.entries(kinds)) {
        const clean = entries.map(sanitizeEntry);
        const defaults = categoryTable(emptyConfig(), cat, kind);
        config.tables[cat] ??= {};
        if (JSON.stringify(clean) === JSON.stringify(defaults)) delete config.tables[cat][kind];
        else config.tables[cat][kind] = clean;
      }
    }

    await saveConfig(config);
    ui.notifications.info(`${p.name}: guardada.`);
    this.isNew = false;
    const list = openList();
    if (list) {
      delete list._pending[this.potionId];
      list.render();
    }
    this.close();
  }

  async _resetPotion() {
    const ok = await DialogV2.confirm({
      window: { title: "Restablecer poción" },
      content:
        "<p>Esta poción vuelve a ser la del módulo: nombre, rareza, categoría, CD, coste, origen y tabla propia. " +
        "Las tablas de su categoría no se tocan.</p><p>¿Seguro?</p>",
    });
    if (!ok) return;
    const config = loadConfig();
    delete config.potions[this.potionId];
    await saveConfig(config);
    openList()?.render();
    ui.notifications.info("Poción restablecida.");
    this.close();
  }

  async _deletePotion() {
    if (this.isNew) return this.close();
    const ok = await DialogV2.confirm({
      window: { title: "Borrar poción" },
      content:
        `<p>Se borra <strong>${this.draft.props.name}</strong> del Taller. Las que ya se hayan elaborado se quedan ` +
        "en las fichas. Si estaba en el compendio del mundo, allí se queda hasta que la borres a mano.</p><p>¿Seguro?</p>",
    });
    if (!ok) return;
    const config = loadConfig();
    delete config.potions[this.potionId];
    await saveConfig(config);
    openList()?.render();
    ui.notifications.info("Poción borrada.");
    this.close();
  }
}

/** Para el informe de diagnose(): cuánto hay editado. */
export function editorSummary() {
  const config = loadConfig();
  const entries = Object.values(config.potions);
  return {
    pocionesEditadas: entries.filter((p) => !p.custom).length,
    pocionesCreadas: entries.filter((p) => p.custom).length,
    desactivadas: entries.filter((p) => p.enabled === false).length,
    tablasDeCategoriaEditadas: Object.keys(config.tables).length,
    deLaVersion: POTIONS.length,
    moduleId: MODULE_ID,
  };
}
