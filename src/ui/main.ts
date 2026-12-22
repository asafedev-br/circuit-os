import { AREA, fit, netlist, nextId, onWire, parseBoard, route, terminals, type Board, type Part, type Point } from "../engine/board.ts";
import { analyze, repair, type Report } from "../engine/diagnose.ts";
import { STEPS, dialShare, turnDial } from "../engine/dial.ts";
import { EXAMPLES } from "../engine/examples.ts";
import { BAND, bands, layout } from "../engine/protoboard.ts";
import { suggestDuration, transient, type Sample } from "../engine/solve.ts";
import type { Kind } from "../engine/types.ts";
import { formatValue, parseValue } from "../engine/units.ts";
import { drawProtoboard, tone } from "./protoview.ts";
import { INFO, SYMBOL, lever, symbol } from "./symbols.ts";

const CELL = 20;
const COLS = 32;
const ROWS = 20;
const KEY = "circuit-os:projeto";

type Tool = "select" | "wire" | "ground" | Kind;
type Selection = { type: "part" | "wire" | "ground"; index: number } | null;

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const boardEl = $<SVGSVGElement>("board");

let board: Board = load();
let duration = EXAMPLES.led.duration;
let tool: Tool = "select";
let turn = 0;
let selection: Selection = null;
let cursor: Point = [16, 10];
let showCursor = false;
let wireStart: Point | null = null;
let drag: { index: number; offset: Point; moved: boolean; before: string } | null = null;
let reframe = true;
/** Giro do botão em andamento: entra no histórico só ao soltar. */
let turning: { id: string; x: number; y: number; value: number; before: string } | null = null;
/** Página do visor escolhida à mão; sem escolha, o gráfico aparece quando há o que mostrar. */
let screen: "table" | "graph" | null = null;
let report: Report = { findings: [], solution: null, alternating: false };
const history: string[] = [];
let lastTap = { index: -1, at: 0 };
let view: "schema" | "proto" = new URLSearchParams(location.search).get("vista") === "protoboard" ? "proto" : "schema";
const protoEl = $<SVGSVGElement>("proto");

function load(): Board {
  const shared = location.hash.match(/^#p=(.+)$/)?.[1];
  if (shared) {
    try {
      return parseBoard(decodeURIComponent(shared));
    } catch {
      /* link quebrado: segue com o que estava salvo */
    }
  }
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return parseBoard(saved);
  } catch {
    /* projeto salvo ilegível ou armazenamento bloqueado: começa pelo exemplo */
  }
  return structuredClone(EXAMPLES.led.board);
}

/** Aplica uma mudança no projeto, guardando o estado anterior para desfazer. */
function change(mutate: () => void) {
  // O link compartilhado vale até a primeira alteração.
  if (location.hash) window.history.replaceState(null, "", location.pathname);
  history.push(JSON.stringify(board));
  if (history.length > 100) history.shift();
  mutate();
  update();
}

function undo() {
  const previous = history.pop();
  if (!previous) return;
  board = JSON.parse(previous);
  selection = null;
  update();
}

const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const clamp = ([x, y]: Point): Point => [Math.min(AREA.max[0], Math.max(AREA.min[0], x)), Math.min(AREA.max[1], Math.max(AREA.min[1], y))];
const unit = (kind: Kind) => INFO[kind].unit;
const px = ([x, y]: Point) => `${x * CELL} ${y * CELL}`;

/** Os três degraus de tensão; ciano para tensão negativa. O terra é cinza claro. */
const voltageColor = (v: number, max: number) => (v < -0.05 * max ? "var(--ciano)" : tone(v, max));

/**
 * Centraliza e aproxima o desenho. Só quando o projeto é trocado ou a janela muda:
 * reenquadrar a cada peça colocada faria a bancada pular debaixo do cursor.
 */
function frame() {
  reframe = false;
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

/** Legenda de cores e, sobre cada peça com erro, o motivo em poucas palavras. */
function legend(max: number) {
  $("legend").hidden = max === 0;
  $("legend-max").textContent = formatValue(max, "V");
}

function partMarkup(part: Part, extra = ""): string {
  const [x, y] = [part.at[0] * CELL, part.at[1] * CELL];
  return `<g transform="translate(${x} ${y}) rotate(${part.turn * 90})" ${extra}>${symbol(part.kind, part.turn % 4)}${part.kind === "S" ? lever(part.value === 1) : ""}</g>`;
}

/** Pior nível de problema de cada peça. */
function levels() {
  const flagged = new Map<string, string>();
  for (const f of report.findings) for (const id of f.ids) if (flagged.get(id) !== "erro") flagged.set(id, f.level);
  return flagged;
}

function drawProto() {
  if (view !== "proto") return;
  const selected = selection?.type === "part" ? board.parts[selection.index]?.id : null;
  const focused = document.activeElement?.closest("#proto [data-id]")?.getAttribute("data-id");
  const { markup, box } = drawProtoboard(layout(netlist(board).parts), report.solution, selected ?? null, levels());
  protoEl.setAttribute("viewBox", `${box.x} ${box.y} ${box.width} ${box.height}`);
  protoEl.innerHTML = markup;
  sizeProto();
  if (focused) protoEl.querySelector<SVGElement>(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
}

/** Cabe na bancada quando dá; abaixo do mínimo legível, rola e avisa. */
function sizeProto() {
  const { width, height } = protoEl.viewBox.baseVal;
  const room = $("proto-scroll");
  if (view === "proto" && width && room.clientWidth) {
    const fits = Math.min(room.clientWidth / width, room.clientHeight > 200 ? room.clientHeight / height : Infinity);
    // A serigrafia nunca fica com menos de 11 px na tela; abaixo dessa escala, a placa rola.
    // No celular vale encolher mais um pouco quando isso já basta para a placa caber inteira.
    const floor = innerWidth > 900 ? 0.92 : fits >= 0.79 ? fits : 0.85;
    const scale = Math.max(floor, Math.min(2.4, fits));
    protoEl.style.width = `${Math.floor(width * scale)}px`;
    protoEl.style.height = `${Math.floor(height * scale)}px`;
  }
  $("more").hidden = view !== "proto" || room.scrollWidth <= room.clientWidth + 1;
}

function setView(next: typeof view) {
  view = next;
  // SVG não tem a propriedade hidden em todos os navegadores: usa o atributo.
  boardEl.toggleAttribute("hidden", view !== "schema");
  $("proto-scroll").hidden = view !== "proto";
  for (const button of document.querySelectorAll<HTMLElement>("[data-view]")) button.setAttribute("aria-pressed", String(button.dataset.view === view));
  reframe = view === "schema";
  update();
  sizeProto();
}

/**
 * Fios como trilhas: onde só dois se encontram em ângulo reto, o canto é cortado a 45 graus;
 * onde três ou mais se ligam, há uma via dourada.
 */
function drawTraces(out: string[], color: (p: Point) => string) {
  const others = [...board.parts.flatMap(terminals), ...board.grounds];
  const meeting = (p: Point) => board.wires.filter((w) => same(w.from, p) || same(w.to, p));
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
  board.wires.forEach((w, i) => {
    const ends = ([[w.from, w.to], [w.to, w.from]] as [Point, Point][]).map(([p, q]) => {
      if (!corner(p)) return [p[0] * CELL, p[1] * CELL];
      const at = inset(p, q);
      corners.set(String(p), [...(corners.get(String(p)) ?? []), at]);
      return at;
    });
    out.push(`<path data-wire="${i}" class="hit" d="M${px(w.from)}L${px(w.to)}"/>`);
    const active = selection?.type === "wire" && selection.index === i;
    draw(`M${ends[0].join(" ")}L${ends[1].join(" ")}`, w.from, active ? " selected" : "");
  });
  for (const [key, [a, b]] of corners) draw(`M${a.join(" ")}L${b.join(" ")}`, key.split(",").map(Number) as Point);
  out.push(...clearances, ...copper);
  const points = [...others, ...board.wires.flatMap((w) => [w.from, w.to])];
  for (const p of new Map(points.map((p) => [String(p), p])).values()) {
    const ends = points.filter((q) => same(p, q)).length;
    const through = board.wires.some((w) => onWire(p, w) && !same(w.from, p) && !same(w.to, p));
    if (ends >= 3 || (ends >= 1 && through)) out.push(`<circle class="pad" cx="${p[0] * CELL}" cy="${p[1] * CELL}" r="4.5"/>`);
  }
}

function drawBoard() {
  if (view !== "schema") return;
  const net = netlist(board);
  const solution = report.solution;
  const max = solution ? Math.max(...Object.values(solution.nodes).map(Math.abs)) : 0;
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

  board.parts.forEach((part, i) => {
    const [a, b] = terminals(part);
    const active = selection?.type === "part" && selection.index === i;
    const reading = solution?.parts[part.id];
    const classes = ["part", active ? "selected" : "", flagged.get(part.id) ?? ""].join(" ");
    const lit = part.kind === "LED" && reading && reading.i > 1e-4;
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    out.push(`<g class="${classes}" data-part="${i}">`);
    out.push(`<path class="hit wide" d="M${px(a)}L${px(b)}"/>`);
    // O LED tem setas que saem do símbolo: o contorno dele é mais folgado.
    const pad = part.kind === "LED" ? 26 : 20;
    const outline = (name: string) => `<rect class="${name}" x="${Math.min(a[0], b[0]) * CELL - (a[0] === b[0] ? pad : 8)}" y="${Math.min(a[1], b[1]) * CELL - (a[1] === b[1] ? pad : 8)}" width="${Math.abs(b[0] - a[0]) * CELL + (a[0] === b[0] ? pad * 2 : 16)}" height="${Math.abs(b[1] - a[1]) * CELL + (a[1] === b[1] ? pad * 2 : 16)}" rx="3"/>`;
    if (active) out.push(outline("courtyard"));
    const [cx, cy] = [mid[0] * CELL, mid[1] * CELL];
    if (flagged.get(part.id) === "erro") out.push(outline("halo"));
    if (lit) out.push(`<circle class="glow" cx="${cx}" cy="${cy}" r="24"/><circle class="glow" cx="${cx}" cy="${cy}" r="16"/>`);
    if (lit) out.push(`<path class="lamp" transform="translate(${a[0] * CELL} ${a[1] * CELL}) rotate(${part.turn * 90})" d="M30-11 50 0 30 11Z"/>`);
    out.push(partMarkup(part, `class="symbol"`));
    if (reading && Math.abs(reading.i) > 1e-7 && !report.alternating) {
      // Seta no terminal de entrada, apontando no sentido da corrente.
      const [from, to] = reading.i > 0 ? [a, b] : [b, a];
      const angle = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
      out.push(`<path class="flow" transform="translate(${px(from)}) rotate(${angle})" d="M8-4.5 15 0 8 4.5Z"/>`);
    }
    const vertical = part.turn % 2 === 1;
    // Peça com erro tem um anel em volta: o nome sai de cima dele.
    const ringed = flagged.get(part.id) === "erro";
    const tx = mid[0] * CELL + (vertical ? (part.kind === "LED" ? 33 : ringed ? 30 : 24) : 0);
    const ty = mid[1] * CELL + (vertical ? -2 : part.kind === "LED" ? -33 : ringed ? -28 : -26);
    const value =
      part.kind === "S" ? (part.value ? "fechada" : "aberta")
      : part.kind === "AC" ? `${formatValue(part.value, "V")} ${formatValue(part.freq ?? 60, "Hz")}`
      // A queda do diodo é um parâmetro, não uma medição: fica só no painel da peça.
      : part.kind === "D" || part.kind === "LED" ? ""
      : formatValue(part.value, unit(part.kind));
    out.push(
      vertical
        ? `<text x="${tx}" y="${ty + (value ? 0 : 7)}" class="side">${part.id}<tspan x="${tx}" dy="1.25em">${value}</tspan></text>`
        : `<text x="${tx}" y="${ty}">${part.id} <tspan class="val">${value}</tspan></text>`,
    );
    for (const [x, y] of [a, b]) out.push(`<circle class="pad" cx="${x * CELL}" cy="${y * CELL}" r="4.5"/>`);
    out.push(`</g>`);
  });

  board.grounds.forEach((g, i) => {
    const active = selection?.type === "ground" && selection.index === i;
    out.push(`<g class="part${active ? " selected" : ""}" data-ground="${i}" transform="translate(${px(g)})"><rect class="hit-box" x="-12" y="0" width="24" height="22"/><path class="symbol" d="M0 0V9M-10 9H10M-6 14H6M-2 19H2"/></g>`);
  });

  out.push(`</g>`);

  if (tool !== "select" && tool !== "wire" && tool !== "ground" && showCursor) {
    out.push(partMarkup({ id: "", kind: tool, at: fit(cursor, turn), turn, value: INFO[tool].value }, `class="ghost"`));
  }
  if (wireStart) {
    for (const w of route(wireStart, cursor)) out.push(`<path class="ghost" d="M${px(w.from)}L${px(w.to)}"/>`);
    out.push(`<circle class="anchor" cx="${wireStart[0] * CELL}" cy="${wireStart[1] * CELL}" r="6"/>`);
  }
  if (showCursor) out.push(`<circle class="cursor" cx="${cursor[0] * CELL}" cy="${cursor[1] * CELL}" r="7"/>`);
  boardEl.innerHTML = out.join("");
  if (reframe) frame();
  legend(max);
}

function drawPanel() {
  const list = $("findings");
  list.replaceChildren();
  if (board.parts.length === 0) list.append(item("vazio", "Bancada vazia. Escolha uma tecla de componente ou abra um exemplo."));
  else if (report.findings.length === 0) {
    const li = item("ok", "Nenhum problema encontrado.");
    const note = document.createElement("p");
    const count = board.parts.length;
    note.textContent = `${count} ${count === 1 ? "peça conferida" : "peças conferidas"}. ${coarse ? "Toque num fio para medir a tensão." : "Passe o ponteiro sobre um fio para medir a tensão naquele ponto."}`;
    li.append(note);
    list.append(li);
  }
  for (const f of report.findings) {
    const li = item(f.level, "");
    const button = document.createElement("button");
    button.type = "button";
    const strong = document.createElement("strong");
    strong.textContent = `${f.level === "erro" ? "Erro" : "Aviso"}: ${f.message}`;
    strong.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 16 14" aria-hidden="true"><path d="M8 1 15 13H1zM8 5v3.5M8 10.8h.01"/></svg>');
    const fix = document.createElement("span");
    fix.textContent = f.fix;
    button.append(strong, fix);
    button.onclick = () => {
      const index = board.parts.findIndex((p) => p.id === f.ids[0]);
      if (index >= 0) select({ type: "part", index });
    };
    li.append(button);
    const action = report.solution && repair(netlist(board).parts, report.solution, f);
    if (action) {
      const mend = document.createElement("button");
      mend.type = "button";
      mend.className = "mend";
      mend.textContent = action.label;
      mend.onclick = () => change(() => Object.assign(board.parts.find((p) => p.id === action.id)!, action.patch));
      li.append(mend);
    }
    list.append(li);
  }

  const table = $("readings");
  const s = report.solution;
  if (!s || board.parts.length === 0) {
    $("steady").textContent = "";
    $("readings-title").textContent = "Medições";
    table.innerHTML = `<tbody><tr><td>Sem medições enquanto houver erro de montagem.</td></tr></tbody>`;
    return;
  }
  const storing = board.parts.some((p) => p.kind === "C") && !report.alternating && Object.values(s.parts).every((r) => Math.abs(r.i) < 1e-6);
  $("steady").textContent = storing ? "Depois de estabilizar, o capacitor está carregado e não passa mais corrente. A carga aparece no gráfico." : "Valores sem sinal. A fonte fornece potência e as outras peças consomem.";
  const rows = board.parts.map((p, i) => {
    const r = s.parts[p.id];
    // Em módulo, sem os resíduos de cálculo; quem tem potência negativa está fornecendo.
    const size = (x: number, floor: number, unit: string) => formatValue(Math.abs(x) < floor ? 0 : Math.abs(x), unit);
    const gives = r.p < -1e-6 ? "<small>fornece</small>" : "";
    return `<tr data-row="${i}"${selection?.type === "part" && selection.index === i ? ' class="selected"' : ""}><th scope="row">${p.id}</th><td>${size(r.v, 1e-4, "V")}</td><td>${size(r.i, 1e-7, "A")}</td><td>${size(r.p, 1e-6, "W")}${gives}</td></tr>`;
  });
  $("readings-title").textContent = report.alternating ? "Picos e média" : "Medições";
  table.innerHTML = `<thead><tr><th scope="col">Peça</th><th scope="col">Tensão</th><th scope="col">Corrente</th><th scope="col">Potência</th></tr></thead><tbody>${rows.join("")}</tbody>`;
}

function item(kind: string, text: string) {
  const li = document.createElement("li");
  li.className = kind;
  li.textContent = text;
  return li;
}

const SEGMENTS: [string, string][] = [
  ["Terra", '<path d="M12 1v7M4 8h16M7 12h10M10 16h4"/>'],
  ["Fonte", '<path d="M2 9h7M15 9h7M9 2v14M15 5v8"/>'],
  ["Senoide", '<path d="M2 9c3-9 7-9 10 0s7 9 10 0"/>'],
  ["LED", '<path d="M5 4v10l9-5zM14 4v10M18 6l4-4M19 11l4-2"/>'],
  ["Aviso", '<path d="M12 2 22 16H2zM12 7v4M12 13.5h.01"/>'],
  ["Erro", '<path d="M8 2h8l5 5v4l-5 5H8l-5-5V7zM9 6l6 6M15 6l-6 6"/>'],
];
$("segments").innerHTML = SEGMENTS.map(([name, art]) => `<li title="${name}"><svg viewBox="0 0 24 18" aria-hidden="true">${art}</svg><span>${name}</span></li>`).join("");

const selectedPart = () => (selection?.type === "part" ? (board.parts[selection.index] ?? null) : null);

/** A peça em foco no visor e no botão: a selecionada ou, sem seleção, a fonte do circuito. */
const focusPart = () => (selection ? selectedPart() : (board.parts.find((p) => p.kind === "V" || p.kind === "AC" || p.kind === "I") ?? board.parts[0] ?? null));

function drawReadout() {
  const part = focusPart() ?? board.parts[0];
  const reading = part && report.solution?.parts[part.id];
  $("r-name").textContent = part ? `Tensão em ${part.id}, ${INFO[part.kind].name.toLowerCase()}${report.alternating ? " (pico)" : ""}` : "Tensão";
  const put = (id: string, x: number | undefined, floor: number, symbol: string) => {
    const [number, suffix] = x === undefined ? ["---", symbol] : formatValue(Math.abs(x) < floor ? 0 : Math.abs(x), symbol).split(" ");
    $(id).textContent = number;
    $(`${id}u`).textContent = suffix;
  };
  put("r-v", reading?.v, 1e-4, "V");
  put("r-i", reading?.i, 1e-7, "A");
  put("r-p", reading?.p, 1e-6, "W");
  const lit = [
    board.grounds.length > 0,
    board.parts.some((p) => p.kind === "V" || p.kind === "AC" || p.kind === "I"),
    report.alternating,
    board.parts.some((p) => p.kind === "LED" && (report.solution?.parts[p.id]?.i ?? 0) > 1e-4),
    report.findings.some((f) => f.level === "aviso"),
    report.findings.some((f) => f.level === "erro"),
  ];
  [...$("segments").children].forEach((li, i) => {
    li.className = `${lit[i] ? "on" : ""}${i > 3 ? " alarm" : ""}`;
    li.setAttribute("aria-label", `${SEGMENTS[i][0]}: ${lit[i] ? "sim" : "não"}`);
  });
}

const plain = (value: number) => formatValue(value, "").trim().replace(" ", "");
/** Ponto no arco do botão; 0 fica às 12 horas. */
const polar = (degrees: number, r: number) => {
  const rad = (degrees * Math.PI) / 180;
  return `${(Math.sin(rad) * r).toFixed(1)} ${(-Math.cos(rad) * r).toFixed(1)}`;
};
$("knob-scale").setAttribute("d", Array.from({ length: 21 }, (_, i) => `M${polar(-135 + i * 13.5, 60)}L${polar(-135 + i * 13.5, i % 10 ? 66 : 73)}`).join(""));

/** O que cada peça faz, em duas linhas. O resistor mostra o código de cores no lugar. */
const ABOUT: Record<Kind, string> = {
  R: "Limita a corrente. Quanto maior o valor, menos corrente passa.",
  V: "Mantém a tensão entre os dois terminais e empurra a corrente pelo circuito.",
  I: "Entrega sempre a mesma corrente, ajustando a tensão que for preciso.",
  C: "Guarda carga. Depois de carregado, não deixa passar corrente contínua.",
  L: "Resiste a mudanças de corrente, guardando energia no campo magnético.",
  D: "Deixa a corrente passar em um só sentido e fica com uma pequena queda de tensão.",
  LED: "Acende quando a corrente passa no sentido certo. Precisa de um resistor junto.",
  S: "Fechada deixa passar, aberta interrompe. Dois toques nela também alternam.",
  AC: "Tensão que sobe e desce em onda. O pico e a frequência definem a forma.",
};

function drawAbout(part: Part | null) {
  const code = part?.kind === "R" ? bands(part.value) : null;
  const meaning = (i: number) => (i === code!.length - 1 ? "tolerância" : i === code!.length - 2 ? "multiplica" : "algarismo");
  $("about").innerHTML = code
    ? `<h3>Faixas de cor</h3><ol>${code.map((band, i) => `<li><i style="background:${BAND[band]}"></i>${band}<span>${meaning(i)}</span></li>`).join("")}</ol>`
    : part
      ? `<h3>Para que serve</h3><p>${ABOUT[part.kind]}</p>`
      : selection
        ? `<h3>Para que serve</h3><p>${selection.type === "wire" ? "Liga dois pontos: os dois passam a ter a mesma tensão." : "É o ponto de 0 V, de onde todas as tensões são medidas."}</p>`
        : "";
}

function drawProperties() {
  const part = focusPart();
  const kind = part?.kind;
  const info = kind && INFO[kind];
  $("prop-title").textContent = part ? part.id : selection ? (selection.type === "wire" ? "Fio" : "Terra") : "Nenhuma peça";
  $("prop-sub").textContent = info ? `${info.name}${selection ? "" : ". Toque em outra peça para trocar."}` : selection ? "Sem valor para ajustar." : "Toque numa peça para ajustar.";

  const knob = $("knob");
  knob.setAttribute("aria-disabled", String(!part));
  knob.tabIndex = part ? 0 : -1;
  const share = part ? dialShare(part.kind, part.value) : 0;
  const ends = !part ? ["", ""] : part.kind === "S" ? ["aberta", "fechada"] : [STEPS[part.kind][0], STEPS[part.kind].at(-1)!].map((v) => formatValue(v, info!.unit));
  $("knob-min").textContent = ends[0];
  $("knob-max").textContent = ends[1];
  $("knob-cap").setAttribute("transform", `rotate(${-135 + share * 270})`);
  knob.setAttribute("aria-valuenow", String(Math.round(share * 100)));
  knob.setAttribute("aria-valuetext", !part ? "sem peça" : part.kind === "S" ? (part.value ? "fechada" : "aberta") : formatValue(part.value, info!.unit));

  const fields: [string, boolean, string][] = [
    ["value", !!part && kind !== "S", part ? plain(part.value) : ""],
    ["rating", kind === "R", String(part?.rating ?? 0.25).replace(".", ",")],
    ["freq", kind === "AC", plain(part?.freq ?? 60)],
  ];
  for (const [id, shown, value] of fields) {
    const input = $<HTMLInputElement>(id);
    $(`f-${id}`).hidden = !shown;
    input.value = value;
    input.dataset.part = part?.id ?? "";
    input.removeAttribute("aria-invalid");
  }
  $("value-label").textContent = `${kind === "D" || kind === "LED" ? "Queda direta" : kind === "AC" ? "Pico" : "Valor"} (${info?.unit ?? ""})`;
  $("value-help").classList.remove("wrong");
  $("value-help").textContent = part && kind !== "S" ? "Aceita 4k7, 10u, 0,5." : "";
  $("toggle").hidden = kind !== "S" || !selection;
  if (kind === "S") $("toggle").textContent = part!.value ? "Abrir chave" : "Fechar chave";
  $<HTMLButtonElement>("rotate").disabled = !selectedPart();
  $<HTMLButtonElement>("delete").disabled = !selection;
  drawAbout(part);
}

for (const field of ["value", "rating", "freq"] as const) {
  const input = $<HTMLInputElement>(field);
  input.addEventListener("change", () => {
    // Pelo nome, não pela seleção: o clique que tirou o foco pode já ter escolhido outra peça.
    const part = board.parts.find((p) => p.id === input.dataset.part);
    if (!part) return;
    const value = parseValue(input.value);
    if (!Number.isFinite(value) || (field !== "value" && value <= 0)) {
      input.setAttribute("aria-invalid", "true");
      $("value-help").classList.add("wrong");
      $("value-help").textContent = "Não entendi esse número. Exemplos: 4k7, 10u, 0,5.";
      return;
    }
    change(() => (part[field] = value));
  });
}

/** Gira `steps` degraus a partir de um valor. Devolve se mudou. */
function spin(id: string, from: number, steps: number): boolean {
  const part = board.parts.find((p) => p.id === id);
  if (!part) return false;
  const next = turnDial(part.kind, from, steps);
  if (next === part.value) return false;
  part.value = next;
  return true;
}

const knobEl = $("knob");
knobEl.addEventListener("pointerdown", (event) => {
  const part = focusPart();
  if (!part) return;
  event.preventDefault();
  knobEl.focus();
  knobEl.setPointerCapture(event.pointerId);
  turning = { id: part.id, x: event.clientX, y: event.clientY, value: part.value, before: JSON.stringify(board) };
});
knobEl.addEventListener("pointermove", (event) => {
  if (!turning) return;
  // Para cima ou para a direita aumenta: um degrau a cada 9 px.
  const steps = Math.round((event.clientX - turning.x + turning.y - event.clientY) / 9);
  if (spin(turning.id, turning.value, steps)) update();
});
function release() {
  const done = turning;
  turning = null;
  if (!done || done.before === JSON.stringify(board)) return;
  if (location.hash) window.history.replaceState(null, "", location.pathname);
  history.push(done.before);
  update();
}
knobEl.addEventListener("pointerup", release);
knobEl.addEventListener("pointercancel", release);
knobEl.addEventListener("keydown", (event) => {
  const steps = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 12, PageDown: -12 } as Record<string, number>)[event.key];
  const part = focusPart();
  if (!steps || !part) return;
  event.preventDefault();
  if (turnDial(part.kind, part.value, steps) !== part.value) change(() => spin(part.id, part.value, steps));
});

let samples: Sample[] = [];

function drawScope() {
  const stored = board.parts.filter((p) => p.kind === "C" || p.kind === "L" || p.kind === "AC");
  const available = stored.length > 0 && !!report.solution;
  const graphing = available && screen !== "table";
  $("scope").hidden = !graphing;
  $("measure").hidden = graphing;
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-screen]")) {
    const graph = button.dataset.screen === "graph";
    button.setAttribute("aria-pressed", String(graph === graphing));
    if (graph) button.disabled = !available;
  }
  document.querySelector<HTMLElement>(".scope-tools")!.hidden = !graphing;
  if (!graphing) return;
  // Sem seleção, mostra o que há de interessante: quem guarda energia, não a própria fonte.
  const chosen =
    selection?.type === "part"
      ? board.parts[selection.index]
      : (stored.find((p) => p.kind !== "AC") ?? board.parts.find((p) => p.kind !== "AC") ?? stored[0]);
  const current = chosen.kind === "L";
  const source = netlist(board).parts.find((p) => p.kind === "AC");
  try {
    samples = transient(netlist(board).parts, duration, 1000);
  } catch (error) {
    $("graph").innerHTML = "";
    $("graph").onpointermove = null;
    $("probe").textContent = `Não deu para simular no tempo: ${(error as Error).message}. Tente outra duração.`;
    return;
  }
  const values = samples.map((s) => (current ? s.parts[chosen.id].i : s.parts[chosen.id].v));
  const compared = !current && source && source.id !== chosen.id ? source : null;
  // Em alternada a escala é simétrica, com o zero no meio, e a fonte tracejada também cabe nela.
  const reach = source ? Math.max(...values.map(Math.abs), ...(compared ? samples.map((s) => Math.abs(s.parts[compared.id].v)) : [])) : 0;
  const low = source ? -reach : Math.min(0, ...values);
  const high = source ? reach : Math.max(0, ...values);
  const span = high - low || 1;
  const y = (v: number) => 130 - ((v - low) / span) * 110;
  const points = [`0,${y(0)}`, ...values.map((v, i) => `${((i + 1) / values.length) * 640},${y(v).toFixed(2)}`)].join(" ");
  const quantity = current ? "corrente" : "tensão";
  const symbol = current ? "A" : "V";
  $("axis-y").textContent = `${current ? "Corrente" : "Tensão"} em ${chosen.id} ao longo do tempo`;
  $("key").hidden = !compared;
  $("key-main").textContent = `cheio: ${chosen.id}`;
  $("key-ref").textContent = compared ? `tracejado: fonte ${compared.id}` : "";
  $("graph").innerHTML =
    `<line class="axis" x1="0" x2="640" y1="${y(0)}" y2="${y(0)}"/>` +
    [20, 75, 130].map((h) => `<line class="tick" x1="0" x2="640" y1="${h}" y2="${h}"/>`).join("") +
    [1, 2, 3, 4, 5, 6, 7].map((n) => `<line class="tick" x1="${n * 80}" x2="${n * 80}" y1="0" y2="150"/>`).join("") +
    (compared
      ? `<polyline class="reference" points="${samples.map((s, i) => `${((i + 1) / samples.length) * 640},${y(s.parts[compared.id].v).toFixed(2)}`).join(" ")}"/>`
      : "") +
    `<polyline class="trace" points="${points}"/><line id="needle" class="needle" y1="10" y2="140" x1="-9" x2="-9"/>`;
  $("scale-y").replaceChildren(...[high, (high + low) / 2, low].map((v) => Object.assign(document.createElement("span"), { textContent: formatValue(v, symbol) })));
  $("scale-x").replaceChildren(...[0, 0.25, 0.5, 0.75, 1].map((s) => Object.assign(document.createElement("span"), { textContent: formatValue(s * duration, "s") })));
  // Em alternada o último instante não diz nada: só o pico interessa.
  const peak = values.reduce((max, v) => (Math.abs(v) > Math.abs(max) ? v : max), 0);
  const final = source ? "" : `final ${formatValue(values[values.length - 1], symbol)}, `;
  const summary = `${quantity} em ${chosen.id}: ${final}pico ${formatValue(source ? Math.abs(peak) : peak, symbol)}`;
  $("probe").textContent = summary[0].toUpperCase() + summary.slice(1);
  $("graph").onpointermove = (event: PointerEvent) => {
    const rect = $("graph").getBoundingClientRect();
    const index = Math.min(values.length - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * values.length)));
    const x = ((index + 1) / values.length) * 640;
    $("needle").setAttribute("x1", String(x));
    $("needle").setAttribute("x2", String(x));
    $("probe").textContent = `t = ${formatValue(samples[index].t, "s")}: ${quantity} em ${chosen.id} = ${formatValue(values[index], symbol)}`;
  };
}

const HINTS: Record<string, string> = {
  proto: "A placa é montada sozinha a partir do esquema. Clique numa peça para ver ou mudar o valor.",
  select: "Arraste uma peça para mover. R gira, Delete apaga, Ctrl+Z desfaz.",
  wire: "Clique no ponto inicial e depois no final. Esc cancela.",
  ground: "Clique no ponto que será o terra (0 V).",
  part: "Clique para posicionar. R gira antes de colocar.",
};

const coarse = matchMedia("(pointer: coarse)").matches;
if (coarse) {
  Object.assign(HINTS, {
    proto: "A placa é montada sozinha a partir do esquema. Toque numa peça para ver ou mudar o valor.",
    select: "Arraste para mover. Toque numa peça para girar ou apagar.",
    wire: "Toque no ponto inicial e depois no final.",
    ground: "Toque no ponto que será o terra (0 V).",
    part: "Toque para posicionar.",
  });
}

function update() {
  report = analyze(netlist(board).parts);
  drawBoard();
  drawPanel();
  drawReadout();
  drawProto();
  drawProperties();
  drawScope();
  $("hint").textContent = view === "proto" ? HINTS.proto : (HINTS[tool] ?? HINTS.part);
  $<HTMLButtonElement>("undo").disabled = history.length === 0;
  if (!drag && !turning) store();
}

/** Grava o projeto. Durante um arrasto espera soltar, para não escrever a cada casa. */
function store() {
  try {
    localStorage.setItem(KEY, JSON.stringify(board));
  } catch {
    /* sem armazenamento: o projeto vale só nesta visita */
  }
}

function select(next: Selection) {
  selection = next;
  update();
}

function setTool(next: Tool) {
  tool = next;
  // Editar é no esquema: escolher uma ferramenta de desenho volta para ele.
  if (next !== "select" && view !== "schema") setView("schema");
  showCursor = false;
  wireStart = null;
  if (next !== "select") selection = null;
  for (const button of $("tools").querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.tool === next));
  update();
}

function remove() {
  if (!selection) return;
  const { type, index } = selection;
  selection = null;
  change(() => board[`${type}s`].splice(index, 1));
}

/** Gira em torno do meio da peça. */
function rotate() {
  const part = selection?.type === "part" ? board.parts[selection.index] : null;
  if (!part) {
    turn = (turn + 1) % 4;
    drawBoard();
    return;
  }
  change(() => {
    const [a, b] = terminals(part);
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    part.turn = (part.turn + 1) % 4;
    const [start, end] = terminals({ ...part, at: [0, 0] });
    part.at = fit([mid[0] - (start[0] + end[0]) / 2, mid[1] - (start[1] + end[1]) / 2], part.turn);
  });
}

function toggle() {
  const part = selection?.type === "part" ? board.parts[selection.index] : null;
  if (part?.kind === "S") change(() => (part.value = part.value ? 0 : 1));
}

/** Usa a ferramenta atual no ponto do cursor. */
function act() {
  if (tool === "wire") {
    if (!wireStart) {
      wireStart = cursor;
      drawBoard();
    } else if (!same(wireStart, cursor)) {
      const added = route(wireStart, cursor);
      wireStart = null;
      change(() => board.wires.push(...added));
    }
  } else if (tool === "ground") {
    if (!board.grounds.some((g) => same(g, cursor))) change(() => board.grounds.push(cursor));
  } else if (tool !== "select") {
    const kind = tool;
    const at = fit(cursor, turn);
    change(() => board.parts.push({ id: nextId(board, kind), kind, at, turn, value: INFO[kind].value, ...(kind === "AC" ? { freq: 60 } : {}) }));
  } else {
    const index = board.parts.findIndex((p) => terminals(p).some((t) => same(t, cursor)));
    select(index >= 0 ? { type: "part", index } : null);
  }
}

function pointAt(event: PointerEvent): Point {
  const matrix = boardEl.getScreenCTM()!.inverse();
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
  return clamp([Math.round(p.x / CELL), Math.round(p.y / CELL)]);
}

boardEl.addEventListener("pointerdown", (event) => {
  cursor = pointAt(event);
  showCursor = tool !== "select";
  if (tool !== "select") return act();
  const hit = (event.target as Element).closest<SVGElement>("[data-part],[data-wire],[data-ground]");
  if (!hit) return select(null);
  const { part, wire, ground } = hit.dataset;
  if (part !== undefined) {
    const index = Number(part);
    const at = board.parts[index].at;
    drag = { index, offset: [cursor[0] - at[0], cursor[1] - at[1]], moved: false, before: JSON.stringify(board) };
    boardEl.setPointerCapture(event.pointerId);
    select({ type: "part", index });
    const twice = lastTap.index === index && event.timeStamp - lastTap.at < 400;
    lastTap = twice ? { index: -1, at: 0 } : { index, at: event.timeStamp };
    if (twice) toggle();
  } else if (wire !== undefined) select({ type: "wire", index: Number(wire) });
  else select({ type: "ground", index: Number(ground) });
  // No toque não existe passar por cima: tocar no fio já mede.
  if (part === undefined && event.pointerType !== "mouse") probe(cursor);
});

// No celular o dedo rola a bancada; só prende a tela quando começa em cima de uma peça ou desenhando.
boardEl.addEventListener(
  "touchstart",
  (event) => {
    if (tool !== "select" || (event.target as Element).closest("[data-part]")) event.preventDefault();
  },
  { passive: false },
);

boardEl.addEventListener("pointermove", (event) => {
  const point = pointAt(event);
  if (same(point, cursor) && showCursor === (tool !== "select")) return;
  cursor = point;
  showCursor = tool !== "select";
  if (drag) {
    const at = fit([point[0] - drag.offset[0], point[1] - drag.offset[1]], board.parts[drag.index].turn);
    if (!same(at, board.parts[drag.index].at)) {
      board.parts[drag.index].at = at;
      drag.moved = true;
      update();
    }
  } else if (tool !== "select") drawBoard();
  else probe(point);
});

// O dedo "sai" ao levantar; a medida fica na tela até o próximo toque.
boardEl.addEventListener("pointerleave", (event) => {
  if (event.pointerType === "mouse") boardEl.querySelector(".tip")?.remove();
});

/** Ponta de prova: passar sobre um fio ou terminal mostra a tensão daquele nó. */
function probe(point: Point) {
  boardEl.querySelector(".tip")?.remove();
  // No meio de um fio vale o nó da ponta dele.
  const under = board.wires.find((w) => onWire(point, w));
  const node = netlist(board).nodeAt(under?.from ?? point);
  const volts = node === undefined ? undefined : report.solution?.nodes[node];
  if (volts === undefined) return;
  showTip(boardEl, point[0] * CELL, point[1] * CELL, formatValue(volts, "V"));
}

function showTip(target: SVGSVGElement, x: number, y: number, text: string) {
  target.querySelector(".tip")?.remove();
  const width = text.length * 8.5 + 16;
  const tip = document.createElementNS("http://www.w3.org/2000/svg", "g");
  tip.setAttribute("class", "tip");
  // Mantém o tamanho na tela quando o desenho está reduzido e vira para o outro lado na borda direita.
  const view = target.viewBox.baseVal;
  const zoom = Math.max(1, 1 / (target.getScreenCTM()?.a || 1));
  const left = x + (14 + width) * zoom > view.x + view.width ? -(width + 28) : 0;
  tip.setAttribute("transform", `translate(${x} ${y}) scale(${zoom}) translate(${-x} ${-y})`);
  tip.innerHTML = `<circle cx="${x}" cy="${y}" r="7"/><path d="M${x} ${y}L${x + (left ? -16 : 16)} ${y - 22}"/><rect x="${x + 14 + left}" y="${y - 44}" width="${width}" height="24" rx="3"/><text x="${x + 22 + left}" y="${y - 27}">${text}</text>`;
  target.append(tip);
}

function pickProto(target: Element) {
  const id = target.closest("[data-id]")?.getAttribute("data-id");
  const index = board.parts.findIndex((p) => p.id === id);
  if (index >= 0) return select({ type: "part", index });
  const note = target.closest("[data-note]")?.getAttribute("data-note");
  if (note) $("hint").textContent = note;
  else if (selection) select(null);
}

protoEl.addEventListener("click", (event) => {
  const target = event.target as Element;
  const volts = target.closest("[data-volts]")?.getAttribute("data-volts");
  const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(protoEl.getScreenCTM()!.inverse());
  pickProto(target);
  if (volts && coarse) showTip(protoEl, at.x, at.y, volts);
});
protoEl.addEventListener("dblclick", toggle);
protoEl.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  pickProto(event.target as Element);
});
protoEl.addEventListener("pointerleave", (event) => {
  if (event.pointerType === "mouse") protoEl.querySelector(".tip")?.remove();
});
protoEl.addEventListener("pointermove", (event) => {
  const volts = (event.target as Element).closest("[data-volts]")?.getAttribute("data-volts");
  if (!volts) return void protoEl.querySelector(".tip")?.remove();
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(protoEl.getScreenCTM()!.inverse());
  showTip(protoEl, p.x, p.y, volts);
});
for (const button of document.querySelectorAll<HTMLElement>("[data-view]")) button.onclick = () => setView(button.dataset.view as typeof view);

function drop() {
  const done = drag;
  drag = null;
  if (!done) return;
  if (done.moved) {
    history.push(done.before);
    update();
  } else store();
}
boardEl.addEventListener("pointerup", drop);
boardEl.addEventListener("pointercancel", drop);

boardEl.addEventListener("keydown", (event) => {
  const moves: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const move = moves[event.key];
  if (move) {
    cursor = clamp([cursor[0] + move[0], cursor[1] + move[1]]);
    showCursor = true;
    drawBoard();
  } else if (event.key === "Enter" || event.key === " ") act();
  else return;
  event.preventDefault();
});

document.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && key === "z") undo();
  else if (event.ctrlKey || event.metaKey || event.altKey) return;
  else if (key === "delete" || key === "backspace") remove();
  else if (key === "escape") setTool("select");
  else if (key === "r" && (selection || (tool !== "select" && tool !== "wire" && tool !== "ground"))) rotate();
  else {
    const button = $("tools").querySelector<HTMLButtonElement>(`button[data-key="${key}"]`);
    if (!button) return;
    setTool(button.dataset.tool as Tool);
  }
  event.preventDefault();
});

$("properties").addEventListener("click", (event) => {
  const action = (event.target as Element).closest<HTMLElement>("[data-do]")?.dataset.do;
  if (action === "delete") remove();
  if (action === "rotate") rotate();
  if (action === "toggle") toggle();
});

$("readings").addEventListener("click", (event) => {
  const row = (event.target as Element).closest<HTMLElement>("[data-row]");
  if (row) select({ type: "part", index: Number(row.dataset.row) });
});

const tools: [Tool, string, string, string][] = [
  ["select", "Mover", "s", '<path d="M26 4v24l7-6 5 10 5-3-5-9h9z"/>'],
  ["wire", "Fio", "w", '<path d="M8 30h30V8h34"/>'],
  ["ground", "Terra", "g", '<path d="M40 2v16M24 18h32M30 27h20M36 36h8"/>'],
  ...(Object.keys(INFO) as Kind[]).map((k): [Tool, string, string, string] => [k, INFO[k].name, INFO[k].key, `<g transform="translate(0 20)">${SYMBOL[k]}</g>`]),
];
const SHORT: Partial<Record<Tool, string>> = { V: "Fonte V", I: "Fonte I", AC: "Senoide" };
for (const [id, name, key, art] of tools) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.tool = id;
  button.dataset.key = key;
  button.title = name;
  if (id === "select" || id === "wire" || id === "ground") button.className = "dark";
  button.innerHTML = `<svg viewBox="0 -4 80 48" aria-hidden="true">${art}</svg><span>${SHORT[id] ?? name}</span><kbd>${key.toUpperCase()}</kbd>`;
  button.onclick = () => setTool(id);
  $("tools").append(button);
}

const picker = $<HTMLSelectElement>("example");
picker.add(new Option("escolher...", ""));
for (const [key, example] of Object.entries(EXAMPLES)) picker.add(new Option(example.name, key));
picker.onchange = () => {
  const example = EXAMPLES[picker.value];
  if (!example) return;
  selection = null;
  duration = example.duration;
  $<HTMLInputElement>("duration").value = String(duration).replace(".", ",");
  reframe = true;
  change(() => (board = structuredClone(example.board)));
};

$<HTMLInputElement>("duration").value = String(duration).replace(".", ",");
$("fit").onclick = () => {
  duration = suggestDuration(netlist(board).parts);
  $<HTMLInputElement>("duration").value = String(duration).replace(".", ",");
  drawScope();
};
$<HTMLInputElement>("duration").onchange = (event) => {
  const input = event.target as HTMLInputElement;
  const value = parseValue(input.value);
  input.setAttribute("aria-invalid", String(!(value > 0)));
  if (value > 0) {
    duration = value;
    drawScope();
  }
};

function download(name: string, type: string, content: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$("undo").onclick = undo;
$("clear").onclick = () => {
  selection = null;
  reframe = true;
  change(() => (board = { parts: [], wires: [], grounds: [] }));
};
$("save").onclick = () => download("circuito.json", "application/json", JSON.stringify(board, null, 2));
$("share").onclick = async () => {
  const url = `${location.origin}${location.pathname}#p=${encodeURIComponent(JSON.stringify(board))}`;
  window.history.replaceState(null, "", url);
  try {
    await navigator.clipboard.writeText(url);
    $("hint").textContent = "Link copiado. Quem abrir vê este circuito.";
  } catch {
    $("hint").textContent = "Não consegui copiar. O link está na barra de endereço.";
  }
};
$("open").onclick = () => $("file").click();
$<HTMLInputElement>("file").onchange = async (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const next = parseBoard(await file.text());
    selection = null;
    reframe = true;
    change(() => (board = next));
  } catch (error) {
    $("hint").textContent = `Não abri ${file.name}: ${(error as Error).message}.`;
  }
  input.value = "";
};
$("export").onclick = () => {
  // O SVG exportado leva os estilos já calculados, para abrir fora da página.
  showCursor = false;
  drawBoard();
  const shown = view === "proto" ? protoEl : boardEl;
  shown.querySelector(".tip")?.remove();
  const copy = shown.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute("style");
  const source = [...shown.querySelectorAll("*")];
  [...copy.querySelectorAll("*")].forEach((el, i) => {
    const style = getComputedStyle(source[i]);
    for (const prop of ["fill", "stroke", "stroke-width", "font", "opacity", "text-anchor", "stroke-dasharray", "stroke-linecap", "stroke-linejoin"]) {
      (el as SVGElement).style.setProperty(prop, style.getPropertyValue(prop));
    }
  });
  copy.querySelectorAll(".cursor, .ghost, .anchor, .zone, .tip, .hit, .courtyard").forEach((el) => el.remove());
  // Leva o fundo da bancada junto: o traço claro sumiria num visualizador branco.
  const area = shown.viewBox.baseVal;
  const paper = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [name, value] of Object.entries({ x: area.x, y: area.y, width: area.width, height: area.height, fill: getComputedStyle(document.documentElement).getPropertyValue("--mesa").trim() })) paper.setAttribute(name, String(value));
  copy.prepend(paper);
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  download("circuito.svg", "image/svg+xml", copy.outerHTML);
};

for (const button of document.querySelectorAll<HTMLElement>("[data-screen]")) {
  button.onclick = () => {
    screen = button.dataset.screen as typeof screen;
    drawScope();
  };
}
const visor = document.querySelector<HTMLElement>(".visor")!;
$("expand").onclick = () => {
  const open = visor.classList.toggle("open");
  $("expand").setAttribute("aria-expanded", String(open));
  $("expand").textContent = open ? "Recolher medições" : "Ver medições e indicadores";
};
setTool("select");
setView(view);
new ResizeObserver(sizeProto).observe($("proto-scroll"));
// O enquadramento depende do tamanho da bancada, que muda com a janela e quando o gráfico aparece.
let size = "";
new ResizeObserver(() => {
  const next = `${boardEl.clientWidth}x${boardEl.clientHeight}`;
  if (next === size || drag) return;
  size = next;
  frame();
}).observe(boardEl);
// Os textos mudam de largura quando a fonte chega: enquadra de novo.
document.fonts.ready.then(frame);
