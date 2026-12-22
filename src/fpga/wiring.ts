/** Lê a entity e os chip_pin do código e aponta o que o Quartus recusaria. */
import { PINS, isInput, type Part } from "./pins.ts";

export interface Bit { idx: number | null; pin: string | null; part: Part | null }
export interface Port {
  name: string;
  mode: "in" | "out" | "inout" | "buffer";
  vector: boolean;
  bits: Bit[];
  /** Quantos pinos o chip_pin listou (pode sobrar). */
  listed: number;
}
export interface Design { entity: string; ports: Port[] }
export interface Note { level: "erro" | "aviso"; text: string }

const noComments = (s: string) => s.replace(/--.*$/gm, "");

export function readDesign(src: string): Design | null {
  const s = noComments(src);
  const pins: Record<string, string[]> = {};
  for (const a of s.matchAll(/attribute\s+chip_pin\s+of\s+([\w\s,]+?)\s*:\s*signal\s+is\s+"([^"]*)"/gi))
    for (const n of a[1].split(",")) pins[n.trim().toLowerCase()] = a[2].split(",").map((p) => p.trim().toUpperCase());

  const entities = [...s.matchAll(/entity\s+(\w+)\s+is\s+(?:generic\s*\([^;]*\)\s*;\s*)?port\s*\(([\s\S]*?)\)\s*;\s*(?=attribute|end)/gi)];
  if (!entities.length) return null;
  const names = (list: string) =>
    list.split(";").flatMap((d) => (/^\s*([\w\s,]+?)\s*:/.exec(d)?.[1] ?? "").split(",").map((n) => n.trim().toLowerCase()));
  const ent =
    entities.find((e) => e[1].toLowerCase() === "aula") ??
    entities.find((e) => names(e[2]).some((n) => pins[n])) ??
    entities[0];

  const ports: Port[] = [];
  for (const decl of ent[2].split(";")) {
    const m = /^\s*([\w\s,]+?)\s*:\s*(?:(in|out|inout|buffer)\s+)?([\s\S]+?)\s*$/i.exec(decl);
    if (!m) continue;
    const v = /(?:std_logic_vector|unsigned|signed|bit_vector)\s*\(\s*(\d+)\s+(downto|to)\s+(\d+)\s*\)/i.exec(m[3]);
    for (const name of m[1].split(",").map((x) => x.trim()).filter(Boolean)) {
      const list = pins[name.toLowerCase()] ?? [];
      const n = v ? Math.abs(+v[1] - +v[3]) + 1 : 1;
      // Os pinos seguem a ordem do texto do vetor: o primeiro é o bit da esquerda.
      const bits: Bit[] = Array.from({ length: n }, (_, k) => {
        const pin = list[k] ?? null;
        return { idx: v ? +v[1] + (v[2].toLowerCase() === "to" ? k : -k) : null, pin, part: (pin && PINS[pin]) || null };
      });
      ports.push({ name, mode: (m[2]?.toLowerCase() ?? "in") as Port["mode"], vector: !!v, bits, listed: list.length });
    }
  }
  return { entity: ent[1], ports };
}

export function checkDesign(src: string, design: Design): Note[] {
  const out: Note[] = [];
  const add = (level: Note["level"], text: string) => out.push({ level, text });
  const used = new Map<string, string>();

  for (const p of design.ports) {
    const n = p.bits.length;
    const wired = p.bits.filter((b) => b.pin).length;
    if (!wired) add("erro", `"${p.name}" não tem chip_pin. Na placa o Quartus escolheria pinos ao acaso, e aqui ele fica solto.`);
    else if (p.listed > n) add("erro", `"${p.name}" tem ${n} fios, mas o chip_pin lista ${p.listed} pinos. Tire os que sobram.`);
    else if (wired !== n) add("erro", `"${p.name}" tem ${n} fios, mas só ${wired} com pino.`);
    for (const b of p.bits) {
      if (!b.pin) continue;
      if (!b.part) add("aviso", `O pino ${b.pin} (de "${p.name}") não é de uma peça simulada. Confira no manual da DE0.`);
      const other = used.get(b.pin);
      if (other) add("erro", `O pino ${b.pin} foi usado duas vezes ("${other}" e "${p.name}").`);
      used.set(b.pin, p.name);
      if (!b.part) continue;
      if (p.mode === "in" && !isInput(b.part)) add("aviso", `"${p.name}" é entrada, mas o pino ${b.pin} é de ${b.part.name}, que é saída.`);
      if (p.mode !== "in" && isInput(b.part)) add("erro", `"${p.name}" é saída, mas o pino ${b.pin} é de ${b.part.name}, que é entrada.`);
    }
  }

  const clean = noComments(src);
  // Só conta "<=" que começa um comando; dentro de um if, "<=" é comparação.
  const assigned = (text: string) =>
    [...text.matchAll(/(?:;|\bthen\b|\belse\b|\bbegin\b|\bloop\b|\bgenerate\b|\bselect\b|=>)\s*(\w+)\s*(?:\((?:[^;=()]|\([^;=()]*\))*\))?\s*<=/gi)].map((m) => m[1].toLowerCase());

  const arch = clean.slice(Math.max(0, clean.search(/\barchitecture\b/i)));
  const written = assigned(arch);
  for (const p of design.ports)
    if (p.mode === "out" && !written.includes(p.name.toLowerCase())) add("aviso", `A saída "${p.name}" nunca recebe valor (<=).`);

  // O mesmo sinal inteiro atribuído em dois lugares: o Quartus recusa (erro 10028).
  const places = new Map<string, number>();
  const whole = (text: string) =>
    [...text.matchAll(/(?:;|\bthen\b|\belse\b|\bbegin\b|\bloop\b|=>)\s*(\w+)\s*<=/gi)].map((m) => m[1].toLowerCase());
  const process = /(?:\w+\s*:\s*)?\bprocess\b[\s\S]*?\bend\s+process\b\s*\w*\s*;/gi;
  for (const block of arch.match(process) ?? [])
    for (const n of new Set(whole(block))) places.set(n, (places.get(n) ?? 0) + 1);
  for (const n of whole(arch.replace(process, ";"))) places.set(n, (places.get(n) ?? 0) + 1);
  for (const [n, count] of places)
    if (count > 1) add("erro", `O sinal "${n}" recebe valor em mais de um lugar. O Quartus recusa (erro 10028).`);

  // case sobre integer precisa cobrir a faixa toda.
  const ranges: Record<string, [number, number]> = {};
  for (const m of clean.matchAll(/signal\s+([\w\s,]+?)\s*:\s*integer\s+range\s+(\d+)\s+to\s+(\d+)/gi))
    for (const n of m[1].split(",")) ranges[n.trim().toLowerCase()] = [+m[2], +m[3]];
  for (const m of clean.matchAll(/case\s+(\w+)\s+is([\s\S]*?)end\s+case/gi)) {
    const range = ranges[m[1].toLowerCase()];
    if (!range || /when\s+others/i.test(m[2])) continue;
    const seen = new Set<number>();
    for (const w of m[2].matchAll(/when\s+([^=]+?)\s*=>/gi))
      for (const c of w[1].split("|")) {
        const r = /^\s*(\d+)\s+to\s+(\d+)\s*$/i.exec(c);
        if (r) for (let i = +r[1]; i <= +r[2]; i++) seen.add(i);
        else if (/^\s*\d+\s*$/.test(c)) seen.add(+c);
      }
    const missing: number[] = [];
    for (let i = range[0]; i <= range[1] && missing.length < 8; i++) if (!seen.has(i)) missing.push(i);
    if (missing.length) add("erro", `O case de "${m[1]}" não cobre ${missing.join(", ")}. Cubra ${range[0]} a ${range[1]} ou use "when others".`);
  }
  if (/[^\x00-\x7F]/.test(src)) add("aviso", "Há acentos ou símbolos especiais no código. O Quartus pode recusar ou mostrar lixo, até nos comentários.");
  return out;
}
