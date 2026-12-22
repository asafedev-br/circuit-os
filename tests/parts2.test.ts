import { describe, expect, it } from "vitest";
import { parseBoard } from "../src/engine/board.ts";
import { analyze } from "../src/engine/diagnose.ts";
import { transient } from "../src/engine/solve.ts";
import { resistance, type Component, type Kind } from "../src/engine/types.ts";

const p = (id: string, kind: Kind, a: string, b: string, value: number, more: Partial<Component> = {}): Component => ({ id, kind, a, b, value, ...more });

describe("peças novas", () => {
  it("o zener segura a tensão com a fonte variando", () => {
    for (const volts of [9, 12, 24]) {
      const { solution } = analyze([p("V1", "V", "1", "0", volts), p("R1", "R", "1", "2", 1000, { rating: 2 }), p("ZD1", "ZD", "0", "2", 5.1)]);
      expect(solution!.nodes["2"]).toBeGreaterThan(4.9);
      expect(solution!.nodes["2"]).toBeLessThan(5.3);
    }
    const forward = analyze([p("V1", "V", "1", "0", 9), p("R1", "R", "1", "2", 1000), p("ZD1", "ZD", "2", "0", 5.1)]);
    expect(forward.solution!.nodes["2"]).toBeLessThan(0.8);
  });

  it("zener sem resistor queima e fusível queima acima do valor", () => {
    const codes = (parts: Component[]) => analyze(parts).findings.map((f) => f.code);
    expect(codes([p("V1", "V", "1", "0", 12), p("R1", "R", "1", "2", 10, { rating: 50 }), p("ZD1", "ZD", "0", "2", 5.1)])).toContain("potencia-peca");
    expect(codes([p("V1", "V", "1", "0", 12), p("FU1", "FU", "1", "2", 0.1), p("R1", "R", "2", "0", 47, { rating: 10 })])).toContain("fusivel");
    expect(codes([p("V1", "V", "1", "0", 12), p("FU1", "FU", "1", "2", 1), p("R1", "R", "2", "0", 47, { rating: 10 })])).toEqual([]);
  });

  it("LDR e NTC mudam de resistência com luz e calor", () => {
    expect(resistance({ kind: "LDR", value: 10 })).toBeCloseTo(10000);
    expect(resistance({ kind: "LDR", value: 1000 })!).toBeLessThan(500);
    expect(resistance({ kind: "NTC", value: 25 })).toBeCloseTo(10000);
    expect(resistance({ kind: "NTC", value: 100 })!).toBeLessThan(800);
  });

  it("a onda quadrada alterna entre 0 e o pico", () => {
    const values = transient([p("SQ1", "SQ", "1", "0", 5, { freq: 100 }), p("R1", "R", "1", "0", 1000)], 0.02, 200).map((s) => s.nodes["1"]);
    expect(new Set(values.map(Math.round))).toEqual(new Set([0, 5]));
  });

  it("arquivo salvo com peças novas abre de novo", () => {
    const board = { parts: [{ id: "ZD1", kind: "ZD", at: [0, 0], turn: 0, value: 5.1 }], wires: [], grounds: [] };
    expect(parseBoard(JSON.stringify(board)).parts[0].kind).toBe("ZD");
  });

  it("acusa queima em onda quadrada, zener direto na fonte e aceita NTC abaixo de zero", () => {
    const codes = (parts: Component[]) => analyze(parts).findings.map((f) => f.code);
    expect(codes([p("SQ1", "SQ", "1", "0", 48, { freq: 60 }), p("LA1", "LA", "1", "0", 10)])).toContain("potencia-peca");
    expect(codes([p("V1", "V", "1", "0", 9), p("ZD1", "ZD", "0", "1", 5.1)])).toContain("potencia-peca");
    expect(codes([p("V1", "V", "1", "0", 5), p("NTC1", "NTC", "1", "0", -10)])).toEqual([]);
  });
});
