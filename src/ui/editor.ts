/** Ferramentas e gestos de edição: colocar, mover, girar, apagar, e o teclado. */
import { axis, fit, netlist, nextId, route, terminals, type Point } from "../engine/board.ts";
import { $, boardEl, protoEl } from "./dom.ts";
import { CELL, clamp, same } from "./geometry.ts";
import { probe } from "./probe.ts";
import { sizeProto } from "./proto.ts";
import { drawBoard, frame } from "./schematic.ts";
import { change, history, select, state, store, undo, update, type Tool } from "./state.ts";
import { INFO, SYMBOL } from "./symbols.ts";
import { hasThree, type Kind } from "../engine/types.ts";

export function setView(next: typeof state.view) {
  state.view = next;
  // SVG não tem a propriedade hidden em todos os navegadores: usa o atributo.
  boardEl.toggleAttribute("hidden", state.view !== "schema");
  $("proto-scroll").hidden = state.view !== "proto";
  for (const button of document.querySelectorAll<HTMLElement>("[data-view]")) button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
  state.reframe = state.view === "schema";
  update();
  sizeProto();
}

export function setTool(next: Tool) {
  state.tool = next;
  // Editar é no esquema: escolher uma ferramenta de desenho volta para ele.
  if (next !== "select" && state.view !== "schema") setView("schema");
  state.showCursor = false;
  state.wireStart = null;
  if (next !== "select") state.selection = null;
  for (const button of $("tools").querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.tool === next));
  update();
}

function remove() {
  if (!state.selection) return;
  const { type, index } = state.selection;
  state.selection = null;
  change(() => state.board[`${type}s`].splice(index, 1));
}

/** Gira em torno do meio da peça. */
function rotate() {
  const part = state.selection?.type === "part" ? state.board.parts[state.selection.index] : null;
  if (!part) {
    state.turn = (state.turn + 1) % 4;
    drawBoard();
    return;
  }
  change(() => {
    const [a, b] = axis(part);
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    part.turn = (part.turn + 1) % 4;
    const [start, end] = axis({ ...part, at: [0, 0] });
    part.at = fit([mid[0] - (start[0] + end[0]) / 2, mid[1] - (start[1] + end[1]) / 2], part.turn);
  });
}

export function toggle() {
  const part = state.selection?.type === "part" ? state.board.parts[state.selection.index] : null;
  if (part?.kind === "S") change(() => (part.value = part.value ? 0 : 1));
}

/** Usa a ferramenta atual no ponto do cursor. */
function act() {
  if (state.tool === "wire") {
    if (!state.wireStart) {
      state.wireStart = state.cursor;
      drawBoard();
    } else if (!same(state.wireStart, state.cursor)) {
      const added = route(state.wireStart, state.cursor);
      state.wireStart = null;
      change(() => state.board.wires.push(...added));
    }
  } else if (state.tool === "ground") {
    if (!state.board.grounds.some((g) => same(g, state.cursor))) change(() => state.board.grounds.push(state.cursor));
  } else if (state.tool !== "select") {
    const kind = state.tool;
    const at = fit(state.cursor, state.turn);
    change(() => state.board.parts.push({ id: nextId(state.board, kind), kind, at, turn: state.turn, value: INFO[kind].value, ...(kind === "AC" || kind === "SQ" ? { freq: 60 } : {}) }));
  } else {
    const index = state.board.parts.findIndex((p) => terminals(p).some((t) => same(t, state.cursor)));
    select(index >= 0 ? { type: "part", index } : null);
  }
}

function pointAt(event: PointerEvent): Point {
  const matrix = boardEl.getScreenCTM()!.inverse();
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
  return clamp([Math.round(p.x / CELL), Math.round(p.y / CELL)]);
}

function drop() {
  const done = state.drag;
  state.drag = null;
  if (!done) return;
  if (done.moved) {
    history.record(done.before);
    update();
  } else store();
}

function initTools() {
  const tools: [Tool, string, string, string][] = [
    ["select", "Mover", "s", '<path d="M26 4v24l7-6 5 10 5-3-5-9h9z"/>'],
    ["wire", "Fio", "w", '<path d="M8 30h30V8h34"/>'],
    ["ground", "Terra", "g", '<path d="M40 2v16M24 18h32M30 27h20M36 36h8"/>'],
    ...(Object.keys(INFO) as Kind[]).map((k): [Tool, string, string, string] => [k, INFO[k].name, INFO[k].key, `<g transform="${hasThree(k) ? "translate(20 20) scale(.5)" : "translate(0 20)"}">${SYMBOL[k]}</g>`]),
  ];
  const SHORT: Partial<Record<Tool, string>> = { V: "Fonte V", I: "Fonte I", AC: "Senoide", SQ: "Pulso", ZD: "Zener", OP: "Amp-op", POT: "Potenc.", VM: "Voltím.", AM: "Amperím.", NPN: "NPN", PNP: "PNP", LDR: "LDR", NTC: "NTC" };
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
}

export function initEditor() {
  boardEl.addEventListener("pointerdown", (event) => {
    state.cursor = pointAt(event);
    state.showCursor = state.tool !== "select";
    if (state.tool !== "select") return act();
    const hit = (event.target as Element).closest<SVGElement>("[data-part],[data-wire],[data-ground]");
    if (!hit) return select(null);
    const { part, wire, ground } = hit.dataset;
    if (part !== undefined) {
      const index = Number(part);
      const at = state.board.parts[index].at;
      state.drag = { index, offset: [state.cursor[0] - at[0], state.cursor[1] - at[1]], moved: false, before: JSON.stringify(state.board) };
      boardEl.setPointerCapture(event.pointerId);
      select({ type: "part", index });
      const twice = state.lastTap.index === index && event.timeStamp - state.lastTap.at < 400;
      state.lastTap = twice ? { index: -1, at: 0 } : { index, at: event.timeStamp };
      if (twice) toggle();
    } else if (wire !== undefined) select({ type: "wire", index: Number(wire) });
    else select({ type: "ground", index: Number(ground) });
    // No toque não existe passar por cima: tocar no fio já mede.
    if (part === undefined && event.pointerType !== "mouse") probe(state.cursor);
  });

  // No celular o dedo rola a bancada; só prende a tela quando começa em cima de uma peça ou desenhando.
  boardEl.addEventListener(
    "touchstart",
    (event) => {
      if (state.tool !== "select" || (event.target as Element).closest("[data-part]")) event.preventDefault();
    },
    { passive: false },
  );

  boardEl.addEventListener("pointermove", (event) => {
    const point = pointAt(event);
    if (same(point, state.cursor) && state.showCursor === (state.tool !== "select")) return;
    state.cursor = point;
    state.showCursor = state.tool !== "select";
    if (state.drag) {
      const at = fit([point[0] - state.drag.offset[0], point[1] - state.drag.offset[1]], state.board.parts[state.drag.index].turn);
      if (!same(at, state.board.parts[state.drag.index].at)) {
        state.board.parts[state.drag.index].at = at;
        state.drag.moved = true;
        update();
      }
    } else if (state.tool !== "select") drawBoard();
    else probe(point);
  });

  // O dedo "sai" ao levantar; a medida fica na tela até o próximo toque.
  boardEl.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") boardEl.querySelector(".tip")?.remove();
  });

  boardEl.addEventListener("pointerup", drop);
  boardEl.addEventListener("pointercancel", drop);

  boardEl.addEventListener("keydown", (event) => {
    const moves: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = moves[event.key];
    if (move) {
      state.cursor = clamp([state.cursor[0] + move[0], state.cursor[1] + move[1]]);
      state.showCursor = true;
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
    else if (key === "r" && (state.selection || (state.tool !== "select" && state.tool !== "wire" && state.tool !== "ground"))) rotate();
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

  for (const button of document.querySelectorAll<HTMLElement>("[data-view]")) button.onclick = () => setView(button.dataset.view as typeof state.view);
  initTools();
}
