/** Vista de protoboard: desenho, tamanho na tela e os gestos nela. */
import { netlist } from "../engine/board.ts";
import { layout } from "../engine/protoboard.ts";
import { $, coarse, protoEl } from "./dom.ts";
import { showTip } from "./probe.ts";
import { drawProtoboard } from "./protoview.ts";
import { levels, select, state } from "./state.ts";

export function drawProto() {
  if (state.view !== "proto") return;
  const selected = state.selection?.type === "part" ? state.board.parts[state.selection.index]?.id : null;
  const focused = document.activeElement?.closest("#proto [data-id]")?.getAttribute("data-id");
  const parts = netlist(state.board).parts;
  if (parts.some((p) => p.c !== undefined)) {
    protoEl.setAttribute("viewBox", "0 0 520 120");
    protoEl.innerHTML = `<text x="260" y="55" text-anchor="middle" fill="currentColor">A vista Placa ainda não monta transistor e amplificador.</text><text x="260" y="80" text-anchor="middle" fill="currentColor">Use o Esquema para este circuito.</text>`;
    return sizeProto();
  }
  const { markup, box } = drawProtoboard(layout(parts), state.report.solution, selected ?? null, levels());
  protoEl.setAttribute("viewBox", `${box.x} ${box.y} ${box.width} ${box.height}`);
  protoEl.innerHTML = markup;
  sizeProto();
  if (focused) protoEl.querySelector<SVGElement>(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
}

/** Cabe na bancada quando dá; abaixo do mínimo legível, rola e avisa. */
export function sizeProto() {
  const { width, height } = protoEl.viewBox.baseVal;
  const room = $("proto-scroll");
  if (state.view === "proto" && width && room.clientWidth) {
    const fits = Math.min(room.clientWidth / width, room.clientHeight > 200 ? room.clientHeight / height : Infinity);
    // A serigrafia nunca fica com menos de 11 px na tela; abaixo dessa escala, a placa rola.
    // No celular vale encolher mais um pouco quando isso já basta para a placa caber inteira.
    const floor = innerWidth > 900 ? 0.92 : fits >= 0.79 ? fits : 0.85;
    const scale = Math.max(floor, Math.min(2.4, fits));
    protoEl.style.width = `${Math.floor(width * scale)}px`;
    protoEl.style.height = `${Math.floor(height * scale)}px`;
  }
  $("more").hidden = state.view !== "proto" || room.scrollWidth <= room.clientWidth + 1;
}

function pickProto(target: Element) {
  const id = target.closest("[data-id]")?.getAttribute("data-id");
  const index = state.board.parts.findIndex((p) => p.id === id);
  if (index >= 0) return select({ type: "part", index });
  const note = target.closest("[data-note]")?.getAttribute("data-note");
  if (note) $("hint").textContent = note;
  else if (state.selection) select(null);
}

export function initProto(toggle: () => void) {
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
  new ResizeObserver(sizeProto).observe($("proto-scroll"));
}
