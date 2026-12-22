import { BAND, bands, type Hole, type Layout, type Placed } from "../engine/protoboard.ts";
import type { Solution } from "../engine/types.ts";
import { formatValue } from "../engine/units.ts";
import { INFO } from "./symbols.ts";

const P = 22;
/** Fileira única das peças; entre elas sempre sobra uma coluna livre. */
const ROW = 96;
const PLUS = 30;
/** Primeira canaleta das trilhas da face de baixo. */
const TRACK_Y = 144;
/** Dobra a 45 graus das trilhas. */
const CUT = 8;

export interface Drawing {
  markup: string;
  box: { x: number; y: number; width: number; height: number };
}

const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
/** Três degraus de tensão, sem misturas: perto de zero, intermediária e alta. */
export function tone(v: number, max: number): string {
  const share = Math.abs(v) / (max || 1);
  return share <= 0.05 ? "var(--zero)" : share <= 0.7 ? "var(--meio)" : "var(--coral)";
}

const mm = (px: number) => Math.round((px / P) * 2.54);

/**
 * Posição de cada coluna na placa. Onde duas peças em série dividiriam a coluna, a segunda
 * ganha a sua, duas adiante, ligada à primeira por uma trilha curta.
 */
function spread(parts: Placed[]) {
  const near = new Map<number, number>();
  const spans = new Map<string, { a: number; b: number }>();
  const joints: { from: number; to: number; col: number }[] = [];
  let offset = 0;
  let end = -1;
  let last = 3;
  for (const part of [...parts].sort((p, q) => Math.min(p.a.col, p.b.col) - Math.min(q.a.col, q.b.col))) {
    const [start, stop] = [Math.min(part.a.col, part.b.col), Math.max(part.a.col, part.b.col)];
    if (start === end) {
      offset += 2;
      joints.push({ col: start, from: near.get(start)!, to: start + offset });
    }
    for (const col of [start, stop]) if (!near.has(col)) near.set(col, col + offset);
    spans.set(part.id, { a: part.a.col + offset, b: part.b.col + offset });
    end = stop;
    last = stop + offset;
  }
  return { spans, joints, last, at: (col: number) => near.get(col) ?? col };
}

/**
 * O mesmo circuito montado numa placa impressa de duas camadas: os barramentos e as ligações
 * são trilhas, e os trechos entre colunas descem por vias e passam por baixo.
 */
export function drawProtoboard(plan: Layout, solution: Solution | null, selected: string | null, flagged: Map<string, string>): Drawing {
  const places = spread(plan.parts);
  const left = plan.supply ? 88 : -4;
  const x = (col: number) => left + col * P;
  const bottom = plan.tracks ? TRACK_Y + plan.tracks * P + 6 : 160;
  const height = bottom + 40;
  const width = plan.parts.length ? x(places.last) + 50 : 420;
  const y = (hole: Hole) => (hole.row === "+" ? PLUS : hole.row === "-" ? bottom : ROW);
  const first = x(1);
  const last = width - 42;
  const max = Math.max(0, ...Object.values(solution?.nodes ?? {}).map(Math.abs));
  // Terra em cinza claro; o resto segue os três degraus de tensão.
  const ink = (node: string) =>
    node === plan.rails.minus
      ? "var(--terra)"
      : tone(solution?.nodes[node] ?? 0, max);
  const volts = (node: string | undefined) => {
    const v = node === undefined ? undefined : solution?.nodes[node];
    return v === undefined ? "" : ` data-volts="${formatValue(v, "V")}"`;
  };
  const trace = (d: string, color: string, size = 6) =>
    `<path d="${d}" fill="none" stroke="#0a2a57" stroke-width="${size + 4}" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" style="stroke:${color}" stroke-width="${size}" stroke-linejoin="round" stroke-linecap="round"/>`;

  const out: string[] = [
    `<rect y="4" width="${width}" height="${height}" rx="10" fill="#051530"/>`,
    `<rect width="${width}" height="${height}" rx="10" style="fill:var(--placa)" stroke="#5a8bcc"/>`,
  ];
  let mounts = "";
  for (const mx of [12, width - 12]) for (const my of [12, height - 12]) mounts += ring(mx, my, 5);
  out.push(`<path d="${mounts}" style="fill:var(--mesa);stroke:var(--ouro)" stroke-width="3"/>`);
  out.push(`<text x="${width - 24}" y="${height - 8}" class="rev">CIRCUIT OS REV A</text>`);

  // Trechos horizontais correm na camada de baixo, vistos através do verniz.
  let vias = "";
  const top: string[] = [];
  const open = (note: string, node: string) => `<g class="jumper" data-note="${note}"${volts(node)}>`;
  for (const j of plan.jumpers) {
    const xa = x(places.at(j.from.col));
    if (j.track === undefined) {
      const plus = j.to.row === "+";
      top.push(`${open(`Trilha até o barramento ${plus ? "positivo (VCC)" : "negativo (GND)"}.`, j.node)}${trace(`M${xa} ${ROW}V${y(j.to)}`, ink(j.node))}</g>`);
      vias += ring(xa, y(j.to), 4.5);
    } else {
      const xb = x(places.at(j.to.col));
      const ty = TRACK_Y + j.track * P;
      const note = "Esta trilha desce por uma via, passa por baixo da placa e volta: é o mesmo nó.";
      out.push(`${open(note, j.node)}<path d="M${xa + CUT} ${ty}H${xb - CUT}" fill="none" style="stroke:color-mix(in oklab, ${ink(j.node)} 85%, var(--placa))" stroke-width="6"/></g>`);
      top.push(`${open(note, j.node)}${trace(`M${xa} ${ROW}V${ty - CUT}L${xa + CUT} ${ty}`, ink(j.node))}${trace(`M${xb} ${ROW}V${ty - CUT}L${xb - CUT} ${ty}`, ink(j.node))}</g>`);
      vias += ring(xa + CUT, ty, 4.5) + ring(xb - CUT, ty, 4.5);
    }
  }

  // Barramentos de alimentação.
  const rail = (node: string | undefined, cy: number, name: string) => {
    if (node === undefined) return;
    out.push(trace(`M${first} ${cy}H${last}`, ink(node), 8));
    // O nome do barramento fica depois da ponta, onde nenhuma trilha passa.
    out.push(`<text x="${width - 22}" y="${cy + 4}">${name}</text>`);
  };
  rail(plan.rails.plus, PLUS, "VCC");
  rail(plan.rails.minus, bottom, "GND");
  out.push(...top);

  // Emenda entre duas peças em série: um trecho reto de cobre.
  for (const joint of places.joints) out.push(trace(`M${x(joint.from)} ${ROW}H${x(joint.to)}`, ink(plan.nodes[joint.col])));

  // Ilhas só onde há solda.
  let pads = "";
  for (const span of places.spans.values()) pads += ring(x(span.a), ROW, 6) + ring(x(span.b), ROW, 6);
  out.push(`<path d="${pads}${vias}" style="fill:var(--mesa);stroke:var(--ouro)" stroke-width="3"/>`);

  // Zonas de ponta de prova: passar sobre uma ilha ou barramento mostra a tensão.
  const zone = (node: string | undefined, zx: number, zy: number, w: number, h = 22) => `<rect class="zone"${volts(node)} x="${zx}" y="${zy}" width="${w}" height="${h}"/>`;
  for (const [col, node] of Object.entries(plan.nodes)) out.push(zone(node, x(places.at(Number(col))) - 11, ROW - 22, 22, 44));
  for (const joint of places.joints) out.push(zone(plan.nodes[joint.col], x(joint.to) - 11, ROW - 22, 22, 44));
  out.push(zone(plan.rails.plus, first, PLUS - 11, last - first), zone(plan.rails.minus, first, bottom - 11, last - first));

  if (plan.supply) {
    const s = plan.supply;
    const up = s.a.row === "+";
    const reading = formatValue(s.value, "V");
    const mid = (PLUS + bottom) / 2;
    // Borne de parafuso soldado na beira da placa.
    const screw = (cy: number) => `<circle cx="72" cy="${cy}" r="7" fill="#c9d0da"/><path d="M68 ${cy + 3.5}L76 ${cy - 3.5}" stroke="#454d59" stroke-width="2.5"/>`;
    const lead = (from: number, to: number, node: string) => trace(`M84 ${from}H94V${to + (from > to ? CUT : -CUT)}L102 ${to}H${first}`, ink(node));
    out.push(`<g class="pick${s.id === selected ? " on" : ""}" data-id="${s.id}" tabindex="0" role="button" aria-label="Fonte ${s.id}, ${reading}">` +
      lead(mid - 30, up ? PLUS : bottom, up ? plan.rails.plus! : plan.rails.minus!) +
      lead(mid + 30, up ? bottom : PLUS, up ? plan.rails.minus! : plan.rails.plus!) +
      `<rect class="court" x="14" y="${mid - 50}" width="76" height="100" rx="3"/>` +
      `<rect x="20" y="${mid - 44}" width="64" height="88" rx="4" fill="#111318" stroke="#b5c8e6"/>${screw(mid - 30)}${screw(mid + 30)}` +
      `<text x="56" y="${mid - 25}" class="mark">+</text><text x="56" y="${mid + 35}" class="mark">−</text>` +
      `<text x="52" y="${mid - 1}" class="label flat">${reading}${s.kind === "AC" ? " AC" : ""}</text><text x="52" y="${mid + 14}" class="supply small">${s.id}</text></g>`);
  }

  for (const part of plan.parts) {
    const span = places.spans.get(part.id)!;
    out.push(drawPart(part, x(span.a), x(span.b), solution, selected, flagged.get(part.id)));
  }
  if (!plan.parts.length && !plan.supply) out.push(`<text x="${width / 2}" y="${ROW}" class="label">Placa vazia. Monte o circuito no Esquema.</text>`);

  // Cota: as medidas reais da placa, no passo de 2,54 mm.
  const cy = height + 18;
  const size = `${mm(width)} × ${mm(height)} mm`;
  const gap = size.length * 3.8 + 8;
  out.push(`<path d="M0 ${cy}H${width / 2 - gap}M${width / 2 + gap} ${cy}H${width}M.5 ${cy - 6}v12M${width - 0.5} ${cy - 6}v12" style="stroke:var(--silk2)"/><text x="${width / 2}" y="${cy + 4}" class="cota">${size}</text>`);
  return { markup: out.join(""), box: { x: -2, y: -8, width: width + 4, height: height + 40 } };
}

function drawPart(part: Placed, xa: number, xb: number, solution: Solution | null, selected: string | null, level?: string): string {
  const cy = ROW;
  const mid = (xa + xb) / 2;
  const span = Math.abs(xb - xa);
  const dir = xa < xb ? 1 : -1;
  const value = part.kind === "S" ? (part.value ? "fechada" : "aberta") : formatValue(part.value, INFO[part.kind].unit);
  const half = Math.min(29, span / 2 - 10);
  /** Corpo axial com as duas pontas mais grossas, como o resistor de verdade. */
  const axial = (fill: string, edge: string) => {
    const [l, r] = [mid - half, mid + half];
    const waist = half * 2 - 28;
    return `<path d="M${l + 4} ${cy - 10}h6c3 0 2 2.5 4 2.5h${waist}c2 0 1-2.5 4-2.5h6c3 0 4 3 4 6v8c0 3-1 6-4 6h-6c-3 0-2-2.5-4-2.5h${-waist}c-2 0-1 2.5-4 2.5h-6c-3 0-4-3-4-6v-8c0-3 1-6 4-6z" fill="${fill}" stroke="${edge}"/>` +
      `<path d="M${l + 3} ${cy - 6}h8M${r - 11} ${cy - 6}h8" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>`;
  };
  let body = "";
  if (part.kind === "R") {
    const code = bands(part.value) ?? [];
    const step = (half * 2 - 22) / 4;
    body = axial("#dcc39a", "#8d7248") +
      code.map((band, i) => {
        const last = i === code.length - 1;
        // A tolerância fica na outra ponta, afastada das demais.
        const at = last ? half - 10 : i === 0 ? -half + 5 : -half + 8 + i * step;
        const tall = last || i === 0 ? 19 : 14;
        return `<rect data-band="${band}" x="${mid + at}" y="${cy - tall / 2}" width="4.5" height="${tall}" fill="${BAND[band]}"/>`;
      }).join("");
  } else if (part.kind === "LED") {
    const amps = Math.abs(solution?.parts[part.id]?.i ?? 0);
    const lit = amps > 1e-4;
    // Aba com o lado chato no cátodo, que é o terminal b.
    const flat = mid + dir * 11;
    // Acesa, solta três raios curtos para baixo, longe da serigrafia.
    body = (lit ? `<path d="M${mid} ${cy + 22}v8M${mid - 9} ${cy + 20}l-4 7M${mid + 9} ${cy + 20}l4 7" stroke="#ff6b6b" stroke-width="2.5" stroke-linecap="round"/>` : "") +
      `<path d="M${flat} ${cy - 9.5}A14.5 14.5 0 1 ${dir > 0 ? 0 : 1} ${flat} ${cy + 9.5}Z" fill="${lit ? "#e8281c" : "#8f2f29"}" stroke="${lit ? "#ff8a7c" : "#5e1c18"}"/>` +
      `<circle cx="${mid}" cy="${cy}" r="9.5" fill="${lit ? "#ff5a48" : "#a8443d"}"/>` +
      `<path d="M${mid - 6.5} ${cy - 1}a6.5 6.5 0 0 1 5.500-5.500" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity="${lit ? 0.9 : 0.45}"/>`;
  } else if (part.kind === "D") {
    body = `<rect x="${mid - half}" y="${cy - 8}" width="${half * 2}" height="16" rx="3" fill="#1b1d1c" stroke="#000"/><rect x="${mid + dir * (half - 9) - 3}" y="${cy - 8}" width="6" height="16" fill="#d3d6d9"/><path d="M${mid - half + 3} ${cy - 4}h${half * 2 - 6}" stroke="#fff" stroke-opacity=".2" stroke-width="2"/>`;
  } else if (part.kind === "C") {
    body = `<ellipse cx="${mid}" cy="${cy}" rx="15" ry="10" fill="#7cc4e8" stroke="#2f6f96"/><path d="M${mid - 9} ${cy - 5}q9-5 18 0" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2"/>`;
  } else if (part.kind === "L") {
    body = axial("#aab2c0", "#5d6675") + [-14, -5, 4, 13].map((at, i) => `<rect x="${mid + at - 2}" y="${cy - 7.5}" width="4" height="15" fill="${["#7a4520", "#1b1b1b", "#f2d01e", "#c3c6c9"][i]}"/>`).join("");
  } else if (part.kind === "S") {
    body = `<rect x="${mid - 26}" y="${cy - 10}" width="52" height="20" rx="2" fill="#1b1d1c"/><rect x="${mid - 20}" y="${cy - 6}" width="40" height="12" rx="1.5" fill="#000"/><rect x="${mid + (part.value ? 1 : -19)}" y="${cy - 5}" width="18" height="10" rx="1.5" fill="${part.value ? "#4fd8ff" : "#c9d0da"}"/>`;
  } else {
    body = `<rect x="${mid - 26}" y="${cy - 10}" width="52" height="20" rx="3" fill="#1b1d1c"/><text x="${mid}" y="${cy + 4}" class="supply small">${dir > 0 ? "+" : "−"} ${part.kind} ${dir > 0 ? "−" : "+"}</text>`;
  }
  // Pegada em serigrafia: o contorno de cada peça e a marca de polaridade.
  const silk = (d: string) => `<path d="${d}" fill="none" style="stroke:var(--silk)" stroke-width="1.2"/>`;
  let print = "";
  if (part.kind === "LED") print = silk(`${ring(mid, cy, 17.5)}M${mid - dir * 14 - 3} ${cy - 17}h6M${mid - dir * 14} ${cy - 20}v6`);
  else if (part.kind === "C") print = silk(`M${mid - 14} ${cy - 13}h28M${mid - 14} ${cy + 13}h28`);
  else if (part.kind === "S" || part.kind === "I" || part.kind === "V" || part.kind === "AC") print = silk(`M${mid - 29} ${cy - 13}h58v26h-58z`);
  else print = silk(`M${mid - half + 4} ${cy - 13}H${mid - half - 3}V${cy + 13}H${mid - half + 4}M${mid + half - 4} ${cy - 13}H${mid + half + 3}V${cy + 13}H${mid + half - 4}`);
  if (part.kind === "D") print += silk(`M${mid + dir * (half + 6)} ${cy - 13}v26`);
  // Diodo e LED têm a queda direta nas propriedades: na placa basta o nome.
  const plain = part.kind === "D" || part.kind === "LED";
  // Peça curta leva nome e valor em duas linhas, para caber entre as trilhas.
  const caption = plain
    ? `<text x="${mid}" y="${cy - 25}" class="label">${part.id}</text>`
    : span < 80
      ? `<text x="${mid}" y="${cy - 36}" class="label">${part.id}</text><text x="${mid}" y="${cy - 22}" class="label">${value}</text>`
      : `<text x="${mid}" y="${cy - 25}" class="label">${part.id} ${value}</text>`;
  const state = `${part.id === selected ? " on" : ""}${level ? ` ${level}` : ""}`;
  const leg = `<path d="M${xa} ${cy}H${xb}" stroke="#aeb6c2" stroke-width="3.5"/><path d="M${xa} ${cy}h.01M${xb} ${cy}h.01" stroke="#dbe0e8" stroke-width="8" stroke-linecap="round"/>`;
  return `<g class="pick${state}" data-id="${part.id}" tabindex="0" role="button" aria-label="${INFO[part.kind].name} ${part.id}, ${value}">` +
    `<rect class="court" x="${Math.min(xa, xb) - 9}" y="${cy - 20}" width="${span + 18}" height="40" rx="3"/>${leg}${print}${body}${caption}</g>`;
}
