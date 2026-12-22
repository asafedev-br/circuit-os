/** R resistor, V fonte de tensão, I fonte de corrente, C capacitor, L indutor, D diodo, LED. */
export type Kind = "R" | "V" | "I" | "C" | "L" | "D" | "LED";

export interface Component {
  id: string;
  kind: Kind;
  /** Nó do terminal positivo (ânodo nos diodos). O nó "0" é o terra. */
  a: string;
  b: string;
  /** Ohms, volts, amperes, farads ou henrys. Em D e LED é a queda direta em volts. */
  value: number;
  /** Potência máxima do resistor em watts. */
  rating?: number;
}

export interface Reading {
  /** Tensão de a para b. */
  v: number;
  /** Corrente que atravessa o componente de a para b. */
  i: number;
  /** Potência absorvida; negativa quando o componente fornece energia. */
  p: number;
}

export interface Solution {
  nodes: Record<string, number>;
  parts: Record<string, Reading>;
}

export const GROUND = "0";
