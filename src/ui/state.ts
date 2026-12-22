/** Estado do editor, o único lugar que os módulos da interface compartilham, e as mudanças nele. */
import { isVoltageSource } from "../engine/types.ts";
import { parseBoard, type Board, type Point } from "../engine/board.ts";
import type { Report } from "../engine/diagnose.ts";
import { EXAMPLES } from "../engine/examples.ts";
import type { Kind } from "../engine/types.ts";
import { History } from "./history.ts";

const KEY = "circuit-os:projeto";

export type Tool = "select" | "wire" | "ground" | Kind;
export type Selection = { type: "part" | "wire" | "ground"; index: number } | null;

interface State {
  board: Board;
  duration: number;
  tool: Tool;
  turn: number;
  selection: Selection;
  cursor: Point;
  showCursor: boolean;
  wireStart: Point | null;
  drag: { index: number; offset: Point; moved: boolean; before: string } | null;
  reframe: boolean;
  /** Giro do botão em andamento: entra no histórico só ao soltar. */
  turning: { id: string; x: number; y: number; value: number; before: string } | null;
  /** Página do visor escolhida à mão; sem escolha, o gráfico aparece quando há o que mostrar. */
  screen: "table" | "graph" | null;
  report: Report;
  lastTap: { index: number; at: number };
  view: "schema" | "proto";
}

export const state: State = {
  board: load(),
  duration: EXAMPLES.led.duration,
  tool: "select",
  turn: 0,
  selection: null,
  cursor: [16, 10],
  showCursor: false,
  wireStart: null,
  drag: null,
  reframe: true,
  turning: null,
  screen: null,
  report: { findings: [], solution: null, alternating: false },
  lastTap: { index: -1, at: 0 },
  view: new URLSearchParams(location.search).get("vista") === "protoboard" ? "proto" : "schema",
};

// Qualquer mudança no projeto encerra o link compartilhado, senão recarregar traria o antigo de volta.
export const history = new History(() => {
  if (location.hash) window.history.replaceState(null, "", location.pathname + location.search);
});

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

/** Grava o projeto. Durante um arrasto espera soltar, para não escrever a cada casa. */
export function store() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state.board));
  } catch {
    /* sem armazenamento: o projeto vale só nesta visita */
  }
}

/** Quem redesenha a tela se registra aqui, para os painéis não dependerem do módulo principal. */
let render = () => {};
export const onUpdate = (next: () => void) => void (render = next);
export const update = () => render();

/** Aplica uma mudança no projeto, guardando o estado anterior para desfazer. */
export function change(mutate: () => void) {
  history.record(JSON.stringify(state.board));
  mutate();
  update();
}

export function undo() {
  const previous = history.undo();
  if (!previous) return;
  state.board = JSON.parse(previous);
  state.selection = null;
  update();
}

export function select(next: Selection) {
  state.selection = next;
  update();
}

export const selectedPart = () => (state.selection?.type === "part" ? (state.board.parts[state.selection.index] ?? null) : null);

/** A peça em foco no visor e no botão: a selecionada ou, sem seleção, a fonte do circuito. */
export const focusPart = () => (state.selection ? selectedPart() : (state.board.parts.find((p) => isVoltageSource(p.kind) || p.kind === "I") ?? state.board.parts[0] ?? null));

/** Pior nível de problema de cada peça. */
export function levels() {
  const flagged = new Map<string, string>();
  for (const f of state.report.findings) for (const id of f.ids) if (flagged.get(id) !== "erro") flagged.set(id, f.level);
  return flagged;
}
