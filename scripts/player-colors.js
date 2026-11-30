// Colores que identifican a cada jugador en la mesa de juego. Si algún día
// un juego admite más de 2 jugadores, esta lista simplemente se repite
// (colorForPlayerIndex hace el módulo con el índice).
//
// `colorsetId` es el nombre con el que registramos cada color como
// "colorset" de Dice So Nice (ver Hooks.once("diceSoNiceReady", ...) en
// main.js) para que, si está activo, los dados 3D salgan de este mismo color.
export const PLAYER_COLORS = [
  { colorsetId: "taller-carmesi", label: "Carmesí", hex: "#c0392b", foreground: "#ffffff" },
  { colorsetId: "taller-azur", label: "Azur", hex: "#2980b9", foreground: "#ffffff" },
  { colorsetId: "taller-esmeralda", label: "Esmeralda", hex: "#1e8449", foreground: "#ffffff" },
  { colorsetId: "taller-ambar", label: "Ámbar", hex: "#d68910", foreground: "#1b1b1b" },
];

export function colorForPlayerIndex(index) {
  return PLAYER_COLORS[index % PLAYER_COLORS.length];
}
