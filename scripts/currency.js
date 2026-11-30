// Conversión de las 5 monedas de dnd5e a "piezas de cobre" (cp) para poder
// sumar/restar apuestas con una sola cifra entera.
// 1 pp = 10 gp | 1 gp = 10 sp | 1 ep = 5 sp | 1 sp = 10 cp
const CP_PER_COIN = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };

/** Devuelve el valor total del dinero de un actor, en piezas de cobre. */
export function actorFundsInCp(actor) {
  const currency = actor?.system?.currency ?? {};
  return Object.entries(CP_PER_COIN).reduce(
    (total, [coin, value]) => total + (currency[coin] ?? 0) * value,
    0
  );
}

/** Convierte una cantidad de cp a un objeto {pp, gp, ep, sp, cp} "limpio". */
function cpToCurrency(totalCp) {
  let remaining = Math.max(0, Math.round(totalCp));
  const gp = Math.floor(remaining / 100);
  remaining -= gp * 100;
  const sp = Math.floor(remaining / 10);
  remaining -= sp * 10;
  const cp = remaining;
  // Simplificamos guardando todo en gp/sp/cp; no tocamos pp/ep para no
  // "inventar" monedas de alto valor que el jugador no tenía.
  return { pp: 0, gp, ep: 0, sp, cp };
}

/**
 * Aplica una variación de dinero (positiva o negativa, en cp) a un actor.
 * Lanza un error si el actor no tiene fondos suficientes para un delta negativo.
 */
export async function applyFundsDelta(actor, deltaCp) {
  const currentCp = actorFundsInCp(actor);
  const newCp = currentCp + deltaCp;
  if (newCp < 0) {
    throw new Error(`${actor.name} no tiene fondos suficientes.`);
  }
  await actor.update({ "system.currency": cpToCurrency(newCp) });
  return newCp;
}

/** Convierte una cifra en gp (puede llevar decimales) a cp entero. */
export function gpToCp(gp) {
  return Math.round(Number(gp) * 100);
}

export function cpToGpLabel(cp) {
  return (cp / 100).toFixed(2).replace(/\.00$/, "");
}
