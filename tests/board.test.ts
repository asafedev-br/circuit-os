import { describe, expect, it } from "vitest";
import { netlist, nextId, parseBoard, route, type Board } from "../src/engine/board.ts";
import { analyze } from "../src/engine/diagnose.ts";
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
      expect(findings.map((f) => f.code)).toEqual(key === "erro" ? ["potencia", "led-corrente"] : []);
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
