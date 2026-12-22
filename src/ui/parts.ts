/**
 * As peças da vista Placa, vistas de cima. Regras do desenho: cor chapada, luz vinda de cima
 * (um filete claro no alto, um escuro embaixo), sombra deslocada sem desfoque e nada que se mova.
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
  return isLit(part, solution) ? dot(mid, cy, 36, "url(#luz-led)", ' pointer-events="none"') : "";
}

/** LED de 5 mm: aba com o lado chato no cátodo, cúpula e brilho do plástico. */
function led(mid: number, cy: number, dir: number, lit: boolean): string {
  const flat = mid + dir * 11;
  const flange = `M${flat} ${cy - 8.4}A14 14 0 1 ${dir > 0 ? 0 : 1} ${flat} ${cy + 8.4}Z`;
  return `<path d="${flange}" transform="translate(0 3)" fill="${SHADE}" opacity=".45"/>` +
    `<path d="${flange}" fill="${lit ? "#d92b1f" : "#7c2b29"}" stroke="${lit ? "#ff9a8c" : "#b25a55"}"/>` +
    dot(mid, cy, 10, lit ? "#ff4b37" : "#96393a") +
    // Aceso: a pastilha no centro, em dois degraus de luz. Apagado: só um ponto escuro.
    (lit ? dot(mid, cy, 6, "#ff8a6e") + dot(mid, cy, 3.2, "#fff6e8") : dot(mid, cy, 2.8, "#5f2225")) +
    line(`M${mid - 7} ${cy - 1.5}A7.2 7.2 0 0 1 ${mid - 1.5} ${cy - 7}`, "#fff", 2.2, ` opacity="${lit ? 0.95 : 0.55}"`);
}

/** Resistor axial de filme: corpo com as pontas mais grossas e as faixas que dizem o valor. */
function resistor(mid: number, cy: number, half: number, ohms: number, tolerance?: number): string {
  const [l, r] = [mid - half, mid + half];
  const code = bands(ohms, tolerance) ?? [];
  // Com 20% não há faixa de tolerância: a última é o multiplicador e fica junto das outras.
  const banded = code.length === bands(ohms)?.length;
  const inner = code.length - (banded ? 2 : 1);
  const paint = code.map((band, i) => {
    const last = banded && i === code.length - 1;
    // A primeira faixa fica numa ponta; a tolerância, na outra, afastada das demais.
    const x = i === 0 ? l + 5 : last ? r - 9.5 : l + 15 + (i - 1) * (inner > 2 ? 8 : 10);
    const h = i === 0 || last ? 9.5 : 7;
    return `<rect data-band="${band}" x="${x}" y="${cy - h}" width="4.5" height="${h * 2}" fill="${BAND[band]}"/>`;
  }).join("");
  const waist = half * 2 - 28;
  const outline = `M${l + 4} ${cy - 10}h6c3 0 2 2.5 4 2.5h${waist}c2 0 1-2.5 4-2.5h6c3 0 4 3 4 6v8c0 3-1 6-4 6h-6c-3 0-2-2.5-4-2.5h${-waist}c-2 0-1 2.5-4 2.5h-6c-3 0-4-3-4-6v-8c0-3 1-6 4-6z`;
  return `<path d="${outline}" transform="translate(0 3)" fill="${SHADE}" opacity=".45"/>` +
    `<path d="${outline}" fill="#dfc595"/>${paint}` +
    // Volume por cima das faixas, para elas parecerem pintadas em volta do corpo.
    line(`M${l + 4} ${cy - 6.5}H${l + 10}M${l + 15} ${cy - 4.5}H${r - 15}M${r - 10} ${cy - 6.5}H${r - 4}`, "#fff", 2, ' opacity=".5"') +
    line(`M${l + 4} ${cy + 7}H${l + 10}M${l + 15} ${cy + 5}H${r - 15}M${r - 10} ${cy + 7}H${r - 4}`, "#3a2408", 2.5, ' opacity=".28"') +
    `<path d="${outline}" fill="none" stroke="#8d7248"/>`;
}

/** Diodo retificador: cilindro preto, terminais com colarinho e a faixa prateada no cátodo. */
function diode(mid: number, cy: number, dir: number): string {
  const band = mid + dir * 13 - 3.5;
  return shadow(mid - 22, cy - 9, 44, 18, 4) +
    box(mid - 25, cy - 4, 50, 8, 2, "#8d96a4") +
    box(mid - 22, cy - 9, 44, 18, 4, "#1d2026", ' stroke="#05070a"') +
    box(band, cy - 8.5, 7, 17, 0, "#cfd4da") +
    line(`M${mid - 19} ${cy - 5}H${mid + 19}`, "#fff", 2, ' opacity=".25"');
}

/** Código de três algarismos impresso nos capacitores, em picofarads (104 = 100 nF). */
export function capCode(farads: number): string {
  const pf = farads * 1e12;
  if (!(pf >= 10) || pf >= 1e11) return "";
  let power = Math.floor(Math.log10(pf)) - 1;
  let digits = Math.round(pf / 10 ** power);
  if (digits === 100) [digits, power] = [10, power + 1];
  return `${digits}${power}`;
}

/** Capacitor de filme em caixa, com o código do valor impresso. */
function capacitor(mid: number, cy: number, farads: number): string {
  return shadow(mid - 14, cy - 11, 28, 22, 5) +
    box(mid - 14, cy - 11, 28, 22, 5, "#e9b23c", ' stroke="#8a6211"') +
    line(`M${mid - 9} ${cy - 7.5}H${mid + 9}`, "#fff", 2, ' opacity=".55"') +
    `<text x="${mid}" y="${cy + 4.5}" class="stamp">${capCode(farads)}</text>`;
}

/** Indutor: fio de cobre esmaltado enrolado num núcleo de ferrite. */
function inductor(mid: number, cy: number, half: number): string {
  const step = (half * 2 - 18) / 5;
  const turns = Array.from({ length: 6 }, (_, i) => mid - half + 9 + i * step);
  const wire = (dx: number, top: number, bottom: number) => turns.map((x) => `M${x - 2 + dx} ${cy + top}L${x + 2 + dx} ${cy + bottom}`).join("");
  return shadow(mid - half, cy - 8, half * 2, 16, 3) +
    box(mid - half, cy - 8, half * 2, 16, 3, "#3b414c", ' stroke="#12151a"') +
    line(wire(0, -9.5, 9.5), "#7a3d14", 5.5) +
    line(wire(0, -9.5, 9.5), "#e0894a", 3.5) +
    line(wire(-0.5, -8, -2), "#ffd2a6", 1.4);
}

/** Chave deslizante: a alavanca fica do lado do I quando fecha o circuito. */
function slide(mid: number, cy: number, closed: boolean): string {
  const knob = mid + (closed ? 1 : -17);
  return shadow(mid - 23, cy - 12, 46, 24, 3) +
    box(mid - 23, cy - 12, 46, 24, 3, "#c6ccd5", ' stroke="#6d7684"') +
    line(`M${mid - 19} ${cy - 9}H${mid + 19}`, "#fff", 1.6) +
    box(mid - 18, cy - 6.5, 36, 13, 2, "#10131a") +
    // O trecho livre da fenda mostra ciano quando a chave está ligada.
    (closed ? line(`M${mid - 13} ${cy}H${mid - 5}`, "#4fd8ff", 3) : "") +
    box(knob, cy - 8, 16, 16, 2, "#f6f7f9", ' stroke="#4a515d"') +
    line(`M${knob + 4.5} ${cy - 4}v8M${knob + 8} ${cy - 4}v8M${knob + 11.5} ${cy - 4}v8`, "#8a93a1", 1.5);
}

/** Módulo de fonte no meio da placa (a principal fica no borne da beirada). */
function moduleSource(mid: number, cy: number, dir: number, kind: "V" | "I" | "AC" | "SQ"): string {
  const inner =
    kind === "I" ? line(`M${mid - dir * 5} ${cy}H${mid + dir * 5}M${mid + dir * 1} ${cy - 4}L${mid + dir * 5} ${cy}L${mid + dir * 1} ${cy + 4}`, "#fff", 1.8)
    : kind === "AC" ? line(`M${mid - 6} ${cy}c2-7 4-7 6 0s4 7 6 0`, "#fff", 1.8)
    : line(`M${mid - 3.5} ${cy}h7M${mid} ${cy - 3.5}v7`, "#fff", 1.8);
  return shadow(mid - 24, cy - 12, 48, 24, 4) +
    box(mid - 24, cy - 12, 48, 24, 4, "#171a21", ' stroke="#8ea6cf"') +
    dot(mid, cy, 9, "#2b313d", ' stroke="#c9d0da"') + inner +
    // Em alternada não há polo fixo: os dois bornes levam o til.
    line(kind === "AC" ? [-18, 18].map((dx) => `M${mid + dx - 4} ${cy + 1}c1.5-4 2.5-4 4-1s2.5 3 4-1`).join("") : `M${mid - dir * 18 - 3} ${cy}h6M${mid - dir * 18} ${cy - 3}v6M${mid + dir * 18 - 3} ${cy}h6`, "#c9d0da", 1.5);
}

/** Peças simples da placa: bulbo, vidro do fusível, disco do LDR, gota do NTC e o zener de vidro. */
function extra(kind: "LA" | "FU" | "LDR" | "NTC" | "ZD", mid: number, cy: number, dir: number, lit: boolean): string {
  if (kind === "LA") return (lit ? dot(mid, cy, 19, "#ffd86b", ' opacity=".35"') : "") + dot(mid, cy, 12, lit ? "#ffe9a8" : "#cfd8e6", ' stroke="#8a93a3"') + line(`M${mid - 6} ${cy + 4}l4-8 4 8 4-8`, lit ? "#c26a00" : "#5b6472", 1.6);
  if (kind === "FU") return box(mid - 20, cy - 6, 40, 12, 4, "#dce7f2", ' opacity=".75"') + box(mid - 22, cy - 7, 8, 14, 2, "#c9d0da") + box(mid + 14, cy - 7, 8, 14, 2, "#c9d0da") + line(`M${mid - 14} ${cy}H${mid + 14}`, "#6b7280", 1.2);
  if (kind === "LDR") return dot(mid, cy, 12, "#d7a15a", ' stroke="#8a5a22"') + line(`M${mid - 7} ${cy - 5}h12v4h-10v4h12v4h-12`, "#7a2f14", 1.6);
  if (kind === "NTC") return dot(mid, cy, 10, "#2f6b4f", ' stroke="#8fd0ae"') + `<text x="${mid}" y="${cy + 3}" class="mark">t°</text>`;
  return box(mid - 15, cy - 7, 30, 14, 5, "#d9622b") + box(mid + dir * 7 - 2, cy - 7, 4, 14, 0, "#15181f");
}

export function drawPart(part: Placed, xa: number, xb: number, cy: number, solution: Solution | null, selected: string | null, level?: string): string {
  const mid = (xa + xb) / 2;
  const span = Math.abs(xb - xa);
  const dir = xa < xb ? 1 : -1;
  const value = part.kind === "S" ? (part.value ? "fechada" : "aberta") : formatValue(part.value, INFO[part.kind].unit);
  const half = Math.min(29, span / 2 - 10);
  const body =
    part.kind === "R" ? resistor(mid, cy, half, part.value, part.limits?.tol)
    : part.kind === "LED" ? led(mid, cy, dir, isLit(part, solution))
    : part.kind === "D" ? diode(mid, cy, dir)
    : part.kind === "C" ? capacitor(mid, cy, part.value)
    : part.kind === "L" ? inductor(mid, cy, half)
    : part.kind === "S" ? slide(mid, cy, !!part.value)
    : part.kind === "LA" || part.kind === "FU" || part.kind === "LDR" || part.kind === "NTC" || part.kind === "ZD"
      ? extra(part.kind, mid, cy, dir, part.kind === "LA" && Math.abs(solution?.parts[part.id]?.p ?? 0) > 0.05)
    : moduleSource(mid, cy, dir, part.kind as "V") // as de três terminais não chegam à placa;

  // Pegada em serigrafia: o contorno de cada peça e a marca de polaridade, sem tocar nas ilhas.
  const silk = (d: string) => `<path d="${d}" fill="none" style="stroke:var(--silk)" stroke-width="1.2"/>`;
  const brackets = (w: number, h: number) => `M${mid - w + 6} ${cy - h}H${mid - w}V${cy + h}H${mid - w + 6}M${mid + w - 6} ${cy - h}H${mid + w}V${cy + h}H${mid + w - 6}`;
  const print =
    // LED: dois arcos de contorno e o + acima da ilha do ânodo.
    part.kind === "LED" ? silk(`M${mid - 11} ${cy - 13}A17 17 0 0 1 ${mid + 11} ${cy - 13}M${mid - 11} ${cy + 13}A17 17 0 0 0 ${mid + 11} ${cy + 13}M${xa - 3} ${cy - 14}h6M${xa} ${cy - 17}v6`)
    : part.kind === "C" ? silk(`M${mid - 14} ${cy - 15}h28M${mid - 14} ${cy + 17}h28`)
    : part.kind === "R" || part.kind === "L" || part.kind === "D" ? silk(brackets(half + 4, 13))
    : part.kind === "S"
      // Marcas universais: 0 do lado aberto, I do lado fechado.
      ? silk(`${ring(mid - 10, cy + 19, 3)}M${mid + 10} ${cy + 16}v6`)
      : "";

  // Diodo e LED têm a queda direta nas propriedades: na placa basta o nome.
  const plain = part.kind === "D" || part.kind === "LED";
  const text = (dy: number, content: string) => `<text x="${mid}" y="${cy - dy}" class="label">${content}</text>`;
  // Peça curta leva nome e valor em duas linhas, para caber entre as trilhas.
  const caption = plain ? text(28, part.id) : span < 80 ? text(48, part.id) + text(28, value) : text(29, `${part.id} ${value}`);
  const state = `${part.id === selected ? " on" : ""}${level ? ` ${level}` : ""}`;
  // Terminais até as ilhas e a gota de solda em cada uma.
  const legs = line(`M${xa} ${cy}H${xb}`, "#aeb6c2", 3.5) + [xa, xb].map((x) => dot(x, cy, 4, "#dbe0e8") + dot(x - 1.2, cy - 1.2, 1.2, "#fff")).join("");
  return `<g class="pick${state}" data-id="${part.id}" tabindex="0" role="button" aria-label="${INFO[part.kind].name} ${part.id}, ${value}">` +
    `<rect class="court" x="${Math.min(xa, xb) - 12}" y="${cy - 23}" width="${span + 24}" height="46" rx="9"/>${legs}${print}${body}${caption}</g>`;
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
