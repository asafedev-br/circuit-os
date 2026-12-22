/** Painel da peça: campos de valor, botão giratório e explicação. */
import type { Part } from "../engine/board.ts";
import { STEPS, dialShare, turnDial } from "../engine/dial.ts";
import { BAND, bands } from "../engine/protoboard.ts";
import { SPECS, limit, type Spec } from "../engine/specs.ts";
import { isTransistor, resistance } from "../engine/types.ts";
import { formatValue, parseValue } from "../engine/units.ts";
import { ABOUT } from "./content.ts";
import { $ } from "./dom.ts";
import { change, focusPart, history, selectedPart, state, update } from "./state.ts";
import { INFO } from "./symbols.ts";

const plain = (value: number) => formatValue(value, "").trim().replace(" ", "");
/** Ponto no arco do botão; 0 fica às 12 horas. */
const polar = (degrees: number, r: number) => {
  const rad = (degrees * Math.PI) / 180;
  return `${(Math.sin(rad) * r).toFixed(1)} ${(-Math.cos(rad) * r).toFixed(1)}`;
};

/** Tolerâncias que existem no código de cores (20% é não ter a faixa). */
const SERIES = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20];
const shownValue = (spec: Spec, value: number) => (spec.unit === "%" ? String(value).replace(".", ",") : plain(value));

/** Um campo para cada característica de catálogo da peça. */
function drawSpecs(part: Part | null) {
  const box = $("specs");
  const specs = part ? SPECS[part.kind] : [];
  // Só recria quando a peça muda: recriar tiraria o foco de quem está no Tab ou no Enter.
  if (box.dataset.part !== (part?.id ?? "") || box.dataset.kind !== (part?.kind ?? "")) {
    box.dataset.part = part?.id ?? "";
    box.dataset.kind = part?.kind ?? "";
    box.replaceChildren(
      ...specs.map((spec) => {
        const label = document.createElement("label");
        const name = document.createElement("span");
        name.textContent = `${spec.label} (${spec.unit})`;
        const input = document.createElement("input");
        input.autocomplete = "off";
        input.id = `spec-${spec.key}`;
        const id = part!.id;
        input.addEventListener("change", () => setLimit(id, spec, input));
        label.append(name, input);
        return label;
      }),
      document.createElement("p"),
    );
  }
  for (const spec of specs) {
    const input = $<HTMLInputElement>(`spec-${spec.key}`);
    input.value = shownValue(spec, limit(part!, spec.key));
    input.removeAttribute("aria-invalid");
  }
  const note = box.querySelector("p");
  if (note && part?.kind === "R") {
    const [low, high] = [-1, 1].map((s) => formatValue(part.value * (1 + (s * limit(part, "tol")) / 100), "Ω"));
    note.textContent = `Na prática mede de ${low} a ${high}.`;
  }
}

function setLimit(id: string, spec: Spec, input: HTMLInputElement) {
  const part = state.board.parts.find((p) => p.id === id);
  const value = parseValue(input.value.replace("%", ""));
  if (!part || !(spec.key === "pos" ? value >= 0 && value <= 100 : value > 0) || (spec.key === "tol" && !SERIES.includes(value))) {
    input.setAttribute("aria-invalid", "true");
    $("value-help").classList.add("wrong");
    $("value-help").textContent = spec.key === "tol" ? `Tolerâncias de catálogo: ${SERIES.join(", ").replaceAll(".", ",")} (%).` : spec.key === "pos" ? "A posição vai de 0 a 100." : "Não entendi esse número. Exemplos: 20m, 1,5.";
    return;
  }
  // Na ponta do curso sobra um pouquinho de resistência; guardar zero quebraria o arquivo salvo.
  change(() => (part.limits = { ...part.limits, [spec.key]: spec.key === "pos" ? Math.max(0.1, value) : value }));
}

function drawAbout(part: Part | null) {
  const code = part?.kind === "R" ? bands(part.value, part.limits?.tol) : null;
  const extra = code && bands(part!.value)!.length - code.length; // 1 quando não há faixa de tolerância
  const meaning = (i: number) => (i === code!.length - 1 + extra! ? "tolerância" : i === code!.length - 2 + extra! ? "multiplica" : "algarismo");
  $("about").innerHTML = code
    ? `<h3>Faixas de cor</h3><ol>${code.map((band, i) => `<li><i style="background:${BAND[band]}"></i>${band}<span>${meaning(i)}</span></li>`).join("")}</ol>`
    : part
      ? `<h3>Para que serve</h3><p>${ABOUT[part.kind]}</p>`
      : state.selection
        ? `<h3>Para que serve</h3><p>${state.selection.type === "wire" ? "Liga dois pontos: os dois passam a ter a mesma tensão." : "É o ponto de 0 V, de onde todas as tensões são medidas."}</p>`
        : "";
}

export function drawProperties() {
  const part = focusPart();
  const kind = part?.kind;
  const info = kind && INFO[kind];
  $("prop-title").textContent = part ? part.id : state.selection ? (state.selection.type === "wire" ? "Fio" : "Terra") : "Nenhuma peça";
  $("prop-sub").textContent = info ? `${info.name}${state.selection ? "" : ". Toque em outra peça para trocar."}` : state.selection ? "Sem valor para ajustar." : "Toque numa peça para ajustar.";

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
    ["freq", kind === "AC" || kind === "SQ", plain(part?.freq ?? 60)],
  ];
  for (const [id, shown, value] of fields) {
    const input = $<HTMLInputElement>(id);
    $(`f-${id}`).hidden = !shown;
    input.value = value;
    input.dataset.part = part?.id ?? "";
    input.removeAttribute("aria-invalid");
  }
  $("value-label").textContent = kind && isTransistor(kind) ? "Ganho (β)" : `${kind === "OP" ? "Alimentação ±" : kind === "VM" || kind === "AM" ? "Resistência interna" : kind === "POT" ? "Resistência total" : kind === "D" || kind === "LED" ? "Queda direta" : kind === "AC" || kind === "SQ" ? "Pico" : kind === "ZD" ? "Tensão zener" : kind === "LDR" ? "Luz" : kind === "NTC" ? "Temperatura" : kind === "FU" ? "Corrente do fusível" : "Valor"} (${info?.unit ?? ""})`;
  $("value-help").classList.remove("wrong");
  $("value-help").textContent = part && kind !== "S" ? "Aceita 4k7, 10u, 0,5." : "";
  $("toggle").hidden = kind !== "S" || !state.selection;
  if (kind === "S") $("toggle").textContent = part!.value ? "Abrir chave" : "Fechar chave";
  $<HTMLButtonElement>("rotate").disabled = !selectedPart();
  $<HTMLButtonElement>("delete").disabled = !state.selection;
  if (part && (part.kind === "LDR" || part.kind === "NTC")) $("value-help").textContent = `Resistência agora: ${formatValue(resistance(part)!, "Ω")}.`;
  drawSpecs(part);
  drawAbout(part);
}

/** Gira `steps` degraus a partir de um valor. Devolve se mudou. */
function spin(id: string, from: number, steps: number): boolean {
  const part = state.board.parts.find((p) => p.id === id);
  if (!part) return false;
  const next = turnDial(part.kind, from, steps);
  if (next === part.value) return false;
  part.value = next;
  return true;
}

function release() {
  const done = state.turning;
  state.turning = null;
  if (!done || done.before === JSON.stringify(state.board)) return;
  history.record(done.before);
  update();
}

export function initProperties() {
  $("knob-scale").setAttribute("d", Array.from({ length: 21 }, (_, i) => `M${polar(-135 + i * 13.5, 60)}L${polar(-135 + i * 13.5, i % 10 ? 66 : 73)}`).join(""));

  for (const field of ["value", "rating", "freq"] as const) {
    const input = $<HTMLInputElement>(field);
    input.addEventListener("change", () => {
      // Pelo nome, não pela seleção: o clique que tirou o foco pode já ter escolhido outra peça.
      const part = state.board.parts.find((p) => p.id === input.dataset.part);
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

  const knobEl = $("knob");
  knobEl.addEventListener("pointerdown", (event) => {
    const part = focusPart();
    if (!part) return;
    event.preventDefault();
    knobEl.focus();
    knobEl.setPointerCapture(event.pointerId);
    state.turning = { id: part.id, x: event.clientX, y: event.clientY, value: part.value, before: JSON.stringify(state.board) };
  });
  knobEl.addEventListener("pointermove", (event) => {
    if (!state.turning) return;
    // Para cima ou para a direita aumenta: um degrau a cada 9 px.
    const steps = Math.round((event.clientX - state.turning.x + state.turning.y - event.clientY) / 9);
    if (spin(state.turning.id, state.turning.value, steps)) update();
  });
  knobEl.addEventListener("pointerup", release);
  knobEl.addEventListener("pointercancel", release);
  knobEl.addEventListener("keydown", (event) => {
    const steps = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 12, PageDown: -12 } as Record<string, number>)[event.key];
    const part = focusPart();
    if (!steps || !part) return;
    event.preventDefault();
    if (turnDial(part.kind, part.value, steps) !== part.value) change(() => spin(part.id, part.value, steps));
  });
}
