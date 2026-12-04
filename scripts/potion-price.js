import { getSetting } from "./settings.js";
import { potionCost } from "./potion-config.js";

/**
 * Precio de la poción elaborada.
 *
 * Antes no se tocaba este campo, así que el objeto creado se quedaba con el
 * precio que trajera el compendio de origen. Eso dejaba la economía rota: el
 * coste de elaborar sale de los ajustes de este módulo, pero el precio de
 * venta salía de un compendio que nadie controla, y según el compendio podía
 * ser diez o veinte veces mayor. Fabricar para revender era dinero gratis.
 *
 * La regla ahora ancla las dos puntas a la misma cifra:
 *
 *     precio = coste de elaboración × calidad × factor de reventa
 *
 * Como lo habitual es que un comerciante pague la mitad del precio marcado, el
 * factor por defecto de 2 hace que el jugador reciba, de vuelta, el coste de
 * elaboración multiplicado por la calidad. Es decir: una poción débil se vende
 * por la mitad de lo que costó hacerla, una estándar por lo que costó, y solo
 * una perfecta deja margen.
 *
 * Lo importante es que esto funciona con CUALQUIER compendio de origen,
 * porque ya no depende de lo que diga el objeto original.
 */

/** Cuánto vale cada calidad, en proporción al coste de elaboración. */
export const QUALITY_MULTIPLIER = {
  perfect: 2.5,
  standard: 1,
  weak: 0.5,
};

export const DEFAULT_RESALE_FACTOR = 2;

/**
 * Calcula el precio por unidad de una poción recién elaborada.
 * @returns {{value:number, cost:number, quality:number, factor:number}|null}
 *   null si el GM ha desactivado el ajuste del precio (factor 0).
 */
export function craftedPrice(craftGame) {
  const factor = Number(getSetting("craftedResaleFactor"));
  // Factor 0 = "no toques el precio": el objeto conserva el del compendio.
  if (!Number.isFinite(factor) || factor <= 0) return null;

  // El coste es el que se cobró de verdad (wagerCp, en cp). Desde la 1.0.2
  // puede ser el de la poción y no el de su rareza (editor de pociones).
  const paid = Number(craftGame.wagerCp) / 100;
  const cost = Number.isFinite(paid) && paid >= 0 ? paid : Number(potionCost(craftGame.potion));
  if (!Number.isFinite(cost) || cost < 0) return null;

  const quality = QUALITY_MULTIPLIER[craftGame.quality] ?? 1;
  return {
    value: Math.round(cost * quality * factor),
    cost,
    quality,
    factor,
  };
}

/**
 * Escribe el precio en el objeto clonado. El precio de dnd5e es POR UNIDAD, así
 * que no se multiplica por la cantidad: una "dosis doble" son dos pociones de
 * este precio cada una.
 * @returns {object|null} el desglose, o null si no se ha tocado el precio.
 */
export function applyCraftedPrice(itemData, craftGame) {
  const price = craftedPrice(craftGame);
  if (!price) return null;
  foundry.utils.setProperty(itemData, "system.price", {
    value: price.value,
    denomination: "gp",
  });
  return price;
}
