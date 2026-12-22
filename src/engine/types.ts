/** ZD zener, LA lâmpada, FU fusível, LDR, NTC, SQ onda quadrada, S chave, AC fonte senoidal, R resistor, V fonte de tensão, I fonte de corrente, C capacitor, L indutor, D diodo, LED. */
export type Kind = "R" | "V" | "I" | "C" | "L" | "D" | "LED" | "S" | "AC" | "ZD" | "LA" | "FU" | "LDR" | "NTC" | "SQ" | "NPN" | "PNP" | "OP" | "POT" | "VM" | "AM";

export const KINDS: Kind[] = ["R", "V", "I", "C", "L", "D", "LED", "S", "AC", "ZD", "LA", "FU", "LDR", "NTC", "SQ", "NPN", "PNP", "OP", "POT", "VM", "AM"];
export const isTransistor = (kind: Kind) => kind === "NPN" || kind === "PNP";
/** Peças com três terminais: transistores e amplificador operacional. */
export const hasThree = (kind: Kind) => isTransistor(kind) || kind === "OP" || kind === "POT";
/** Fração da resistência do potenciômetro entre a ponta a e o cursor. */
export const wiper = (limits?: Record<string, number>) => Math.min(99.9, Math.max(0.1, limits?.pos ?? 50)) / 100;
/** Fontes que variam no tempo: as leituras passam a ser picos. */
export const isPeriodic = (kind: Kind) => kind === "AC" || kind === "SQ";
export const isVoltageSource = (kind: Kind) => kind === "V" || isPeriodic(kind);

/** Resistência das peças que se comportam como resistor; nas outras, null. */
export function resistance(c: { kind: Kind; value: number }): number | null {
  // Voltímetro e amperímetro: o valor é a resistência interna do aparelho.
  if (c.kind === "R" || c.kind === "LA" || c.kind === "VM" || c.kind === "AM") return c.value;
  if (c.kind === "FU") return 0.1;
  if (c.kind === "LDR") return 1e4 * (c.value / 10) ** -0.7; // value em lux: 10 kΩ a 10 lux
  if (c.kind === "NTC") return 1e4 * Math.exp(3950 * (1 / (c.value + 273.15) - 1 / 298.15)); // value em °C: 10 kΩ a 25 °C
  return null;
}

export interface Component {
  id: string;
  kind: Kind;
  /** Nó do terminal positivo (ânodo nos diodos). O nó "0" é o terra. */
  a: string;
  b: string;
  /**
   * Terceiro terminal. No transistor, a é o coletor, b o emissor e c a base.
   * No amplificador operacional, a é a saída, b a entrada + e c a entrada −.
   */
  c?: string;
  /** Ohms, volts, amperes, farads ou henrys. Em D e LED, a queda direta; em AC, o pico; em S, 1 fechada e 0 aberta. */
  value: number;
  /** Potência máxima do resistor em watts. */
  rating?: number;
  /** Características trocadas pela pessoa; o que faltar usa o típico de `specs.ts`. */
  limits?: Record<string, number>;
  /** Frequência da fonte senoidal em hertz. */
  freq?: number;
}

export interface Reading {
  /** Tensão de a para b. */
  v: number;
  /** Corrente que atravessa o componente de a para b. */
  i: number;
  /** Potência absorvida; negativa quando o componente fornece energia. */
  p: number;
  /** Só em alternada: menor tensão (com sinal) e corrente média, para os limites dos diodos. */
  vmin?: number;
  iavg?: number;
  /** Corrente de base do transistor. */
  ib?: number;
}

export interface Solution {
  nodes: Record<string, number>;
  parts: Record<string, Reading>;
}

export const GROUND = "0";
