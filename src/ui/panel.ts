import { isVoltageSource } from "../engine/types.ts";
/** Avisos, correções de um clique, tabela de medições e o mostrador. */
import { netlist } from "../engine/board.ts";
import { repair } from "../engine/diagnose.ts";
import { formatValue } from "../engine/units.ts";
import { SEGMENTS } from "./content.ts";
import { $, coarse } from "./dom.ts";
import { change, focusPart, select, state } from "./state.ts";
import { INFO } from "./symbols.ts";

export function drawPanel() {
  const list = $("findings");
  list.replaceChildren();
  if (state.board.parts.length === 0) list.append(item("vazio", "Bancada vazia. Escolha uma tecla de componente ou abra um exemplo."));
  else if (state.report.findings.length === 0) {
    const li = item("ok", "Nenhum problema encontrado.");
    const note = document.createElement("p");
    const count = state.board.parts.length;
    note.textContent = `${count} ${count === 1 ? "peça conferida" : "peças conferidas"}. ${coarse ? "Toque num fio para medir a tensão." : "Passe o ponteiro sobre um fio para medir a tensão naquele ponto."}`;
    li.append(note);
    list.append(li);
  }
  for (const f of state.report.findings) {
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
      const index = state.board.parts.findIndex((p) => p.id === f.ids[0]);
      if (index >= 0) select({ type: "part", index });
    };
    li.append(button);
    const action = state.report.solution && repair(netlist(state.board).parts, state.report.solution, f);
    if (action) {
      const mend = document.createElement("button");
      mend.type = "button";
      mend.className = "mend";
      mend.textContent = action.label;
      mend.onclick = () => change(() => Object.assign(state.board.parts.find((p) => p.id === action.id)!, action.patch));
      li.append(mend);
    }
    list.append(li);
  }

  const table = $("readings");
  const s = state.report.solution;
  if (!s || state.board.parts.length === 0) {
    $("steady").textContent = "";
    $("readings-title").textContent = "Medições";
    table.innerHTML = `<tbody><tr><td>Sem medições enquanto houver erro de montagem.</td></tr></tbody>`;
    return;
  }
  const storing = state.board.parts.some((p) => p.kind === "C") && !state.report.alternating && Object.values(s.parts).every((r) => Math.abs(r.i) < 1e-6);
  $("steady").textContent = storing ? "Depois de estabilizar, o capacitor está carregado e não passa mais corrente. A carga aparece no gráfico." : "Valores sem sinal. A fonte fornece potência e as outras peças consomem.";
  const rows = state.board.parts.map((p, i) => {
    const r = s.parts[p.id];
    // Em módulo, sem os resíduos de cálculo; quem tem potência negativa está fornecendo.
    const size = (x: number, floor: number, unit: string) => formatValue(Math.abs(x) < floor ? 0 : Math.abs(x), unit);
    const gives = r.p < -1e-6 ? "<small>fornece</small>" : "";
    return `<tr data-row="${i}"${state.selection?.type === "part" && state.selection.index === i ? ' class="selected"' : ""}><th scope="row">${p.id}</th><td>${size(r.v, 1e-4, "V")}</td><td>${size(r.i, 1e-7, "A")}</td><td>${size(r.p, 1e-6, "W")}${gives}</td></tr>`;
  });
  $("readings-title").textContent = state.report.alternating ? "Picos e média" : "Medições";
  table.innerHTML = `<thead><tr><th scope="col">Peça</th><th scope="col">Tensão</th><th scope="col">Corrente</th><th scope="col">Potência</th></tr></thead><tbody>${rows.join("")}</tbody>`;
}

function item(kind: string, text: string) {
  const li = document.createElement("li");
  li.className = kind;
  li.textContent = text;
  return li;
}

export function drawReadout() {
  const part = focusPart() ?? state.board.parts[0];
  const reading = part && state.report.solution?.parts[part.id];
  $("r-name").textContent = part ? `Tensão em ${part.id}, ${INFO[part.kind].name.toLowerCase()}${state.report.alternating ? " (pico)" : ""}` : "Tensão";
  const put = (id: string, x: number | undefined, floor: number, symbol: string) => {
    const [number, suffix] = x === undefined ? ["---", symbol] : formatValue(Math.abs(x) < floor ? 0 : Math.abs(x), symbol).split(" ");
    $(id).textContent = number;
    $(`${id}u`).textContent = suffix;
  };
  put("r-v", reading?.v, 1e-4, "V");
  put("r-i", reading?.i, 1e-7, "A");
  put("r-p", reading?.p, 1e-6, "W");
  const lit = [
    state.board.grounds.length > 0,
    state.board.parts.some((p) => isVoltageSource(p.kind) || p.kind === "I"),
    state.report.alternating,
    state.board.parts.some((p) => p.kind === "LED" && (state.report.solution?.parts[p.id]?.i ?? 0) > 1e-4),
    state.report.findings.some((f) => f.level === "aviso"),
    state.report.findings.some((f) => f.level === "erro"),
  ];
  [...$("segments").children].forEach((li, i) => {
    li.className = `${lit[i] ? "on" : ""}${i > 3 ? " alarm" : ""}`;
    li.setAttribute("aria-label", `${SEGMENTS[i][0]}: ${lit[i] ? "sim" : "não"}`);
  });
}

export function initPanel() {
  $("segments").innerHTML = SEGMENTS.map(([name, art]) => `<li title="${name}"><svg viewBox="0 0 24 18" aria-hidden="true">${art}</svg><span>${name}</span></li>`).join("");
  $("readings").addEventListener("click", (event) => {
    const row = (event.target as Element).closest<HTMLElement>("[data-row]");
    if (row) select({ type: "part", index: Number(row.dataset.row) });
  });
}
