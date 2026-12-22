/** Pin Planner: troca o pino de um bit reescrevendo o chip_pin no próprio código. */
import { readDesign } from "./wiring.ts";

const ATTRIBUTE = /\battribute\s+chip_pin\s+of\s+([\w\s,]+?)\s*:\s*signal\s+is\s+"([^"]*)"\s*;/gi;

/** Comentários viram espaços: as posições continuam valendo no código original. */
const mask = (src: string) => src.replace(/--.*$/gm, (c) => " ".repeat(c.length));

interface Span { from: number; to: number; end: number }

/** Onde começa a entity e onde está o `end` dela. */
function entitySpan(code: string, name: string): Span | null {
  const start = new RegExp(`\\bentity\\s+${name}\\s+is\\b`, "i").exec(code);
  if (!start) return null;
  const end = new RegExp(`\\bend(\\s+entity)?(\\s+${name})?\\s*;`, "i").exec(code.slice(start.index));
  if (!end) return null;
  return { from: start.index, to: start.index + end.index + end[0].length, end: start.index + end.index };
}

/** `position` é a ordem do bit na declaração (0 é o da esquerda). Pino vazio solta o bit. */
export function setPin(src: string, portName: string, position: number, pin: string): string {
  const design = readDesign(src);
  const port = design?.ports.find((p) => p.name === portName);
  if (!design || !port || position < 0 || position >= port.bits.length) return src;

  const pins = port.bits.map((b) => b.pin ?? "");
  pins[position] = pin;
  while (pins.length && !pins[pins.length - 1]) pins.pop();
  const attribute = (names: string, value: string) => `attribute chip_pin of ${names} : signal is "${value}";`;

  const code = mask(src);
  const span = entitySpan(code, design.entity);
  if (!span) return src;
  // O atributo desta entity vem primeiro; fora dela, só vale se não houver outra para confundir.
  const all = [...code.matchAll(ATTRIBUTE)].filter((m) => m[1].split(",").some((n) => n.trim().toLowerCase() === port.name.toLowerCase()));
  const single = [...code.matchAll(/\bentity\s+\w+\s+is\b/gi)].length === 1;
  const found = all.find((m) => m.index >= span.from && m.index < span.to) ?? (single ? all[0] : undefined);

  if (found) {
    const others = found[1].split(",").map((n) => n.trim()).filter((n) => n.toLowerCase() !== port.name.toLowerCase());
    let from = found.index;
    let to = from + found[0].length;
    const lineStart = src.lastIndexOf("\n", from) + 1;
    const indent = /^[ \t]*/.exec(src.slice(lineStart))![0];
    const lines = [others.length ? attribute(others.join(", "), found[2]) : "", pins.length ? attribute(port.name, pins.join(",")) : ""].filter(Boolean);
    // Sem nada para escrever e sozinha na linha: a linha sai inteira.
    const newline = /^[ \t]*\r?\n/.exec(src.slice(to));
    if (!lines.length && newline && !src.slice(lineStart, from).trim()) {
      from = lineStart;
      to += newline[0].length;
    }
    return src.slice(0, from) + lines.join(`\n${indent}`) + src.slice(to);
  }
  if (!pins.length) return src;

  // Sem chip_pin ainda: entra no fim da entity, onde o Quartus espera o atributo.
  const before = src.slice(0, span.end);
  const glue = /\n[ \t]*$/.test(before) ? before.replace(/[ \t]*$/, "") : `${before}\n`;
  const declare = /\battribute\s+chip_pin\s*:\s*string\s*;/i.test(code) ? "" : "  attribute chip_pin : string;\n";
  return `${glue}${declare}  ${attribute(port.name, pins.join(","))}\n${src.slice(span.end)}`;
}
