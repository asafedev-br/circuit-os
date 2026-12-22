/** Desenho do esquema: trilhas, peças, cursor e enquadramento. */
import { axis, fit, netlist, onWire, route, terminals, type Part, type Point } from "../engine/board.ts";
import { hasThree, isTransistor, wiper, type Kind } from "../engine/types.ts";
import { formatValue } from "../engine/units.ts";
import { $, boardEl } from "./dom.ts";
import { CELL, COLS, ROWS, px, same } from "./geometry.ts";
import { tone } from "./protoview.ts";
import { levels, state } from "./state.ts";
import { INFO, lever, symbol } from "./symbols.ts";

const unit = (kind: Kind) => INFO[kind].unit;

/** Os três degraus de tensão; ciano para tensão negativa. O terra é cinza claro. */
const voltageColor = (v: number, max: number) => (v < -0.05 * max ? "var(--ciano)" : tone(v, max));

/**
 * Centraliza e aproxima o desenho. Só quando o projeto é trocado ou a janela muda:
 * reenquadrar a cada peça colocada faria a bancada pular debaixo do cursor.
 */
export function frame() {
  state.reframe = false;
  if (!boardEl.clientWidth) return;
  const content = boardEl.querySelector<SVGGElement>("#content");
  const found = content?.getBBox();
  boardEl.style.removeProperty("--texto-peca");
  if (!found?.width) {
    boardEl.setAttribute("viewBox", `0 0 ${COLS * CELL} ${ROWS * CELL}`);
    return;
  }
  // Enquadra o que foi desenhado, textos inclusive, e aproxima no máximo 1,3 vez.
  const narrow = innerWidth <= 900;
  const margin = narrow ? 8 : 16;
  const width = Math.max(found.width + margin * 2, boardEl.clientWidth / 1.7);
  const height = Math.max(found.height + margin * 2, boardEl.clientHeight / 1.7);
  boardEl.setAttribute("viewBox", `${found.x + found.width / 2 - width / 2} ${found.y + found.height / 2 - height / 2} ${width} ${height}`);
  if (!narrow) return;
  // Em tela estreita a letra cresce junto com o quanto o desenho encolheu; depois enquadra de novo.
  const fitText = () => {
    const box = content!.getBBox();
    const [w, h] = [box.width + margin * 2, Math.max(box.height + margin * 2, boardEl.clientHeight / 1.6)];
    const scale = Math.min(boardEl.clientWidth / w, boardEl.clientHeight / h, 1.6);
    boardEl.setAttribute("viewBox", `${box.x + box.width / 2 - w / 2} ${box.y + box.height / 2 - h / 2} ${w} ${h}`);
    boardEl.style.setProperty("--texto-peca", `${Math.max(12, 12.4 / scale).toFixed(1)}px`);
  };
  for (let pass = 0; pass < 3; pass++) fitText();
}

/** Legenda de cores: a tensão mais alta do circuito. */
function legend(max: number) {
  $("legend").hidden = max === 0;
  $("legend-max").textContent = formatValue(max, "V");
}

function partMarkup(part: Part, extra = ""): string {
  const [x, y] = [part.at[0] * CELL, part.at[1] * CELL];
  return `<g transform="translate(${x} ${y}) rotate(${part.turn * 90})" ${extra}>${symbol(part.kind, part.turn % 4)}${part.kind === "S" ? lever(part.value === 1) : ""}</g>`;
}

/**
 * Fios como trilhas: onde só dois se encontram em ângulo reto, o canto é cortado a 45 graus;
 * onde três ou mais se ligam, há uma via dourada.
 */
function drawTraces(out: string[], color: (p: Point) => string) {
  const others = [...state.board.parts.flatMap(terminals), ...state.board.grounds];
  const meeting = (p: Point) => state.board.wires.filter((w) => same(w.from, p) || same(w.to, p));
  const corner = (p: Point) => {
    const [first, second, ...rest] = meeting(p);
    return !!second && !rest.length && !others.some((o) => same(o, p)) && (first.from[0] === first.to[0]) !== (second.from[0] === second.to[0]);
  };
  /** Ponto do fio `from`-`to` recuado a partir de `from`. */
  const inset = (from: Point, to: Point): [number, number] => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) * CELL;
    const cut = Math.min(12, length / 2) / (length || 1);
    return [(from[0] + (to[0] - from[0]) * cut) * CELL, (from[1] + (to[1] - from[1]) * cut) * CELL];
  };
  // Todos os recortes vêm antes de todo o cobre, senão um trecho apagaria a ponta do vizinho.
  const clearances: string[] = [];
  const copper: string[] = [];
  const draw = (d: string, at: Point, extra = "") => {
    clearances.push(`<path class="clearance" d="${d}"/>`);
    copper.push(`<path class="wire${extra}" style="stroke:${color(at)}" d="${d}"/>`);
  };
  const corners = new Map<string, [number, number][]>();
  state.board.wires.forEach((w, i) => {
    const ends = ([[w.from, w.to], [w.to, w.from]] as [Point, Point][]).map(([p, q]) => {
      if (!corner(p)) return [p[0] * CELL, p[1] * CELL];
      const at = inset(p, q);
      corners.set(String(p), [...(corners.get(String(p)) ?? []), at]);
      return at;
    });
    out.push(`<path data-wire="${i}" class="hit" d="M${px(w.from)}L${px(w.to)}"/>`);
    const active = state.selection?.type === "wire" && state.selection.index === i;
    draw(`M${ends[0].join(" ")}L${ends[1].join(" ")}`, w.from, active ? " selected" : "");
  });
  for (const [key, [a, b]] of corners) draw(`M${a.join(" ")}L${b.join(" ")}`, key.split(",").map(Number) as Point);
  out.push(...clearances, ...copper);
  const points = [...others, ...state.board.wires.flatMap((w) => [w.from, w.to])];
  for (const p of new Map(points.map((p) => [String(p), p])).values()) {
    const ends = points.filter((q) => same(p, q)).length;
    const through = state.board.wires.some((w) => onWire(p, w) && !same(w.from, p) && !same(w.to, p));
    if (ends >= 3 || (ends >= 1 && through)) out.push(`<circle class="pad" cx="${p[0] * CELL}" cy="${p[1] * CELL}" r="4.5"/>`);
  }
}

export function drawBoard() {
  if (state.view !== "schema") return;
  const net = netlist(state.board);
  const solution = state.report.solution;
  const max = solution ? Math.max(0, ...Object.values(solution.nodes).map(Math.abs)) : 0;
  const color = (p: Point) => {
    const node = net.nodeAt(p) ?? "0";
    return node === "0" ? "var(--terra)" : solution ? voltageColor(solution.nodes[node] ?? 0, max) : "var(--zero)";
  };
  const flagged = levels();
  const out: string[] = [
    `<defs><pattern id="grid" x="${-CELL / 2}" y="${-CELL / 2}" width="${CELL}" height="${CELL}" patternUnits="userSpaceOnUse"><circle cx="${CELL / 2}" cy="${CELL / 2}" r="1.4" class="dot"/></pattern></defs>`,
    `<rect x="-2000" y="-2000" width="5000" height="5000" fill="url(#grid)"/>`,
    `<g id="content">`,
  ];

  drawTraces(out, color);

  state.board.parts.forEach((part, i) => {
    const [a, b] = axis(part);
    const three = hasThree(part.kind);
    const active = state.selection?.type === "part" && state.selection.index === i;
    const reading = solution?.parts[part.id];
    const classes = ["part", active ? "selected" : "", flagged.get(part.id) ?? ""].join(" ");
    const lit = part.kind === "LED" && reading && reading.i > 1e-4;
    const warm = part.kind === "LA" && reading && Math.abs(reading.p) > 0.05;
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    out.push(`<g class="${classes}" data-part="${i}">`);
    out.push(`<path class="hit wide" d="M${px(a)}L${px(b)}"/>`);
    // O LED tem setas que saem do símbolo: o contorno dele é mais folgado.
    const pad = three ? 52 : part.kind === "LED" ? 26 : 20;
    const outline = (name: string) => `<rect class="${name}" x="${Math.min(a[0], b[0]) * CELL - (a[0] === b[0] ? pad : 8)}" y="${Math.min(a[1], b[1]) * CELL - (a[1] === b[1] ? pad : 8)}" width="${Math.abs(b[0] - a[0]) * CELL + (a[0] === b[0] ? pad * 2 : 16)}" height="${Math.abs(b[1] - a[1]) * CELL + (a[1] === b[1] ? pad * 2 : 16)}" rx="3"/>`;
    if (active) out.push(outline("courtyard"));
    const [cx, cy] = [mid[0] * CELL, mid[1] * CELL];
    if (flagged.get(part.id) === "erro") out.push(outline("halo"));
    if (lit) out.push(`<circle class="glow" cx="${cx}" cy="${cy}" r="24"/><circle class="glow" cx="${cx}" cy="${cy}" r="16"/>`);
    if (lit) out.push(`<path class="lamp" transform="translate(${a[0] * CELL} ${a[1] * CELL}) rotate(${part.turn * 90})" d="M30-11 50 0 30 11Z"/>`);
    if (warm) out.push(`<circle class="glow" cx="${cx}" cy="${cy}" r="24"/><circle class="glow" cx="${cx}" cy="${cy}" r="16"/>`);
    out.push(partMarkup(part, `class="symbol"`));
    if (!three && reading && Math.abs(reading.i) > 1e-7 && !state.report.alternating) {
      // Seta no terminal de entrada, apontando no sentido da corrente.
      const [from, to] = reading.i > 0 ? [a, b] : [b, a];
      const angle = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
      out.push(`<path class="flow" transform="translate(${px(from)}) rotate(${angle})" d="M8-4.5 15 0 8 4.5Z"/>`);
    }
    const vertical = part.turn % 2 === 1;
    // Peça com erro tem um anel em volta: o nome sai de cima dele.
    const ringed = flagged.get(part.id) === "erro";
    const tx = mid[0] * CELL + (vertical ? (three ? 60 : part.kind === "LED" ? 33 : ringed ? 30 : 24) : 0);
    const ty = mid[1] * CELL + (vertical ? -2 : part.kind === "POT" ? (part.turn === 2 ? -34 : 34) : three ? -60 : part.kind === "LED" ? -33 : ringed ? -28 : -26);
    const value =
      part.kind === "S" ? (part.value ? "fechada" : "aberta")
      : part.kind === "AC" || part.kind === "SQ" ? `${formatValue(part.value, "V")} ${formatValue(part.freq ?? 60, "Hz")}`
      : isTransistor(part.kind) ? `β ${part.value}`
      : part.kind === "POT" ? `${formatValue(part.value, "Ω")} ${Math.round(wiper(part.limits) * 100)}%`
      // Os aparelhos mostram a própria leitura.
      : part.kind === "VM" ? (reading ? formatValue(Math.abs(reading.v), "V") : "")
      : part.kind === "AM" ? (reading ? formatValue(Math.abs(reading.i), "A") : "")
      : part.kind === "OP" ? `±${formatValue(part.value, "V")}`
      : part.kind === "NTC" ? `${part.value} °C`
      : part.kind === "LDR" ? `${part.value} lux`
      // A queda do diodo é um parâmetro, não uma medição: fica só no painel da peça.
      : part.kind === "D" || part.kind === "LED" ? ""
      : formatValue(part.value, unit(part.kind));
    const beside = isTransistor(part.kind) && !vertical;
    // No potenciômetro deitado de lado, o nome fica do lado oposto ao cursor.
    const away = part.kind === "POT" && part.turn === 1 ? mid[0] * CELL - 74 : tx;
    out.push(
      beside
        ? `<text x="${a[0] * CELL + (part.turn === 0 ? 24 : -24)}" y="${a[1] * CELL - 26}">${part.id}<tspan x="${a[0] * CELL + (part.turn === 0 ? 24 : -24)}" dy="1.25em" class="val">${value}</tspan></text>`
        : vertical
        ? `<text x="${away}" y="${ty + (value ? 0 : 7)}" class="side">${part.id}<tspan x="${away}" dy="1.25em">${value}</tspan></text>`
        : `<text x="${tx}" y="${ty}">${part.id} <tspan class="val">${value}</tspan></text>`,
    );
    for (const [x, y] of terminals(part)) out.push(`<circle class="pad" cx="${x * CELL}" cy="${y * CELL}" r="4.5"/>`);
    out.push(`</g>`);
  });

  state.board.grounds.forEach((g, i) => {
    const active = state.selection?.type === "ground" && state.selection.index === i;
    out.push(`<g class="part${active ? " selected" : ""}" data-ground="${i}" transform="translate(${px(g)})"><rect class="hit-box" x="-12" y="0" width="24" height="22"/><path class="symbol" d="M0 0V9M-10 9H10M-6 14H6M-2 19H2"/></g>`);
  });

  out.push(`</g>`);

  if (state.tool !== "select" && state.tool !== "wire" && state.tool !== "ground" && state.showCursor) {
    out.push(partMarkup({ id: "", kind: state.tool, at: fit(state.cursor, state.turn), turn: state.turn, value: INFO[state.tool].value }, `class="ghost"`));
  }
  if (state.wireStart) {
    for (const w of route(state.wireStart, state.cursor)) out.push(`<path class="ghost" d="M${px(w.from)}L${px(w.to)}"/>`);
    out.push(`<circle class="anchor" cx="${state.wireStart[0] * CELL}" cy="${state.wireStart[1] * CELL}" r="6"/>`);
  }
  if (state.showCursor) out.push(`<circle class="cursor" cx="${state.cursor[0] * CELL}" cy="${state.cursor[1] * CELL}" r="7"/>`);
  boardEl.innerHTML = out.join("");
  if (state.reframe) frame();
  legend(max);
}
