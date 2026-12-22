/**
 * As peças da vista Placa, vistas de cima. Cada peça fica em pé, com volume: as pernas sobem das
 * ilhas até o corpo. Luz vinda de cima à esquerda, sombra chapada no chão e nada que se mova.
 */
import { BAND, bands, type Placed } from "../engine/protoboard.ts";
import type { Solution } from "../engine/types.ts";
import { formatValue } from "../engine/units.ts";
import { INFO } from "./symbols.ts";

/** Corrente a partir da qual o LED é desenhado aceso. */
const LIT = 1e-4;

export const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;

const isLit = (part: Placed, solution: Solution | null) => part.kind === "LED" && Math.abs(solution?.parts[part.id]?.i ?? 0) > LIT;

const dot = (cx: number, cy: number, r: number, fill: string, extra = "") => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra}/>`;
const box = (x: number, y: number, w: number, h: number, rx: number, fill: string, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${extra}/>`;
const line = (d: string, color: string, width: number, extra = "") => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${extra}/>`;
const SHADE = "#04122a";
const shadow = (x: number, y: number, w: number, h: number, rx: number) => box(x, y + 3, w, h, rx, SHADE, ' opacity=".45"');

/** Luz do LED aceso: um halo macio por cima de tudo, para nenhuma trilha ou rótulo cortar a borda. */
export function glow(part: Placed, mid: number, cy: number, solution: Solution | null): string {
  return isLit(part, solution) ? dot(mid, cy - 34, 40, "url(#luz-led)", ' pointer-events="none"') : "";
}

const oval = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = "") => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"${extra}/>`;
const floor = (mid: number, cy: number, rx: number) => oval(mid + 3, cy - 3, rx, 4.5, SHADE, ' opacity=".32"');
/** Terminal de metal: traço escuro por baixo e um brilho por cima, para parecer redondo. */
const wireLeg = (d: string) => line(d, "#7d8796", 4) + line(d, "#dbe2ec", 1.8);
/** Pernas dobradas: sobem da ilha e entram no corpo deitado, na altura `y`. */
function bent(xa: number, xb: number, cy: number, y: number, inner: number): string {
  const mid = (xa + xb) / 2;
  return [xa, xb].map((x) => {
    const toward = x < mid ? 1 : -1;
    return wireLeg(`M${x} ${cy}V${y + 7}Q${x} ${y} ${x + toward * 7} ${y}H${mid - toward * inner}`);
  }).join("");
}
/** Duas pernas quase retas, para as peças que ficam em pé. */
const straight = (xa: number, xb: number, cy: number, y: number, gap: number) => {
  const mid = (xa + xb) / 2;
  return [xa, xb].map((x) => {
    const side = x < mid ? -1 : 1;
    return wireLeg(`M${x} ${cy}Q${mid + side * gap} ${cy - 2} ${mid + side * gap} ${y}`);
  }).join("");
};
/** Volume de um cilindro deitado: luz no alto e penumbra embaixo. */
const roll = (x: number, y: number, w: number, h: number) =>
  box(x, y + h * 0.14, w, h * 0.16, 2, "#fff", ' opacity=".55"') + box(x, y + h * 0.66, w, h * 0.34, 3, "#000", ' opacity=".2"');

/** LED de 5 mm em pé: aba com o lado chato no cátodo, corpo e cúpula. */
function led(mid: number, cy: number, dir: number, lit: boolean): string {
  const top = cy - 44, base = cy - 14, r = 14;
  const body = `M${mid - r} ${base}V${top + r}A${r} ${r} 0 0 1 ${mid + r} ${top + r}V${base}Z`;
  const flat = mid + dir * (r + 1);
  return oval(mid, base + 3, r + 4, 5, lit ? "#a81d14" : "#5f2022") +
    oval(mid, base, r + 4, 5, lit ? "#e8382a" : "#8a3032") + line(`M${flat} ${base - 4}V${base + 6}`, SHADE, 2.5) +
    `<path d="${body}" fill="${lit ? "#ff4a36" : "#a23a3c"}"/>` +
    box(mid + 4, top + 10, 10, base - top - 10, 0, "#000", ' opacity=".18"') +
    // A armação de metal que se vê por dentro do plástico.
    line(`M${mid - 5} ${base}V${top + 17}h4M${mid + 5} ${base}V${top + 21}h-6`, lit ? "#fff3d6" : "#d79a98", 2) +
    (lit ? oval(mid, top + 17, 6, 5, "#fff6e8") : "") +
    line(`M${mid - 9} ${base - 6}V${top + 14}Q${mid - 9} ${top + 5} ${mid - 1} ${top + 4}`, "#fff", 2.6, ` opacity="${lit ? 0.9 : 0.55}"`);
}

/** Resistor axial de filme: corpo com as pontas mais grossas e as faixas que dizem o valor. */
function resistor(mid: number, cy: number, half: number, ohms: number, tolerance?: number): string {
  const [l, r, y] = [mid - half, mid + half, cy - 24];
  const code = bands(ohms, tolerance) ?? [];
  // Com 20% não há faixa de tolerância: a última é o multiplicador e fica junto das outras.
  const banded = code.length === bands(ohms)?.length;
  const inner = code.length - (banded ? 2 : 1);
  const paint = code.map((band, i) => {
    const last = banded && i === code.length - 1;
    // A primeira faixa fica numa ponta; a tolerância, na outra, afastada das demais.
    const x = i === 0 ? l + 5 : last ? r - 10 : l + 16 + (i - 1) * (inner > 2 ? 8 : 10);
    const h = i === 0 || last ? 12 : 9.5;
    return `<rect data-band="${band}" x="${x}" y="${y - h}" width="5" height="${h * 2}" fill="${BAND[band]}"/>`;
  }).join("");
  const waist = half * 2 - 28;
  const outline = `M${l + 4} ${y - 12.5}h7c3 0 2 3 4 3h${waist - 2}c2 0 1-3 4-3h7c3 0 4 3 4 7v11c0 4-1 7-4 7h-7c-3 0-2-3-4-3h${2 - waist}c-2 0-1 3-4 3h-7c-3 0-4-3-4-7v-11c0-4 1-7 4-7z`;
  return `<path d="${outline}" fill="#e3c894"/>${paint}` +
    // Volume por cima das faixas, para elas parecerem pintadas em volta do corpo.
    roll(l + 2, y - 11, half * 2 - 4, 22) +
    `<path d="${outline}" fill="none" stroke="#8d7248"/>`;
}

/** Diodo retificador: cilindro preto com a faixa prateada no cátodo. */
function diode(mid: number, cy: number, dir: number): string {
  const y = cy - 24;
  return box(mid - 22, y - 11, 44, 22, 5, "#23272f", ' stroke="#05070a"') +
    box(mid + dir * 13 - 4, y - 10.5, 8, 21, 0, "#d5dae1") +
    roll(mid - 20, y - 10, 40, 20);
}

/** Cilindro em pé visto um pouco de cima. */
const can = (mid: number, top: number, bottom: number, r: number, side: string, lid: string) =>
  `<path d="M${mid - r} ${top}V${bottom}A${r} 5.5 0 0 0 ${mid + r} ${bottom}V${top}Z" fill="${side}"/>` +
  box(mid + r * 0.35, top + 3, r * 0.65, bottom - top - 1, 0, "#000", ' opacity=".28"') +
  box(mid - r + 3, top + 4, 3, bottom - top - 4, 1.5, "#fff", ' opacity=".35"') +
  oval(mid, top, r, 5.5, lid);

/** Código de três algarismos impresso nos capacitores, em picofarads (104 = 100 nF). */
export function capCode(farads: number): string {
  const pf = farads * 1e12;
  if (!(pf >= 10) || pf >= 1e11) return "";
  let power = Math.floor(Math.log10(pf)) - 1;
  let digits = Math.round(pf / 10 ** power);
  if (digits === 100) [digits, power] = [10, power + 1];
  return `${digits}${power}`;
}

/** Capacitor: disco cerâmico nos valores pequenos, eletrolítico em lata a partir de 1 µF. */
function capacitor(mid: number, cy: number, dir: number, farads: number): string {
  if (farads < 1e-6) {
    const y = cy - 29;
    return oval(mid + 2, y + 1.5, 17, 17, "#9a5a10") + oval(mid, y, 17, 17, "#eea336") +
      line(`M${mid - 11} ${y - 7}A13 13 0 0 1 ${mid - 2} ${y - 13}`, "#fff", 2.4, ' opacity=".6"') +
      `<text x="${mid}" y="${y + 4}" class="stamp">${capCode(farads)}</text>`;
  }
  const top = cy - 50;
  // A faixa clara com o sinal de menos marca o lado negativo.
  const stripe = mid + dir * 7 - 4;
  return can(mid, top, cy - 10, 16, "#1f4f9e", "#cfd5dd") +
    box(stripe, top + 4, 8, cy - top - 13, 0, "#d9e2f2") + line(`M${stripe + 2} ${top + 14}h4M${stripe + 2} ${top + 26}h4`, "#1f4f9e", 1.8) +
    line(`M${mid - 8} ${top}H${mid + 8}M${mid} ${top - 3}V${top + 3}`, "#7d8796", 1.3);
}

/** Indutor de tambor: fio de cobre esmaltado entre duas abas de ferrite. */
function inductor(mid: number, cy: number): string {
  const top = cy - 46, bottom = cy - 14;
  const turns = Array.from({ length: 5 }, (_, i) => `M${mid - 12} ${top + 9 + i * 5}q12 5 24 0`).join("");
  return can(mid, bottom - 3, bottom + 2, 17, "#2c313b", "#454c58") +
    box(mid - 12, top + 4, 24, bottom - top - 7, 0, "#b85f22") + line(turns, "#f0a060", 2) +
    box(mid + 5, top + 4, 7, bottom - top - 7, 0, "#000", ' opacity=".25"') +
    can(mid, top, top + 5, 17, "#2c313b", "#525a68") + oval(mid, top, 6, 2, "#20242c");
}

/** Chave: caixa de metal com a alavanca; inclinada para o I, o circuito fecha. */
function slide(mid: number, cy: number, closed: boolean): string {
  const tip = mid + (closed ? 11 : -11);
  return box(mid - 22, cy - 27, 44, 7, 2, "#e4e8ee") + box(mid - 22, cy - 20, 44, 13, 2, "#98a1ae", ' stroke="#5c6572"') +
    box(mid - 14, cy - 26, 28, 4, 2, "#141821") +
    line(`M${mid} ${cy - 24}L${tip} ${cy - 44}`, "#aeb6c2", 8) + line(`M${mid - 1} ${cy - 25}L${tip - 1} ${cy - 43}`, "#f4f6f9", 2.5) +
    dot(tip, cy - 45, 5.5, closed ? "#4fd8ff" : "#f4f6f9", ' stroke="#5c6572"');
}

/** Módulo de fonte no meio da placa (a principal fica no borne da beirada). */
function moduleSource(mid: number, cy: number, dir: number, kind: "V" | "I" | "AC" | "SQ"): string {
  const y = cy - 21;
  const inner =
    kind === "I" ? line(`M${mid - dir * 5} ${y}H${mid + dir * 5}M${mid + dir * 1} ${y - 4}L${mid + dir * 5} ${y}L${mid + dir * 1} ${y + 4}`, "#fff", 1.8)
    : kind === "AC" ? line(`M${mid - 6} ${y}c2-7 4-7 6 0s4 7 6 0`, "#fff", 1.8)
    : line(`M${mid - 3.5} ${y}h7M${mid} ${y - 3.5}v7`, "#fff", 1.8);
  return box(mid - 24, cy - 40, 48, 9, 3, "#3a4150") + box(mid - 24, cy - 33, 48, 26, 4, "#171a21", ' stroke="#8ea6cf"') +
    dot(mid, y, 9, "#2b313d", ' stroke="#c9d0da"') + inner +
    // Em alternada não há polo fixo: os dois bornes levam o til.
    line(kind === "AC" ? [-18, 18].map((dx) => `M${mid + dx - 4} ${y + 1}c1.5-4 2.5-4 4-1s2.5 3 4-1`).join("") : `M${mid - dir * 18 - 3} ${y}h6M${mid - dir * 18} ${y - 3}v6M${mid + dir * 18 - 3} ${y}h6`, "#c9d0da", 1.5);
}

/** Bulbo, tubo do fusível, disco do LDR, gota do NTC e o zener de vidro. */
function extra(kind: "LA" | "FU" | "LDR" | "NTC" | "ZD", mid: number, cy: number, dir: number, lit: boolean): string {
  const y = cy - 24;
  if (kind === "LA") return (lit ? dot(mid, cy - 38, 24, "#ffd86b", ' opacity=".35"') : "") +
    dot(mid, cy - 38, 15, lit ? "#ffe9a8" : "#cfe0f2", ' stroke="#8a93a3"') + line(`M${mid - 6} ${cy - 24}V${cy - 40}l3 5 3-8 3 8 3-5V${cy - 24}`, lit ? "#c26a00" : "#5b6472", 1.5) +
    line(`M${mid - 10} ${cy - 43}a11 11 0 0 1 7-7`, "#fff", 2.4) + can(mid, cy - 24, cy - 11, 9, "#aab2bf", "#c9d0da") + line(`M${mid - 9} ${cy - 18}q9 4 18 0M${mid - 9} ${cy - 13}q9 4 18 0`, "#5c6572", 1.4);
  if (kind === "FU") return box(mid - 22, y - 9, 44, 18, 6, "#dce9f7", ' opacity=".55" stroke="#eef6ff"') + line(`M${mid - 14} ${y}q7-6 14 0t14 0`, "#4a515d", 1.6) +
    box(mid - 25, y - 10, 11, 20, 2, "#c9d0da", ' stroke="#6d7684"') + box(mid + 14, y - 10, 11, 20, 2, "#c9d0da", ' stroke="#6d7684"') + line(`M${mid - 14} ${y - 6}H${mid + 14}`, "#fff", 2, ' opacity=".8"');
  if (kind === "LDR") return oval(mid + 2, cy - 29, 17, 15, "#8a5a22") + oval(mid, cy - 30, 17, 15, "#e3ad66") + line(`M${mid - 9} ${cy - 38}h16v5h-14v5h16v5h-16`, "#8a2f14", 2.2);
  if (kind === "NTC") return oval(mid + 2, cy - 28, 13, 14, "#16402c") + oval(mid, cy - 29, 13, 14, "#35835e") + line(`M${mid - 8} ${cy - 35}a10 10 0 0 1 7-6`, "#fff", 2, ' opacity=".6"') + `<text x="${mid}" y="${cy - 25}" class="mark">t°</text>`;
  return box(mid - 16, y - 8, 32, 16, 7, "#e06a2c", ' stroke="#8a3a10"') + box(mid + dir * 8 - 2.5, y - 8, 5, 16, 0, "#15181f") + roll(mid - 14, y - 7, 28, 14);
}

/** Aparelho de medida de encaixar na placa: visor com a leitura. */
function meter(mid: number, cy: number, kind: "VM" | "AM", reading: string): string {
  return box(mid - 30, cy - 52, 60, 42, 5, "#e0a020", ' stroke="#8a5f0c"') + box(mid - 25, cy - 47, 50, 20, 2, "#0c1a12") +
    `<text x="${mid}" y="${cy - 33}" class="mark" style="font-size:11px;fill:#7dffa8">${reading}</text>` +
    `<text x="${mid}" y="${cy - 14}" class="mark" style="fill:#2a1c00">${kind === "VM" ? "V" : "A"}</text>`;
}

/** Transistor TO-92: corpo preto com a frente chata. Amplificador: chip visto em perspectiva. */
function three(part: Placed, xs: number[], cy: number): string {
  const [left, , right] = [...xs].sort((p, q) => p - q);
  const mid = (left + right) / 2;
  const legs = xs.map((x) => wireLeg(`M${x} ${cy}Q${mid + (x - mid) * 0.3} ${cy - 4} ${mid + (x - mid) * 0.3} ${cy - 16}`)).join("");
  if (part.kind === "POT") {
    const angle = (((part.limits?.pos ?? 50) / 100) * 270 - 135) * (Math.PI / 180);
    return xs.map((x) => wireLeg(`M${x} ${cy}V${cy - 20}`)).join("") + box(left - 7, cy - 50, right - left + 14, 36, 4, "#2560b8", ' stroke="#0d2f66"') +
      dot(mid, cy - 32, 13, "#e8ebf0", ' stroke="#6d7684"') + line(`M${mid} ${cy - 32}l${(10 * Math.sin(angle)).toFixed(1)} ${(-10 * Math.cos(angle)).toFixed(1)}`, "#1d2026", 3);
  }
  if (part.kind === "OP") {
    const pins = xs.map((x) => wireLeg(`M${x} ${cy}V${cy - 22}`)).join("");
    return pins + box(left - 9, cy - 46, right - left + 18, 12, 3, "#343b48") + box(left - 9, cy - 36, right - left + 18, 22, 3, "#15181f", ' stroke="#05070a"') +
      dot(left - 1, cy - 40, 2.6, "#8d96a4") + `<text x="${mid}" y="${cy - 21}" class="mark">${part.id}</text>`;
  }
  return legs + `<path d="M${mid - 17} ${cy - 16}V${cy - 40}A17 8 0 0 1 ${mid + 17} ${cy - 40}V${cy - 16}Z" fill="#1d2026" stroke="#05070a"/>` +
    oval(mid, cy - 40, 17, 7, "#39404d") + box(mid - 14, cy - 34, 28, 18, 1, "#2a2f39") +
    `<text x="${mid}" y="${cy - 21}" class="mark">${part.kind}</text>`;
}

export function drawPart(part: Placed, xa: number, xb: number, cy: number, solution: Solution | null, selected: string | null, level?: string, xc?: number): string {
  const xs = xc === undefined ? [xa, xb] : [xa, xb, xc];
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  const mid = (lo + hi) / 2;
  const span = hi - lo;
  const dir = xa < xb ? 1 : -1;
  const value =
    part.kind === "S" ? (part.value ? "fechada" : "aberta")
    : part.kind === "NPN" || part.kind === "PNP" ? `β ${part.value}`
    : part.kind === "VM" ? formatValue(Math.abs(solution?.parts[part.id]?.v ?? 0), "V")
    : part.kind === "AM" ? formatValue(Math.abs(solution?.parts[part.id]?.i ?? 0), "A")
    : part.kind === "OP" ? `±${formatValue(part.value, "V")}`
    : formatValue(part.value, INFO[part.kind].unit);
  const half = Math.min(29, span / 2 - 10);
  const body =
    xc !== undefined ? three(part, xs, cy)
    : part.kind === "R" ? bent(xa, xb, cy, cy - 24, half - 2) + resistor(mid, cy, half, part.value, part.limits?.tol)
    : part.kind === "D" ? bent(xa, xb, cy, cy - 24, 20) + diode(mid, cy, dir)
    : part.kind === "LED" ? straight(xa, xb, cy, cy - 14, 6) + led(mid, cy, dir, isLit(part, solution))
    : part.kind === "C" ? straight(xa, xb, cy, cy - 14, 6) + capacitor(mid, cy, dir, part.value)
    : part.kind === "L" ? straight(xa, xb, cy, cy - 12, 8) + inductor(mid, cy)
    : part.kind === "S" ? straight(xa, xb, cy, cy - 10, 12) + slide(mid, cy, !!part.value)
    : part.kind === "FU" || part.kind === "ZD" ? bent(xa, xb, cy, cy - 24, 14) + extra(part.kind, mid, cy, dir, false)
    : part.kind === "LA" || part.kind === "LDR" || part.kind === "NTC"
      ? straight(xa, xb, cy, cy - 18, 5) + extra(part.kind, mid, cy, dir, part.kind === "LA" && Math.abs(solution?.parts[part.id]?.p ?? 0) > 0.05)
    : part.kind === "VM" || part.kind === "AM" ? straight(xa, xb, cy, cy - 12, 14) + meter(mid, cy, part.kind, value)
    : straight(xa, xb, cy, cy - 10, 14) + moduleSource(mid, cy, dir, part.kind as "V");

  // Serigrafia: a polaridade no chão da placa, ao lado das ilhas.
  const silk = (d: string) => `<path d="${d}" fill="none" style="stroke:var(--silk)" stroke-width="1.4"/>`;
  const pin = (x: number, name: string) => `<text x="${x - 13}" y="${cy + 17}" class="mark">${name}</text>`;
  const print =
    xc !== undefined ? (part.kind === "OP" ? pin(xc, "−") + pin(xb, "+") + pin(xa, "S") : part.kind === "POT" ? pin(xa, "1") + pin(xc, "2") + pin(xb, "3") : pin(xa, "C") + pin(xc, "B") + pin(xb, "E"))
    : part.kind === "LED" || part.kind === "D" || (part.kind === "C" && part.value >= 1e-6) ? silk(`M${xa - 15} ${cy}h6M${xa - 12} ${cy - 3}v6`)
    // Marcas universais: 0 do lado aberto, I do lado fechado.
    : part.kind === "S" ? silk(`${ring(mid - 9, cy + 9, 2.6)}M${mid + 9} ${cy + 6}v6`)
    : "";

  // Diodo e LED têm a queda direta nas propriedades: na placa basta o nome. O texto fica abaixo das ilhas.
  const plain = part.kind === "D" || part.kind === "LED";
  const text = (dy: number, content: string) => `<text x="${mid}" y="${cy + dy}" class="label">${content}</text>`;
  // Peça curta leva nome e valor em duas linhas, para caber entre as trilhas.
  const beside = (dx: number, anchor: string, content: string) => `<text x="${mid + dx}" y="${cy + 34}" class="label" style="text-anchor:${anchor}">${content}</text>`;
  const caption = xc !== undefined ? beside(-8, "end", part.id) + beside(8, "start", value) : plain ? text(27, part.id) : span < 80 ? text(25, part.id) + text(41, value) : text(27, `${part.id} ${value}`);
  const state = `${part.id === selected ? " on" : ""}${level ? ` ${level}` : ""}`;
  const pads = xs.map((x) => dot(x, cy, 4.5, "#dbe0e8") + dot(x - 1.3, cy - 1.3, 1.4, "#fff")).join("");
  return `<g class="pick${state}" data-id="${part.id}" tabindex="0" role="button" aria-label="${INFO[part.kind].name} ${part.id}, ${value}">` +
    `<rect class="court" x="${lo - 12}" y="${cy - 58}" width="${span + 24}" height="104" rx="9"/>` +
    `${floor(mid, cy, Math.min(26, span / 2 - 4))}${print}${body}${pads}${caption}</g>`;
}

/** Borne de parafuso da fonte principal, soldado na beirada da placa, centrado em `mid`. */
export function terminalBlock(mid: number, reading: string, id: string, alternating: boolean): string {
  const screw = (cy: number) =>
    dot(72, cy, 9, "#05070a") + dot(72, cy, 7, "#c9d0da") + line(`M68 ${cy + 3.5}L76 ${cy - 3.5}`, "#454d59", 2.5) + line(`M67 ${cy - 2}A5.4 5.4 0 0 1 70 ${cy - 5}`, "#fff", 1.4);
  return `<rect class="court" x="14" y="${mid - 50}" width="76" height="100" rx="6"/>` +
    shadow(20, mid - 44, 64, 88, 5) +
    box(20, mid - 44, 64, 88, 5, "#15181f", ' stroke="#8ea6cf"') +
    box(78, mid - 38, 6, 16, 1, "#05070a") + box(78, mid + 22, 6, 16, 1, "#05070a") +
    line(`M25 ${mid - 40}H79`, "#fff", 1.5, ' opacity=".3"') +
    screw(mid - 30) + screw(mid + 30) +
    `<text x="46" y="${mid - 25}" class="mark">${alternating ? "~" : "+"}</text><text x="46" y="${mid + 35}" class="mark">${alternating ? "~" : "−"}</text>` +
    `<text x="52" y="${mid - 1}" class="label flat">${reading}</text><text x="52" y="${mid + 14}" class="supply small">${id}</text>`;
}
