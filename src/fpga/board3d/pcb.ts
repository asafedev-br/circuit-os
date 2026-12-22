/** A placa de circuito impresso: trilhas, ilhas e serigrafia desenhadas numa textura. */
import * as THREE from "three";
import { BTN_X, HEX_X, HEX_Z, LED_X, LED_Z, SW_X, Y } from "./layout.ts";
import { mat, tex } from "./materiais.ts";
import { DIM, type Smd } from "./smd.ts";

type Ponto = [number, number];

const px = (x: number) => (x + 8) / 16 * 4096, pz = (z: number) => (z + 6.2) / 12.4 * 3174;

// desenha num quadro lógico de 4096 x 3174 e a tela guarda a metade (2048 x 1587): metade da memória, mesma aparência
function desenha(g: CanvasRenderingContext2D, cw: number, ch: number, smd: Smd[]) {
  const w = 4096, h = 3174; g.setTransform(cw / w, 0, 0, ch / h, 0, 0);
  g.fillStyle = '#10264A'; g.fillRect(0, 0, w, h);
  // trilhas: barramentos paralelos que saem de cada peça e vão até o FPGA, com dobras de 45 graus
  g.lineCap = 'round'; g.lineJoin = 'round';
  let sem = 11; const rnd = (a: number, b: number) => a + ((sem = (sem * 9301 + 49297) % 233280) / 233280) * (b - a);
  const vias: Ponto[] = [];
  const trilha = (pts: Ponto[], larg: number) => {
    // canal escuro e cobre por cima, como trilha sob a máscara de solda
    g.beginPath(); pts.forEach(([x, z], k) => k ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z)));
    g.strokeStyle = 'rgba(3,12,32,.6)'; g.lineWidth = larg + 4; g.stroke();
    g.strokeStyle = 'rgba(48,92,170,.75)'; g.lineWidth = larg; g.stroke();
    g.strokeStyle = 'rgba(120,165,235,.22)'; g.lineWidth = Math.max(1, larg * 0.35); g.stroke();
  };
  // barramento: n trilhas paralelas; anda em z até zm, faz 45 graus até alinhar com x1, segue em z até z1
  const bus = (x0: number, z0: number, x1: number, z1: number, n: number, gap: number, larg = 7, zm: number | null = null) => {
    for (let k = 0; k < n; k++) {
      const o = (k - (n - 1) / 2) * gap, a = x0 + o, b = x1 + o * 0.6;
      const sz = Math.sign(z1 - z0) || 1;
      const meio = (zm == null ? (z0 + z1) / 2 : zm) - o * sz * (Math.sign(b - a) || 1);
      const pts: Ponto[] = [[a, z0], [a, meio], [b, meio + Math.abs(b - a) * sz], [b, z1]];
      trilha(pts, larg); vias.push(pts[0], pts[3]);
    }
  };
  // plano de terra hachurado bem leve
  g.strokeStyle = 'rgba(80,130,210,.07)'; g.lineWidth = 3;
  for (let x = -h; x < w; x += 26) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke(); }
  const FX = 1.65, FZ = -0.15;
  for (let i = 0; i < 10; i++) bus(SW_X(i), 4.45, FX - 1.0 + i * 0.05, FZ + 1.1, 2, 0.09, 6, 4.0 - i * 0.03);
  for (let i = 0; i < 3; i++) bus(BTN_X(i), 4.55, FX + 0.4 + i * 0.2, FZ + 1.1, 2, 0.1, 7, 4.2);
  for (let i = 0; i < 10; i++) bus(LED_X(i), 3.25, FX - 0.4 + i * 0.09, FZ + 1.1, 1, 0, 6, 2.95 - i * 0.03);
  for (let d = 0; d < 4; d++) bus(HEX_X(d) + 0.2, 2.15, FX - 1.05, FZ - 0.6 + d * 0.3, 4, 0.08, 5, 1.9 - d * 0.12);
  bus(-2.8, 0.35, FX - 1.1, FZ - 0.2, 12, 0.13, 5, 0.55);      // LCD
  bus(-0.85, 0.9, FX - 0.9, FZ + 1.1, 14, 0.12, 5, 0.75);      // SDRAM
  bus(1.5, 1.3, FX + 0.3, FZ + 1.1, 6, 0.12, 5);               // flash
  for (let k = 0; k < 18; k++) { const z = -3.6 + k * 0.28; trilha([[2.8, z], [2.75, z], [FX + 1.1, FZ - 0.9 + k * 0.1]], 5); vias.push([2.8, z]); }      // GPIO 0
  for (let k = 0; k < 18; k++) { const z = -3.5 + k * 0.28; trilha([[5.05, z], [4.55, z], [4.25, z + 0.3]], 5); vias.push([4.25, z + 0.3]); }            // GPIO 1
  bus(-0.6, -5.0, FX - 0.7, FZ - 1.1, 6, 0.13, 6, -3.0);       // VGA
  bus(1.7, -4.9, FX + 0.6, FZ - 1.1, 2, 0.14, 6, -3.2);        // PS2
  bus(-3.0, -5.0, FX - 1.0, FZ - 1.1, 2, 0.14, 7, -3.4);       // USB
  // trilhas de energia, mais largas
  trilha([[-4.4, -4.8], [-4.4, -4.3], [-2.4, -4.3], [-2.0, -4.0]], 16); trilha([[-2.0, -4.0], [1.4, -4.0], [1.4, -3.4]], 14);
  trilha([[-7.0, -4.6], [-7.0, 1.8], [-6.6, 2.1]], 12);
  // trilhas soltas de enchimento
  for (let i = 0; i < 45; i++) {
    let x = rnd(-7.6, 7.6), z = rnd(-5.8, 5.9); const pts: Ponto[] = [[x, z]];
    for (let k = 0; k < 3; k++) { const d = rnd(0.2, 1.2), dir = Math.floor(rnd(0, 4)); if (dir === 0) x += d * (rnd(0, 1) > .5 ? 1 : -1); else if (dir === 1) z += d * (rnd(0, 1) > .5 ? 1 : -1); else { x += d * .7; z += d * .7 * (dir === 2 ? 1 : -1); } pts.push([x, z]); }
    trilha(pts, rnd(4, 7)); vias.push(pts[0], pts[pts.length - 1]);
  }
  // vias nas pontas e algumas espalhadas
  for (let i = 0; i < 120; i++) vias.push([rnd(-7.8, 7.8), rnd(-6, 6)]);
  vias.forEach(([x, z]) => { const X = px(x), Z = pz(z); g.fillStyle = 'rgba(190,160,85,.7)'; g.beginPath(); g.arc(X, Z, 7, 0, 7); g.fill(); g.fillStyle = '#06142e'; g.beginPath(); g.arc(X, Z, 3, 0, 7); g.fill(); });
  // ilhas de solda, contorno em serigrafia branca e nome de cada peça (R12, BC4, RN3...)
  const U = 4096 / 16;
  smd.forEach(c => {
    let [cw, cd]: number[] = c.t === 'silk' ? [c.w, c.d] : DIM[c.t]; if (c.v) [cw, cd] = [cd, cw];
    const X = px(c.x), Z = pz(c.z), W = cw * U, D = cd * U;
    if (c.t !== 'silk') {
      g.fillStyle = '#a3a9b3';
      const pw = Math.min(W, D) * 0.55;
      if (c.t === 'rn') { for (let k = 0; k < 4; k++) { const o = (k - 1.5) * W * 0.24; g.fillRect(X + o - 5, Z - D / 2 - 9, 10, 9); g.fillRect(X + o - 5, Z + D / 2, 10, 9); } }
      else if (W >= D) { g.fillRect(X - W / 2 - 6, Z - pw / 2 - 3, 14, pw + 6); g.fillRect(X + W / 2 - 8, Z - pw / 2 - 3, 14, pw + 6); }
      else { g.fillRect(X - pw / 2 - 3, Z - D / 2 - 6, pw + 6, 14); g.fillRect(X - pw / 2 - 3, Z + D / 2 - 8, pw + 6, 14); }
    }
    g.strokeStyle = 'rgba(220,227,238,.85)'; g.lineWidth = c.t === 'silk' ? 4 : 3;
    g.strokeRect(X - W / 2 - 10, Z - D / 2 - 10, W + 20, D + 20);
    g.fillStyle = 'rgba(220,227,238,.95)'; g.font = `600 ${c.t === 'silk' ? 30 : 21}px "DM Mono", monospace`;
    if (c.t === 'silk') { g.textAlign = 'left'; g.fillText(c.ref, X - W / 2 - 8, Z - D / 2 - 26); }
    else if (W >= D) { g.textAlign = 'center'; g.fillText(c.ref, X, Z - D / 2 - 24); }
    else { g.textAlign = 'left'; g.fillText(c.ref, X + W / 2 + 14, Z); }
    if (c.t === 'silk') { g.beginPath(); g.arc(X - W / 2 + 14, Z - D / 2 + 14, 6, 0, 7); g.fill(); } // marca do pino 1
  });
  g.fillStyle = '#DCE3EE'; g.strokeStyle = '#DCE3EE'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 44px "DM Mono", monospace';
  for (let i = 0; i < 10; i++) g.fillText('SW' + i, px(SW_X(i)), pz(5.92));
  g.font = '700 38px "DM Mono", monospace';
  ['BUTTON0', 'BUTTON1', 'BUTTON2'].forEach((t2, i) => g.fillText(t2, px(BTN_X(i)), pz(5.85)));
  g.font = '600 30px "DM Mono", monospace';
  for (let i = 0; i < 10; i++) g.fillText('LEDG' + i, px(LED_X(i)), pz(LED_Z + 0.42));
  for (let d = 0; d < 4; d++) g.fillText('HEX' + d, px(HEX_X(d)), pz(HEX_Z - 1.0));
  g.textAlign = 'center'; g.font = '600 34px "DM Mono", monospace';
  g.fillText('GPIO 0', px(3.2), pz(2.15)); g.fillText('GPIO 1', px(5.45), pz(2.15));
  g.font = '600 34px "DM Mono", monospace'; g.fillText('POWER', px(-6.2), pz(-4.7)); g.fillText('LOAD', px(-5.0), pz(-4.45));
  g.fillText('USB', px(-3.0), pz(-4.5)); g.fillText('VGA', px(-0.6), pz(-4.75)); g.fillText('PS2', px(2.2), pz(-4.62)); g.fillText('SD CARD', px(4.4), pz(-3.7));
  g.fillText('FLASH', px(1.5), pz(2.15)); g.fillText('RUN', px(-7.55), pz(3.95)); g.fillText('PROG', px(-7.55), pz(2.05));
}

/** Põe a placa na cena. `redesenhou` avisa quando as fontes chegam e a textura é refeita. */
export function criarPcb(cena: THREE.Scene, smd: Smd[], redesenhou: () => void) {
  const t = tex(2048, 1587, (g, w, h) => desenha(g, w, h, smd));
  // redesenha quando as fontes terminarem de carregar
  if (document.fonts) Promise.all([document.fonts.load('500 20px "DM Mono"'), document.fonts.load('600 20px Barlow')]).catch(() => {}).then(() => { const c = t.userData.canvas as HTMLCanvasElement; desenha(c.getContext('2d')!, c.width, c.height, smd); t.needsUpdate = true; redesenhou(); });
  const lados = mat(0x0a1d3a, { roughness: 0.6 });
  const topo = new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0.08 });
  const p = new THREE.Mesh(new THREE.BoxGeometry(16, 0.16, 12.4), [lados, lados, topo, lados, lados, lados]);
  p.position.y = Y - 0.08; p.receiveShadow = true; p.castShadow = true; cena.add(p);
}
