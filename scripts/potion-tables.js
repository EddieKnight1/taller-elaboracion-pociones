/**
 * Tablas de resultados de la elaboración, separadas por categoría de poción
 * para que nunca salga un resultado incoherente (un "+1 dado de curación" en
 * una poción que no cura, por ejemplo).
 *
 * Cada entrada tiene:
 *   - label: nombre corto del efecto.
 *   - text: la descripción que se escribe en el objeto resultante.
 *   - auto (opcional): qué debe hacer el módulo con el objeto para que el
 *     efecto se aplique de verdad al consumirlo, en vez de quedarse en texto.
 *     Los tipos los interpreta potion-automation.js.
 *   - highRarity (opcional): variante para pociones raras y muy raras.
 *     Duplicar una poción de 1.000 gp por un coste de 250 rompería la
 *     economía, así que en rarezas altas "Dosis doble" pasa a ser una mejora.
 *   - noDrink (opcional): variante para lo que no se bebe (el Aceite de
 *     resbalar). Sin esto, el Aceite recibía "puedes beberla como una
 *     reacción", que es falso: aplicarlo lleva 10 minutos.
 *   - noDice (opcional): variante para pociones que NO tienen dados que
 *     modificar. El Elixir de salud y la Poción de vitalidad no curan con
 *     dados, así que "un dado más de curación" no significaba nada en ellas.
 */

const DOUBLE_DOSE = (highRarity) => ({
  label: "Dosis doble",
  text: "La elaboración cunde el doble: se obtienen dos pociones idénticas.",
  auto: { type: "quantity", value: 2 },
  highRarity,
});

/** Efecto secundario con mordiente: antes era solo cosmético y no hacía nada. */
const FLAWED = {
  label: "Defectuosa",
  text: "Los residuos del preparado siguen ahí: al tomarla quedas Envenenado durante 1 minuto.",
  auto: { type: "status", statuses: ["poisoned"], seconds: 60 },
  noDrink: {
    text: "Los residuos del preparado siguen ahí: al aplicarlo quedas Envenenado durante 1 minuto.",
    auto: { type: "status", statuses: ["poisoned"], seconds: 60 },
  },
};

export const EFFECTS = {
  CUR: [
    {
      label: "Concentrada",
      text: "Añade un dado más a la curación.",
      auto: { type: "healingDice", delta: 1 },
      noDice: {
        text: "Además otorga 2d6 puntos de golpe temporales durante 1 hora.",
        auto: { type: "tempHp", formula: "2d6", seconds: 3600 },
      },
    },
    {
      label: "Purificante",
      text: "Al tomarla, además de curar, se retira la condición Envenenado.",
      auto: { type: "removeStatus", statuses: ["poisoned"] },
    },
    {
      label: "De reflejo",
      text: "Se bebe en un instante: puedes beberla como una reacción en lugar de con una acción adicional.",
      auto: { type: "bonusActivation" },
      noDrink: { label: "De aplicación rápida", text: "Aplicarlo lleva la mitad de tiempo de lo normal." },
    },
    {
      label: "Vigorizante",
      text: "Además otorga {tempHp} puntos de golpe temporales durante 1 hora.",
      auto: { type: "tempHp", formula: "1d6", seconds: 3600 },
    },
    DOUBLE_DOSE({
      text: "La curación se aplica al máximo: no se tiran los dados.",
      auto: { type: "maximizeHealing" },
      noDice: {
        text: "Además otorga 4d6 puntos de golpe temporales durante 1 hora.",
        auto: { type: "tempHp", formula: "4d6", seconds: 3600 },
      },
    }),
    { label: "Estable", text: "Conserva su potencia indefinidamente y no se estropea nunca." },
  ],

  MEJ: [
    { label: "Persistente", text: "La duración del efecto se duplica.", auto: { type: "durationScale", factor: 2 } },
    { label: "De reflejo", text: "Se bebe en un instante: puedes beberla como una reacción en lugar de con una acción adicional.", auto: { type: "bonusActivation" },
      noDrink: { label: "De aplicación rápida", text: "Aplicarlo lleva la mitad de tiempo de lo normal." } },
    {
      label: "Vigorizante",
      text: "Además otorga {tempHp} puntos de golpe temporales mientras dure el efecto.",
      auto: { type: "tempHp", formula: "1d6", seconds: 3600 },
    },
    { label: "Afinada", text: "Ventaja en la primera tirada que aproveche el efecto de la poción." },
    DOUBLE_DOSE({
      text: "La duración se duplica y no hay bajón al terminar el efecto.",
      auto: { type: "durationScale", factor: 2 },
    }),
    { label: "Compartida", text: "Puedes repartir la dosis con un aliado: ambos obtenéis el efecto durante la mitad de la duración." },
  ],

  RES: [
    { label: "Persistente", text: "La duración del efecto se duplica.", auto: { type: "durationScale", factor: 2 } },
    { label: "De reflejo", text: "Se bebe en un instante: puedes beberla como una reacción en lugar de con una acción adicional.", auto: { type: "bonusActivation" },
      noDrink: { label: "De aplicación rápida", text: "Aplicarlo lleva la mitad de tiempo de lo normal." } },
    { label: "Amplia", text: "Cubre además un segundo tipo de daño, a elección del DM." },
    {
      label: "Acorazada",
      text: "Además otorga {tempHp} puntos de golpe temporales mientras dure el efecto.",
      auto: { type: "tempHp", formula: "1d6", seconds: 3600 },
    },
    DOUBLE_DOSE({
      text: "La resistencia pasa a ser inmunidad contra el primer golpe de ese tipo.",
    }),
    { label: "Compartida", text: "Un aliado adyacente obtiene el mismo efecto durante la mitad de la duración." },
  ],

  UTL: [
    { label: "Persistente", text: "La duración del efecto se duplica.", auto: { type: "durationScale", factor: 2 } },
    { label: "De reflejo", text: "Se bebe en un instante: puedes beberla como una reacción en lugar de con una acción adicional.", auto: { type: "bonusActivation" },
      noDrink: { label: "De aplicación rápida", text: "Aplicarlo lleva la mitad de tiempo de lo normal." } },
    { label: "Afinada", text: "Ventaja en la primera prueba relacionada con el efecto de la poción." },
    { label: "Discreta", text: "El efecto no produce brillo, olor ni sonido que puedan delatarte." },
    DOUBLE_DOSE({
      text: "La duración del efecto se duplica.",
      auto: { type: "durationScale", factor: 2 },
    }),
    { label: "Compartida", text: "Puedes repartir la dosis con un aliado: ambos obtenéis el efecto durante la mitad de la duración." },
  ],

  OFE: [
    { label: "Concentrada", text: "Añade un dado más al daño.", auto: { type: "damageDice", delta: 1 } },
    { label: "De reflejo", text: "Puedes usarla como una reacción en lugar de con una acción adicional.", auto: { type: "bonusActivation" },
      noDrink: { label: "De aplicación rápida", text: "Aplicarlo lleva la mitad de tiempo de lo normal." } },
    { label: "Expansiva", text: "El alcance o el área del efecto se duplica." },
    { label: "Corrosiva", text: "Los objetivos tienen desventaja en la tirada de salvación." },
    DOUBLE_DOSE(null), // en ofensiva no hay rarezas altas: siempre son dos dosis
    { label: "Certera", text: "El primer uso aplica el daño máximo, sin tirar dados.", auto: { type: "maximizeDamage" } },
  ],
};

export const DRAWBACKS = {
  CUR: [
    {
      label: "Aguada",
      text: "Un dado menos de curación (mínimo 1).",
      auto: { type: "healingDice", delta: -1 },
      noDice: {
        text: "La curación se reduce: recuperas la mitad de los puntos de golpe que deberías (redondeando hacia abajo).",
      },
    },
    {
      label: "Amarga",
      text: "El regusto te descompone: desventaja en tu siguiente tirada de ataque o prueba de característica.",
      auto: { type: "marker", seconds: 60, icon: "icons/svg/degen.svg" },
    },
    { label: "Lenta", text: "La curación se aplica al inicio de tu siguiente turno." },
    FLAWED,
    { label: "Caduca", text: "Si no se bebe en 24 horas, pierde todo su efecto." },
    { label: "Inestable", text: "Tira los dados de curación dos veces y aplica el peor resultado." },
  ],

  MEJ: [
    { label: "Fugaz", text: "La duración del efecto se reduce a la mitad.", auto: { type: "durationScale", factor: 0.5 } },
    {
      // Antes decía "al TERMINAR el efecto", que es imposible de automatizar:
      // Foundry no dispara nada cuando un efecto expira sin módulos de terceros.
      // Se cobra al beber, que mecánicamente cuesta lo mismo y sí se puede aplicar.
      label: "Con resaca",
      text: "El brebaje pasa factura desde el primer trago: ganas un nivel de agotamiento al beberla.",
      auto: { type: "exhaustion", levels: 1 },
    },
    { label: "Lenta", text: "El efecto no empieza hasta el inicio de tu siguiente turno." },
    FLAWED,
    { label: "Débil", text: "El DM aplica el valor mínimo de cualquier dado del efecto." },
    { label: "Caduca", text: "Si no se bebe en 24 horas, pierde todo su efecto." },
  ],

  RES: [
    { label: "Fugaz", text: "La duración del efecto se reduce a la mitad.", auto: { type: "durationScale", factor: 0.5 } },
    { label: "Parcial", text: "La resistencia solo se aplica al primer daño de ese tipo que recibas." },
    { label: "Lenta", text: "El efecto no empieza hasta el inicio de tu siguiente turno." },
    FLAWED,
    {
      label: "Rígida",
      text: "Mientras dure el efecto, tu velocidad se reduce en 3 metros.",
      auto: { type: "speedPenalty", feet: 10, seconds: 3600 },
    },
    { label: "Caduca", text: "Si no se bebe en 24 horas, pierde todo su efecto." },
  ],

  UTL: [
    { label: "Fugaz", text: "La duración del efecto se reduce a la mitad.", auto: { type: "durationScale", factor: 0.5 } },
    { label: "Lenta", text: "El efecto no empieza hasta el inicio de tu siguiente turno." },
    {
      label: "Llamativa",
      text: "El efecto es evidente a la vista o al oído: desventaja en Sigilo mientras dure.",
      auto: { type: "skillDisadvantage", skill: "ste", seconds: 3600 },
    },
    FLAWED,
    { label: "Errática", text: "El DM tira en secreto la duración real, entre la mitad y la duración completa." },
    { label: "Caduca", text: "Si no se bebe en 24 horas, pierde todo su efecto." },
  ],

  OFE: [
    { label: "Aguada", text: "Un dado menos de daño (mínimo 1).", auto: { type: "damageDice", delta: -1 } },
    { label: "Con retroceso", text: "Al usarla recibes 1d4 de ese mismo tipo de daño." },
    { label: "Lenta", text: "El efecto no se resuelve hasta el inicio de tu siguiente turno." },
    { label: "Corta", text: "El alcance o el área del efecto se reduce a la mitad." },
    { label: "Floja", text: "Los objetivos tienen ventaja en la tirada de salvación." },
    { label: "Caduca", text: "Si no se usa en 24 horas, pierde todo su efecto." },
  ],
};

/**
 * Percances. Son comunes a todas las categorías: ocurren durante la
 * elaboración, no dependen de qué poción se esté haciendo. La única parte que
 * sí depende de la poción es el tipo de daño de la explosión.
 */
export const MISHAPS = [
  {
    label: "Explosión",
    text: (damageType) => `El preparado estalla: 1d6 de daño de ${damageType}.`,
    damage: { formula: "1d6", dice: 1, sides: 6 },
  },
  {
    label: "Humos tóxicos",
    text: (_d, dc) => `Salvación de Constitución CD ${dc} o quedar Envenenado durante 1 minuto.`,
    save: { ability: "con", statuses: ["poisoned"], seconds: 60, condition: "Envenenado" },
  },
  { label: "Derrame", text: () => "Se pierde parte del preparado: −2 a la siguiente tirada de elaboración.", nextRollPenalty: -2 },
  { label: "Mezcla inestable", text: () => "Si la poción llega a terminarse, arrastra un inconveniente adicional.", extraDrawback: true },
  { label: "Nube de humo", text: () => "Un área de 3 metros queda ligeramente oscurecida durante 1 minuto." },
  { label: "Oleada mágica", text: () => "Algo mágico e imprevisto ocurre, a discreción del DM." },
];

const HIGH_RARITIES = ["rare", "veryRare"];

/**
 * Resuelve una entrada de EFFECTS/DRAWBACKS para una poción concreta,
 * eligiendo la variante que corresponda por rareza y por si la poción tiene
 * dados que modificar.
 */
export function resolveEntry(entry, potion) {
  let chosen = entry;
  // Una variante SUSTITUYE la automatización de la entrada base, no la hereda:
  // si "Aguada" pasa a su variante sin dados, no puede seguir arrastrando el
  // "quitar un dado de curación" de la versión original.
  const applyVariant = (base, variant) => ({ ...base, ...variant, auto: variant.auto ?? null });

  if (entry.highRarity && HIGH_RARITIES.includes(potion.rarity)) chosen = applyVariant(entry, entry.highRarity);
  if (chosen.noDice && potion.hasDice === false) chosen = applyVariant(chosen, chosen.noDice);
  if (chosen.noDrink && potion.noDrink === true) chosen = applyVariant(chosen, chosen.noDrink);

  return {
    label: chosen.label ?? entry.label,
    text: chosen.text,
    auto: chosen.auto ?? null,
    quantity: chosen.auto?.type === "quantity" ? chosen.auto.value : null,
  };
}

/** Resuelve un percance para una poción concreta (tipo de daño y CD propios). */
export function resolveMishap(index, { damageType, dc }) {
  const entry = MISHAPS[index];
  return {
    label: entry.label,
    text: entry.text(damageType ?? "contundente", dc),
    nextRollPenalty: entry.nextRollPenalty ?? 0,
    extraDrawback: !!entry.extraDrawback,
    damage: entry.damage ?? null,
    save: entry.save ?? null,
  };
}
