import { isVoltageSource } from "./types.ts";
import { GROUND, type Component, type Kind } from "./types.ts";

/** Furo da protoboard: fileiras "a" a "e" (ligadas por coluna) ou uma das trilhas de alimentação. */
export type Row = "a" | "b" | "c" | "d" | "e" | "+" | "-";
export interface Hole {
  col: number;
  row: Row;
}

export interface Placed {
  id: string;
  kind: Kind;
  value: number;
  limits?: Record<string, number>;
  /** Furo do terminal positivo (ânodo nos diodos). */
  a: Hole;
  b: Hole;
  /** Terceiro furo: a base do transistor ou a entrada − do amplificador. */
  c?: Hole;
}

export interface Jumper {
  node: string;
  from: Hole;
  to: Hole;
  /** Canaleta horizontal do fio entre colunas; os fios até a trilha são retos. */
  track?: number;
}

export interface Layout {
  columns: number;
  tracks: number;
  parts: Placed[];
  jumpers: Jumper[];
  /** Fonte externa que alimenta as trilhas: `a` recebe o fio positivo. */
  supply: Placed | null;
  /** Nó de cada trilha, quando existe. */
  rails: { plus?: string; minus?: string };
  /** Nó de cada coluna em uso. */
  nodes: Record<number, string>;
}

/** Quantas colunas cada peça cobre. */
const SPAN: Record<Kind, number> = { R: 4, V: 3, I: 3, C: 3, L: 4, D: 4, LED: 3, S: 3, AC: 3, ZD: 4, LA: 3, FU: 4, LDR: 3, NTC: 3, SQ: 3, NPN: 4, PNP: 4, OP: 4, POT: 4, VM: 3, AM: 3 };

/**
 * Distribui o circuito na protoboard. Cada peça ocupa um trecho próprio de colunas; duas vizinhas
 * do mesmo nó dividem uma coluna. Colunas separadas do mesmo nó são unidas por jumpers e os nós
 * de alimentação descem ou sobem até a trilha.
 */
export function layout(components: Component[]): Layout {
  const source = components.find((c) => isVoltageSource(c.kind) && c.a !== c.b && (c.a === GROUND || c.b === GROUND));
  const hot = source && (source.a === GROUND ? source.b : source.a);
  const hasGround = components.some((c) => [c.a, c.b, c.c].includes(GROUND));
  const rails = { plus: hot, minus: hasGround ? GROUND : undefined };
  const rail = (node: string): Row => (node === GROUND ? "-" : "+");
  const supply: Placed | null = source
    ? { id: source.id, kind: source.kind, value: source.value, a: { col: 1, row: rail(source.a) }, b: { col: 1, row: rail(source.b) } }
    : null;

  const pending = components.filter((c) => c !== source);
  const parts: Placed[] = [];
  const nodes: Record<number, string> = {};
  let right = null as { col: number; node: string } | null;
  let col = 3;
  while (pending.length > 0) {
    const last: string | undefined = right?.node;
    const touches = (c: Component, node: string | undefined) => node !== undefined && [c.a, c.b, c.c].includes(node);
    let index = pending.findIndex((c) => touches(c, last));
    if (index < 0) index = pending.findIndex((c) => touches(c, hot));
    const [c] = pending.splice(Math.max(0, index), 1);
    const row: Row = parts.length % 2 ? "d" : "c";
    if (c.c !== undefined) {
      // Três pernas na ordem do encapsulamento: C B E no transistor; − + saída no amplificador.
      const order = c.kind === "OP" ? (["c", "b", "a"] as const) : (["a", "c", "b"] as const);
      const start: number = right && c[order[0]] === right.node ? right.col : right ? right.col + 2 : col;
      const holes = {} as Record<"a" | "b" | "c", Hole>;
      order.forEach((pin, k) => {
        holes[pin] = { col: start + 2 * k, row };
        nodes[start + 2 * k] = c[pin]!;
      });
      col = start + SPAN[c.kind];
      parts.push({ id: c.id, kind: c.kind, value: c.value, ...holes });
      right = { col, node: c[order[2]]! };
      continue;
    }
    // Vira a peça para o terminal que continua a cadeia ficar à esquerda.
    const flip: boolean = c.a !== last && (c.b === last || (c.b === hot && c.a !== hot));
    const [first, second]: string[] = flip ? [c.b, c.a] : [c.a, c.b];
    const start: number = right && first === right.node ? right.col : right ? right.col + 2 : col;
    col = start + SPAN[c.kind];
    const left: Hole = { col: start, row };
    const end: Hole = { col, row };
    nodes[start] = first;
    nodes[col] = second;
    parts.push({ id: c.id, kind: c.kind, value: c.value, a: flip ? end : left, b: flip ? left : end });
    right = { col, node: second };
  }

  const jumpers: Jumper[] = [];
  const previous = new Map<string, number>();
  const used = new Map<number, Row[]>();
  const take = (column: number): Row => {
    const taken = used.get(column) ?? [];
    const row = (["e", "b", "a"] as const).find((r) => !taken.includes(r))!;
    used.set(column, [...taken, row]);
    return row;
  };
  for (const [key, node] of Object.entries(nodes)) {
    const column = Number(key);
    if (node === rails.plus) jumpers.push({ node, from: { col: column, row: "a" }, to: { col: column, row: "+" } });
    else if (node === rails.minus) jumpers.push({ node, from: { col: column, row: "e" }, to: { col: column, row: "-" } });
    else {
      const before = previous.get(node);
      if (before !== undefined) jumpers.push({ node, from: { col: before, row: take(before) }, to: { col: column, row: take(column) } });
      previous.set(node, column);
    }
  }

  // Trechos horizontais só dividem a canaleta se não se cruzarem (ou se forem do mesmo nó).
  const lanes: { end: number; node: string }[] = [];
  for (const jumper of jumpers.filter((j) => j.to.row !== "+" && j.to.row !== "-").sort((x, y) => x.from.col - y.from.col)) {
    let track = lanes.findIndex((l) => jumper.from.col > l.end || (jumper.from.col === l.end && jumper.node === l.node));
    if (track < 0) track = lanes.length;
    lanes[track] = { end: jumper.to.col, node: jumper.node };
    jumper.track = track;
  }

  return { columns: Math.max(14, col + 1), tracks: lanes.length, parts, jumpers, supply, rails, nodes };
}

export const BAND = {
  preto: "#1b1b1b", marrom: "#7a4520", vermelho: "#cc2f27", laranja: "#ee7b16", amarelo: "#f2d01e",
  verde: "#2f8f46", azul: "#2860b8", violeta: "#8048a8", cinza: "#8b8b8b", branco: "#f5f5f0",
  dourado: "#b8912f", prata: "#c3c6c9",
} as const;
export type Band = keyof typeof BAND;
const DIGITS = Object.keys(BAND).slice(0, 10) as Band[];

/**
 * Faixas do resistor: quatro (tolerância dourada, 5%) quando dois algarismos bastam, senão cinco
 * (marrom, 1%). Com `tolerance`, a última faixa é a dela; sem cor para o valor, fica sem a faixa (como nos 20%).
 * Devolve null quando o valor não tem código de cores.
 */
const TOLERANCE: Record<number, Band> = { 0.1: "violeta", 0.25: "azul", 0.5: "verde", 1: "marrom", 2: "vermelho", 5: "dourado", 10: "prata" };

export function bands(ohms: number, tolerance?: number): Band[] | null {
  if (!(ohms > 0) || !Number.isFinite(ohms)) return null;
  const rounded = Number(ohms.toPrecision(3));
  const digits = Number(rounded.toPrecision(2)) === rounded ? 2 : 3;
  const [mantissa, exponent] = rounded.toExponential(digits - 1).split("e");
  const power = Number(exponent) - (digits - 1);
  const multiplier = power === -1 ? "dourado" : power === -2 ? "prata" : DIGITS[power];
  if (!multiplier) return null;
  const code = [...[...mantissa.replace(".", "")].map((d) => DIGITS[Number(d)]), multiplier];
  if (tolerance === undefined) return [...code, digits === 2 ? "dourado" : "marrom"];
  const last = TOLERANCE[tolerance];
  return last ? [...code, last] : code;
}
