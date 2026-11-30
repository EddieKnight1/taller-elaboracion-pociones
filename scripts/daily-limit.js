import { MODULE_ID, getSetting } from "./settings.js";

// El contador diario se guarda en una flag del usuario:
// user.flags["taller-elaboracion-pociones"].dailyCraft = { date, count }.
// Es independiente del límite de partidas de La Taberna de las Apuestas.
const CRAFT_FLAG_KEY = "dailyCraft";

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isExempt(user) {
  return getSetting("gmExemptFromDailyLimit") && user.isGM;
}

/** Cuántas elaboraciones le quedan hoy a este usuario (Infinity si no hay límite). */
export function getRemainingCraftsToday(user = game.user) {
  const limit = getSetting("dailyCraftLimit");
  if (limit <= 0 || isExempt(user)) return Infinity;
  const data = user.getFlag(MODULE_ID, CRAFT_FLAG_KEY);
  const usedToday = data?.date === todayKey() ? data.count : 0;
  return Math.max(0, limit - usedToday);
}

export function getDailyCraftLimit() {
  return getSetting("dailyCraftLimit");
}

/** Registra que este usuario acaba de empezar una elaboración. */
export async function registerCraftDone(user = game.user) {
  const limit = getSetting("dailyCraftLimit");
  if (limit <= 0 || isExempt(user)) return;
  const today = todayKey();
  const data = user.getFlag(MODULE_ID, CRAFT_FLAG_KEY);
  const count = data?.date === today ? data.count + 1 : 1;
  await user.setFlag(MODULE_ID, CRAFT_FLAG_KEY, { date: today, count });
}
