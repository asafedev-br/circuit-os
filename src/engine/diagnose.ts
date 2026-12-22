import { solve, transient } from "./solve.ts";
import { GROUND, type Component, type Solution } from "./types.ts";
import { formatValue } from "./units.ts";

export interface Finding {
  level: "erro" | "aviso";
  code: string;
  /** Componentes envolvidos. */
  ids: string[];
  message: string;
  fix: string;
}

const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

/** Primeiro valor comercial (série E12) maior ou igual a `ohms`. */
export function nextE12(ohms: number): number {
  let decade = 10 ** (Math.floor(Math.log10(ohms)) - 1);
  for (;;) {
    for (const base of E12) {
      const value = Number((base * decade).toPrecision(2));
      if (value >= ohms * (1 - 1e-9)) return value;
    }
    decade *= 10;
  }
}

/** União e busca: diz se ligar a e b fecharia um laço. */
function makeSets() {
  const parent = new Map<string, string>();
  const find = (n: string): string => {
    const p = parent.get(n) ?? n;
    if (p === n) return n;
    const root = find(p);
    parent.set(n, root);
    return root;
  };
  return {
    find,
    join(a: string, b: string): boolean {
      const [ra, rb] = [find(a), find(b)];
      if (ra === rb) return false;
      parent.set(ra, rb);
      return true;
    },
  };
}


/** Problemas de montagem, visíveis antes de simular. */
export function inspect(parts: Component[]): Finding[] {
  const found: Finding[] = [];
  const add = (level: Finding["level"], code: string, ids: string[], message: string, fix: string) =>
    found.push({ level, code, ids, message, fix });
  if (parts.length === 0) return found;

  for (const c of parts) {
    if ((c.kind === "R" || c.kind === "C" || c.kind === "L") && !(c.value > 0)) {
      add("erro", "valor", [c.id], `${c.id} está com valor zero ou negativo.`, "Informe um valor maior que zero.");
    }
    if ((c.kind === "D" || c.kind === "LED") && !(c.value > 0 && c.value < 5)) {
      add("erro", "valor", [c.id], `${c.id} precisa de queda direta entre 0 e 5 V.`, "LED vermelho usa cerca de 2 V.");
    }
    if (c.kind === "AC" && !((c.freq ?? 60) > 0)) {
      add("erro", "valor", [c.id], `${c.id} precisa de uma frequência maior que zero.`, "A rede elétrica usa 60 Hz.");
    }
    if (c.kind !== "V" && c.kind !== "AC" && c.kind !== "S" && c.a === c.b) {
      add("aviso", "peca-em-curto", [c.id], `${c.id} está com os dois terminais no mesmo ponto e não faz nada.`, "Apague o fio que passa por cima da peça.");
    }
    if ((c.kind === "V" || c.kind === "AC") && c.a === c.b) {
      add("erro", "curto", [c.id], `${c.id} está em curto: os dois terminais estão ligados juntos.`, "Coloque uma carga entre os terminais.");
    }
  }

  if (!parts.some((c) => c.a === GROUND || c.b === GROUND)) {
    add("erro", "sem-terra", [], "O circuito não tem terra.", "Ligue um terra, em geral no negativo da fonte.");
  }

  // Laço formado só por fontes de tensão e indutores não tem corrente definida.
  const loops = makeSets();
  for (const c of parts) {
    const conducts = c.kind === "V" || c.kind === "AC" || c.kind === "L" || (c.kind === "S" && c.value === 1);
    if (conducts && c.a !== c.b && !loops.join(c.a, c.b)) {
      add("erro", "laco", [c.id], `${c.id} fecha um laço só com fontes, indutores e chaves, sem nada que limite a corrente.`, "Ponha um resistor em série dentro do laço.");
    }
  }

  const degree = new Map<string, string[]>();
  for (const c of parts) for (const n of [c.a, c.b]) degree.set(n, [...(degree.get(n) ?? []), c.id]);
  for (const [node, ids] of degree) {
    if (ids.length === 1 && node !== GROUND) {
      add("aviso", "solto", ids, `Um terminal de ${ids[0]} está solto.`, "Ligue o terminal ou remova o componente.");
    }
  }

  // Sem caminho em CC até o terra, a tensão do nó fica indefinida.
  const dc = makeSets();
  for (const c of parts) if (c.kind !== "C" && c.kind !== "I" && !(c.kind === "S" && !c.value)) dc.join(c.a, c.b);
  const floating = parts.filter((c) => c.kind === "I" && dc.find(c.a) !== dc.find(c.b));
  if (floating.length > 0) {
    add("erro", "corrente-sem-retorno", floating.map((c) => c.id), "A corrente da fonte não tem caminho de volta.", "Feche o circuito com um resistor em paralelo à fonte.");
  }
  return found;
}

/** Problemas elétricos, que dependem das tensões e correntes calculadas. */
export function review(parts: Component[], solution: Solution, alternating = false): Finding[] {
  const found: Finding[] = [];
  const supply = Math.max(0, ...parts.filter((c) => c.kind === "V" || c.kind === "AC").map((c) => Math.abs(c.value)));
  for (const c of parts) {
    const { v, i, p } = solution.parts[c.id];
    if (c.kind === "R") {
      const rating = c.rating ?? 0.25;
      if (p > rating) {
        found.push({
          level: "erro",
          code: "potencia",
          ids: [c.id],
          message: `${c.id} dissipa ${formatValue(p, "W")} e aguenta ${formatValue(rating, "W")}: vai queimar.`,
          fix: `Use um resistor de pelo menos ${formatValue(p * 2, "W")} ou aumente a resistência.`,
        });
      }
    }
    if (c.kind === "LED") {
      if (i > 0.02) {
        const needed = nextE12(Math.max(1, (supply - c.value) / 0.01));
        found.push({
          level: "erro",
          code: "led-corrente",
          ids: [c.id],
          message: `${c.id} recebe ${formatValue(i, "A")}, acima do limite de 20 mA.`,
          fix: `Coloque em série um resistor de cerca de ${formatValue(needed, "Ω")} para ficar em 10 mA.`,
        });
      } else if (v < -0.1 && !alternating) {
        found.push({ level: "aviso", code: "led-invertido", ids: [c.id], message: `${c.id} está invertido e não acende.`, fix: "Troque os terminais de lugar." });
      }
    }
  }
  // O LED queimando vem primeiro: é o conserto que também pode aliviar o resistor.
  const first = (f: Finding) => (f.code === "led-corrente" ? 0 : 1);
  return found.sort((a, b) => first(a) - first(b));
}

export interface Repair {
  id: string;
  patch: { value?: number; rating?: number };
  label: string;
}

/** Potências comerciais de resistor, em watts. */
const RATINGS = [0.25, 0.5, 1, 2, 3, 5, 10];

/** Conserto de um clique, quando existe um seguro; caso contrário, null. */
export function repair(parts: Component[], solution: Solution, finding: Finding): Repair | null {
  const target = parts.find((c) => c.id === finding.ids[0]);
  if (!target) return null;
  if (finding.code === "led-corrente") {
    // Serve o resistor que está em série: o que leva a mesma corrente do LED.
    const current = Math.abs(solution.parts[target.id].i);
    const series = parts.find((c) => c.kind === "R" && Math.abs(Math.abs(solution.parts[c.id].i) - current) < current * 1e-3);
    const supply = Math.max(0, ...parts.filter((c) => c.kind === "V" || c.kind === "AC").map((c) => Math.abs(c.value)));
    if (!series) return null;
    const value = nextE12(Math.max(1, (supply - target.value) / 0.01));
    return value > series.value ? { id: series.id, patch: { value }, label: `Consertar: ${series.id} passa a ${formatValue(value, "Ω")}` } : null;
  }
  if (finding.code === "potencia") {
    // Trocar só a potência esconderia o defeito: o LED em série continuaria queimando.
    const amps = Math.abs(solution.parts[target.id].i);
    if (parts.some((c) => c.kind === "LED" && solution.parts[c.id].i > 0.02 && Math.abs(solution.parts[c.id].i - amps) < amps * 1e-3)) return null;
    const rating = RATINGS.find((w) => w >= solution.parts[target.id].p * 2);
    return rating ? { id: target.id, patch: { rating }, label: `Consertar: usar ${target.id} de ${formatValue(rating, "W")}` } : null;
  }
  return null;
}

export interface Report {
  findings: Finding[];
  solution: Solution | null;
  /** Verdadeiro quando há fonte senoidal: tensão e corrente são picos, potência é média. */
  alternating: boolean;
}

/** Com fonte senoidal não existe regime contínuo: mede picos e potência média no último de 6 períodos. */
export function measureAlternating(parts: Component[]): Solution {
  const slowest = Math.min(...parts.filter((c) => c.kind === "AC").map((c) => c.freq ?? 60));
  const samples = transient(parts, 6 / slowest, 1200).slice(-200);
  const peak = (values: number[]) => values.reduce((best, x) => (Math.abs(x) > Math.abs(best) ? x : best), 0);
  const result: Solution = { nodes: {}, parts: {} };
  for (const node of Object.keys(samples[0].nodes)) result.nodes[node] = peak(samples.map((s) => s.nodes[node]));
  for (const c of parts) {
    const readings = samples.map((s) => s.parts[c.id]);
    result.parts[c.id] = {
      v: Math.max(...readings.map((r) => Math.abs(r.v))),
      i: Math.max(...readings.map((r) => Math.abs(r.i))),
      p: readings.reduce((sum, r) => sum + r.p, 0) / readings.length,
    };
  }
  return result;
}

/** Inspeciona a montagem, resolve quando possível e confere os limites. */
export function analyze(parts: Component[]): Report {
  const findings = inspect(parts);
  const alternating = parts.some((c) => c.kind === "AC");
  if (parts.length === 0 || findings.some((f) => f.level === "erro")) return { findings, solution: null, alternating };
  try {
    const solution = alternating ? measureAlternating(parts) : solve(parts);
    return { findings: [...findings, ...review(parts, solution, alternating)], solution, alternating };
  } catch (error) {
    findings.push({ level: "erro", code: "sem-solucao", ids: [], message: `Não foi possível calcular: ${(error as Error).message}.`, fix: "Revise as ligações e os valores." });
    return { findings, solution: null, alternating };
  }
}
