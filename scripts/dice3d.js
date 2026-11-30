import { getSetting } from "./settings.js";

/**
 * Anima con Dice So Nice unos valores YA decididos por nuestra propia lógica
 * (el bote/las reglas las resuelve el anfitrión, no Dice So Nice). Si el
 * módulo Dice So Nice no está instalado, o el ajuste "Usar Dice So Nice"
 * está desactivado, no hace nada.
 *
 * La privacidad de la tirada (quién la ve) no la controla esta función:
 * la controla quién la LLAMA. Un juego "privado" (p. ej. la mano oculta de
 * Perudo) solo debe llamar a esto en el cliente del dueño de esos dados.
 * Un juego "público" (duelo de dados, pulsos) puede llamarlo en todos los
 * clientes, porque no hay nada que ocultar.
 *
 * @param {number[]} values - Resultados ya decididos a animar.
 * @param {number} sides - Caras del dado (6, 20, ...).
 * @param {object} [options]
 * @param {string|null} [options.colorsetId] - Id de un colorset de Dice So
 *   Nice (ver player-colors.js) para pintar estos dados del color de un
 *   jugador concreto. Se ignora si el ajuste "Mismo color de dados para
 *   todos" está activado.
 */
export async function animateDice(values, sides = 6, { colorsetId = null } = {}) {
  if (!getSetting("useDiceSoNice")) return false;
  if (!game.dice3d || !values?.length) return false;

  const applyColor = colorsetId && !getSetting("sameDiceColorForAll");
  const dice = values.map((v) => ({
    result: v,
    resultLabel: v,
    type: `d${sides}`,
    vectors: [],
    options: applyColor ? { colorset: colorsetId } : {},
  }));

  try {
    // synchronize=false: no usamos la red propia de Dice So Nice, ya
    // sincronizamos nosotros el estado por nuestro propio socket.
    return await game.dice3d.show({ throws: [{ dice }] }, game.user, false, null, false);
  } catch (err) {
    console.warn("Taller de Pociones | Dice So Nice no pudo animar la tirada:", err);
    return false;
  }
}
