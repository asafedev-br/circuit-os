import type { Kind } from "./types.ts";

/** O que o botão giratório sabe ajustar: o valor de cada peça. */
export type Dial = Kind;

const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
const VOLTS = [0.5, 1, 1.5, 2, 3, 3.3, 4.5, 5, 6, 7.5, 9, 12, 15, 18, 24, 30, 36, 48];

/** Valores comerciais (E12) entre `min` e `max`. */
function series(min: number, max: number): number[] {
  const out: number[] = [];
  for (let decade = Math.floor(Math.log10(min)); decade <= Math.log10(max); decade++) {
    for (const base of E12) {
      const value = Number((base * 10 ** decade).toPrecision(2));
      if (value >= min && value <= max) out.push(value);
    }
  }
  return out;
}

const DROPS = Array.from({ length: 48 }, (_, i) => (i + 2) / 10);

export const STEPS: Record<Dial, number[]> = {
  R: series(1, 1e7),
  C: series(1e-11, 1e-2),
  L: series(1e-6, 10),
  I: series(1e-6, 1),
  V: VOLTS,
  AC: VOLTS,
  D: DROPS,
  LED: DROPS,
  S: [0, 1],
  SQ: VOLTS,
  ZD: [2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1, 10, 11, 12, 13, 15, 16, 18, 20, 22, 24],
  LA: series(1, 1000),
  FU: series(0.033, 10),
  LDR: series(1, 1000),
  NPN: [20, 50, 80, 100, 150, 200, 300, 500],
  PNP: [20, 50, 80, 100, 150, 200, 300, 500],
  OP: [3.3, 5, 9, 12, 15, 18],
  POT: series(100, 1e6),
  VM: [1e6, 1e7],
  AM: [0.01, 0.1, 1],
  NTC: [1, 5, 10, 15, 20, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100, 125],
};

/**
 * Anda `steps` posições na escala. Um valor digitado fora dela entra no degrau
 * vizinho do lado para onde o botão girou.
 */
export function turnDial(dial: Dial, value: number, steps: number): number {
  const list = STEPS[dial];
  if (!steps) return value;
  const above = list.findIndex((v) => v > value * (1 + 1e-9));
  const upper = above < 0 ? list.length : above;
  const below = list.filter((v) => v < value * (1 - 1e-9)).length - 1;
  const at = steps > 0 ? upper + steps - 1 : below + steps + 1;
  return list[Math.min(list.length - 1, Math.max(0, at))];
}

/** Posição do valor na escala, de 0 a 1, para desenhar o ponteiro. */
export function dialShare(dial: Dial, value: number): number {
  const list = STEPS[dial];
  let best = 0;
  list.forEach((v, i) => {
    if (Math.abs(v - value) < Math.abs(list[best] - value)) best = i;
  });
  return best / (list.length - 1);
}
