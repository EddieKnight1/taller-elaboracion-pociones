/**
 * Devuelve los personajes con los que ESTE usuario puede apostar.
 *
 * Se apoya en el PERMISO EXPLÍCITO de propiedad (ownership) sobre cada
 * ficha, no en el getter `actor.isOwner` — ese getter también da `true`
 * para roles con acceso elevado (Gamemaster, Asistente de GM) sobre
 * CUALQUIER ficha, que es precisamente lo que puede hacer que a alguien le
 * aparezcan fichas que "no son suyas" en el desplegable. Usamos el nivel de
 * permiso real registrado en la ficha (CONST.DOCUMENT_OWNERSHIP_LEVELS),
 * que ignora el rol del usuario.
 *
 * Prioridad:
 * 1. Si el usuario tiene un personaje asignado (Configuración de usuario →
 *    Personaje), es ESE y solo ese: es la forma "oficial" de Foundry de
 *    decir "este es mi PJ", y evita cualquier ambigüedad por permisos
 *    compartidos con otras fichas del grupo.
 * 2. Si no tiene ninguno asignado, se ofrecen todas las fichas de tipo
 *    "character" sobre las que tiene permiso explícito de Propietario.
 * 3. Un Gamemaster real si puede elegir cualquier ficha de tipo
 *    "character" (lo necesita para poder retar/aceptar en nombre de
 *    cualquier personaje), salvo que también tenga un personaje asignado,
 *    en cuyo caso se le respeta igualmente el punto 1.
 */
export function myPlayableActors(user = game.user) {
  if (user.character?.type === "character") return [user.character];
  if (user.isGM) return game.actors.filter((a) => a.type === "character");
  return game.actors.filter((a) => a.type === "character" && hasExplicitOwnership(a, user));
}

function hasExplicitOwnership(actor, user) {
  const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  if (typeof actor.getUserLevel === "function") {
    return (actor.getUserLevel(user) ?? -1) >= OWNER;
  }
  // Alternativa por si getUserLevel no está disponible: leer el permiso registrado directamente.
  const ownership = actor.ownership ?? {};
  const level = ownership[user.id] ?? ownership.default ?? -1;
  return level >= OWNER;
}
