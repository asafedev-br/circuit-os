import { describe, expect, it } from "vitest";
import { netlist } from "../src/engine/board.ts";
import { EXAMPLES } from "../src/engine/examples.ts";
import { bands, layout, type Hole, type Layout } from "../src/engine/protoboard.ts";
import type { Component, Kind } from "../src/engine/types.ts";

/** Refaz as ligações só a partir do que está montado: colunas, trilhas e jumpers. */
function rebuild(plan: Layout) {
  const parent = new Map<string, string>();
  const find = (k: string): string => (parent.has(k) ? find(parent.get(k)!) : k);
  const key = (h: Hole) => (h.row === "+" || h.row === "-" ? h.row : `col${h.col}`);
  for (const j of plan.jumpers) {
    const [a, b] = [find(key(j.from)), find(key(j.to))];
    if (a !== b) parent.set(a, b);
  }
  return (h: Hole) => find(key(h));
}

/** O layout é fiel quando dois terminais se tocam na placa exatamente quando dividem o nó. */
function check(parts: Component[]) {
  const plan = layout(parts);
  const at = rebuild(plan);
  const placed = [...plan.parts, ...(plan.supply ? [plan.supply] : [])];
  expect(placed.map((p) => p.id).sort()).toEqual(parts.map((p) => p.id).sort());
  const ends = placed.flatMap((p) => {
    const original = parts.find((c) => c.id === p.id)!;
    return [{ node: original.a, net: at(p.a) }, { node: original.b, net: at(p.b) }];
  });
  for (const x of ends) for (const y of ends) expect(x.net === y.net).toBe(x.node === y.node);

  // Nenhum furo recebe duas pernas.
  const holes = [...plan.parts, ...plan.jumpers.map((j) => ({ a: j.from, b: j.to }))].flatMap((p) => [p.a, p.b]).map((h) => `${h.col}${h.row}`);
  expect(new Set(holes).size).toBe(holes.length);
  // Fios de nós diferentes não correm um sobre o outro.
  const runs = plan.jumpers.filter((j) => j.track !== undefined);
  for (const x of runs) for (const y of runs) {
    if (x.node !== y.node && x.track === y.track) expect(x.to.col < y.from.col || y.to.col < x.from.col).toBe(true);
  }
  for (const p of placed) for (const h of [p.a, p.b]) expect(h.col).toBeLessThanOrEqual(plan.columns);
  return plan;
}

const c = (id: string, kind: Kind, a: string, b: string, value = 100): Component => ({ id, kind, a, b, value });

describe("protoboard", () => {
  for (const [key, example] of Object.entries(EXAMPLES)) {
    it(`monta o exemplo ${key} com as mesmas ligações`, () => void check(netlist(example.board).parts));
  }

  it("série divide coluna e a fonte alimenta as trilhas", () => {
    const plan = check([c("V1", "V", "n1", "0", 5), c("R1", "R", "n1", "n2"), c("LED1", "LED", "n2", "0", 2)]);
    expect(plan.supply!.a.row).toBe("+");
    expect(plan.supply!.b.row).toBe("-");
    expect(plan.parts[0].b.col).toBe(plan.parts[1].a.col);
  });

  it("fonte invertida, segunda fonte, peça em curto, sem terra e bancada vazia", () => {
    const reversed = check([c("V1", "V", "0", "n1", 5), c("R1", "R", "0", "n1")]);
    expect(reversed.supply!.a.row).toBe("-");
    check([c("V1", "V", "n1", "0"), c("V2", "V", "n2", "n3"), c("R1", "R", "n2", "n2"), c("D1", "D", "n3", "n1")]);
    expect(check([c("R1", "R", "n1", "n2"), c("R2", "R", "n3", "n4")]).supply).toBeNull();
    expect(check([]).columns).toBe(14);
  });

  it("circuitos aleatórios continuam fiéis", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const kinds: Kind[] = ["R", "C", "L", "D", "LED", "S", "I", "V"];
    for (let round = 0; round < 200; round++) {
      const node = () => ["0", "n1", "n2", "n3", "n4", "n5"][random(2 + (round % 5))];
      check(Array.from({ length: 1 + random(12) }, (_, i) => c(`R${i + 1}`, kinds[random(kinds.length)], node(), node())));
    }
  });
});

describe("faixas do resistor", () => {
  it("quatro faixas para dois algarismos", () => {
    expect(bands(330)).toEqual(["laranja", "laranja", "marrom", "dourado"]);
    expect(bands(1000)).toEqual(["marrom", "preto", "vermelho", "dourado"]);
    expect(bands(2200)).toEqual(["vermelho", "vermelho", "vermelho", "dourado"]);
    expect(bands(10)).toEqual(["marrom", "preto", "preto", "dourado"]);
    expect(bands(4.7)).toEqual(["amarelo", "violeta", "dourado", "dourado"]);
    expect(bands(0.47)).toEqual(["amarelo", "violeta", "prata", "dourado"]);
    expect(bands(1e6)).toEqual(["marrom", "preto", "verde", "dourado"]);
  });
  it("cinco faixas para três algarismos e nada fora do código", () => {
    expect(bands(4750)).toEqual(["amarelo", "violeta", "verde", "marrom", "marrom"]);
    for (const bad of [0, -5, NaN, Infinity, 0.01, 1e13]) expect(bands(bad)).toBeNull();
  });
});
