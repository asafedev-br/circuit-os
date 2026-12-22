import type { Kind } from "../engine/types.ts";

/** Desenho de cada componente, deitado, entre (0,0) e (80,0). */
export const SYMBOL: Record<Kind, string> = {
  R: '<path d="M0 0H20l3-9 7 18 7-18 7 18 7-18 6 9h23"/>',
  V: '<path d="M0 0H24M56 0H80"/><circle cx="40" cy="0" r="16"/><path d="M29 0h8m-4-4v8M45 0h8"/>',
  I: '<path d="M0 0H24M56 0H80"/><circle cx="40" cy="0" r="16"/><path d="M31 0h17m-6-5 6 5-6 5"/>',
  C: '<path d="M0 0H35M45 0H80M35-14V14M45-14V14"/>',
  L: '<path d="M0 0H18a5.5 7 0 0 1 11 0a5.5 7 0 0 1 11 0a5.5 7 0 0 1 11 0a5.5 7 0 0 1 11 0H80"/>',
  D: '<path d="M0 0H30M50 0H80M50-11V11M30-11 50 0 30 11Z"/>',
  LED: '<path d="M0 0H30M50 0H80M50-11V11M30-11 50 0 30 11ZM42-13l7-8m-5 0h5v5M51-9l7-8m-5 0h5v5"/>',
  S: '<path d="M0 0H26M54 0H80"/><circle cx="28" cy="0" r="3"/><circle cx="52" cy="0" r="3"/>',
  AC: '<path d="M0 0H24M56 0H80"/><circle cx="40" cy="0" r="16"/><path d="M31 0c3-9 6-9 9 0s6 9 9 0"/>',
  SQ: '<path d="M0 0H24M56 0H80"/><circle cx="40" cy="0" r="16"/><path d="M31 4V-4h9v8h9v-8"/><path d="M11-11h8m-4-4v8"/>',
  ZD: '<path d="M0 0H30M50 0H80M54-13 50-11V11L46 13M30-11 50 0 30 11Z"/>',
  LA: '<path d="M0 0H26M54 0H80M31-9 49 9M49-9 31 9"/><circle cx="40" cy="0" r="14"/>',
  FU: '<path d="M0 0H80"/><path d="M22-8H58V8H22Z"/>',
  POT: '<path d="M0 0H20l3-9 7 18 7-18 7 18 7-18 6 9h23M40-40V-13M35-20 40-12 45-20"/>',
  VM: '<path d="M0 0H24M56 0H80"/><circle cx="40" cy="0" r="16"/><path d="M33-7 40 7 47-7"/>',
  AM: '<path d="M0 0H24M56 0H80"/><circle cx="40" cy="0" r="16"/><path d="M33 7 40-7 47 7M36 2h8"/>',
  NPN: '<path d="M0 0H44M44-20V20M44-10 80-40M44 10 80 40M59 29 70 32 65 22"/>',
  PNP: '<path d="M0 0H44M44-20V20M44-10 80-40M44 10 80 40M63-19 52-17 56-27"/>',
  OP: '<path d="M0-40H20M0 40H20M68 0H80M20-52 68 0 20 52ZM24 32h10m-5-5v10"/><path d="M24-32h10"/>',
  LDR: '<path d="M0 0H24M56 0H80M24-7H56V7H24ZM28-22l9 10m-6-1 6 1-1-6M42-22l9 10m-6-1 6 1-1-6"/>',
  NTC: '<path d="M0 0H24M56 0H80M24-7H56V7H24ZM22 16h8L50-16"/>',
};

/**
 * Símbolo de uma peça girada `turn` quartos de volta. O sinal de menos e a onda da senoide
 * giram de volta, senão em pé o menos vira um traço que parece terminal.
 */
export function symbol(kind: Kind, turn: number): string {
  // A letra do aparelho de medida fica sempre em pé.
  if ((kind === "VM" || kind === "AM") && turn) return SYMBOL[kind].replace(/<path d="(M33[^"]*)"\/>$/, `<path transform="rotate(${-90 * turn} 40 0)" d="$1"/>`);
  // O menos do amplificador também gira de volta.
  if (kind === "OP" && turn) return SYMBOL.OP.replace('<path d="M24-32h10"/>', `<path transform="rotate(${-90 * turn} 29 -32)" d="M24-32h10"/>`);
  if (!turn || (kind !== "V" && kind !== "AC" && kind !== "SQ")) return SYMBOL[kind];
  const upright = (cx: number, d: string) => `<path transform="rotate(${-90 * turn} ${cx} 0)" d="${d}"/>`;
  const rest = '<path d="M0 0H24M56 0H80"/><circle cx="40" cy="0" r="16"/>';
  return kind === "V"
    ? `${rest}<path d="M29 0h8m-4-4v8"/>${upright(49, "M45 0h8")}`
    : kind === "AC" ? `${rest}${upright(40, "M31 0c3-9 6-9 9 0s6 9 9 0")}`
    : `${rest}${upright(40, "M31 4V-4h9v8h9v-8")}<path d="M11-11h8m-4-4v8"/>`;
}

/** Alavanca da chave, desenhada conforme o estado. */
export const lever = (closed: boolean) => `<path d="${closed ? "M28 0H52" : "M28 0 49-13"}"/>`;

export const INFO: Record<Kind, { name: string; unit: string; value: number; key: string }> = {
  R: { name: "Resistor", unit: "Ω", value: 1000, key: "r" },
  V: { name: "Fonte de tensão", unit: "V", value: 9, key: "v" },
  I: { name: "Fonte de corrente", unit: "A", value: 0.01, key: "i" },
  C: { name: "Capacitor", unit: "F", value: 1e-6, key: "c" },
  L: { name: "Indutor", unit: "H", value: 0.1, key: "l" },
  D: { name: "Diodo", unit: "V", value: 0.7, key: "d" },
  LED: { name: "LED", unit: "V", value: 2, key: "e" },
  S: { name: "Chave", unit: "", value: 1, key: "k" },
  AC: { name: "Fonte senoidal", unit: "V", value: 5, key: "a" },
  SQ: { name: "Onda quadrada", unit: "V", value: 5, key: "q" },
  ZD: { name: "Diodo zener", unit: "V", value: 5.1, key: "z" },
  LA: { name: "Lâmpada", unit: "Ω", value: 100, key: "p" },
  FU: { name: "Fusível", unit: "A", value: 0.1, key: "f" },
  POT: { name: "Potenciômetro", unit: "Ω", value: 10000, key: "x" },
  VM: { name: "Voltímetro", unit: "Ω", value: 1e7, key: "y" },
  AM: { name: "Amperímetro", unit: "Ω", value: 0.01, key: "h" },
  NPN: { name: "Transistor NPN", unit: "", value: 100, key: "n" },
  PNP: { name: "Transistor PNP", unit: "", value: 100, key: "j" },
  OP: { name: "Amplificador operacional", unit: "V", value: 12, key: "m" },
  LDR: { name: "LDR (sensor de luz)", unit: "lux", value: 100, key: "o" },
  NTC: { name: "Termistor NTC", unit: "°C", value: 25, key: "t" },
};
