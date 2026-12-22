import { Board, emptyInputs, emptyOutputs, glyph, toError, type CompileError, type Outputs } from "./board.ts";
import type { Board3D, View } from "./board3d/index.ts";
import { download } from "../download.ts";
import { EXAMPLES } from "./examples.ts";
import { colorize, escape } from "./highlight.ts";
import { codeFromHash, hashFromCode } from "./link.ts";
import { BUTTON_PINS, CLOCK_PIN, DP_PINS, HEX_PINS, LCD_NAMES, LCD_PINS, LED_PINS, SW_PINS } from "./pins.ts";
import { setPin } from "./planner.ts";
import { readDesign } from "./wiring.ts";

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as unknown as T;
const STORE = "circuitos.fpga";

const source = $<HTMLTextAreaElement>("#source");
const paint = $("#paint");
const gutter = $("#gutter");
const inputs = emptyInputs();
let board: Board | null = null;
let view: Board3D | null = null;
let failure: CompileError | null = null;
let shown = "";
/** Chave SW11. Em PROG, gravar vai para a flash e a placa só muda ao voltar para RUN. */
let prog = false;
let power = true;
/** O que está na flash: é o que a placa carrega quando liga. */
let memory: string | null = null;
let flashed: { code: string; board: Board } | null = null;


/* ---------- editor ---------- */

function drawCode(): void {
  const lines = source.value.split("\n");
  const bad = source.value === shown ? (failure?.line ?? 0) : 0;
  paint.innerHTML = lines.map((l, i) => (i + 1 === bad ? `<span class="line-bad">${colorize(l) || " "}</span>` : colorize(l))).join("\n");
  gutter.innerHTML = lines.map((_, i) => (i + 1 === bad ? `<span class="bad">${i + 1}</span>` : String(i + 1))).join("\n");
  syncScroll();
  drawState();
}

function syncScroll(): void {
  paint.scrollTop = gutter.scrollTop = source.scrollTop;
  paint.scrollLeft = source.scrollLeft;
}

function drawState(): void {
  const state = $("#state");
  const dirty = source.value !== shown;
  state.className = dirty ? "dirty" : failure ? "bad" : "";
  state.textContent = !power ? "placa desligada" : !board && !failure && flashed === null ? "sem programa" : dirty ? "alterado, falta gravar" : failure ? "não gravou" : flashed !== null ? "gravado na flash" : "gravado na placa";
}

function drawReport(): void {
  const items: string[] = [];
  if (failure) {
    const where = failure.line ? `Linha ${failure.line}. ` : "";
    const go = failure.line ? `<button type="button" class="goto" data-line="${failure.line}">Ir até a linha</button>` : "";
    items.push(`<p class="erro"><strong>Erro</strong>${where}${escape(failure.message)}${go}</p>`);
    if (board) items.push('<p class="ok">A placa continua com o último código que gravou.</p>');
  } else if (flashed?.board ?? board) {
    const current = (flashed?.board ?? board)!;
    for (const n of current.notes) items.push(`<p class="${n.level}"><strong>${n.level === "erro" ? "Quartus recusa" : "Atenção"}</strong>${escape(n.text)}</p>`);
    if (!current.notes.length) items.push('<p class="ok">Sem avisos de pinos. O teste final continua sendo compilar no Quartus.</p>');
    for (const m of current.log()) items.push(`<p class="ok">report: ${escape(m)}</p>`);
  }
  if (flashed !== null && !failure) items.unshift('<p class="aviso"><strong>Flash</strong>O código foi para a memória flash. Volte a chave SW11 para RUN e a placa reinicia com ele.</p>');
  if (!power) items.splice(0, items.length, '<p class="aviso"><strong>Desligada</strong>Aperte o botão vermelho POWER para ligar a placa.</p>');
  else if (!board && !failure && flashed === null) items.push('<p class="aviso"><strong>Sem programa</strong>O que é gravado em RUN some ao desligar. Grave de novo, ou grave em PROG para ficar na flash.</p>');
  $("#report").innerHTML = items.join("");
}

/** Compila o texto do editor e, se der certo, troca o que está na placa. */
function load(): void {
  if (!power) {
    drawCode();
    save();
    return drawReport();
  }
  shown = source.value;
  try {
    const next = new Board(source.value, inputs);
    if (prog) {
      flashed = { code: source.value, board: next };
      memory = source.value;
    }
    else board = next;
    failure = null;
  } catch (e) {
    failure = toError(e);
  }
  if (!board?.hasClock) setRunning(false);
  drawCode();
  drawReport();
  refresh();
  save();
}

function toggleMode(): void {
  prog = !prog;
  const button = $("#mode");
  button.setAttribute("aria-pressed", String(prog));
  button.textContent = `SW11: ${prog ? "PROG" : "RUN"}`;
  view?.modo(prog);
  if (!prog && flashed !== null) {
    // Na placa real, a FPGA lê a flash ao ligar: aqui a volta para RUN já reinicia.
    setRunning(false);
    board = flashed.board;
    shown = flashed.code;
    flashed = null;
    failure = null;
    previous = "";
    guard((b) => b.set(inputs));
  }
  drawCode();
  drawReport();
  refresh();
}

function togglePower(): void {
  power = !power;
  const button = $("#power");
  button.setAttribute("aria-pressed", String(power));
  button.textContent = power ? "Power: ligada" : "Power: desligada";
  view?.energia(power);
  setRunning(false);
  board = null;
  flashed = null;
  failure = null;
  previous = "";
  shown = source.value;
  if (power && memory !== null) {
    shown = memory;
    try {
      board = new Board(memory, inputs);
    } catch (e) {
      failure = toError(e);
    }
  }
  drawCode();
  drawReport();
  refresh();
}

/** Um erro durante a simulação (laço sem fim, índice fora) desliga a placa. */
function guard(action: (b: Board) => void): void {
  if (!board) return;
  try {
    action(board);
  } catch (e) {
    failure = toError(e);
    board = null;
    setRunning(false);
    drawCode();
    drawReport();
  }
}

/* ---------- placa ---------- */

const SEGMENTS = [
  "M5 2h12l-2 3H7z", "M18 3v16l-3-2V6z", "M18 21v16l-3-3V23z", "M5 38h12l-2-3H7z",
  "M4 21v16l3-3V23z", "M4 3v16l3-2V6z", "M5 20l2-1.6h8l2 1.6-2 1.6H7z",
];

function drawOutputs(out: Outputs): void {
  $("#hex").innerHTML = [3, 2, 1, 0]
    .map((d) => `<svg viewBox="0 0 24 40">${SEGMENTS.map((p, s) => `<path class="${out.seg[d][s] ? "on" : ""}" d="${p}"/>`).join("")}<circle class="${out.dp[d] ? "on" : ""}" cx="21.5" cy="37" r="2"/></svg>`)
    .join("");
  $("#hex").setAttribute("aria-label", `HEX3 a HEX0: ${[3, 2, 1, 0].map((d) => (glyph(out.seg[d]) === " " ? "apagado" : glyph(out.seg[d]))).join(", ")}`);
  const leds = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
  $("#leds").innerHTML = leds.map((i) => `<i class="${out.led[i] ? "on" : ""}" title="LEDG${i}"></i>`).join("");
  $("#lcd").hidden = !out.lcd;
  $("#lcd").textContent = out.lcd?.join("\n") ?? "";
  const lit = leds.filter((i) => out.led[i]);
  $("#leds").setAttribute("aria-label", lit.length ? `Acesos: ${lit.join(", ")}` : "Todos apagados");
}

let previous = "";
function refresh(): void {
  const out = board ? board.outputs() : emptyOutputs();
  const key = JSON.stringify([inputs, out]);
  if (key !== previous) {
    previous = key;
    drawOutputs(out);
    view?.mostrar(inputs, out);
  }
  drawClock();
}

function apply(): void {
  drawPins();
  guard((b) => b.set(inputs));
  refresh();
}

/** Muda um contato; com repique, ele treme antes de firmar. */
function contact(list: boolean[], i: number, value: boolean): void {
  if (list[i] === value) return;
  if ($<HTMLInputElement>("#bounce").checked) {
    const shakes = 2 * (1 + Math.floor(Math.random() * 3));
    for (let k = 0; k < shakes; k++) {
      list[i] = k % 2 === 0 ? value : !value;
      guard((b) => b.set(inputs));
    }
  }
  list[i] = value;
  apply();
}

const toggle = (i: number) => contact(inputs.sw, i, !inputs.sw[i]);
const press = (i: number, down: boolean) => contact(inputs.btn, i, down);

const pins = $(".pins");
pins.innerHTML =
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
    .map((i) => `<button type="button" data-sw="${i}" aria-pressed="false" title="Tecla ${i}"><b>SW${i}</b><span class="lever"></span><small>${SW_PINS[i]}</small></button>`)
    .join("") +
  "<i></i>" +
  [2, 1, 0]
    .map((i) => `<button type="button" data-btn="${i}" aria-pressed="false" title="Segure. Tecla ${"ASD"[i]}"><b>BUTTON${i}</b><span class="cap-btn"></span><small>${BUTTON_PINS[i]}</small></button>`)
    .join("");

function drawPins(): void {
  pins.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
    const on = b.dataset.sw ? inputs.sw[+b.dataset.sw] : inputs.btn[+b.dataset.btn!];
    b.setAttribute("aria-pressed", String(on));
  });
}

pins.addEventListener("click", (e) => {
  const key = (e.target as Element).closest<HTMLButtonElement>("button[data-sw]");
  if (key) toggle(+key.dataset.sw!);
});
pins.querySelectorAll<HTMLButtonElement>("button[data-btn]").forEach((key) => {
  const i = +key.dataset.btn!;
  key.addEventListener("pointerdown", (e) => {
    key.setPointerCapture(e.pointerId);
    press(i, true);
  });
  for (const end of ["pointerup", "pointercancel", "blur"]) key.addEventListener(end, () => press(i, false));
  key.addEventListener("keydown", (e) => (e.key === " " || e.key === "Enter") && press(i, true));
  key.addEventListener("keyup", (e) => (e.key === " " || e.key === "Enter") && press(i, false));
});

const typing = (e: Event) => e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
document.addEventListener("keydown", (e) => {
  if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const button = ["a", "s", "d"].indexOf(e.key.toLowerCase());
  if (/^[0-9]$/.test(e.key)) toggle(+e.key);
  else if (button >= 0) press(button, true);
});
document.addEventListener("keyup", (e) => {
  const button = ["a", "s", "d"].indexOf(e.key.toLowerCase());
  if (button >= 0 && !typing(e)) press(button, false);
});

/* ---------- clock ---------- */

let timer = 0;
let rate = 0;
let owed = 0;

function drawClock(): void {
  const has = !!board?.hasClock;
  $<HTMLButtonElement>("#run").disabled = $<HTMLButtonElement>("#step").disabled = !has;
  $<HTMLSelectElement>("#speed").disabled = !has;
  const total = board?.cycles ?? 0;
  let text = "Este código não usa o pino G21.";
  if (has) {
    text = `${total.toLocaleString("pt-BR")} ${total === 1 ? "ciclo" : "ciclos"} (${seconds(total / 5e7)} na placa real)`;
    if (timer && rate) text += `, ${Math.round(rate / 1000).toLocaleString("pt-BR")} mil/s`;
  }
  $("#clock-state").textContent = text;
}

const seconds = (s: number) => {
  const [value, unit] = s >= 1 ? [s, "s"] : s >= 1e-3 ? [s * 1e3, "ms"] : [s * 1e6, "µs"];
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${unit}`;
};

/** Anda o clock em fatias curtas, deixando a página livre entre elas. */
function slice(): void {
  if (document.hidden) return;
  const speed = +$<HTMLSelectElement>("#speed").value;
  const start = performance.now();
  let done = 0;
  guard((b) => {
    if (speed) {
      owed += speed / 20;
      const n = Math.floor(owed);
      owed -= n;
      if (n) b.tick(n);
      done = n;
    } else
      do {
        b.tick(250);
        done += 250;
      } while (done < 25_000 && performance.now() - start < 20);
  });
  rate = speed ? 0 : done * 20;
  refresh();
}

function setRunning(on: boolean): void {
  clearInterval(timer);
  timer = on ? window.setInterval(slice, 50) : 0;
  owed = 0;
  const run = $("#run");
  run.setAttribute("aria-pressed", String(on));
  run.textContent = on ? "Pausar clock" : "Ligar clock";
  drawClock();
}

$("#run").addEventListener("click", () => setRunning(!timer));
$("#step").addEventListener("click", () => {
  setRunning(false);
  guard((b) => b.tick(1));
  refresh();
});

/* ---------- arquivo, link, exemplos ---------- */

function save(): void {
  // O link compartilhado vale até o código mudar; senão recarregar a página desfaria a mudança.
  const shared = sharedCode();
  if (shared !== null && shared !== source.value) history.replaceState(null, "", location.pathname + location.search);
  try {
    localStorage.setItem(STORE, source.value);
  } catch {
    /* sem armazenamento, só não lembra */
  }
}

/** Código que veio no endereço; null sem link ou com link quebrado. */
function sharedCode(): string | null {
  try {
    return codeFromHash(location.hash);
  } catch {
    return null;
  }
}

function hint(text: string): void {
  $("#hint").textContent = text;
}

const select = $<HTMLSelectElement>("#example");
select.innerHTML = '<option value="">seu código</option>' + EXAMPLES.map((e) => `<option value="${e.id}">${e.name}</option>`).join("");

function open(code: string): void {
  setRunning(false);
  source.value = code;
  source.scrollTop = 0;
  const example = EXAMPLES.find((e) => e.code === code);
  select.value = example?.id ?? "";
  $("#example-hint").textContent = example?.hint ?? "";
  // Em PROG a FPGA continua com o que já roda; o novo código só vai para a flash.
  if (!prog) board = null;
  flashed = null;
  load();
  drawPlanner();
}

select.addEventListener("change", () => {
  const example = EXAMPLES.find((e) => e.id === select.value);
  if (!example) return;
  const mine = source.value.trim() !== "" && !EXAMPLES.some((e) => e.code === source.value);
  if (mine && !confirm("Trocar pelo exemplo apaga o seu código. Continuar?")) {
    select.value = "";
    return;
  }
  open(example.code);
});

source.addEventListener("input", () => {
  drawCode();
  save();
});
source.addEventListener("scroll", syncScroll);
source.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    load();
  }
});
$("#load").addEventListener("click", load);
$("#report").addEventListener("click", (e) => {
  const go = (e.target as Element).closest<HTMLElement>("[data-line]");
  if (!go) return;
  showPlanner(false);
  const lines = source.value.split("\n");
  const n = +go.dataset.line!;
  const start = lines.slice(0, n - 1).join("\n").length + (n > 1 ? 1 : 0);
  source.focus();
  source.setSelectionRange(start, start + (lines[n - 1]?.length ?? 0));
  source.scrollTop = Math.max(0, (n - 4) * 19);
});

const file = $<HTMLInputElement>("#file");
$("#open").addEventListener("click", () => file.click());
file.addEventListener("change", async () => {
  const picked = file.files?.[0];
  if (!picked) return;
  if (picked.size > 200_000) hint("Arquivo grande demais para um código VHDL de aula.");
  else open((await picked.text()).replace(/\r/g, ""));
  file.value = "";
});
$("#save").addEventListener("click", () => {
  download("aula.vhd", "text/plain", source.value);
});
$("#share").addEventListener("click", async () => {
  const url = `${location.href.split("#")[0]}${hashFromCode(source.value)}`;
  try {
    await navigator.clipboard.writeText(url);
    hint("Link copiado. O código vai dentro do próprio endereço.");
  } catch {
    history.replaceState(null, "", url);
    hint("Não deu para copiar. O link está na barra de endereço.");
  }
});

function initialCode(): string {
  try {
    const shared = codeFromHash(location.hash);
    if (shared !== null) return shared;
    const saved = localStorage.getItem(STORE);
    if (saved) return saved;
  } catch {
    hint("Não deu para ler o código salvo ou o link. Abrindo um exemplo.");
  }
  return EXAMPLES[0].code;
}

/* ---------- pin planner ---------- */

const planner = $("#planner");
const PIN_GROUPS: [string, [string, string][]][] = [
  ["Chaves", SW_PINS.map((p, i) => [p, `SW${i}`])],
  ["Botões", BUTTON_PINS.map((p, i) => [p, `BUTTON${i}`])],
  ["LEDs", LED_PINS.map((p, i) => [p, `LEDG${i}`])],
  ...HEX_PINS.map((list, d): [string, [string, string][]] => [`HEX${d}`, [...list.map((p, s): [string, string] => [p, `segmento ${"abcdefg"[s]}`]), [DP_PINS[d], "ponto"]]]),
  ["Clock", [[CLOCK_PIN, "CLOCK_50"]]],
  ["LCD", LCD_PINS.map((p, i): [string, string] => [p, LCD_NAMES[i]])],
];

function pinOptions(current: string): string {
  const known = PIN_GROUPS.some(([, list]) => list.some(([p]) => p === current));
  const other = current && !known ? `<option selected>${escape(current)}</option>` : "";
  return `<option value="">sem pino</option>${other}` + PIN_GROUPS.map(([name, list]) =>
    `<optgroup label="${name}">${list.map(([p, label]) => `<option value="${p}"${p === current ? " selected" : ""}>${p} · ${label}</option>`).join("")}</optgroup>`).join("");
}

function drawPlanner(): void {
  if (planner.hidden) return;
  const design = readDesign(source.value);
  planner.innerHTML = design
    ? `<table><thead><tr><th>Sinal</th><th>Direção</th><th>Pino</th></tr></thead><tbody>${design.ports.flatMap((p) =>
        p.bits.map((b, k) => {
          const name = escape(b.idx === null ? p.name : `${p.name}(${b.idx})`);
          return `<tr><th scope="row">${name}</th><td>${p.mode === "in" ? "entrada" : "saída"}</td><td><select data-port="${escape(p.name)}" data-bit="${k}" aria-label="Pino de ${name}">${pinOptions(b.pin ?? "")}</select></td></tr>`;
        })).join("")}</tbody></table>`
    : '<p>Escreva uma entity com port para atribuir os pinos.</p>';
}

planner.addEventListener("change", (e) => {
  const select = e.target as HTMLSelectElement;
  const { port, bit } = select.dataset;
  source.value = setPin(source.value, port!, +bit!, select.value);
  drawCode();
  save();
  drawPlanner();
  planner.querySelector<HTMLSelectElement>(`select[data-port="${port}"][data-bit="${bit}"]`)?.focus();
});

function showPlanner(on: boolean): void {
  planner.hidden = !on;
  $(".code").hidden = on;
  $("#tab-code").setAttribute("aria-pressed", String(!on));
  $("#tab-pins").setAttribute("aria-pressed", String(on));
  drawPlanner();
}
$("#tab-code").addEventListener("click", () => showPlanner(false));
$("#tab-pins").addEventListener("click", () => showPlanner(true));
$("#mode").addEventListener("click", toggleMode);
$("#power").addEventListener("click", togglePower);

/* ---------- placa 3D ---------- */

const holder = $("#board3d");
document.querySelectorAll<HTMLButtonElement>(".cameras [data-view]").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".cameras [data-view]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    view?.vista(b.dataset.view as View);
  }),
);
$("#names").addEventListener("click", (e) => {
  const button = e.currentTarget as HTMLElement;
  const on = button.getAttribute("aria-pressed") !== "true";
  button.setAttribute("aria-pressed", String(on));
  view?.nomes(on);
});

drawPins();
open(initialCode());

import("./board3d/index.ts")
  .then(({ Board3D }) => {
    holder.textContent = "";
    view = new Board3D(holder, { chave: toggle, botao: press, modo: toggleMode, energia: togglePower });
    view.modo(prog);
    if (!power) view.energia(false);
    previous = "";
    refresh();
    hint("Botão esquerdo mexe nas peças, direito gira a placa, rolagem aproxima. Teclado: 0 a 9, A, S, D.");
  })
  .catch(() => {
    holder.innerHTML = '<p class="loading">Este navegador não conseguiu desenhar a placa em 3D. As chaves, os botões e as saídas abaixo funcionam do mesmo jeito.</p>';
  });
