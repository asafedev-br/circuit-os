/** Lista dos componentes SMD e onde cada um fica. */
import { BTN_X, LED_X, LED_Z } from "./layout.ts";

// ---------- componentes SMD, posicionados como na placa real ----------
// t: r resistor, c capacitor, rn rede de resistores, q transistor, ta tântalo, l indutor, d diodo, osc oscilador, silk só contorno
export type TipoSMD = "r" | "c" | "rn" | "q" | "ta" | "l" | "d" | "osc";
export type Smd =
  | { t: TipoSMD; x: number; z: number; v: boolean; ref: string }
  | { t: "silk"; x: number; z: number; w: number; d: number; ref: string; v?: undefined };

export const DIM: Record<TipoSMD, [number, number, number]> = { r: [0.2, 0.1, 0.06], c: [0.2, 0.1, 0.08], rn: [0.42, 0.2, 0.06], q: [0.2, 0.14, 0.08], ta: [0.34, 0.2, 0.14], l: [0.46, 0.46, 0.22], d: [0.34, 0.18, 0.1], osc: [0.32, 0.22, 0.1] };
export function gerarSMD(): Smd[] {
  const L: Smd[] = [], n: Record<string, number> = {};
  const add = (t: TipoSMD, x: number, z: number, v = false, pre?: string | null) => {
    const p = pre || { r: 'R', c: 'C', rn: 'RN', q: 'Q', ta: 'C', l: 'L', d: 'D', osc: 'Y' }[t]!;
    n[p] = (n[p] || 0) + 1; L.push({ t, x, z, v, ref: p + n[p] });
  };
  const silk = (x: number, z: number, w: number, d: number, ref: string) => L.push({ t: 'silk', x, z, w, d, ref });
  // resistor de cada LED, logo atrás dele
  for (let i = 0; i < 10; i++) add('r', LED_X(i), LED_Z - 0.45, true);
  // redes de resistores entre displays e SDRAM
  [-2.35, -1.75, -1.15, -0.55].forEach(x => add('rn', x, 2.15));
  // desacoplamento em volta do FPGA e da SDRAM
  for (let x = 0.7; x <= 2.65; x += 0.3) add('c', x, 1.1, false, 'BC');
  for (let x = 1.35; x <= 2.65; x += 0.3) add('c', x, -1.45, false, 'BC');
  for (let x = -1.9; x <= 0.25; x += 0.35) add('c', x, 0.68, false, 'BC');
  [-1.9, -1.3, -0.4, 0.1].forEach(x => add('c', x, 1.8, false, 'BC'));
  add('c', 0.95, 2.3, true, 'BC'); add('c', 0.95, 2.8, true, 'BC'); add('c', 1.7, 2.55, true);
  // coluna à esquerda do LCD
  for (let k = 0; k < 10; k++) add(k % 3 ? 'c' : 'r', -7.15, -2.8 + k * 0.48, false, k % 3 ? 'BC' : null);
  // gravador USB (USB Blaster): CPLD, FT245, oscilador e passivos
  add('osc', -4.05, -3.9); add('c', -3.9, -4.75); add('c', -3.6, -4.75); add('r', -4.95, -4.75, true); add('r', -5.15, -4.75, true);
  add('q', -2.6, -4.7); add('r', -2.6, -4.35);
  // fonte: indutor, diodo, tântalos
  add('l', -5.75, -4.1); add('d', -6.5, -4.25); add('ta', -5.75, -3.55); add('ta', -6.45, -3.65);
  [-2.0, -1.2, 0.6, 1.4].forEach(x => { add('ta', x, -4.62); add('c', x + 0.05, -3.5); });
  // resistores do VGA (conversor de cor) e do PS/2
  [-0.6, -0.33, -0.06].forEach(x => add('r', x, -4.0, true)); [-0.6, -0.33, -0.06].forEach(x => add('r', x, -4.55, true));
  add('r', 2.0, -4.0, true); add('r', 2.25, -4.0, true); add('q', 2.1, -4.6);
  // cartão SD
  [3.9, 4.15, 4.4, 4.65].forEach(x => add('r', x, -4.1, true));
  // entre os GPIO
  [-3.0, -2.55, -2.1, 0.45, 0.9, 1.35].forEach(z => add('c', 4.3, z, true)); add('q', 4.3, -1.55); add('d', 4.3, 0.0, true);
  // botões: capacitor de filtro e resistor de pull-up
  for (let i = 0; i < 3; i++) { add('c', BTN_X(i) + 0.62, 4.5, true); add('r', BTN_X(i) - 0.62, 4.5, true); }
  // canto da frente à direita
  [5.6, 5.95, 6.3, 6.65].forEach(x => add('r', x, 2.6, true)); add('q', 5.8, 3.25); add('c', 6.4, 3.25);
  add('r', -7.2, 2.05);
  // faixa à direita do GPIO 1 (RS-232 e proteção)
  for (let k = 0; k < 9; k++) add(k % 2 ? 'c' : 'r', 6.45, -3.6 + k * 0.42, true, k % 2 ? 'BC' : null);
  [-3.4, -2.6, -1.8].forEach(z => add('d', 7.05, z, true));
  [0.6, 1.2, 1.8].forEach(z => add('c', 7.25, z, true)); add('q', 6.5, 0.4);
  silk(6.75, 1.2, 0.85, 1.1, 'U11');
  // contornos e nomes das peças grandes
  silk(1.65, -0.15, 2.45, 2.45, 'U7'); silk(-0.85, 1.25, 2.6, 0.82, 'U1'); silk(1.5, 1.6, 1.5, 0.8, 'U4');
  silk(0.35, 2.55, 0.8, 0.8, 'U5'); silk(-3.5, -4.1, 1.1, 1.1, 'U8'); silk(-4.7, -4.15, 1.0, 0.65, 'U9');
  [-2.0, -1.2, 0.6, 1.4].forEach((x, k) => silk(x, -3.95, 0.72, 0.8, 'REG' + (k + 1)));
  silk(2.3, 2.55, 0.75, 0.55, 'Y1');
  return L;
}
