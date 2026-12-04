import { EFFECTS, DRAWBACKS, resolveEntry, resolveMishap } from "./potion-tables.js";

/**
 * Elaboración de pociones: desafío de habilidades de 3 rondas para UN solo
 * jugador. No hay rival, no hay bote y el premio no es oro sino un objeto.
 *
 * Aun así implementa la misma interfaz que el resto de motores del módulo
 * (start / getActingPlayerIndices / applyAction / .status / .winnerId / .log /
 * .players), para que el controlador genérico pueda gestionarlo sin conocer
 * sus reglas: el ciclo "acción → reveal → advanceAfterReveal" es exactamente
 * el mismo que usan el Duelo de Dados y Pulsos.
 *
 * Como el resto de motores, no importa nada de Foundry: recibe ya resueltos
 * los bonos de habilidad del personaje y las listas de habilidades por ronda
 * (que el GM configura en los ajustes del mundo).
 */

export const QUALITIES = {
  3: { id: "perfect", label: "Poción perfecta", extraEffects: 1, extraDrawbacks: 0 },
  2: { id: "standard", label: "Poción estándar", extraEffects: 0, extraDrawbacks: 0 },
  1: { id: "weak", label: "Poción débil", extraEffects: 0, extraDrawbacks: 1 },
  0: { id: "failed", label: "Elaboración fallida", extraEffects: 0, extraDrawbacks: 0 },
};

const ROUND_NAMES = ["Preparación", "Elaboración", "Acabado"];

function d(sides) {
  return 1 + Math.floor(Math.random() * sides);
}

/**
 * Tirada de "NdM", "NdM+K", "NdM-K" o un número fijo. El motor es puro, así
 * que no usa la clase Roll de Foundry. Hasta la 1.0.1 solo entendía "NdM";
 * desde el editor de la 1.0.2 el GM puede escribir las otras formas.
 */
export function rollFormula(formula, die = d) {
  const text = String(formula ?? "").replace(/\s+/g, "").toLowerCase();
  if (/^\d+$/.test(text)) return Number(text);
  const match = /^(\d+)d(\d+)(?:([+-])(\d+))?$/.exec(text);
  if (!match) return null;
  const count = Number(match[1]);
  const sides = Number(match[2]);
  if (!sides) return null;
  let total = 0;
  for (let i = 0; i < count; i++) total += die(sides);
  if (match[3]) total += (match[3] === "-" ? -1 : 1) * Number(match[4]);
  return Math.max(0, total);
}

/**
 * Las ocho combinaciones posibles de aciertos y fallos en las tres rondas, con
 * lo que da cada una según las reglas del motor. La usa el editor de pociones
 * para enseñárselo al GM; sale de las mismas reglas que _finish, así que no se
 * puede desincronizar del juego.
 */
export function outcomeMatrix() {
  const rows = [];
  for (const r1 of [true, false]) {
    for (const r2 of [true, false]) {
      for (const r3 of [true, false]) {
        const successes = [r1, r2, r3].filter(Boolean).length;
        const quality = QUALITIES[successes];
        const failed = quality.id === "failed";
        rows.push({
          rounds: [r1, r2, r3],
          successes,
          quality: quality.id,
          qualityLabel: quality.label,
          effects: failed ? 0 : quality.extraEffects + (r3 ? 1 : 0),
          drawbacks: failed ? 0 : quality.extraDrawbacks + (r3 ? 0 : 1),
          // Fallar la Elaboración tira un percance; una elaboración fallida,
          // otro más al final.
          mishaps: (r2 ? 0 : 1) + (failed ? 1 : 0),
          bonusToRound2: r1,
        });
      }
    }
  }
  // Primero las mejores: más éxitos, y a igualdad los éxitos más tempranos.
  return rows.sort((a, b) => b.successes - a.successes);
}

export class PotionCraftingGame {
  /**
   * @param {object} config
   * @param {string} config.id
   * @param {number} config.wagerCp - Coste de elaboración ya cobrado, en cp.
   * @param {object[]} config.players - Un único jugador, con `skillBonuses`.
   * @param {object} config.potion - Entrada del catálogo (potions-catalog.js).
   * @param {number} config.dc - CD de elaboración, según la rareza.
   * @param {string[][]} config.roundSkills - Habilidades permitidas en cada ronda.
   * @param {{effects: object[], drawbacks: object[]}} [config.tables] - Tablas
   *   de la poción ya resueltas con lo que haya editado el GM (ver
   *   potion-config.js). Sin ellas, las del código para su categoría.
   */
  constructor({ id, wagerCp, players, potion, dc, roundSkills, tables = null }) {
    this.id = id;
    this.wagerCp = wagerCp;
    this.potion = potion;
    this.dc = dc;
    this.roundSkills = roundSkills;
    this.tables = {
      effects: tables?.effects ?? EFFECTS[potion.category] ?? [],
      drawbacks: tables?.drawbacks ?? DRAWBACKS[potion.category] ?? [],
    };

    this.players = players.map((p) => ({
      id: p.id,
      name: p.name,
      actorId: p.actorId ?? null,
      isAI: false,
      skillBonuses: p.skillBonuses ?? {},
      saveBonuses: p.saveBonuses ?? {},
    }));

    this.round = 1;
    this.successes = 0;
    this.fails = 0;
    this.nextRollModifier = 0; // +2 por el éxito de la ronda 1, −2 por el percance "Derrame"
    this.rolls = []; // { round, skillKey, natural, modifier, total, success }
    this.mishaps = []; // { round, label, text, damage }
    this.mishapDamage = []; // daño ya tirado, pendiente de aplicar a la ficha
    this.mishapStatuses = []; // condiciones que el alquimista se ha ganado durante la elaboración
    this.effects = []; // { label, text, quantity }
    this.drawbacks = []; // { label, text }
    this.pendingExtraDrawbacks = 0; // del percance "Mezcla inestable"
    this.quality = null;
    this.status = "choosing"; // choosing | reveal | ended
    this.log = [];
    this.winnerId = null;
  }

  /* ---- Interfaz común que espera el controlador ---- */

  start() {
    this.status = "choosing";
    this.log.push(`Empieza la elaboración de ${this.potion.name} (CD ${this.dc}).`);
  }

  getActingPlayerIndices() {
    return this.status === "choosing" ? [0] : [];
  }

  applyAction(playerIndex, actionType, payload = {}) {
    if (actionType !== "craft") throw new Error(`Acción desconocida: ${actionType}`);
    return this._roll(playerIndex, payload.skillKey);
  }

  /* ---- Reglas ---- */

  get allowedSkills() {
    return this.roundSkills[this.round - 1] ?? [];
  }

  _roll(playerIndex, skillKey) {
    if (this.status !== "choosing") throw new Error("No se puede tirar ahora mismo.");
    if (!this.allowedSkills.includes(skillKey)) {
      throw new Error("Esa habilidad no se puede usar en esta ronda.");
    }

    const player = this.players[playerIndex];
    const skillBonus = player.skillBonuses[skillKey] ?? 0;
    const modifier = skillBonus + this.nextRollModifier;
    const natural = d(20);
    const total = natural + modifier;
    const success = total >= this.dc;

    this.rolls.push({ round: this.round, skillKey, natural, modifier, total, success });
    this.log.push(
      `${ROUND_NAMES[this.round - 1]}: ${natural} ${modifier >= 0 ? "+" : "−"} ${Math.abs(modifier)} = ` +
        `${total} contra CD ${this.dc}. ${success ? "Éxito." : "Fallo."}`
    );

    // El modificador arrastrado se consume con esta tirada, gane o pierda.
    this.nextRollModifier = 0;

    if (success) this.successes += 1;
    else this.fails += 1;

    this._applyRoundOutcome(success);
    this.status = "reveal";
  }

  /** Consecuencias inmediatas propias de cada ronda. */
  _applyRoundOutcome(success) {
    if (this.round === 1 && success) {
      this.nextRollModifier += 2;
      this.log.push("La preparación va fina: +2 a la tirada de Elaboración.");
    }
    if (this.round === 2 && !success) this._rollMishap();
  }

  _rollMishap() {
    const index = d(6) - 1;
    const mishap = resolveMishap(index, { damageType: this.potion.damageType, dc: this.dc });

    // Los percances que hacen daño se tiran AQUÍ y se guarda la cifra, para
    // que el controlador pueda aplicarla a la ficha en vez de dejar un "1d6"
    // escrito que nadie tira.
    let damage = null;
    let text = mishap.text;
    if (mishap.damage) {
      const total = rollFormula(mishap.damage.formula) ?? 0;
      const type = this.potion.damageType ?? "contundente";
      damage = { total, type, formula: mishap.damage.formula };
      text = `El preparado estalla: ${total} de daño de ${type} (${mishap.damage.formula}).`;
      this.mishapDamage.push(damage);
    }

    // Los percances con salvación se tiran aquí mismo: la elaboración pasa
    // durante el juego, así que si el alquimista falla, se lleva la condición
    // puesta en vez de quedarse en un texto que nadie resuelve.
    let save = null;
    if (mishap.save) {
      const bonus = this.players[0].saveBonuses?.[mishap.save.ability] ?? 0;
      const natural = d(20);
      const total = natural + bonus;
      const success = total >= this.dc;
      save = { ability: mishap.save.ability, natural, bonus, total, dc: this.dc, success };
      text += ` Salvación: ${natural} + ${bonus} = ${total} contra CD ${this.dc}. ` +
        (success ? "Superada." : `Fallada: quedas ${mishap.save.condition}.`);
      if (!success) {
        this.mishapStatuses.push({
          label: mishap.label,
          statuses: [...mishap.save.statuses],
          seconds: mishap.save.seconds,
          condition: mishap.save.condition,
        });
      }
    }

    this.mishaps.push({ round: this.round, label: mishap.label, text, damage, save });
    this.log.push(`¡Percance! ${mishap.label}: ${text}`);
    if (mishap.nextRollPenalty) this.nextRollModifier += mishap.nextRollPenalty;
    if (mishap.extraDrawback) this.pendingExtraDrawbacks += 1;
  }

  /** Tras la pausa de revelado: siguiente ronda, o cierre de la elaboración. */
  advanceAfterReveal() {
    if (this.round < 3) {
      this.round += 1;
      this.status = "choosing";
      return;
    }
    this._finish();
  }

  _finish() {
    const lastRoll = this.rolls[this.rolls.length - 1];
    const quality = QUALITIES[this.successes];
    this.quality = quality.id;
    this.qualityLabel = quality.label;

    // La ronda 3 da un efecto o un inconveniente por sí misma, y la calidad
    // final puede dar otro encima: una poción perfecta acaba con DOS efectos,
    // una débil con la ronda 3 fallada acaba con DOS inconvenientes.
    let effectRolls = quality.extraEffects + (lastRoll?.success ? 1 : 0);
    let drawbackRolls = quality.extraDrawbacks + (lastRoll?.success ? 0 : 1) + this.pendingExtraDrawbacks;

    if (quality.id === "failed") {
      // No hay poción: ni efectos ni inconvenientes que aplicar a un objeto
      // que no existe. En su lugar, un percance final.
      effectRolls = 0;
      drawbackRolls = 0;
      this._rollMishap();
      this.log.push("La elaboración se echa a perder: no obtienes ninguna poción.");
    }

    for (let i = 0; i < effectRolls; i++) this._rollEffect();
    for (let i = 0; i < drawbackRolls; i++) this._rollDrawback();

    if (quality.id !== "failed") {
      this.log.push(`Resultado: ${quality.label}.`);
    }

    this.status = "ended";
    this.winnerId = this.players[0].id;
  }

  _rollEffect() {
    const entry = this._resolveOutcome(this.tables.effects);
    if (!entry) return this.log.push("La tabla de efectos adicionales está vacía: no sale ninguno.");
    this.effects.push(entry);
    this.log.push(`Efecto adicional — ${entry.label}: ${entry.text}`);
  }

  _rollDrawback() {
    const entry = this._resolveOutcome(this.tables.drawbacks);
    if (!entry) return this.log.push("La tabla de inconvenientes está vacía: no sale ninguno.");
    this.drawbacks.push(entry);
    this.log.push(`Inconveniente — ${entry.label}: ${entry.text}`);
  }

  /**
   * Saca una entrada de una tabla y la deja lista para usar: elige la variante
   * que toque por rareza y por si la poción tiene dados, y tira por adelantado
   * las fórmulas del propio resultado (los puntos de golpe temporales, por
   * ejemplo) para que el objeto lleve una cifra concreta.
   *
   * El dado es el número de filas de la tabla: con las tablas del código es un
   * d6, y si el GM añade o quita resultados en el editor, un d7 o un d5. Hasta
   * la 1.0.1 era un d6 fijo.
   */
  _resolveOutcome(table) {
    if (!table?.length) return null;
    const roll = d(table.length);
    const entry = resolveEntry(table[roll - 1], this.potion);
    entry.roll = roll;
    entry.die = table.length;
    const formula = entry.auto?.formula;
    if (formula) {
      entry.rolledValue = rollFormula(formula);
      entry.text = entry.text.replace("{tempHp}", String(entry.rolledValue));
    }
    return entry;
  }

  /**
   * Unidades del objeto resultante. La "dosis doble" da dos pociones; desde la
   * 1.0.2 el GM puede poner otra cantidad en el editor. Dos resultados de
   * cantidad no se multiplican: cuenta el mayor.
   */
  get resultQuantity() {
    const amounts = this.effects.map((e) => Number(e.quantity)).filter((n) => Number.isFinite(n) && n > 1);
    return amounts.length ? Math.max(...amounts) : 1;
  }
}

/** Este juego no admite IA; la función existe solo para cumplir la interfaz del registro. */
export function aiTakeTurn() {
  return { action: "craft" };
}
