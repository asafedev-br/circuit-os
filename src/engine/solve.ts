import { solveLinear } from "./linear.ts";
import { GROUND, isPeriodic, isVoltageSource, resistance, type Component, type Reading, type Solution } from "./types.ts";

const VT = 0.025852; // tensão térmica a 27 °C
const IDEALITY = 2;
const NVT = IDEALITY * VT;
const GMIN = 1e-12; // condutância mínima para o terra, evita nó sem referência

/** Corrente de saturação tal que o diodo conduza 10 mA na queda direta informada. */
export const saturation = (forward: number) => 0.01 / Math.expm1(forward / NVT);

/** Estado dos elementos que guardam energia, entre um passo de tempo e o seguinte. */
export type Memory = Record<string, { v: number; i: number }>;

export interface Step {
  dt: number;
  memory: Memory;
  /** Instante que está sendo calculado, para as fontes senoidais. */
  t: number;
  /** Primeiro passo usa Euler implícito; os demais, a regra do trapézio. */
  first: boolean;
}

const isDiode = (c: Component) => c.kind === "D" || c.kind === "LED" || c.kind === "ZD";
const ZENER = 0.005; // o zener conduz 5 mA ao contrário na tensão nominal
const forwardIs = (c: Component) => saturation(c.kind === "ZD" ? 0.7 : c.value);

/** Corrente e inclinação da junção na tensão `v`. O zener soma a ruptura reversa. */
function junctionCurrent(c: Component, v: number): [number, number] {
  const is = forwardIs(c);
  if (c.kind !== "ZD") return [is * Math.expm1(v / NVT), (is * Math.exp(v / NVT)) / NVT];
  // Muito além da ruptura a curva segue em reta: sem isso o zener direto na fonte estouraria a conta.
  const x = (-v - c.value) / NVT;
  const knee = Math.exp(Math.min(x, 20)) * ZENER;
  const breakdown = x > 20 ? knee * (1 + x - 20) : knee;
  return [is * Math.expm1(v / NVT) - breakdown, (is * Math.exp(v / NVT) + knee) / NVT];
}

/** Limita o passo de Newton dos dois lados: condução direta e, no zener, a ruptura. */
function nextJunction(c: Component, raw: number, previous: number): number {
  if (c.kind === "ZD" && raw < -c.value / 2) return -c.value - limit(-raw - c.value, -previous - c.value, ZENER);
  return limit(raw, previous, forwardIs(c));
}

/** Limita o salto de tensão na junção para o método de Newton não divergir. */
function limit(next: number, previous: number, is: number): number {
  const critical = NVT * Math.log(NVT / (Math.SQRT2 * is));
  if (next <= critical || Math.abs(next - previous) <= 2 * NVT) return next;
  if (previous <= 0) return NVT * Math.log(next / NVT);
  const arg = 1 + (next - previous) / NVT;
  return arg > 0 ? previous + NVT * Math.log(arg) : critical;
}

/**
 * Análise nodal modificada. Sem `step`, calcula o regime permanente em CC
 * (capacitor aberto, indutor em curto). Com `step`, avança um passo no tempo.
 */
export function solve(parts: Component[], step?: Step): Solution {
  const names = [...new Set(parts.flatMap((c) => [c.a, c.b]))].filter((n) => n !== GROUND);
  const index = new Map(names.map((n, k) => [n, k]));
  // Fontes de tensão e indutores têm a própria corrente como incógnita.
  const branches = parts.filter((c) => isVoltageSource(c.kind) || c.kind === "L");
  const size = names.length + branches.length;
  const junction = new Map(parts.filter(isDiode).map((c) => [c.id, 0]));

  let x: number[] = [];
  let converged = false;
  for (let iteration = 0; iteration < 200 && !converged; iteration++) {
    const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    const z = new Array<number>(size).fill(0);
    names.forEach((_, k) => (A[k][k] += GMIN));

    const conductance = (c: Component, g: number) => {
      const a = index.get(c.a);
      const b = index.get(c.b);
      if (a !== undefined) A[a][a] += g;
      if (b !== undefined) A[b][b] += g;
      if (a !== undefined && b !== undefined) {
        A[a][b] -= g;
        A[b][a] -= g;
      }
    };
    /** Fonte de corrente que empurra `amps` de a para b por dentro do componente. */
    const current = (c: Component, amps: number) => {
      const a = index.get(c.a);
      const b = index.get(c.b);
      if (a !== undefined) z[a] -= amps;
      if (b !== undefined) z[b] += amps;
    };

    for (const c of parts) {
      const ohms = resistance(c);
      if (ohms !== null) conductance(c, 1 / ohms);
      else if (c.kind === "I") current(c, c.value);
      else if (c.kind === "S") conductance(c, c.value ? 1e3 : 0); // fechada vale 1 miliohm
      else if (c.kind === "C" && step) {
        const past = step.memory[c.id];
        const g = ((step.first ? 1 : 2) * c.value) / step.dt;
        conductance(c, g);
        current(c, -(g * past.v + (step.first ? 0 : past.i)));
      } else if (isDiode(c)) {
        const vd = junction.get(c.id)!;
        const [amps, slope] = junctionCurrent(c, vd);
        const g = slope + GMIN;
        const id = amps + GMIN * vd;
        conductance(c, g);
        current(c, id - g * vd);
      }
    }

    branches.forEach((c, k) => {
      const row = names.length + k;
      const a = index.get(c.a);
      const b = index.get(c.b);
      if (a !== undefined) {
        A[a][row] += 1;
        A[row][a] += 1;
      }
      if (b !== undefined) {
        A[b][row] -= 1;
        A[row][b] -= 1;
      }
      if (c.kind === "V") z[row] = c.value;
      // Em regime contínuo a senoide vale a sua média: zero.
      else if (c.kind === "AC") z[row] = step ? c.value * Math.sin(2 * Math.PI * (c.freq ?? 60) * step.t) : 0;
      // A onda quadrada vai de 0 ao pico, metade do período em cada nível.
      else if (c.kind === "SQ") z[row] = step && (step.t * (c.freq ?? 60)) % 1 < 0.5 ? c.value : 0;
      else if (step) {
        const past = step.memory[c.id];
        const r = ((step.first ? 1 : 2) * c.value) / step.dt;
        A[row][row] -= r;
        z[row] = -r * past.i - (step.first ? 0 : past.v);
      }
    });

    x = solveLinear(A, z);
    converged = true;
    for (const c of parts.filter(isDiode)) {
      const raw = (x[index.get(c.a) ?? -1] ?? 0) - (x[index.get(c.b) ?? -1] ?? 0);
      const previous = junction.get(c.id)!;
      const next = nextJunction(c, raw, previous);
      if (Math.abs(next - previous) > 1e-9) converged = false;
      junction.set(c.id, next);
    }
  }
  if (!converged) throw new Error("a simulação não convergiu");

  const nodes: Record<string, number> = { [GROUND]: 0 };
  names.forEach((n, k) => (nodes[n] = x[k]));

  const readings: Record<string, Reading> = {};
  for (const c of parts) {
    const v = nodes[c.a] - nodes[c.b];
    let i = 0;
    const ohms = resistance(c);
    if (ohms !== null) i = v / ohms;
    else if (c.kind === "I") i = c.value;
    else if (c.kind === "S") i = c.value ? v * 1e3 : 0;
    else if (isVoltageSource(c.kind) || c.kind === "L") i = x[names.length + branches.indexOf(c)];
    else if (c.kind === "C" && step) {
      const past = step.memory[c.id];
      const g = ((step.first ? 1 : 2) * c.value) / step.dt;
      i = g * (v - past.v) - (step.first ? 0 : past.i);
    } else if (isDiode(c)) i = junctionCurrent(c, v)[0];
    // Corta o resíduo da condutância mínima, que apareceria como picoampères.
    const clean = (x: number, floor = 1e-10) => (Math.abs(x) < floor ? 0 : x);
    readings[c.id] = { v: clean(v, 1e-7), i: clean(i), p: clean(v * i) };
  }
  return { nodes, parts: readings };
}

export interface Sample extends Solution {
  t: number;
}

/** Resposta no tempo, partindo de capacitores descarregados e indutores sem corrente. */
export function transient(parts: Component[], duration: number, steps = 500): Sample[] {
  if (!(duration > 0) || !(steps >= 1)) throw new Error("duração e passos devem ser positivos");
  const dt = duration / steps;
  const memory: Memory = {};
  for (const c of parts) if (c.kind === "C" || c.kind === "L") memory[c.id] = { v: 0, i: 0 };

  const samples: Sample[] = [];
  // Com passo grande demais para o circuito, o trapézio oscila em torno do valor certo.
  // Nesse caso todos os passos usam Euler implícito, menos preciso, mas estável.
  const fastest = fastestConstant(parts);
  const coarse = dt > fastest;
  for (let n = 1; n <= steps; n++) {
    const solution = solve(parts, { dt, memory, first: coarse || n === 1, t: n * dt });
    for (const id of Object.keys(memory)) {
      const { v, i } = solution.parts[id];
      memory[id] = { v, i };
    }
    samples.push({ t: n * dt, ...solution });
  }
  return samples;
}

/** Menor constante de tempo, estimada com o menor resistor. Sem C nem L, não há limite. */
function fastestConstant(parts: Component[]): number {
  const resistors = parts.map(resistance).filter((r): r is number => r !== null);
  const low = Math.min(...resistors), high = resistors.reduce((sum, r) => sum + r, 0);
  const taus = parts
    .filter((c) => c.kind === "C" || c.kind === "L")
    .map((c) => (c.kind === "C" ? (resistors.length ? low : 1) * c.value : c.value / (high || 1)));
  return taus.length ? Math.min(...taus) : Infinity;
}

/**
 * Duração que mostra bem a resposta: cinco períodos da fonte senoidal mais lenta ou,
 * sem ela, cinco vezes a maior constante de tempo (estimada com a soma das resistências).
 */
export function suggestDuration(parts: Component[]): number {
  const frequencies = parts.filter((c) => isPeriodic(c.kind)).map((c) => c.freq ?? 60);
  if (frequencies.length) return 5 / Math.min(...frequencies);
  const ohms = parts.reduce((sum, c) => sum + (resistance(c) ?? 0), 0) || 1;
  const taus = parts.filter((c) => c.kind === "C" || c.kind === "L").map((c) => (c.kind === "C" ? ohms * c.value : c.value / ohms));
  return taus.length ? Number((5 * Math.max(...taus)).toPrecision(2)) : 0.005;
}
