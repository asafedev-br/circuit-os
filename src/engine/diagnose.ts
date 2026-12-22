import { solve, transient } from "./solve.ts";
import { limit } from "./specs.ts";
import { GROUND, isPeriodic, isTransistor, isVoltageSource, resistance, type Component, type Reading, type Solution } from "./types.ts";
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
    if (c.kind !== "S" && c.kind !== "V" && c.kind !== "I" && c.kind !== "D" && c.kind !== "LED" && c.kind !== "NTC" && !isPeriodic(c.kind) && !(c.value > 0)) {
      add("erro", "valor", [c.id], `${c.id} está com valor zero ou negativo.`, "Informe um valor maior que zero.");
    }
    if (c.kind === "NTC" && !(c.value > -273)) {
      add("erro", "valor", [c.id], `${c.id} está abaixo do zero absoluto.`, "Informe uma temperatura acima de -273 °C.");
    }
    if ((c.kind === "D" || c.kind === "LED") && !(c.value > 0 && c.value < 5)) {
      add("erro", "valor", [c.id], `${c.id} precisa de queda direta entre 0 e 5 V.`, "LED vermelho usa cerca de 2 V.");
    }
    if (isPeriodic(c.kind) && !((c.freq ?? 60) > 0)) {
      add("erro", "valor", [c.id], `${c.id} precisa de uma frequência maior que zero.`, "A rede elétrica usa 60 Hz.");
    }
    if (!isVoltageSource(c.kind) && c.kind !== "S" && c.c === undefined && c.a === c.b) {
      add("aviso", "peca-em-curto", [c.id], `${c.id} está com os dois terminais no mesmo ponto e não faz nada.`, "Apague o fio que passa por cima da peça.");
    }
    if (c.kind === "OP" && c.a === GROUND) {
      add("erro", "curto", [c.id], `A saída de ${c.id} está ligada direto no terra.`, "Coloque uma carga entre a saída e o terra.");
    }
    if (isVoltageSource(c.kind) && c.a === c.b) {
      add("erro", "curto", [c.id], `${c.id} está em curto: os dois terminais estão ligados juntos.`, "Coloque uma carga entre os terminais.");
    }
  }

  if (!parts.some((c) => c.a === GROUND || c.b === GROUND || c.c === GROUND)) {
    add("erro", "sem-terra", [], "O circuito não tem terra.", "Ligue um terra, em geral no negativo da fonte.");
  }

  // Laço formado só por fontes de tensão e indutores não tem corrente definida.
  const loops = makeSets();
  for (const c of parts) {
    const conducts = isVoltageSource(c.kind) || c.kind === "L" || (c.kind === "S" && c.value === 1);
    // A saída do amplificador é uma fonte entre ela e o terra.
    const other = c.kind === "OP" ? GROUND : c.b;
    if ((conducts || c.kind === "OP") && c.a !== other && !loops.join(c.a, other)) {
      add("erro", "laco", [c.id], `${c.id} fecha um laço só com fontes, indutores e chaves, sem nada que limite a corrente.`, "Ponha um resistor em série dentro do laço.");
    }
  }

  const degree = new Map<string, string[]>();
  // O cursor solto do potenciômetro é uso normal (resistência variável).
  for (const c of parts) for (const n of [c.a, c.b, ...(c.c === undefined ? [] : [c.c])]) degree.set(n, [...(degree.get(n) ?? []), c.id]);
  for (const [node, ids] of degree) {
    // Potenciômetro como resistência variável: o cursor ou uma das pontas pode ficar solto.
    const spare = parts.some((c) => c.kind === "POT" && [c.a, c.b, c.c].includes(node) && [c.a, c.b, c.c].filter((n) => n === GROUND || degree.get(n!)!.length > 1).length === 2);
    if (ids.length === 1 && node !== GROUND && !spare) {
      add("aviso", "solto", ids, `Um terminal de ${ids[0]} está solto.`, "Ligue o terminal ou remova o componente.");
    }
  }

  // Sem caminho em CC até o terra, a tensão do nó fica indefinida.
  const dc = makeSets();
  for (const c of parts) {
    if (c.kind === "OP") dc.join(c.a, GROUND);
    else if (c.kind !== "C" && c.kind !== "I" && !(c.kind === "S" && !c.value)) dc.join(c.a, c.b);
    if (isTransistor(c.kind) || c.kind === "POT") dc.join(c.c!, c.b);
  }
  const floating = parts.filter((c) => c.kind === "I" && dc.find(c.a) !== dc.find(c.b));
  if (floating.length > 0) {
    add("erro", "corrente-sem-retorno", floating.map((c) => c.id), "A corrente da fonte não tem caminho de volta.", "Feche o circuito com um resistor em paralelo à fonte.");
  }
  return found;
}

/** Limites de catálogo: corrente, tensão e tensão reversa. */
function checkLimits(c: Component, { v, i, p, vmin, iavg, ib }: Reading, alternating: boolean, found: Finding[]): void {
  const add = (level: Finding["level"], code: string, message: string, fix: string) => found.push({ level, code, ids: [c.id], message, fix });
  const amps = Math.abs(i);
  const volts = Math.abs(v);
  const reverse = -(alternating ? vmin! : v);
  if ((c.kind === "D" || c.kind === "LED") && reverse > limit(c, "vr")) {
    const fix = c.kind === "D" ? "Use um diodo com tensão reversa maior." : alternating ? "Ponha um diodo em antiparalelo para proteger o LED." : "Troque os terminais de lugar.";
    add("erro", "reversa", `${c.id} recebe ${formatValue(reverse, "V")} ao contrário e só aguenta ${formatValue(limit(c, "vr"), "V")}.`, fix);
  }
  // O limite de corrente de um diodo retificador é a média: picos curtos ele aguenta.
  const forward = alternating ? iavg! : amps;
  if (c.kind === "D" && forward > limit(c, "imax")) {
    add("erro", "corrente", `${c.id} conduz ${formatValue(forward, "A")} e aguenta ${formatValue(limit(c, "imax"), "A")}: vai queimar.`, "Aumente a resistência em série ou use um diodo maior.");
  }
  if (c.kind === "C" && volts > limit(c, "vmax")) {
    add("erro", "tensao", `${c.id} fica com ${formatValue(volts, "V")} e é para até ${formatValue(limit(c, "vmax"), "V")}: pode estourar.`, "Use um capacitor de tensão maior, com folga.");
  }
  if (isTransistor(c.kind)) {
    const base = Math.abs(ib ?? 0);
    if (base > limit(c, "imax") / 5) {
      add("erro", "base", `A base de ${c.id} recebe ${formatValue(base, "A")}: vai queimar.`, "Ponha um resistor em série com a base, por volta de 1 kΩ a 10 kΩ.");
    } else if (amps > limit(c, "imax")) {
      add("erro", "corrente", `${c.id} conduz ${formatValue(amps, "A")} e aguenta ${formatValue(limit(c, "imax"), "A")}: vai queimar.`, "Aumente a resistência no coletor.");
    }
    if (volts > limit(c, "vmax")) add("erro", "tensao", `${c.id} fica com ${formatValue(volts, "V")} e aguenta ${formatValue(limit(c, "vmax"), "V")}.`, "Baixe a tensão ou use um transistor de tensão maior.");
    if (Math.abs(p) > limit(c, "pmax")) add("erro", "potencia-peca", `${c.id} dissipa ${formatValue(Math.abs(p), "W")} e aguenta ${formatValue(limit(c, "pmax"), "W")}: vai queimar.`, "Aumente a resistência no coletor ou leve o transistor à saturação.");
  }
  if (c.kind === "VM" && volts > limit(c, "vmax")) add("erro", "tensao", `${c.id} recebe ${formatValue(volts, "V")} e mede até ${formatValue(limit(c, "vmax"), "V")}.`, "Use uma fonte menor.");
  if (c.kind === "AM" && amps > limit(c, "imax")) {
    add("erro", "amperimetro", `${c.id} recebe ${formatValue(amps, "A")} e queima o fusível interno.`, "Amperímetro vai em série com a carga, nunca direto na fonte.");
  }
  if (c.kind === "POT" && Math.abs(p) > limit(c, "pmax")) {
    add("erro", "potencia-peca", `${c.id} dissipa ${formatValue(Math.abs(p), "W")} e aguenta ${formatValue(limit(c, "pmax"), "W")}: vai queimar.`, "Aumente a resistência em série ou use um potenciômetro de valor maior.");
  }
  if (c.kind === "OP" && amps > limit(c, "imax")) {
    add("aviso", "corrente", `A saída de ${c.id} entrega ${formatValue(amps, "A")}, acima de ${formatValue(limit(c, "imax"), "A")}.`, "Aumente a resistência da carga e da realimentação.");
  }
    // Em alternada `p` é a potência média; o produto dos picos exageraria.
  const watts = Math.abs(alternating ? p : v * i);
  if ((c.kind === "ZD" || c.kind === "LA" || c.kind === "LDR" || c.kind === "NTC") && watts > limit(c, "pmax")) {
    add("erro", "potencia-peca", `${c.id} dissipa ${formatValue(watts, "W")} e aguenta ${formatValue(limit(c, "pmax"), "W")}: vai queimar.`, "Aumente a resistência em série ou baixe a tensão.");
  }
  if (c.kind === "FU" && (alternating ? amps : Math.abs(i)) > c.value) {
    add("erro", "fusivel", `${c.id} queima: passam ${formatValue(amps, "A")} e ele é de ${formatValue(c.value, "A")}.`, "Tire a causa do excesso antes de trocar o fusível.");
  }
  if ((c.kind === "L" || c.kind === "S" || isVoltageSource(c.kind)) && amps > limit(c, "imax")) {
    add("aviso", "corrente", `${c.id} passa ${formatValue(amps, "A")}, acima de ${formatValue(limit(c, "imax"), "A")}.`, "Aumente a resistência do circuito ou use uma peça para mais corrente.");
  }
  if (c.kind === "I" && volts > limit(c, "vmax")) {
    add("aviso", "tensao", `${c.id} precisaria de ${formatValue(volts, "V")} e só alcança ${formatValue(limit(c, "vmax"), "V")}.`, "Diminua a resistência que a fonte alimenta.");
  }
}

/** Problemas elétricos, que dependem das tensões e correntes calculadas. */
export function review(parts: Component[], solution: Solution, alternating = false): Finding[] {
  const found: Finding[] = [];
  const supply = Math.max(0, ...parts.filter((c) => isVoltageSource(c.kind)).map((c) => Math.abs(c.value)));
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
      if (i > limit(c, "imax")) {
        const needed = nextE12(Math.max(1, (supply - c.value) / (limit(c, "imax") / 2)));
        found.push({
          level: "erro",
          code: "led-corrente",
          ids: [c.id],
          message: `${c.id} recebe ${formatValue(i, "A")}, acima do limite de ${formatValue(limit(c, "imax"), "A")}.`,
          fix: `Coloque em série um resistor de cerca de ${formatValue(needed, "Ω")} para ficar em ${formatValue(limit(c, "imax") / 2, "A")}.`,
        });
      } else if (v < -0.1 && -v <= limit(c, "vr") && !alternating) {
        found.push({ level: "aviso", code: "led-invertido", ids: [c.id], message: `${c.id} está invertido e não acende.`, fix: "Troque os terminais de lugar." });
      }
    }
    checkLimits(c, solution.parts[c.id], alternating, found);
  }
  // O LED queimando vem primeiro: é o conserto que também pode aliviar o resistor.
  const first = (f: Finding) => (f.code === "led-corrente" ? 0 : 1);
  // Excesso na fonte, na chave ou no indutor com a mesma corrente de uma peça queimando é consequência.
  const amps = (id: string) => Math.abs(solution.parts[id].i);
  const causes = found.filter((f) => f.level === "erro").map((f) => amps(f.ids[0]));
  const shown = found.filter((f) => !(f.level === "aviso" && f.code === "corrente" && causes.some((a) => Math.abs(a - amps(f.ids[0])) <= a * 1e-3)));
  return shown.sort((a, b) => first(a) - first(b));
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
    const supply = Math.max(0, ...parts.filter((c) => isVoltageSource(c.kind)).map((c) => Math.abs(c.value)));
    if (!series) return null;
    const value = nextE12(Math.max(1, (supply - target.value) / (limit(target, "imax") / 2)));
    return value > series.value ? { id: series.id, patch: { value }, label: `Consertar: ${series.id} passa a ${formatValue(value, "Ω")}` } : null;
  }
  if (finding.code === "potencia") {
    // Trocar só a potência esconderia o defeito: o LED em série continuaria queimando.
    const amps = Math.abs(solution.parts[target.id].i);
    if (parts.some((c) => c.kind === "LED" && solution.parts[c.id].i > limit(c, "imax") && Math.abs(solution.parts[c.id].i - amps) < amps * 1e-3)) return null;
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
  const slowest = Math.min(...parts.filter((c) => isPeriodic(c.kind)).map((c) => c.freq ?? 60));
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
      vmin: Math.min(...readings.map((r) => r.v)),
      iavg: readings.reduce((sum, r) => sum + r.i, 0) / readings.length,
      ib: Math.max(...readings.map((r) => Math.abs(r.ib ?? 0))),
    };
  }
  return result;
}

/** Inspeciona a montagem, resolve quando possível e confere os limites. */
export function analyze(parts: Component[]): Report {
  const findings = inspect(parts);
  const alternating = parts.some((c) => isPeriodic(c.kind));
  if (parts.length === 0 || findings.some((f) => f.level === "erro")) return { findings, solution: null, alternating };
  try {
    const solution = alternating ? measureAlternating(parts) : solve(parts);
    return { findings: [...findings, ...review(parts, solution, alternating)], solution, alternating };
  } catch (error) {
    findings.push({ level: "erro", code: "sem-solucao", ids: [], message: `Não foi possível calcular: ${(error as Error).message}.`, fix: "Revise as ligações e os valores." });
    return { findings, solution: null, alternating };
  }
}
