import { type Hole, type Layout, type Placed } from "../engine/protoboard.ts";
import type { Solution } from "../engine/types.ts";
import { formatValue } from "../engine/units.ts";
import { drawPart, glow, ring, terminalBlock } from "./parts.ts";

const P = 22;
/** Fileira única das peças; entre elas sempre sobra uma coluna livre. */
const ROW = 118;
const PLUS = 30;
/** Primeira canaleta das trilhas da face de baixo. */
const TRACK_Y = 190;
/** Dobra a 45 graus das trilhas. */
const CUT = 8;

export interface Drawing {
  markup: string;
  box: { x: number; y: number; width: number; height: number };
}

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
const leftmost = (p: Placed) => Math.min(p.a.col, p.b.col, p.c?.col ?? Infinity);

function spread(parts: Placed[]) {
  const near = new Map<number, number>();
  const spans = new Map<string, { a: number; b: number; c?: number }>();
  const joints: { from: number; to: number; col: number }[] = [];
  let offset = 0;
  let end = -1;
  let last = 3;
  for (const part of [...parts].sort((p, q) => leftmost(p) - leftmost(q))) {
    const cols = [part.a.col, part.b.col, ...(part.c ? [part.c.col] : [])];
    const [start, stop] = [Math.min(...cols), Math.max(...cols)];
    if (start === end) {
      offset += 2;
      joints.push({ col: start, from: near.get(start)!, to: start + offset });
    }
    for (const col of cols) if (!near.has(col)) near.set(col, col + offset);
    spans.set(part.id, { a: part.a.col + offset, b: part.b.col + offset, c: part.c && part.c.col + offset });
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
  const bottom = plan.tracks ? TRACK_Y + plan.tracks * P + 6 : 196;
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
  // Saindo do borne, fio e barramento são um só caminho, para não sobrar emenda no desenho.
  const mid = (PLUS + bottom) / 2;
  const rail = (node: string | undefined, cy: number, name: string) => {
    if (node === undefined) return;
    const upper = cy === PLUS;
    const from = mid + (upper === (plan.supply?.a.row === "+") ? -30 : 30);
    const start = plan.supply ? `M84 ${from}H102V${cy + (upper ? CUT : -CUT)}L110 ${cy}` : `M${first} ${cy}`;
    out.push(trace(`${start}H${last}`, ink(node), 8));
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
  for (const span of places.spans.values()) pads += ring(x(span.a), ROW, 6) + ring(x(span.b), ROW, 6) + (span.c === undefined ? "" : ring(x(span.c), ROW, 6));
  out.push(`<path d="${pads}${vias}" style="fill:var(--mesa);stroke:var(--ouro)" stroke-width="3"/>`);

  // Zonas de ponta de prova: passar sobre uma ilha ou barramento mostra a tensão.
  const zone = (node: string | undefined, zx: number, zy: number, w: number, h = 22) => `<rect class="zone"${volts(node)} x="${zx}" y="${zy}" width="${w}" height="${h}"/>`;
  for (const [col, node] of Object.entries(plan.nodes)) out.push(zone(node, x(places.at(Number(col))) - 11, ROW - 22, 22, 44));
  for (const joint of places.joints) out.push(zone(plan.nodes[joint.col], x(joint.to) - 11, ROW - 22, 22, 44));
  out.push(zone(plan.rails.plus, first, PLUS - 11, last - first), zone(plan.rails.minus, first, bottom - 11, last - first));

  if (plan.supply) {
    const s = plan.supply;
    const reading = formatValue(s.value, "V") + (s.kind === "SQ" ? " pulso" : ""); // na senoide os bornes já mostram o til
    out.push(`<g class="pick${s.id === selected ? " on" : ""}" data-id="${s.id}" tabindex="0" role="button" aria-label="Fonte ${s.id}, ${reading}">${terminalBlock(mid, reading, s.id, s.kind === "AC")}</g>`);
  }

  for (const part of plan.parts) {
    const span = places.spans.get(part.id)!;
    out.push(drawPart(part, x(span.a), x(span.b), ROW, solution, selected, flagged.get(part.id), span.c === undefined ? undefined : x(span.c)));
  }
  out.push(`<defs><radialGradient id="luz-led"><stop offset=".2" stop-color="#ff6b52" stop-opacity=".38"/><stop offset=".6" stop-color="#ff5a48" stop-opacity=".14"/><stop offset="1" stop-color="#ff5a48" stop-opacity="0"/></radialGradient></defs>`);
  for (const part of plan.parts) {
    const span = places.spans.get(part.id)!;
    out.push(glow(part, (x(span.a) + x(span.b)) / 2, ROW, solution));
  }
  if (!plan.parts.length && !plan.supply) out.push(`<text x="${width / 2}" y="${ROW}" class="label">Placa vazia. Monte o circuito no Esquema.</text>`);

  // Cota: as medidas reais da placa, no passo de 2,54 mm.
  const cy = height + 18;
  const size = `${mm(width)} × ${mm(height)} mm`;
  const gap = size.length * 3.8 + 8;
  out.push(`<path d="M0 ${cy}H${width / 2 - gap}M${width / 2 + gap} ${cy}H${width}M.5 ${cy - 6}v12M${width - 0.5} ${cy - 6}v12" style="stroke:var(--silk2)"/><text x="${width / 2}" y="${cy + 4}" class="cota">${size}</text>`);
  return { markup: out.join(""), box: { x: -2, y: -8, width: width + 4, height: height + 40 } };
}
