import { AREA, fit, netlist, nextId, parseBoard, route, terminals, type Board, type Part, type Point } from "../engine/board.ts";
import { analyze, repair, type Report } from "../engine/diagnose.ts";
import { EXAMPLES } from "../engine/examples.ts";
import { suggestDuration, transient, type Sample } from "../engine/solve.ts";
import type { Kind } from "../engine/types.ts";
import { formatValue, parseValue } from "../engine/units.ts";
import { INFO, SYMBOL, lever } from "./symbols.ts";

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
let report: Report = { findings: [], solution: null, alternating: false };
const history: string[] = [];
let lastTap = { index: -1, at: 0 };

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

/** Do neutro (0 V) ao violeta e ao laranja (máximo); ciano para tensão negativa. */
function voltageColor(v: number, max: number): string {
  const share = Math.min(1, Math.abs(v) / (max || 1));
  if (v < 0) return `color-mix(in oklab, var(--negativo) ${Math.round(share * 100)}%, var(--zero))`;
  if (share <= 0.5) return `color-mix(in oklab, var(--meio) ${Math.round(share * 200)}%, var(--zero))`;
  return `color-mix(in oklab, var(--alto) ${Math.round((share - 0.5) * 200)}%, var(--meio))`;
}

/**
 * Centraliza e aproxima o desenho. Só quando o projeto é trocado ou a janela muda:
 * reenquadrar a cada peça colocada faria a bancada pular debaixo do cursor.
 */
function frame() {
  reframe = false;
  const points = [...board.parts.flatMap(terminals), ...board.wires.flatMap((w) => [w.from, w.to]), ...board.grounds];
  if (points.length === 0 || !boardEl.clientWidth) {
    boardEl.setAttribute("viewBox", `0 0 ${COLS * CELL} ${ROWS * CELL}`);
    return;
  }
  const xs = points.map((p) => p[0] * CELL);
  const ys = points.map((p) => p[1] * CELL);
  const margin = 48;
  // Aproxima no máximo 1,8 vez, para um circuito pequeno não virar um cartaz.
  const width = Math.max(Math.max(...xs) - Math.min(...xs) + margin * 2, boardEl.clientWidth / 1.8);
  const height = Math.max(Math.max(...ys) - Math.min(...ys) + margin * 2, boardEl.clientHeight / 1.8);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  boardEl.setAttribute("viewBox", `${cx - width / 2} ${cy - height / 2} ${width} ${height}`);
}

/** Legenda de cores e, sobre cada peça com erro, o motivo em poucas palavras. */
function legend(max: number) {
  $("legend").hidden = max === 0;
  $("legend-max").textContent = formatValue(max, "V");
}

function partMarkup(part: Part, extra = ""): string {
  const [x, y] = [part.at[0] * CELL, part.at[1] * CELL];
  return `<g transform="translate(${x} ${y}) rotate(${part.turn * 90})" ${extra}>${SYMBOL[part.kind]}${part.kind === "S" ? lever(part.value === 1) : ""}</g>`;
}

function drawBoard() {
  if (reframe) frame();
  const net = netlist(board);
  const solution = report.solution;
  const max = solution ? Math.max(...Object.values(solution.nodes).map(Math.abs)) : 0;
  const color = (p: Point) => (solution ? voltageColor(solution.nodes[net.nodeAt(p) ?? "0"] ?? 0, max) : "var(--tinta)");
  const flagged = new Map<string, string>();
  for (const f of report.findings) for (const id of f.ids) if (flagged.get(id) !== "erro") flagged.set(id, f.level);
  const out: string[] = [
    `<defs><pattern id="grid" width="${CELL}" height="${CELL}" patternUnits="userSpaceOnUse"><path d="M${CELL} 0H0V${CELL}" class="grid"/></pattern></defs>`,
    `<rect x="-2000" y="-2000" width="5000" height="5000" fill="url(#grid)"/>`,
  ];

  board.wires.forEach((w, i) => {
    const active = selection?.type === "wire" && selection.index === i;
    out.push(`<path data-wire="${i}" class="hit" d="M${px(w.from)}L${px(w.to)}"/>`);
    out.push(`<path class="wire${active ? " selected" : ""}" style="stroke:${color(w.from)}" d="M${px(w.from)}L${px(w.to)}"/>`);
  });

  board.parts.forEach((part, i) => {
    const [a, b] = terminals(part);
    const active = selection?.type === "part" && selection.index === i;
    const reading = solution?.parts[part.id];
    const classes = ["part", active ? "selected" : "", flagged.get(part.id) ?? ""].join(" ");
    const lit = part.kind === "LED" && reading && reading.i > 1e-4;
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    out.push(`<g class="${classes}" data-part="${i}">`);
    out.push(`<path class="hit wide" d="M${px(a)}L${px(b)}"/>`);
    if (flagged.get(part.id) === "erro") out.push(`<circle class="halo" cx="${mid[0] * CELL}" cy="${mid[1] * CELL}" r="30"/>`);
    if (lit && flagged.get(part.id) !== "erro") out.push(`<circle class="glow" cx="${mid[0] * CELL}" cy="${mid[1] * CELL}" r="${12 + Math.min(14, reading.i * 700)}"/>`);
    out.push(partMarkup(part, `class="symbol"`));
    if (reading && Math.abs(reading.i) > 1e-7) {
      // Pontos andando no sentido da corrente, mais rápidos quanto maior ela for.
      const [from, to] = reading.i > 0 ? [a, b] : [b, a];
      const speed = Math.max(0.35, Math.min(4, 0.012 / Math.abs(reading.i)));
      out.push(`<path class="flow" style="animation-duration:${speed.toFixed(2)}s" d="M${px(from)}L${px(to)}"/>`);
    }
    const vertical = part.turn % 2 === 1;
    const tx = mid[0] * CELL + (vertical ? 24 : 0);
    const ty = mid[1] * CELL + (vertical ? -2 : -26);
    const value =
      part.kind === "S" ? (part.value ? "fechada" : "aberta")
      : part.kind === "AC" ? `${formatValue(part.value, "V")} ${formatValue(part.freq ?? 60, "Hz")}`
      : formatValue(part.value, unit(part.kind));
    out.push(
      vertical
        ? `<text x="${tx}" y="${ty}" class="side">${part.id}<tspan x="${tx}" dy="15">${value}</tspan></text>`
        : `<text x="${tx}" y="${ty}">${part.id} · ${value}</text>`,
    );
    out.push(`<circle class="pin" style="fill:${color(a)}" cx="${a[0] * CELL}" cy="${a[1] * CELL}" r="3.5"/>`);
    out.push(`<circle class="pin" style="fill:${color(b)}" cx="${b[0] * CELL}" cy="${b[1] * CELL}" r="3.5"/>`);
    out.push(`</g>`);
  });

  board.grounds.forEach((g, i) => {
    const active = selection?.type === "ground" && selection.index === i;
    out.push(`<g class="part${active ? " selected" : ""}" data-ground="${i}" transform="translate(${px(g)})"><rect class="hit-box" x="-12" y="0" width="24" height="22"/><path class="symbol" d="M0 0V9M-10 9H10M-6 14H6M-2 19H2"/></g>`);
  });

  if (tool !== "select" && tool !== "wire" && tool !== "ground" && showCursor) {
    out.push(partMarkup({ id: "", kind: tool, at: fit(cursor, turn), turn, value: INFO[tool].value }, `class="ghost"`));
  }
  if (wireStart) {
    for (const w of route(wireStart, cursor)) out.push(`<path class="ghost" d="M${px(w.from)}L${px(w.to)}"/>`);
    out.push(`<circle class="anchor" cx="${wireStart[0] * CELL}" cy="${wireStart[1] * CELL}" r="6"/>`);
  }
  if (showCursor) out.push(`<circle class="cursor" cx="${cursor[0] * CELL}" cy="${cursor[1] * CELL}" r="7"/>`);
  boardEl.innerHTML = out.join("");
  legend(max);
}

function drawPanel() {
  const list = $("findings");
  list.replaceChildren();
  if (board.parts.length === 0) list.append(item("vazio", "Bancada vazia. Escolha um componente à esquerda ou abra um exemplo."));
  else if (report.findings.length === 0) list.append(item("ok", "Nenhum problema encontrado."));
  for (const f of report.findings) {
    const li = item(f.level, "");
    const button = document.createElement("button");
    button.type = "button";
    const strong = document.createElement("strong");
    strong.textContent = `${f.level === "erro" ? "Erro" : "Aviso"}: ${f.message}`;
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
    table.innerHTML = `<tbody><tr><td>Sem medições enquanto houver erro de montagem.</td></tr></tbody>`;
    return;
  }
  const storing = board.parts.some((p) => p.kind === "C") && !report.alternating && Object.values(s.parts).every((r) => Math.abs(r.i) < 1e-6);
  $("steady").textContent = storing ? "Depois de estabilizar, o capacitor está carregado e não passa mais corrente. A carga aparece no gráfico." : "";
  const rows = board.parts.map((p, i) => {
    const r = s.parts[p.id];
    return `<tr data-row="${i}"${selection?.type === "part" && selection.index === i ? ' class="selected"' : ""}><th scope="row">${p.id}</th><td>${formatValue(r.v, "V")}</td><td>${formatValue(r.i, "A")}</td><td>${formatValue(r.p, "W")}</td></tr>`;
  });
  $("readings-title").textContent = report.alternating ? "Medições (picos e potência média)" : "Medições em regime";
  table.innerHTML = `<thead><tr><th scope="col">Peça</th><th scope="col">Tensão</th><th scope="col">Corrente</th><th scope="col">Potência</th></tr></thead><tbody>${rows.join("")}</tbody>`;
}

/** Carimbo da prancha, como nos desenhos técnicos: o que é e o número que importa. */
function titleBlock() {
  const parts = netlist(board).parts;
  const only = (kind: Kind) => {
    const found = parts.filter((p) => p.kind === kind);
    return found.length === 1 ? found[0].value : null;
  };
  const [r, c, l] = [only("R"), only("C"), only("L")];
  const sine = parts.some((p) => p.kind === "AC");
  const name = parts.length === 0 ? "Folha em branco" : sine ? "Corrente alternada" : r && c ? "Circuito RC" : r && l ? "Circuito RL" : parts.some((p) => p.kind === "LED") ? "Circuito com LED" : "Circuito resistivo";
  const rows: [string, string][] = [["Figura", name], ["Peças", String(parts.length)]];
  if (!sine && r && c) rows.push(["Constante τ", formatValue(r * c, "s")]);
  else if (!sine && r && l) rows.push(["Constante τ", formatValue(l / r, "s")]);
  const errors = report.findings.filter((f) => f.level === "erro").length;
  rows.push(["Revisão", errors === 0 ? "aprovada" : errors === 1 ? "1 erro" : `${errors} erros`]);
  $("title-block").replaceChildren(
    ...rows.flatMap(([key, value]) => {
      const [dt, dd] = [document.createElement("dt"), document.createElement("dd")];
      dt.textContent = key;
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}

function item(kind: string, text: string) {
  const li = document.createElement("li");
  li.className = kind;
  li.textContent = text;
  return li;
}

function drawProperties() {
  const box = $("properties");
  const part = selection?.type === "part" ? board.parts[selection.index] : null;
  if (!part) {
    box.innerHTML = selection
      ? `<h2>${selection.type === "wire" ? "Fio" : "Terra"}</h2><button type="button" data-do="delete">Apagar</button>`
      : `<h2>Propriedades</h2><p class="muted">Selecione uma peça para mudar o valor.</p>`;
  } else {
    const info = INFO[part.kind];
    const label = part.kind === "D" || part.kind === "LED" ? "Queda direta" : part.kind === "AC" ? "Pico" : "Valor";
    if (part.kind === "S") {
      box.innerHTML = `<h2>Chave ${part.id}</h2><p>Está ${part.value ? "fechada" : "aberta"}.</p>
        <div class="row"><button type="button" data-do="toggle">${part.value ? "Abrir chave" : "Fechar chave"}</button><button type="button" data-do="rotate">Girar</button><button type="button" data-do="delete">Apagar</button></div>`;
      return;
    }
    box.innerHTML = `<h2>${info.name} ${part.id}</h2>
      <label>${label} (${info.unit}) <input id="value" autocomplete="off" value="${formatValue(part.value, "").trim().replace(" ", "")}"></label>
      ${part.kind === "R" ? `<label>Potência máxima (W) <input id="rating" inputmode="decimal" value="${String(part.rating ?? 0.25).replace(".", ",")}"></label>` : ""}
      ${part.kind === "AC" ? `<label>Frequência (Hz) <input id="freq" autocomplete="off" value="${part.freq ?? 60}"></label>` : ""}
      <p class="muted" id="value-help">Aceita 4k7, 10u, 0,5.</p>
      <div class="row"><button type="button" data-do="rotate">Girar</button><button type="button" data-do="delete">Apagar</button></div>`;
    for (const field of ["value", "rating", "freq"] as const) {
      const input = document.getElementById(field) as HTMLInputElement | null;
      input?.addEventListener("change", () => {
        const value = parseValue(input.value);
        if (!Number.isFinite(value) || (field !== "value" && value <= 0)) {
          input.setAttribute("aria-invalid", "true");
          $("value-help").textContent = "Não entendi esse número. Exemplos: 4k7, 10u, 0,5.";
          return;
        }
        change(() => (part[field] = value));
      });
    }
  }
}

let samples: Sample[] = [];

function drawScope() {
  const stored = board.parts.filter((p) => p.kind === "C" || p.kind === "L" || p.kind === "AC");
  const scope = $("scope");
  scope.hidden = stored.length === 0 || !report.solution;
  if (scope.hidden) return;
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
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const y = (v: number) => 130 - ((v - low) / span) * 110;
  const points = [`0,${y(0)}`, ...values.map((v, i) => `${((i + 1) / values.length) * 640},${y(v).toFixed(2)}`)].join(" ");
  const quantity = current ? "corrente" : "tensão";
  const symbol = current ? "A" : "V";
  $("graph").innerHTML =
    `<line class="axis" x1="0" x2="640" y1="${y(0)}" y2="${y(0)}"/>` +
    [20, 75, 130].map((h) => `<line class="tick" x1="0" x2="640" y1="${h}" y2="${h}"/>`).join("") +
    [1, 2, 3].map((n) => `<line class="tick" x1="${n * 160}" x2="${n * 160}" y1="10" y2="140"/>`).join("") +
    (source && source.id !== chosen.id
      ? `<polyline class="reference" points="${samples.map((s, i) => `${((i + 1) / samples.length) * 640},${y(current ? 0 : s.parts[source.id].v).toFixed(2)}`).join(" ")}"/>`
      : "") +
    `<polyline class="trace" style="stroke:${current ? "var(--meio)" : "var(--alto)"}" points="${points}"/><line id="needle" class="needle" y1="10" y2="140" x1="-9" x2="-9"/>`;
  $("scale-y").replaceChildren(...[high, (high + low) / 2, low].map((v) => Object.assign(document.createElement("span"), { textContent: formatValue(v, symbol) })));
  $("scale-x").replaceChildren(...[0, 0.25, 0.5, 0.75, 1].map((s) => Object.assign(document.createElement("span"), { textContent: formatValue(s * duration, "s") })));
  const summary = `${quantity} em ${chosen.id}: final ${formatValue(values[values.length - 1], symbol)}, pico ${formatValue(Math.abs(high) > Math.abs(low) ? high : low, symbol)}`;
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
  select: "Arraste uma peça para mover. R gira, Delete apaga, Ctrl+Z desfaz.",
  wire: "Clique no ponto inicial e depois no final. Esc cancela.",
  ground: "Clique no ponto que será o terra (0 V).",
  part: "Clique para posicionar. R gira antes de colocar.",
};

function update() {
  report = analyze(netlist(board).parts);
  drawBoard();
  drawPanel();
  titleBlock();
  drawProperties();
  drawScope();
  $("hint").textContent = HINTS[tool] ?? HINTS.part;
  $<HTMLButtonElement>("undo").disabled = history.length === 0;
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

boardEl.addEventListener("pointerleave", () => boardEl.querySelector(".tip")?.remove());

/** Ponta de prova: passar sobre um fio ou terminal mostra a tensão daquele nó. */
function probe(point: Point) {
  boardEl.querySelector(".tip")?.remove();
  const node = netlist(board).nodeAt(point);
  const volts = node === undefined ? undefined : report.solution?.nodes[node];
  if (volts === undefined) return;
  const [x, y] = [point[0] * CELL, point[1] * CELL];
  const text = formatValue(volts, "V");
  const width = text.length * 8.5 + 16;
  const tip = document.createElementNS("http://www.w3.org/2000/svg", "g");
  tip.setAttribute("class", "tip");
  tip.innerHTML = `<circle cx="${x}" cy="${y}" r="7"/><path d="M${x} ${y}L${x + 16} ${y - 22}"/><rect x="${x + 14}" y="${y - 44}" width="${width}" height="24" rx="3"/><text x="${x + 22}" y="${y - 27}">${text}</text>`;
  boardEl.append(tip);
}

boardEl.addEventListener("pointerup", () => {
  if (drag?.moved) {
    history.push(drag.before);
    update();
  }
  drag = null;
});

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
for (const [id, name, key, art] of tools) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.tool = id;
  button.dataset.key = key;
  button.innerHTML = `<svg viewBox="0 -4 80 48" aria-hidden="true">${art}</svg><span>${name}</span><kbd>${key.toUpperCase()}</kbd>`;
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
  const copy = boardEl.cloneNode(true) as SVGSVGElement;
  const source = [...boardEl.querySelectorAll("*")];
  [...copy.querySelectorAll("*")].forEach((el, i) => {
    const style = getComputedStyle(source[i]);
    for (const prop of ["fill", "stroke", "stroke-width", "font", "opacity", "text-anchor", "stroke-dasharray"]) {
      (el as SVGElement).style.setProperty(prop, style.getPropertyValue(prop));
    }
  });
  copy.querySelectorAll(".flow, .cursor, .ghost, .anchor, .halo, .tip").forEach((el) => el.remove());
  // O desenho é claro: sem o fundo cobalto ele sumiria num visualizador branco.
  const view = boardEl.viewBox.baseVal;
  const paper = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [name, value] of Object.entries({ x: view.x, y: view.y, width: view.width, height: view.height, fill: "#1746c8" })) paper.setAttribute(name, String(value));
  copy.prepend(paper);
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  download("circuito.svg", "image/svg+xml", copy.outerHTML);
};

setTool("select");
// O enquadramento depende do tamanho da bancada, que muda com a janela e quando o gráfico aparece.
let size = "";
new ResizeObserver(() => {
  const next = `${boardEl.clientWidth}x${boardEl.clientHeight}`;
  if (next === size || drag) return;
  size = next;
  frame();
}).observe(boardEl);
