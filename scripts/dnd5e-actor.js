// Helpers de solo lectura sobre datos de ficha dnd5e, reutilizables por
// cualquier minijuego que necesite apoyarse en una habilidad o característica
// real del personaje (no solo en tiradas "planas").

/** Bono total (con competencia, característica, etc.) de una habilidad. p.ej. getSkillBonus(actor, "ath") */
export function getSkillBonus(actor, skillKey) {
  return actor?.system?.skills?.[skillKey]?.total ?? 0;
}

/**
 * Bono de tirada de salvación de una característica. dnd5e ha guardado este
 * dato en sitios distintos según la versión (un número suelto en las antiguas,
 * un objeto con `value` en las modernas), así que se prueban ambos.
 */
export function getSaveBonus(actor, abilityKey) {
  const save = actor?.system?.abilities?.[abilityKey]?.save;
  if (Number.isFinite(save)) return save;
  if (Number.isFinite(save?.value)) return save.value;
  return actor?.system?.abilities?.[abilityKey]?.mod ?? 0;
}

/** Puntuación (no el modificador) de una característica. p.ej. getAbilityScore(actor, "con") */
export function getAbilityScore(actor, abilityKey) {
  return actor?.system?.abilities?.[abilityKey]?.value ?? 10;
}

/** Las 18 habilidades estándar de dnd5e, en español — útil para construir listas desplegables en los settings. */
export const SKILLS_ES = {
  acr: "Acrobacias",
  ani: "Trato con animales",
  arc: "Arcanos",
  ath: "Atletismo",
  dec: "Engaño",
  his: "Historia",
  ins: "Perspicacia",
  itm: "Intimidación",
  inv: "Investigación",
  med: "Medicina",
  nat: "Naturaleza",
  prc: "Percepción",
  prf: "Interpretación",
  per: "Persuasión",
  rel: "Religión",
  slt: "Juego de Manos",
  ste: "Sigilo",
  sur: "Supervivencia",
};

/** Las 6 características de dnd5e, en español. */
export const ABILITIES_ES = {
  str: "Fuerza",
  dex: "Destreza",
  con: "Constitución",
  int: "Inteligencia",
  wis: "Sabiduría",
  cha: "Carisma",
};
