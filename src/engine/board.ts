import { GROUND, KINDS, hasThree, isTransistor, type Component, type Kind } from "./types.ts";

export type Point = [number, number];

/** Um componente desenhado na grade: começa em `at` e segue 4 casas na direção `turn`. */
export interface Part {
  id: string;
  kind: Kind;
  at: Point;
  /** 0 direita, 1 baixo, 2 esquerda, 3 cima. */
  turn: number;
  value: number;
  rating?: number;
  freq?: number;
  limits?: Record<string, number>;
}

export interface Wire {
  from: Point;
  to: Point;
}

export interface Board {
  parts: Part[];
  wires: Wire[];
  grounds: Point[];
}

export const LENGTH = 4;
const DIRECTIONS: Point[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** O eixo do corpo: onde a peça começa e termina. */
export function axis(part: Pick<Part, "at" | "turn">): [Point, Point] {
  const [dx, dy] = DIRECTIONS[part.turn];
  return [part.at, [part.at[0] + dx * LENGTH, part.at[1] + dy * LENGTH]];
}

/**
 * Terminais na ordem a, b, c do componente. Nas peças de três, um fica no começo do eixo
 * e os outros dois a duas casas do fim (no amplificador, a saída no fim e as entradas no começo).
 */
export function terminals(part: Pick<Part, "kind" | "at" | "turn">): Point[] {
  const [start, end] = axis(part);
  if (!hasThree(part.kind)) return [start, end];
  const [dx, dy] = DIRECTIONS[part.turn];
  const side = ([x, y]: Point, n: number): Point => [x - dy * n, y + dx * n];
  // Potenciômetro: as duas pontas no eixo e o cursor saindo do meio.
  if (part.kind === "POT") return [start, end, side([(start[0] + end[0]) / 2, (start[1] + end[1]) / 2], -2)];
  if (part.kind === "OP") return [end, side(start, 2), side(start, -2)];
  // No PNP o emissor fica em cima, como nos esquemas.
  const up = part.kind === "NPN" ? -2 : 2;
  return [side(end, up), side(end, -up), start];
}

/** Fio em L: primeiro na horizontal, depois na vertical. */
export function route(from: Point, to: Point): Wire[] {
  const corner: Point = [to[0], from[1]];
  return [{ from, to: corner }, { from: corner, to }].filter((w) => w.from[0] !== w.to[0] || w.from[1] !== w.to[1]);
}

export function onWire([x, y]: Point, { from, to }: Wire): boolean {
  const within = (v: number, a: number, b: number) => v >= Math.min(a, b) && v <= Math.max(a, b);
  return (from[0] === to[0] && x === from[0] && within(y, from[1], to[1])) || (from[1] === to[1] && y === from[1] && within(x, from[0], to[0]));
}

export interface Netlist {
  parts: Component[];
  /** Nó elétrico de um ponto da grade, se houver algo ligado ali. */
  nodeAt: (point: Point) => string | undefined;
}

/**
 * Converte o desenho em nós. Terminais, terras e pontas de fio se ligam quando
 * coincidem ou quando caem sobre um fio. Fios que só se cruzam não se ligam.
 */
export function netlist(board: Board): Netlist {
  const points: Point[] = [
    ...board.parts.flatMap(terminals),
    ...board.wires.flatMap((w) => [w.from, w.to]),
    ...board.grounds,
  ];
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k) ?? k;
    if (p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  const join = (a: Point, b: Point) => {
    const [ra, rb] = [find(String(a)), find(String(b))];
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const wire of board.wires) {
    join(wire.from, wire.to);
    for (const point of points) if (onWire(point, wire)) join(point, wire.from);
  }

  const names = new Map<string, string>();
  for (const ground of board.grounds) names.set(find(String(ground)), GROUND);
  const known = new Set(points.map(String));
  let next = 1;
  const name = (point: Point) => {
    const root = find(String(point));
    let found = names.get(root);
    if (found === undefined) names.set(root, (found = `n${next++}`));
    return found;
  };
  const parts = board.parts.map((part) => {
    const [a, b, c] = terminals(part);
    return { id: part.id, kind: part.kind, a: name(a), b: name(b), ...(c ? { c: name(c) } : {}), value: part.value, rating: part.rating, freq: part.freq, limits: part.limits };
  });
  return { parts, nodeAt: (point) => (known.has(String(point)) ? name(point) : undefined) };
}

/** Próximo nome livre: R1, R2, C1. */
export function nextId(board: Board, kind: Kind): string {
  const prefix = kind;
  let n = 1;
  while (board.parts.some((p) => p.id === `${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/** Limites da bancada, em casas. Maior que a tela inicial, para sobrar espaço em volta. */
export const AREA = { min: [-40, -24] as Point, max: [72, 44] as Point };

/** Mantém os dois terminais dentro da bancada. */
export function fit(at: Point, turn: number): Point {
  const [dx, dy] = DIRECTIONS[turn];
  const clamp = (v: number, delta: number, axis: 0 | 1) => Math.min(AREA.max[axis] - Math.max(0, delta), Math.max(AREA.min[axis] - Math.min(0, delta), v));
  return [clamp(at[0], dx * LENGTH, 0), clamp(at[1], dy * LENGTH, 1)];
}

/** Valida um projeto vindo de arquivo ou do armazenamento. */
export function parseBoard(text: string): Board {
  const data = JSON.parse(text) as Board;
  const isPoint = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger);
  const kinds: string[] = KINDS;
  // O arquivo pode vir de qualquer um: só entram números de verdade, que depois vão para a página.
  const positive = (x: unknown) => x === undefined || (Number.isFinite(x) && (x as number) > 0);
  const valid =
    Array.isArray(data?.parts) && Array.isArray(data.wires) && Array.isArray(data.grounds) &&
    data.parts.every((p) => !!p && typeof p.id === "string" && /^[A-Z]+\d+$/.test(p.id) && kinds.includes(p.kind) && isPoint(p.at) && [0, 1, 2, 3].includes(p.turn) && Number.isFinite(p.value) && positive(p.rating) && positive(p.freq) && (p.limits === undefined || (!!p.limits && typeof p.limits === "object" && Object.values(p.limits).every((v) => Number.isFinite(v) && (v as number) > 0)))) &&
    new Set(data.parts.map((p) => p.id)).size === data.parts.length &&
    data.wires.every((w) => !!w && isPoint(w.from) && isPoint(w.to)) &&
    data.grounds.every(isPoint);
  if (!valid) throw new Error("o arquivo não é um projeto do CIRCUIT OS");
  return data;
}
