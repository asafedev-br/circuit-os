/** Características de catálogo de cada peça, além do valor: o que ela tolera antes de queimar. */
import type { Component, Kind } from "./types.ts";

export interface Spec {
  key: "tol" | "imax" | "vmax" | "vr";
  label: string;
  unit: string;
  /** Valor típico de uma peça comum de bancada. */
  value: number;
}

const imax = (value: number, label = "Corrente máxima"): Spec => ({ key: "imax", label, unit: "A", value });
const vmax = (value: number, label = "Tensão máxima"): Spec => ({ key: "vmax", label, unit: "V", value });
const vr = (value: number): Spec => ({ key: "vr", label: "Tensão reversa máxima", unit: "V", value });

/** A potência máxima do resistor tem campo próprio (`rating`). */
export const SPECS: Record<Kind, Spec[]> = {
  R: [{ key: "tol", label: "Tolerância", unit: "%", value: 5 }],
  C: [vmax(25)],
  L: [imax(0.5)],
  D: [imax(1, "Corrente direta máxima"), vr(1000)], // 1N4007
  LED: [imax(0.02, "Corrente direta máxima"), vr(5)],
  S: [imax(0.3, "Corrente máxima do contato")],
  V: [imax(1, "Corrente que a fonte entrega")],
  AC: [imax(1, "Corrente que a fonte entrega")],
  I: [vmax(30, "Tensão que a fonte alcança")],
};

export function limit(part: Pick<Component, "kind" | "limits">, key: Spec["key"]): number {
  return part.limits?.[key] ?? SPECS[part.kind].find((s) => s.key === key)!.value;
}
