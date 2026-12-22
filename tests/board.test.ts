import { describe, expect, it } from "vitest";
import { fit, netlist, nextId, parseBoard, route, type Board } from "../src/engine/board.ts";
import { analyze } from "../src/engine/diagnose.ts";
import { suggestDuration } from "../src/engine/solve.ts";
import { EXAMPLES } from "../src/engine/examples.ts";
import { formatValue, parseValue } from "../src/engine/units.ts";

describe("unidades", () => {
  it("lê a notação de bancada", () => {
    expect(parseValue("4k7")).toBeCloseTo(4700);
    expect(parseValue(" 10u ")).toBeCloseTo(1e-5);
    expect(parseValue("0,5")).toBe(0.5);
    expect(parseValue("2.2 M")).toBeCloseTo(2.2e6);
    for (const bad of ["", "abc", "1.5k3", "12 34"]) expect(parseValue(bad)).toBeNaN();
  });
  it("escreve com prefixo", () => {
    expect(formatValue(4700, "Ω")).toBe("4,7 kΩ");
    expect(formatValue(1e-6, "F")).toBe("1 µF");
    expect(formatValue(0.9999999, "V")).toBe("1 V");
    expect(formatValue(1e-13, "A")).toBe("0 A");
    expect(formatValue(1.5e-12, "F")).toBe("1,5 pF");
    expect(formatValue(NaN, "V")).toBe("sem valor");
  });
});

describe("placa", () => {
  it("fio em L e fio reto", () => {
    expect(route([0, 0], [3, 2])).toHaveLength(2);
    expect(route([0, 0], [3, 0])).toHaveLength(1);
  });
  it("liga terminal que cai no meio de um fio, mas não fios que só se cruzam", () => {
    const board: Board = {
      parts: [{ id: "R1", kind: "R", at: [2, 0], turn: 1, value: 1 }],
      wires: [...route([0, 0], [6, 0]), ...route([4, -2], [4, 2])],
      grounds: [[2, 4]],
    };
    const net = netlist(board);
    expect(net.parts[0].a).toBe(net.nodeAt([0, 0]));
    expect(net.parts[0].b).toBe("0");
    expect(net.nodeAt([4, 2])).not.toBe(net.nodeAt([0, 0]));
    expect(net.nodeAt([99, 99])).toBeUndefined();
  });
  it("todo exemplo correto passa sem erro e o defeituoso é acusado", () => {
    for (const [key, { board }] of Object.entries(EXAMPLES)) {
      const { findings, solution } = analyze(netlist(board).parts);
      expect(solution).not.toBeNull();
      expect(findings.map((f) => f.code)).toEqual(key === "erro" ? ["led-corrente", "potencia"] : []);
    }
  });
  it("nomeia em sequência", () => {
    expect(nextId(EXAMPLES.led.board, "R")).toBe("R2");
    expect(nextId(EXAMPLES.led.board, "LED")).toBe("LED2");
    expect(nextId(EXAMPLES.led.board, "C")).toBe("C1");
  });
  it("só aceita projeto válido", () => {
    expect(parseBoard(JSON.stringify(EXAMPLES.rc.board))).toEqual(EXAMPLES.rc.board);
    expect(() => parseBoard('{"parts":1}')).toThrow(/projeto/);
    expect(() => parseBoard('{"parts":[{"id":"<img>","kind":"R","at":[0,0],"turn":0,"value":1}],"wires":[],"grounds":[]}')).toThrow();
  });
});

describe("chave, senoide e arquivos hostis", () => {
  const file = (part: object) => JSON.stringify({ parts: [{ id: "R1", kind: "R", at: [0, 0], turn: 0, value: 1, ...part }], wires: [], grounds: [] });
  it("recusa texto onde deveria haver número, para não injetar HTML", () => {
    for (const bad of [{ rating: '"><img src=x onerror=alert(1)>' }, { freq: "1" }, { value: null }, { rating: -1 }]) {
      expect(() => parseBoard(file(bad))).toThrow(/projeto/);
    }
    const twice = JSON.parse(file({}));
    twice.parts.push(twice.parts[0]);
    expect(() => parseBoard(JSON.stringify(twice))).toThrow();
  });
  it("mantém a peça dentro da grade", () => {
    expect(fit([71, 5], 0)).toEqual([68, 5]);
    expect(fit([-40, 1], 2)).toEqual([-36, 1]);
    expect(fit([5, 19], 3)).toEqual([5, 19]);
  });
  it("chave aberta corta a corrente e fechada deixa passar", () => {
    const { board } = EXAMPLES.chave;
    const current = (closed: number) => analyze(netlist({ ...board, parts: board.parts.map((p) => (p.kind === "S" ? { ...p, value: closed } : p)) }).parts).solution!.parts.LED1.i;
    expect(current(1)).toBeGreaterThan(0.005);
    expect(current(0)).toBeLessThan(1e-6);
  });
  it("filtro RC atenua a senoide como a teoria prevê", () => {
    const report = analyze(netlist(EXAMPLES.senoide.board).parts);
    const gain = 1 / Math.hypot(1, 2 * Math.PI * 1000 * 1000 * 1e-7);
    expect(report.alternating).toBe(true);
    expect(report.solution!.parts.C1.v).toBeCloseTo(5 * gain, 1);
    expect(report.solution!.parts.R1.p).toBeGreaterThan(0);
  });
  it("acusa frequência zero, peça em curto e chave fechando a fonte", () => {
    const source = { id: "AC1", kind: "AC" as const, a: "a", b: "0", value: 5, freq: 0 };
    expect(analyze([source]).findings.map((f) => f.code)).toContain("valor");
    const v = { id: "V1", kind: "V" as const, a: "a", b: "0", value: 5 };
    const codes = analyze([v, { id: "R1", kind: "R", a: "a", b: "a", value: 1 }, { id: "S1", kind: "S", a: "a", b: "0", value: 1 }]).findings.map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["peca-em-curto", "laco"]));
  });
});

describe("duração sugerida", () => {
  it("segue a constante de tempo ou o período", () => {
    expect(suggestDuration(netlist(EXAMPLES.rc.board).parts)).toBeCloseTo(0.005);
    expect(suggestDuration(netlist(EXAMPLES.rl.board).parts)).toBeCloseTo(0.005);
    expect(suggestDuration(netlist(EXAMPLES.senoide.board).parts)).toBeCloseTo(0.005);
    expect(suggestDuration(netlist(EXAMPLES.led.board).parts)).toBe(0.005);
  });
});

describe("arquivo com itens nulos", () => {
  it("recusa com a mensagem do projeto, sem estourar", () => {
    for (const text of ['{"parts":[null],"wires":[],"grounds":[]}', '{"parts":[],"wires":[null],"grounds":[]}']) expect(() => parseBoard(text)).toThrow("não é um projeto");
  });
});
