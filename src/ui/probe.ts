/** Ponta de prova: a etiqueta com a tensão sob o ponteiro. */
import { netlist, onWire, type Point } from "../engine/board.ts";
import { formatValue } from "../engine/units.ts";
import { boardEl } from "./dom.ts";
import { CELL } from "./geometry.ts";
import { state } from "./state.ts";

/** Ponta de prova: passar sobre um fio ou terminal mostra a tensão daquele nó. */
export function probe(point: Point) {
  boardEl.querySelector(".tip")?.remove();
  // No meio de um fio vale o nó da ponta dele.
  const under = state.board.wires.find((w) => onWire(point, w));
  const node = netlist(state.board).nodeAt(under?.from ?? point);
  const volts = node === undefined ? undefined : state.report.solution?.nodes[node];
  if (volts === undefined) return;
  showTip(boardEl, point[0] * CELL, point[1] * CELL, formatValue(volts, "V"));
}

export function showTip(target: SVGSVGElement, x: number, y: number, text: string) {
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
