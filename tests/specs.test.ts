import { describe, expect, it } from "vitest";
import { analyze } from "../src/engine/diagnose.ts";
import { bands } from "../src/engine/protoboard.ts";
import { SPECS, limit } from "../src/engine/specs.ts";
import type { Component, Kind } from "../src/engine/types.ts";

const part = (id: string, kind: Kind, a: string, b: string, value: number, more: Partial<Component> = {}): Component => ({ id, kind, a, b, value, ...more });
const codes = (parts: Component[]) => analyze(parts).findings.map((f) => `${f.ids[0]}:${f.code}`);

describe("características das peças", () => {
  it("usa o típico até a pessoa trocar", () => {
    expect(limit({ kind: "LED" }, "imax")).toBe(0.02);
    expect(limit({ kind: "LED", limits: { imax: 0.03 } }, "imax")).toBe(0.03);
    expect(Object.entries(SPECS).every(([kind, list]) => list.length > 0 || kind === "FU")).toBe(true);
  });

  it("avisa capacitor acima da tensão e respeita o limite novo", () => {
    const circuit = (more: Partial<Component>) => [part("V1", "V", "1", "0", 40), part("R1", "R", "1", "2", 1000, { rating: 5 }), part("C1", "C", "2", "0", 1e-6, more)];
    expect(codes(circuit({}))).toContain("C1:tensao");
    expect(codes(circuit({ limits: { vmax: 63 } }))).not.toContain("C1:tensao");
  });

  it("pega tensão reversa e corrente acima do diodo", () => {
    const reverse = [part("V1", "V", "1", "0", 12), part("R1", "R", "1", "2", 1000), part("LED1", "LED", "0", "2", 2)];
    expect(codes(reverse)).toContain("LED1:reversa");
    const heavy = [part("V1", "V", "1", "0", 12), part("R1", "R", "1", "2", 4.7, { rating: 50 }), part("D1", "D", "2", "0", 0.7)];
    expect(codes(heavy)).toEqual(["D1:corrente"]);
    expect(codes([part("V1", "V", "1", "0", 12), part("R1", "R", "1", "0", 8, { rating: 50 })])).toEqual(["V1:corrente"]);
  });

  it("o limite do LED muda o alerta de corrente", () => {
    const led = (more: Partial<Component>) => [part("V1", "V", "1", "0", 5), part("R1", "R", "1", "2", 100, { rating: 1 }), part("LED1", "LED", "2", "0", 2, more)];
    expect(codes(led({}))).toContain("LED1:led-corrente");
    expect(codes(led({ limits: { imax: 0.05 } }))).not.toContain("LED1:led-corrente");
  });

  it("em alternada usa a tensão reversa com sinal e a corrente média", () => {
    const half = (vr: number) => [part("AC1", "AC", "1", "0", 30, { freq: 60 }), part("D1", "D", "1", "2", 0.7, { limits: { vr, imax: 1 } }), part("R1", "R", "2", "0", 100, { rating: 50 })];
    expect(codes(half(10))).toContain("D1:reversa");
    expect(codes(half(50))).toEqual([]);
    // Pico acima de 0,2 A, média abaixo: não queima.
    const average = analyze(half(50)).solution!.parts.D1;
    expect(average.i).toBeGreaterThan(0.2);
    expect(codes([...half(50).map((p) => (p.id === "D1" ? { ...p, limits: { imax: 0.2 } } : p))])).not.toContain("D1:corrente");
  });

  it("a última faixa segue a tolerância", () => {
    expect(bands(1000, 1)!.at(-1)).toBe("marrom");
    expect(bands(1000, 0.5)!.at(-1)).toBe("verde");
    expect(bands(1000, 20)).toHaveLength(3);
    expect(bands(1000)!.at(-1)).toBe("dourado");
  });
});
