/** S chave, AC fonte senoidal, R resistor, V fonte de tensão, I fonte de corrente, C capacitor, L indutor, D diodo, LED. */
export type Kind = "R" | "V" | "I" | "C" | "L" | "D" | "LED" | "S" | "AC";

export interface Component {
  id: string;
  kind: Kind;
  /** Nó do terminal positivo (ânodo nos diodos). O nó "0" é o terra. */
  a: string;
  b: string;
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
}

export interface Solution {
  nodes: Record<string, number>;
  parts: Record<string, Reading>;
}

export const GROUND = "0";
