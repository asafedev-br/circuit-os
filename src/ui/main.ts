/** Monta a página: liga os módulos, os botões de arquivo e o primeiro desenho. */
import { netlist, parseBoard } from "../engine/board.ts";
import { analyze } from "../engine/diagnose.ts";
import { EXAMPLES } from "../engine/examples.ts";
import { download } from "../download.ts";
import { hints } from "./content.ts";
import { $, boardEl, coarse, protoEl } from "./dom.ts";
import { initEditor, setTool, setView, toggle } from "./editor.ts";
import { exportSvg } from "./export.ts";
import { drawPanel, drawReadout, initPanel } from "./panel.ts";
import { drawProto, initProto } from "./proto.ts";
import { drawProperties, initProperties } from "./properties.ts";
import { drawBoard, frame } from "./schematic.ts";
import { drawScope, initScope, showDuration } from "./scope.ts";
import { change, history, onUpdate, state, store, undo, update } from "./state.ts";

const HINTS = hints(coarse);

onUpdate(() => {
  state.report = analyze(netlist(state.board).parts);
  drawBoard();
  drawPanel();
  drawReadout();
  drawProto();
  drawProperties();
  drawScope();
  $("hint").textContent = state.view === "proto" ? HINTS.proto : (HINTS[state.tool] ?? HINTS.part);
  $<HTMLButtonElement>("undo").disabled = !history.canUndo;
  if (!state.drag && !state.turning) store();
});

initPanel();
initProperties();
initEditor();
initProto(toggle);
initScope();

const picker = $<HTMLSelectElement>("example");
picker.add(new Option("escolher...", ""));
for (const [key, example] of Object.entries(EXAMPLES)) picker.add(new Option(example.name, key));
picker.onchange = () => {
  const example = EXAMPLES[picker.value];
  if (!example) return;
  state.selection = null;
  state.duration = example.duration;
  showDuration();
  state.reframe = true;
  change(() => (state.board = structuredClone(example.board)));
};

$("undo").onclick = undo;
$("clear").onclick = () => {
  state.selection = null;
  state.reframe = true;
  change(() => (state.board = { parts: [], wires: [], grounds: [] }));
};
$("save").onclick = () => download("circuito.json", "application/json", JSON.stringify(state.board, null, 2));
$("share").onclick = async () => {
  const url = `${location.origin}${location.pathname}#p=${encodeURIComponent(JSON.stringify(state.board))}`;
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
    state.selection = null;
    state.reframe = true;
    change(() => (state.board = next));
  } catch (error) {
    $("hint").textContent = `Não abri ${file.name}: ${(error as Error).message}.`;
  }
  input.value = "";
};
$("export").onclick = () => {
  state.showCursor = false;
  drawBoard();
  exportSvg(state.view === "proto" ? protoEl : boardEl);
};

const visor = document.querySelector<HTMLElement>(".visor")!;
$("expand").onclick = () => {
  const open = visor.classList.toggle("open");
  $("expand").setAttribute("aria-expanded", String(open));
  $("expand").textContent = open ? "Recolher medições" : "Ver medições e indicadores";
};
setTool("select");
setView(state.view);
// O enquadramento depende do tamanho da bancada, que muda com a janela e quando o gráfico aparece.
let size = "";
new ResizeObserver(() => {
  const next = `${boardEl.clientWidth}x${boardEl.clientHeight}`;
  if (next === size || state.drag) return;
  size = next;
  frame();
}).observe(boardEl);
// Os textos mudam de largura quando a fonte chega: enquadra de novo.
document.fonts.ready.then(frame);
