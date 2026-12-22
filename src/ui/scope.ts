/** Visor: gráfico no tempo, com as trocas entre tabela e gráfico. */
import { isPeriodic } from "../engine/types.ts";
import { netlist } from "../engine/board.ts";
import { suggestDuration, transient, type Sample } from "../engine/solve.ts";
import { formatValue, parseValue } from "../engine/units.ts";
import { $ } from "./dom.ts";
import { state } from "./state.ts";

export function drawScope() {
  const stored = state.board.parts.filter((p) => p.kind === "C" || p.kind === "L" || isPeriodic(p.kind));
  const available = stored.length > 0 && !!state.report.solution;
  const graphing = available && state.screen !== "table";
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
    state.selection?.type === "part"
      ? state.board.parts[state.selection.index]
      : (stored.find((p) => !isPeriodic(p.kind)) ?? state.board.parts.find((p) => p.kind === "OP") ?? state.board.parts.find((p) => !isPeriodic(p.kind)) ?? stored[0]);
  const current = chosen.kind === "L";
  const source = netlist(state.board).parts.find((p) => isPeriodic(p.kind));
  let samples: Sample[];
  try {
    samples = transient(netlist(state.board).parts, state.duration, 1000);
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
  $("scale-x").replaceChildren(...[0, 0.25, 0.5, 0.75, 1].map((s) => Object.assign(document.createElement("span"), { textContent: formatValue(s * state.duration, "s") })));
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

/** Mostra a duração em uso no campo, com vírgula decimal. */
export const showDuration = () => void ($<HTMLInputElement>("duration").value = String(state.duration).replace(".", ","));

export function initScope() {
  showDuration();
  $("fit").onclick = () => {
    state.duration = suggestDuration(netlist(state.board).parts);
    showDuration();
    drawScope();
  };
  $<HTMLInputElement>("duration").onchange = (event) => {
    const input = event.target as HTMLInputElement;
    const value = parseValue(input.value);
    input.setAttribute("aria-invalid", String(!(value > 0)));
    if (value > 0) {
      state.duration = value;
      drawScope();
    }
  };

  for (const button of document.querySelectorAll<HTMLElement>("[data-screen]")) {
    button.onclick = () => {
      state.screen = button.dataset.screen as typeof state.screen;
      drawScope();
    };
  }
}
