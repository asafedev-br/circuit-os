import { describe, expect, it } from "vitest";
import { analyze, inspect, nextE12, repair } from "../src/engine/diagnose.ts";
import { solveLinear } from "../src/engine/linear.ts";
import { solve, transient } from "../src/engine/solve.ts";
import type { Component, Kind } from "../src/engine/types.ts";

const p = (id: string, kind: Kind, a: string, b: string, value: number, rating?: number): Component => ({ id, kind, a, b, value, rating });
const codes = (parts: Component[]) => analyze(parts).findings.map((f) => f.code);

describe("sistema linear", () => {
  it("troca linhas quando o pivô é zero", () => {
    expect(solveLinear([[0, 1], [1, 0]], [3, 4])).toEqual([4, 3]);
  });
  it("recusa matriz singular", () => {
    expect(() => solveLinear([[1, 1], [1, 1]], [1, 2])).toThrow(/solução/);
  });
});

describe("corrente contínua", () => {
  it("divisor de tensão", () => {
    const s = solve([p("V1", "V", "in", "0", 10), p("R1", "R", "in", "out", 1000), p("R2", "R", "out", "0", 3000)]);
    expect(s.nodes.out).toBeCloseTo(7.5, 6);
    expect(s.parts.R1.i).toBeCloseTo(0.0025, 9);
    expect(s.parts.V1.p).toBeCloseTo(-0.025, 8);
  });
  it("duas malhas com duas fontes conferem com a conta à mão", () => {
    const s = solve([
      p("V1", "V", "a", "0", 10), p("R1", "R", "a", "m", 100),
      p("V2", "V", "b", "0", 5), p("R2", "R", "b", "m", 100),
      p("R3", "R", "m", "0", 100),
    ]);
    expect(s.nodes.m).toBeCloseTo(5, 6);
  });
  it("fonte de corrente empurra de a para b", () => {
    const s = solve([p("I1", "I", "0", "n", 0.002), p("R1", "R", "n", "0", 500)]);
    expect(s.nodes.n).toBeCloseTo(1, 6);
  });
  it("capacitor é circuito aberto e indutor é curto", () => {
    const s = solve([p("V1", "V", "a", "0", 6), p("R1", "R", "a", "b", 100), p("L1", "L", "b", "c", 1), p("C1", "C", "c", "0", 1e-6)]);
    expect(s.nodes.c).toBeCloseTo(6, 6);
    expect(s.parts.C1.i).toBe(0);
  });
  it("LED com resistor respeita a lei das malhas", () => {
    const s = solve([p("V1", "V", "a", "0", 5), p("R1", "R", "a", "b", 330), p("D1", "LED", "b", "0", 2)]);
    expect(s.parts.D1.v).toBeGreaterThan(1.9);
    expect(s.parts.D1.v).toBeLessThan(2.05);
    expect(s.parts.D1.i).toBeCloseTo(s.parts.R1.i, 8);
  });
  it("diodo invertido bloqueia", () => {
    const s = solve([p("V1", "V", "a", "0", 5), p("R1", "R", "a", "b", 1000), p("D1", "D", "0", "b", 0.7)]);
    expect(Math.abs(s.parts.D1.i)).toBeLessThan(1e-6);
  });
});

describe("resposta no tempo", () => {
  it("carga RC segue a exponencial", () => {
    const samples = transient([p("V1", "V", "a", "0", 5), p("R1", "R", "a", "c", 1000), p("C1", "C", "c", "0", 1e-6)], 5e-3, 1000);
    for (const s of [samples[199], samples[999]]) {
      expect(s.nodes.c).toBeCloseTo(5 * (1 - Math.exp(-s.t / 1e-3)), 2);
    }
  });
  it("corrente RL segue a exponencial", () => {
    const samples = transient([p("V1", "V", "a", "0", 10), p("R1", "R", "a", "b", 100), p("L1", "L", "b", "0", 0.1)], 5e-3, 1000);
    const s = samples[199];
    expect(s.parts.L1.i).toBeCloseTo(0.1 * (1 - Math.exp(-s.t / 1e-3)), 4);
  });
  it("recusa duração inválida", () => {
    expect(() => transient([], 0)).toThrow();
  });
});

describe("diagnóstico", () => {
  const source = p("V1", "V", "a", "0", 9);
  it("aceita circuito correto", () => {
    expect(codes([source, p("R1", "R", "a", "0", 1000)])).toEqual([]);
    expect(analyze([]).solution).toBeNull();
  });
  it("acusa curto, falta de terra, valor inválido e laço", () => {
    expect(codes([p("V1", "V", "a", "a", 9)])).toContain("curto");
    expect(codes([p("V1", "V", "a", "b", 9), p("R1", "R", "a", "b", 10)])).toContain("sem-terra");
    expect(codes([source, p("R1", "R", "a", "0", 0), p("D1", "D", "a", "0", 9)])).toEqual(["valor", "valor"]);
    expect(codes([source, p("L1", "L", "a", "0", 1)])).toContain("laco");
  });
  it("acusa terminal solto e corrente sem retorno", () => {
    expect(codes([source, p("R1", "R", "a", "0", 1000), p("R2", "R", "a", "x", 10)])).toContain("solto");
    expect(inspect([p("I1", "I", "0", "n", 1), p("C1", "C", "n", "0", 1)]).map((f) => f.code)).toContain("corrente-sem-retorno");
  });
  it("acusa resistor acima da potência", () => {
    expect(codes([source, p("R1", "R", "a", "0", 100)])).toContain("potencia");
    expect(codes([source, p("R1", "R", "a", "0", 100, 2)])).toEqual([]);
  });
  it("sugere resistor para LED sem proteção suficiente", () => {
    const report = analyze([source, p("R1", "R", "a", "b", 47, 5), p("D1", "LED", "b", "0", 2)]);
    expect(report.findings[0].code).toBe("led-corrente");
    expect(report.findings[0].fix).toContain("820");
  });
  it("avisa LED invertido", () => {
    // Com 9 V ao contrário o LED passa dos 5 V que aguenta; com 3 V só não acende.
    expect(codes([source, p("R1", "R", "a", "b", 1000), p("D1", "LED", "0", "b", 2)])).toContain("reversa");
    expect(codes([{ ...source, value: 3 }, p("R1", "R", "a", "b", 1000), p("D1", "LED", "0", "b", 2)])).toContain("led-invertido");
  });
  it("não calcula quando há fontes em laço", () => {
    expect(codes([source, p("R1", "R", "a", "0", Infinity), p("V2", "V", "0", "a", 1)])).toContain("laco");
  });
  it("arredonda para a série E12", () => {
    expect(nextE12(700)).toBe(820);
    expect(nextE12(830)).toBe(1000);
    expect(nextE12(10)).toBe(10);
  });
});

describe("duração muito maior que a constante de tempo", () => {
  it("não faz o capacitor oscilar", () => {
    const values = transient([p("V1", "V", "a", "0", 5), p("R1", "R", "a", "c", 1000), p("C1", "C", "c", "0", 1e-6)], 100, 1000).map((s) => s.nodes.c);
    for (const v of values) expect(v).toBeLessThanOrEqual(5.001);
    for (let n = 1; n < values.length; n++) expect(values[n]).toBeGreaterThanOrEqual(values[n - 1] - 1e-9);
  });
});

describe("conserto de um clique", () => {
  const circuit = (ohms: number): Component[] => [
    { id: "V1", kind: "V", a: "in", b: "0", value: 9 },
    { id: "R1", kind: "R", a: "in", b: "mid", value: ohms },
    { id: "LED1", kind: "LED", a: "mid", b: "0", value: 2 },
  ];
  const fixes = (parts: Component[]) => {
    const report = analyze(parts);
    return report.findings.map((f) => repair(parts, report.solution!, f));
  };

  it("troca o resistor em série e os dois erros somem", () => {
    const parts = circuit(10);
    const [led, power] = fixes(parts);
    expect(power).toBeNull();
    expect(led).toMatchObject({ id: "R1", patch: { value: 820 } });
    Object.assign(parts[1], led!.patch);
    expect(analyze(parts).findings).toEqual([]);
  });

  it("oferece trocar a potência quando não há LED queimando", () => {
    expect(fixes([circuit(10)[0], { id: "R1", kind: "R", a: "in", b: "0", value: 100 }])).toEqual([{ id: "R1", patch: { rating: 2 }, label: "Consertar: usar R1 de 2 W" }]);
  });

  it("não inventa conserto sem resistor em série ou sem peça", () => {
    const direct: Component[] = [
      { id: "V1", kind: "V", a: "in", b: "0", value: 3 },
      { id: "LED1", kind: "LED", a: "in", b: "0", value: 2 },
    ];
    expect(fixes(direct)).toEqual([null]);
    const report = analyze(circuit(10));
    expect(repair(circuit(10), report.solution!, { level: "aviso", code: "solto", ids: ["X"], message: "", fix: "" })).toBeNull();
    expect(repair(circuit(10), report.solution!, { level: "aviso", code: "solto", ids: ["R1"], message: "", fix: "" })).toBeNull();
  });
});
