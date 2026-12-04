import { MODULE_ID, LEGACY_MODULE_ID } from "./module-id.js";
import { normalizeEffectData } from "./effect-data.js";

/**
 * Aplica los efectos de una poción elaborada a quien se la bebe.
 *
 * Por qué existe este fichero en vez de dejárselo a dnd5e: la vía "oficial"
 * (ActiveEffect embebido en el objeto + referencia desde la actividad) falla
 * por dos motivos independientes. Primero, al crear el objeto en la ficha
 * Foundry regenera los `_id` de los efectos embebidos, así que las
 * referencias de la actividad apuntan a efectos inexistentes. Y segundo,
 * aunque el enlace sobreviva, dnd5e ofrece aplicar los efectos **al objetivo
 * seleccionado**: si te bebes tu propia poción sin tener un token objetivo, no
 * se aplica nada. Módulos como Midi-QOL tapan lo segundo automatizando el
 * flujo, pero no queremos que el módulo dependa de tenerlos instalados.
 *
 * Así que lo hacemos nosotros: los efectos viajan como datos en una bandera
 * del objeto y se aplican sobre el actor que lo consume.
 *
 * Tras el split, La Taberna de las Apuestas 1.3.0 conserva una copia de este
 * fichero para las pociones antiguas, pero **se aparta** si el Taller está
 * activo. Así una poción antigua nunca aplica sus efectos dos veces.
 */

// dnd5e ha cambiado el nombre del hook de uso entre versiones, así que
// escuchamos todos los que conocemos y evitamos duplicados con una ventana
// corta por objeto (usar la misma poción dos veces en el mismo segundo no es
// un caso real; que dos hooks disparen por el mismo uso, sí).
const USE_HOOKS = ["dnd5e.postUseActivity", "dnd5e.useActivity", "dnd5e.useItem", "dnd5e.postUseItem"];
const DEDUPE_WINDOW_MS = 1000;
const recentlyHandled = new Map();

export function registerConsumptionHooks() {
  for (const hookName of USE_HOOKS) {
    Hooks.on(hookName, (...args) => {
      try {
        const item = extractItem(args);
        if (item) handleConsumption(item);
      } catch (err) {
        console.error("Taller de Pociones | Error al aplicar los efectos de la poción:", err);
      }
    });
  }

  // Red de seguridad. Los hooks de arriba cubren las versiones de dnd5e que
  // conocemos, pero si esta usa otro nombre no saltaría ninguno y el fallo
  // sería silencioso. Usar un objeto SIEMPRE publica una tarjeta en el chat,
  // así que de ahí sacamos el objeto y aplicamos los efectos igual. El control
  // de duplicados hace que, si además saltó un hook, no se aplique dos veces.
  //
  // OJO: createChatMessage salta en TODOS los clientes conectados, y el GM es
  // propietario de todas las fichas. Hasta la 1.0.0 solo se miraba
  // `actor.isOwner`, así que con el jugador y el GM conectados los dos
  // clientes aplicaban los efectos (el control de duplicados es por cliente).
  // Ahora solo actúa el cliente que publicó la tarjeta, que es el mismo que
  // usó el objeto y en el que saltan los hooks de uso.
  Hooks.on("createChatMessage", (message) => {
    try {
      if (!isOwnMessage(message)) return;
      const item = itemFromChatMessage(message);
      if (item) handleConsumption(item);
    } catch (err) {
      console.error("Taller de Pociones | Error al leer la tarjeta de uso:", err);
    }
  });
}

/** ¿Ha publicado este cliente el mensaje? (`author` en Foundry 12+, `user` antes.) */
function isOwnMessage(message) {
  const authorId = message?.author?.id ?? message?.user?.id ?? message?._source?.author ?? message?._source?.user;
  return !!authorId && authorId === game.user?.id;
}

/**
 * Saca el objeto usado de una tarjeta de chat de dnd5e. El sitio donde se
 * guarda ha cambiado varias veces, así que se prueban todas las formas
 * conocidas de más nueva a más antigua.
 */
function itemFromChatMessage(message) {
  if (!message) return null;

  // Vía recomendada en dnd5e 6 y disponible desde dnd5e 5: sirve para
  // cualquiera de las dos, así que se prueba primero y sin condiciones.
  //
  // OJO: aquí había un `if (!message?.flags?.dnd5e) return null;` que mataba
  // la función antes de llegar a esta línea. dnd5e 6 migró los datos de la
  // tarjeta (flags.dnd5e.item.{id,type,uuid} → system.item.{id,type,uuid}), así
  // que en dnd5e 6 ese flag puede no existir y la red de seguridad no saltaba
  // nunca.
  if (typeof message.getAssociatedItem === "function") {
    try {
      const item = message.getAssociatedItem();
      if (item?.documentName === "Item") return item;
    } catch (err) {
      console.warn("Taller de Pociones | getAssociatedItem falló:", err);
    }
  }

  // dnd5e 6: los datos viven en el modelo de datos del mensaje.
  // dnd5e 5 y anteriores: en las flags.
  const uuid =
    message.system?.item?.uuid ??
    message.flags?.dnd5e?.use?.itemUuid ??
    message.flags?.dnd5e?.item?.uuid;
  if (uuid) {
    const item = fromUuidSync(uuid);
    if (item?.documentName === "Item") return item;
  }

  const itemId =
    message.system?.item?.id ??
    message.flags?.dnd5e?.use?.itemId ??
    message.flags?.dnd5e?.item?.id;
  if (itemId) {
    const actor = ChatMessage.getSpeakerActor?.(message.speaker);
    const item = actor?.items?.get(itemId);
    if (item) return item;
  }

  return null;
}

/**
 * Los distintos hooks pasan cosas distintas como primer argumento: unas veces
 * el propio Item, otras la actividad (que tiene `.item`). Se acepta cualquiera
 * de las dos formas.
 */
function extractItem(args) {
  for (const arg of args) {
    if (!arg || typeof arg !== "object") continue;
    if (arg.documentName === "Item") return arg;
    if (arg.item?.documentName === "Item") return arg.item;
  }
  return null;
}

function isDuplicate(item) {
  const now = Date.now();
  const last = recentlyHandled.get(item.id);
  recentlyHandled.set(item.id, now);
  // Limpieza perezosa para que el mapa no crezca sin límite.
  if (recentlyHandled.size > 50) {
    for (const [id, time] of recentlyHandled) {
      if (now - time > DEDUPE_WINDOW_MS) recentlyHandled.delete(id);
    }
  }
  return last !== undefined && now - last < DEDUPE_WINDOW_MS;
}

/**
 * Lo que la poción aplica al beberla.
 *
 * Las pociones del Taller lo llevan en `flags.taller-elaboracion-pociones`.
 * Las elaboradas con La Taberna de las Apuestas 1.2.1 o anterior, en
 * `flags.taberna-apuestas`. Estas últimas se leen **en bruto** (no con
 * getFlag), porque Foundry no deja usar getFlag con el id de un módulo que no
 * está activo, y lo normal tras el split es que el Taller sí lo esté y la
 * Taberna no siempre.
 *
 * CÓDIGO PUENTE: la lectura del espacio antiguo se retira en la versión
 * siguiente a la 1.0.0, cuando la macro de conversión ya haya pasado por
 * todas las fichas (ver legacy.js).
 */
export function readOnConsume(item) {
  const flags = item?.flags ?? {};
  return flags[MODULE_ID]?.onConsume ?? flags[LEGACY_MODULE_ID]?.onConsume ?? null;
}

async function handleConsumption(item) {
  const onConsume = readOnConsume(item);
  if (!onConsume) return;

  const actor = item.actor;
  if (!actor) return;
  // Solo actúa quien puede modificar la ficha, para no aplicarlo tantas veces
  // como clientes haya conectados.
  if (!actor.isOwner) return;
  if (isDuplicate(item)) return;

  const applied = [];

  // 1. Retirar condiciones (el efecto "Purificante").
  const toRemove = onConsume.removeStatuses ?? [];
  if (toRemove.length) {
    const removed = await removeStatuses(actor, toRemove);
    if (removed.length) applied.push(`se retira ${removed.join(", ")}`);
  }

  // 2. Agotamiento (el inconveniente "Con resaca"). No es un ActiveEffect:
  // en dnd5e el agotamiento es un número en la ficha.
  const levels = onConsume.exhaustion ?? 0;
  if (levels > 0) {
    const added = await addExhaustion(actor, levels);
    if (added) applied.push(`+${levels} nivel(es) de agotamiento`);
  }

  // 3. Aplicar los efectos nuevos (condiciones, penalizadores, recordatorios).
  // Se pasan al formato de Foundry 14 aquí, al beber, para que también
  // funcionen las pociones elaboradas con la 1.0.0 o con La Taberna, que los
  // guardaban al estilo de Foundry 13 (ver effect-data.js).
  let tempHp = Number(onConsume.tempHp) || 0;
  const data = [];
  for (const raw of onConsume.effects ?? []) {
    const { effect, tempHp: legacyTemp } = normalizeEffectData(raw);
    tempHp = Math.max(tempHp, legacyTemp);
    data.push({ ...effect, origin: item.uuid });
  }

  // 4. Puntos de golpe temporales: directamente sobre la ficha, no con un
  // efecto (que los dejaría fijos aunque el personaje reciba daño). No se
  // acumulan: solo se aplican si superan los que ya tiene (SRD 5.2.1).
  if (tempHp > 0) {
    const added = await grantTempHp(actor, tempHp);
    if (added) applied.push(`${tempHp} PG temporales`);
  }

  if (data.length) {
    try {
      await actor.createEmbeddedDocuments("ActiveEffect", data);
      applied.push(...data.map((e) => e.name));
    } catch (err) {
      console.error("Taller de Pociones | No se pudieron crear los efectos en la ficha:", err);
      ui.notifications.warn(`No se pudieron aplicar los efectos de ${item.name}. Aplícalos a mano.`);
      return;
    }
  }

  if (applied.length) {
    ui.notifications.info(`${item.name}: ${applied.join(" · ")}.`);
  }
}

/**
 * Pone los PG temporales si son más que los que ya tiene la ficha. Los PG
 * temporales no se suman entre sí: se elige quedarse con los mayores.
 */
async function grantTempHp(actor, value) {
  const current = Number(actor.system?.attributes?.hp?.temp ?? 0) || 0;
  if (!(value > current)) return false;
  try {
    await actor.update({ "system.attributes.hp.temp": value });
    return true;
  } catch (err) {
    console.error("Taller de Pociones | No se pudieron aplicar los PG temporales:", err);
    return false;
  }
}

/** Sube el contador de agotamiento de la ficha, respetando el máximo de 6. */
async function addExhaustion(actor, levels) {
  const current = Number(actor.system?.attributes?.exhaustion ?? 0);
  if (!Number.isFinite(current)) return false;
  const next = Math.min(6, current + levels);
  if (next === current) return false;
  try {
    await actor.update({ "system.attributes.exhaustion": next });
    return true;
  } catch (err) {
    console.error("Taller de Pociones | No se pudo aplicar el agotamiento:", err);
    return false;
  }
}

/** Borra de la ficha los efectos que otorguen alguna de estas condiciones. */
async function removeStatuses(actor, statuses) {
  const wanted = new Set(statuses);
  const ids = [];
  const removedNames = new Set();

  for (const effect of actor.effects) {
    const effectStatuses = effect.statuses ?? new Set();
    const matches = [...effectStatuses].filter((s) => wanted.has(s));
    if (!matches.length) continue;
    ids.push(effect.id);
    for (const status of matches) removedNames.add(statusLabel(status));
  }

  if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  return [...removedNames];
}

function statusLabel(statusId) {
  const status = CONFIG.statusEffects?.find((s) => s.id === statusId);
  const name = status?.name ?? status?.label ?? statusId;
  return game.i18n?.localize?.(name) ?? name;
}

/**
 * Aplica directamente sobre un actor una lista de efectos (datos sueltos, sin
 * objeto de por medio). Lo usan los percances de la elaboración, que le pasan
 * al alquimista mientras está trabajando, no al beber nada.
 */
export async function applyEffectsToActor(actor, effects) {
  if (!actor?.isOwner || !effects?.length) return false;
  try {
    await actor.createEmbeddedDocuments("ActiveEffect", effects.map((e) => normalizeEffectData(e).effect));
    return true;
  } catch (err) {
    console.error("Taller de Pociones | No se pudieron aplicar los efectos al actor:", err);
    return false;
  }
}
