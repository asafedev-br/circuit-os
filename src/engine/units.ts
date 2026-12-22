// Prefixos do SI aceitos na digitação.
const PREFIX: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
const SYMBOLS: [number, string][] = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]];

/** Entende "4k7", "10u", "0,5", "2.2 M". Devolve NaN quando não é um número. */
export function parseValue(text: string): number {
  const match = text.trim().replace(",", ".").match(/^(-?\d*\.?\d+)\s*([pnuµmkKMG])?(\d*)$/);
  if (!match) return NaN;
  const [, head, prefix, tail] = match;
  if (tail && (!prefix || head.includes("."))) return NaN;
  return Number(tail ? `${head}.${tail}` : head) * (prefix ? PREFIX[prefix] : 1);
}

/** 0.0047 com "F" vira "4,7 mF". */
export function formatValue(value: number, unit: string): string {
  if (!Number.isFinite(value)) return "sem valor";
  if (Math.abs(value) < 1e-12) return `0 ${unit}`;
  // Arredonda antes de escolher o prefixo, para 999,9999 não virar "1000 m".
  const rounded = Number(value.toPrecision(3));
  const [scale, symbol] = SYMBOLS.find(([s]) => Math.abs(rounded) >= s) ?? SYMBOLS[SYMBOLS.length - 1];
  return `${String(Number((rounded / scale).toPrecision(3))).replace(".", ",")} ${symbol}${unit}`;
}
