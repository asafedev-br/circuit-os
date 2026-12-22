import { describe, expect, it } from "vitest";
import { netlist, parseBoard } from "../src/engine/board.ts";
import { layout } from "../src/engine/protoboard.ts";
import { analyze } from "../src/engine/diagnose.ts";
import { EXAMPLES } from "../src/engine/examples.ts";
import { solve, suggestDuration, transient } from "../src/engine/solve.ts";
import type { Component, Kind } from "../src/engine/types.ts";

const p = (id: string, kind: Kind, a: string, b: string, value: number, more: Partial<Component> = {}): Component => ({ id, kind, a, b, value, ...more });
const q = (kind: Kind, c: string, e: string, b: string) => p(`${kind}1`, kind, c, e, 100, { c: b });
const op = (out: string, plus: string, minus: string) => p("OP1", "OP", out, plus, 12, { c: minus });

describe("transistor", () => {
  const common = (base: number, rb: number) => [p("V1", "V", "vcc", "0", 10), p("V2", "V", "in", "0", base), p("RB", "R", "in", "b", rb), p("RC", "R", "vcc", "c", 1000), q("NPN", "c", "0", "b")];

  it("amplifica a corrente da base na região ativa", () => {
    const { parts } = solve(common(2, 47000));
    expect(parts.NPN1.i / parts.NPN1.ib!).toBeCloseTo(100, 0);
    expect(parts.NPN1.v).toBeGreaterThan(1);
  });

  it("satura com muita base e corta sem base", () => {
    expect(solve(common(5, 1000)).parts.NPN1.v).toBeLessThan(0.3);
    expect(solve(common(0, 1000)).parts.NPN1.i).toBe(0);
  });

  it("o PNP faz o mesmo com os sinais trocados", () => {
    const { parts } = solve([p("V1", "V", "vcc", "0", 10), p("RB", "R", "b", "0", 470000), p("RC", "R", "c", "0", 1000), q("PNP", "c", "vcc", "b")]);
    expect(parts.PNP1.v).toBeLessThan(-1);
    expect(parts.PNP1.i).toBeLessThan(0);
    expect(parts.PNP1.i / parts.PNP1.ib!).toBeCloseTo(100, 0);
  });

  it("base ligada direto na fonte é acusada", () => {
    const parts = [p("V1", "V", "vcc", "0", 5), p("RC", "R", "vcc", "c", 1000), q("NPN", "c", "0", "vcc")];
    expect(analyze(parts).findings.map((f) => f.code)).toContain("base");
  });
});

describe("amplificador operacional", () => {
  it("inversor de ganho 10 e saturação na alimentação", () => {
    const amp = (vin: number) => solve([p("V1", "V", "in", "0", vin), p("R1", "R", "in", "m", 1000), p("R2", "R", "m", "o", 10000), op("o", "0", "m")]).nodes.o;
    expect(amp(0.5)).toBeCloseTo(-5, 2);
    expect(amp(-0.5)).toBeCloseTo(5, 2);
    expect(amp(3)).toBeCloseTo(-12);
    expect(amp(-3)).toBeCloseTo(12);
  });

  it("sem realimentação é um comparador", () => {
    const out = (plus: number) => solve([p("V1", "V", "a", "0", plus), p("V2", "V", "b", "0", 2), p("R1", "R", "o", "0", 1000), op("o", "a", "b")]).nodes.o;
    expect(out(3)).toBeCloseTo(12);
    expect(out(1)).toBeCloseTo(-12);
  });

  it("com realimentação positiva e um capacitor, oscila", () => {
    const parts = [op("o", "p", "c"), p("R1", "R", "o", "p", 10000), p("R2", "R", "p", "0", 10000), p("R3", "R", "o", "c", 10000), p("C1", "C", "c", "0", 1e-7)];
    const out = transient(parts, 0.01, 2000).map((s) => Math.round(s.nodes.o));
    expect(new Set(out)).toEqual(new Set([12, -12]));
    expect(out.filter((v, i) => i && v !== out[i - 1]).length).toBeGreaterThan(5);
  });
});

describe("casos de borda", () => {
  it("amplificador recém colocado, com entradas soltas, não trava", () => {
    expect(() => solve([p("V1", "V", "a", "0", 5), p("R1", "R", "a", "0", 1000), op("o", "x", "y")])).not.toThrow();
  });

  it("base direto na fonte é acusada também em alternada e em tensão alta", () => {
    const codes = (source: Component) => analyze([source, p("RC", "R", "v", "c", 1000), q("NPN", "c", "0", "v")]).findings.map((f) => f.code);
    expect(codes(p("AC1", "AC", "v", "0", 12, { freq: 60 }))).toContain("base");
    expect(codes(p("V1", "V", "v", "0", 100))).toContain("base");
  });
});

describe("potenciômetro e aparelhos", () => {
  const circuit = (pos: number) => analyze(netlist({ ...EXAMPLES.potenciometro.board, parts: EXAMPLES.potenciometro.board.parts.map((part) => (part.kind === "POT" ? { ...part, limits: { pos } } : part)) }).parts);

  it("o cursor divide a tensão e os aparelhos leem", () => {
    const middle = circuit(50).solution!.parts;
    expect(middle.VM1.v).toBeCloseTo(4.5, 1);
    expect(middle.AM1.i).toBeCloseTo(9 / 10000, 5);
    expect(circuit(25).solution!.parts.VM1.v).toBeCloseTo(6.75, 1);
    expect(circuit(50).findings).toEqual([]);
  });

  it("o voltímetro não muda o tempo do gráfico e uma ponta solta é permitida", () => {
    const rc = [p("V1", "V", "a", "0", 5), p("R1", "R", "a", "b", 1000), p("C1", "C", "b", "0", 1e-6)];
    expect(suggestDuration([...rc, p("VM1", "VM", "b", "0", 1e7)])).toBe(suggestDuration(rc));
    expect(suggestDuration([p("V1", "V", "a", "0", 5), p("POT1", "POT", "a", "0", 10000, { c: "w" }), p("C1", "C", "w", "0", 1e-6)])).toBeGreaterThan(0.01);
    const rheostat = [p("V1", "V", "a", "0", 5), p("POT1", "POT", "a", "solta", 1000, { c: "w" }), p("R1", "R", "w", "0", 1000)];
    expect(analyze(rheostat).findings).toEqual([]);
  });

  it("amperímetro direto na fonte é acusado", () => {
    const parts = [p("V1", "V", "a", "0", 9), p("AM1", "AM", "a", "0", 0.01)];
    expect(analyze(parts).findings.map((f) => f.code)).toContain("amperimetro");
  });
});

describe("desenho com três terminais", () => {
  it("os exemplos novos funcionam", () => {
    const sw = analyze(netlist(EXAMPLES.transistor.board).parts);
    expect(sw.findings).toEqual([]);
    expect(sw.solution!.parts.LED1.i).toBeGreaterThan(0.005);
    expect(sw.solution!.parts.NPN1.v).toBeLessThan(0.3);
    const amp = analyze(netlist(EXAMPLES.ampop.board).parts);
    expect(amp.findings).toEqual([]);
    expect(amp.solution!.parts.OP1.v).toBeCloseTo(5, 1);
  });

  it("a placa monta as três pernas em colunas próprias", () => {
    for (const key of ["transistor", "ampop"]) {
      const parts = netlist(EXAMPLES[key].board).parts;
      const plan = layout(parts);
      const three = plan.parts.find((p) => p.c)!;
      const source = parts.find((p) => p.id === three.id)!;
      expect(new Set([three.a.col, three.b.col, three.c!.col]).size).toBe(3);
      expect([plan.nodes[three.a.col], plan.nodes[three.b.col], plan.nodes[three.c!.col]]).toEqual([source.a, source.b, source.c]);
    }
  });

  it("o arquivo salvo abre de novo", () => {
    expect(parseBoard(JSON.stringify(EXAMPLES.transistor.board)).parts.at(-1)!.kind).toBe("NPN");
  });
});
