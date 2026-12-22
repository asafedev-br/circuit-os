/** A placa ligada: o VHDL compilado, as chaves, os botões, o clock e as saídas. */
import { run, VErr, type Session } from "./engine/motor.js";
import { Hd44780 } from "./hd44780.ts";
import { checkDesign, readDesign, type Design, type Note } from "./wiring.ts";

export interface Inputs { sw: boolean[]; btn: boolean[] }
/** true = aceso, false = apagado, null = sem ligação ou valor indefinido. */
export interface Outputs { seg: (boolean | null)[][]; dp: (boolean | null)[]; led: (boolean | null)[]; lcd: [string, string] | null }
export interface CompileError { message: string; line: number | null }

export const emptyInputs = (): Inputs => ({ sw: Array(10).fill(false), btn: Array(3).fill(false) });
export const emptyOutputs = (): Outputs => ({
  seg: Array.from({ length: 4 }, () => Array(7).fill(null)),
  dp: Array(4).fill(null),
  led: Array(10).fill(null),
  lcd: null,
});

export function toError(e: unknown): CompileError {
  if (e instanceof VErr) return { message: e.message, line: e.line || null };
  return { message: `O simulador não conseguiu rodar este código (${e instanceof Error ? e.message : e}).`, line: null };
}

export class Board {
  readonly design: Design;
  readonly notes: Note[];
  readonly hasClock: boolean;
  cycles = 0;
  private lcd: Hd44780 | null = null;
  /** O que está no barramento do LCD enquanto EN está alto. */
  private latch: { rs: boolean; byte: number } | null = null;
  private session: Session;
  private clocks: string[];

  constructor(src: string, inputs: Inputs) {
    const design = readDesign(src);
    // Sem entity reconhecida, deixa o motor explicar o que está errado no texto.
    if (!design) {
      run([{ name: "aula.vhd", src }], { session: true });
      throw new VErr("não achei a entity com a lista port.");
    }
    this.design = design;
    this.notes = checkDesign(src, design);
    this.clocks = design.ports.filter((p) => p.mode === "in" && p.bits[0]?.part?.kind === "clk").map((p) => p.name);
    this.hasClock = this.clocks.length > 0;
    const initial = this.inputBits(inputs);
    for (const c of this.clocks) initial[c] = "0";
    this.session = run([{ name: "aula.vhd", src }], { session: true, top: design.entity.toLowerCase(), inputs: initial });
    if (design.ports.some((p) => p.mode !== "in" && p.bits.some((b) => b.part?.kind === "lcd"))) this.lcd = new Hd44780();
    this.watchLcd();
  }

  /** Nível de cada fio do LCD ligado no código. */
  private lcdWires(): (boolean | undefined)[] {
    const wires: (boolean | undefined)[] = [];
    for (const p of this.design.ports) {
      if (p.mode === "in" || !p.bits.some((b) => b.part?.kind === "lcd")) continue;
      const value = this.session.read(p.name) ?? "";
      p.bits.forEach(({ part }, k) => part?.kind === "lcd" && (wires[part.i] = value[k] === "1" || value[k] === "H"));
    }
    return wires;
  }

  /** O LCD real copia o barramento quando EN desce. */
  private watchLcd(): void {
    if (!this.lcd) return;
    const wires = this.lcdWires();
    const [rs, rw, enable] = [wires[8], wires[9], wires[10]];
    if (enable && !rw) this.latch = { rs: !!rs, byte: wires.slice(0, 8).reduce((byte, bit, i) => byte | (bit ? 1 << i : 0), 0) };
    else if (!enable && this.latch) {
      this.lcd.write(this.latch.rs, this.latch.byte);
      this.latch = null;
    }
  }

  private inputBits(inputs: Inputs): Record<string, string> {
    const out: Record<string, string> = {};
    for (const p of this.design.ports) {
      if (p.mode !== "in" || p.bits[0]?.part?.kind === "clk") continue;
      out[p.name] = p.bits
        .map(({ part }) => {
          if (part?.kind === "sw") return inputs.sw[part.i] ? "1" : "0";
          if (part?.kind === "btn") return inputs.btn[part.i] ? "0" : "1"; // apertado = 0
          return "0";
        })
        .join("");
    }
    return out;
  }

  set(inputs: Inputs): void {
    this.session.poke(this.inputBits(inputs));
    this.watchLcd();
  }

  tick(cycles: number): void {
    if (!this.hasClock) return;
    // Com LCD, olha o barramento a cada 16 ciclos: o pulso de EN de um LCD real dura no mínimo 23.
    const step = this.lcd ? 16 : cycles;
    for (let left = cycles; left > 0; left -= step) {
      this.session.clock(this.clocks, Math.min(step, left));
      this.watchLcd();
    }
    this.cycles += cycles;
  }

  outputs(): Outputs {
    const out = emptyOutputs();
    out.lcd = this.lcd?.lines() ?? null;
    for (const p of this.design.ports) {
      if (p.mode === "in") continue;
      const value = this.session.read(p.name) ?? "";
      p.bits.forEach(({ part }, k) => {
        if (!part) return;
        const c = value[k];
        const level = c === "1" || c === "H" ? true : c === "0" || c === "L" ? false : null;
        // Display e ponto acendem com 0; LED acende com 1.
        if (part.kind === "seg") out.seg[part.i][part.seg] = level === null ? null : !level;
        else if (part.kind === "dp") out.dp[part.i] = level === null ? null : !level;
        else if (part.kind === "led") out.led[part.i] = level;
      });
    }
    return out;
  }

  /** Mensagens de report/assert do próprio código, as mais recentes. */
  log(): string[] {
    return this.session.msgs.slice(-4).map((m) => m.text);
  }
}

const GLYPHS: Record<string, string> = {
  "1111110": "0", "0110000": "1", "1101101": "2", "1111001": "3", "0110011": "4", "1011011": "5",
  "1011111": "6", "1110000": "7", "1111111": "8", "1111011": "9", "1110011": "9", "1110111": "A",
  "0011111": "b", "1001110": "C", "0111101": "d", "1001111": "E", "1000111": "F", "0000000": " ", "0000001": "-",
};
/** O que um display mostra, em texto; "?" quando o desenho não é um caractere conhecido. */
export const glyph = (segments: (boolean | null)[]): string => GLYPHS[segments.map((s) => (s ? "1" : "0")).join("")] ?? "?";
