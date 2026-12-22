// Modelo 3D da placa Terasic DE0 (Three.js), vindo da Bancada DE0.
// Só desenha quando algo muda: não há laço contínuo.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { SW_PINS, BUTTON_PINS, LED_PINS, HEX_PINS, DP_PINS } from './pins.ts';

const Y = 0.1;              // topo da placa
// layout medido nas fotos da placa real: chaves e botões na borda da frente,
// displays logo atrás das chaves, LEDs à direita deles, LCD grande atrás, GPIO à direita
const SW_X = i => -0.4 - i * 0.74;
const BTN_X = i => 4.1 - i * 1.5;
const HEX_X = d => -3.25 - d * 0.98;
const HEX_Z = 3.0;
const LED_X = i => 3.7 - i * 0.64;
const LED_Z = 3.5;
const LINHA_CHAVES = 5.05;
const COR_SEG_OFF = new THREE.Color(0x2a1513), COR_SEG_ON = new THREE.Color(1.0, 0.08, 0.05);
// regiões que a câmera enquadra: direção, alvo, meia largura (lw) e meia altura (lh) a caber no quadro
const VISTAS = {
  angulo: { dir: [-0.3, 16, 14], alvo: [0, 0.3, 0.1], lw: 9.7, lh: 6.4 },
  cima: { dir: [0, 24, 0.5], alvo: [0, 0.6, -0.55], lw: 8.6, lh: 8 },
  chaves: { dir: [0, 6.6, 7.6], alvo: [-1.35, 0, 2.7], lw: 6.9, lh: 2.9 },
  displays: { dir: [0, 6.8, 5.9], alvo: [-4.7, 0, 2.9], lw: 3.7, lh: 2.5 },
};

function tex(w, h, f) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  f(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.userData.canvas = c; return t;
}
// materiais iguais são compartilhados (menos trabalho para a GPU). matU cria um material só da peça, para quem muda de cor depois.
const cacheMat = new Map();
const mat = (cor, o = {}) => { const k = cor + JSON.stringify(o); if (!cacheMat.has(k)) cacheMat.set(k, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55, metalness: 0.05, ...o })); return cacheMat.get(k); };
const matU = (cor, o = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55, metalness: 0.05, ...o });

// ---------- componentes SMD, posicionados como na placa real ----------
// t: r resistor, c capacitor, rn rede de resistores, q transistor, ta tântalo, l indutor, d diodo, osc oscilador, silk só contorno
const DIM = { r: [0.2, 0.1, 0.06], c: [0.2, 0.1, 0.08], rn: [0.42, 0.2, 0.06], q: [0.2, 0.14, 0.08], ta: [0.34, 0.2, 0.14], l: [0.46, 0.46, 0.22], d: [0.34, 0.18, 0.1], osc: [0.32, 0.22, 0.1] };
function gerarSMD() {
  const L = [], n = {};
  const add = (t, x, z, v = false, pre) => {
    const p = pre || { r: 'R', c: 'C', rn: 'RN', q: 'Q', ta: 'C', l: 'L', d: 'D', osc: 'Y' }[t];
    n[p] = (n[p] || 0) + 1; L.push({ t, x, z, v, ref: p + n[p] });
  };
  const silk = (x, z, w, d, ref) => L.push({ t: 'silk', x, z, w, d, ref });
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

export class Board3D {
  constructor(el, ev) {
    this.el = el; this.ev = ev;
    this.alvos = [];
    this.cena = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;
    el.appendChild(r.domElement);
    const pm = new THREE.PMREMGenerator(r);
    this.cena.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    this.cena.environmentIntensity = 0.5;
    this.rot = new CSS2DRenderer(); this.rot.domElement.className = 'rotulos'; el.appendChild(this.rot.domElement);
    this.ctl = new OrbitControls(this.cam, r.domElement);
    Object.assign(this.ctl, { enableDamping: false, maxPolarAngle: Math.PI * 0.44, minDistance: 6, maxDistance: 48, zoomSpeed: 0.8, enablePan: false });
    this.vista('angulo', false);
    this.luzes(); this.montar(); this.interacao();
    new ResizeObserver(() => this.tamanho()).observe(el); this.tamanho();
    this.ctl.addEventListener('change', () => this.pede());
    this.ctl.addEventListener('start', () => { this._usuario = true; this.voo = null; });
  }

  // pede um quadro; a sequência só continua enquanto houver algo se mexendo
  pede() {
    if (this.quadroPedido) return;
    this.quadroPedido = requestAnimationFrame(agora => {
      const dt = this.antes ? Math.min(0.1, (agora - this.antes) / 1000) : 1 / 60;
      this.quadroPedido = 0;
      const ativo = this.anima(dt);
      if (this.sombraSuja) { this.r.shadowMap.needsUpdate = true; this.sombraSuja = false; }
      this.r.render(this.cena, this.cam); this.rot.render(this.cena, this.cam);
      if (ativo) { this.antes = agora; this.pede(); } else this.antes = 0;
    });
  }

  tamanho() {
    const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return;
    this.cam.aspect = w / h;
    this.cam.fov = w / h < 1.1 ? 36 : 30; // tela estreita: abre um pouco o ângulo
    this.cam.updateProjectionMatrix();
    this.r.setSize(w, h); this.rot.setSize(w, h);
    if (!this._usuario && !this.voo) this.vista(this._vistaAtual || 'angulo', false);
    this.pede();
  }

  // enquadra a região pedida: a distância vem do tamanho dela e do formato do quadro
  vista(tipo, suave = true) {
    const D = VISTAS[tipo] || VISTAS.angulo; this._vistaAtual = VISTAS[tipo] ? tipo : 'angulo';
    this.el.classList.toggle('perto', tipo === 'displays'); // as letras dos segmentos só cabem de perto
    const a = new THREE.Vector3(...D.alvo);
    const asp = this.el.clientWidth / Math.max(1, this.el.clientHeight) || 1.6;
    if (tipo === 'chaves' && asp < 1.5) a.z -= 0.6; // quadro mais alto: sobe o foco para não sobrar fundo vazio embaixo
    const tg = Math.tan(this.cam.fov * Math.PI / 360);
    const dist = Math.min(48, Math.max(7, D.lw * 1.02 / (tg * asp), D.lh * 1.02 / tg));
    const p = new THREE.Vector3(...D.dir).normalize().multiplyScalar(dist).add(a);
    if (!suave || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.cam.position.copy(p); this.ctl.target.copy(a); this.voo = null; this.ctl?.update(); this.pede(); return; }
    this._usuario = false; this.voo = { de: this.cam.position.clone(), para: p, ad: this.ctl.target.clone(), ap: a, t: 0 }; this.pede();
  }

  luzes() {
    this.cena.add(new THREE.HemisphereLight(0xdfe6ff, 0x1a1d22, 0.7));
    const sol = new THREE.DirectionalLight(0xfff6ea, 2.4); sol.position.set(-7, 16, 9); sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.02;
    Object.assign(sol.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 });
    this.cena.add(sol);
    const fill = new THREE.DirectionalLight(0xdbe6ff, 0.6); fill.position.set(9, 6, -8); this.cena.add(fill);
    const chao = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.4 }));
    chao.rotation.x = -Math.PI / 2; chao.position.y = -1.02; chao.receiveShadow = true; this.cena.add(chao);
  }

  // ---------- ajudantes de geometria ----------
  caixa(w, h, d, m, x, y, z, sombra = true) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'number' ? mat(m) : m);
    o.position.set(x, y, z); o.castShadow = sombra; o.receiveShadow = true; this.cena.add(o); return o;
  }
  cil(rt, rb, h, m, x, y, z, seg = 24) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof m === 'number' ? mat(m) : m);
    o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; this.cena.add(o); return o;
  }
  rotulo(txt, x, y, z, cls = '') {
    const d = document.createElement('div'); d.className = 'rot ' + cls; d.textContent = txt;
    const o = new CSS2DObject(d); o.position.set(x, y, z); this.cena.add(o); return o;
  }
  alvo(obj, dados) { obj.userData = dados; this.alvos.push(obj); }

  // ---------- montagem ----------
  montar() {
    this.smd = gerarSMD();
    this.parafusos(); this.pcb(); this.componentes(); this.conectores();
    this.displays(); this.leds(); this.chavesEBotoes(); this.montarPernas(); this.lcd('   CIRCUIT OS   ', '  DE0 EM VHDL');
  }

  parafusos() {
    const latao = mat(0xc9a227, { metalness: 0.85, roughness: 0.3 }), furo = mat(0xd8b64a, { metalness: 0.9, roughness: 0.35 });
    [[-7.68, -5.88], [7.68, -5.88], [-7.68, 5.9], [7.68, 5.9]].forEach(([x, z]) => {
      this.cil(0.17, 0.17, 0.86, latao, x, -0.49, z, 6);              // pé sob a placa
      this.cil(0.3, 0.3, 0.03, furo, x, Y + 0.015, z, 32);            // arruela
      this.cil(0.19, 0.19, 0.12, mat(0x9aa1ab, { metalness: 0.95, roughness: 0.3 }), x, Y + 0.09, z, 24);
      this.caixa(0.24, 0.01, 0.045, 0x3c4046, x, Y + 0.156, z, false).rotation.y = 0.6;
      this.caixa(0.24, 0.01, 0.045, 0x3c4046, x, Y + 0.1565, z, false).rotation.y = 0.6 + Math.PI / 2;
    });
  }

  pcb() {
    const px = x => (x + 8) / 16 * 4096, pz = z => (z + 6.2) / 12.4 * 3174;
    // desenha num quadro lógico de 4096 x 3174 e a tela guarda a metade (2048 x 1587): metade da memória, mesma aparência
    const desenha = (g, cw, ch) => {
      const w = 4096, h = 3174; g.setTransform(cw / w, 0, 0, ch / h, 0, 0);
      g.fillStyle = '#10264A'; g.fillRect(0, 0, w, h);
      // trilhas: barramentos paralelos que saem de cada peça e vão até o FPGA, com dobras de 45 graus
      g.lineCap = 'round'; g.lineJoin = 'round';
      let sem = 11; const rnd = (a, b) => a + ((sem = (sem * 9301 + 49297) % 233280) / 233280) * (b - a);
      const vias = [];
      const trilha = (pts, larg) => {
        // canal escuro e cobre por cima, como trilha sob a máscara de solda
        g.beginPath(); pts.forEach(([x, z], k) => k ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z)));
        g.strokeStyle = 'rgba(3,12,32,.6)'; g.lineWidth = larg + 4; g.stroke();
        g.strokeStyle = 'rgba(48,92,170,.75)'; g.lineWidth = larg; g.stroke();
        g.strokeStyle = 'rgba(120,165,235,.22)'; g.lineWidth = Math.max(1, larg * 0.35); g.stroke();
      };
      // barramento: n trilhas paralelas; anda em z até zm, faz 45 graus até alinhar com x1, segue em z até z1
      const bus = (x0, z0, x1, z1, n, gap, larg = 7, zm = null) => {
        for (let k = 0; k < n; k++) {
          const o = (k - (n - 1) / 2) * gap, a = x0 + o, b = x1 + o * 0.6;
          const sz = Math.sign(z1 - z0) || 1;
          const meio = (zm == null ? (z0 + z1) / 2 : zm) - o * sz * (Math.sign(b - a) || 1);
          const pts = [[a, z0], [a, meio], [b, meio + Math.abs(b - a) * sz], [b, z1]];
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
        let x = rnd(-7.6, 7.6), z = rnd(-5.8, 5.9); const pts = [[x, z]];
        for (let k = 0; k < 3; k++) { const d = rnd(0.2, 1.2), dir = Math.floor(rnd(0, 4)); if (dir === 0) x += d * (rnd(0, 1) > .5 ? 1 : -1); else if (dir === 1) z += d * (rnd(0, 1) > .5 ? 1 : -1); else { x += d * .7; z += d * .7 * (dir === 2 ? 1 : -1); } pts.push([x, z]); }
        trilha(pts, rnd(4, 7)); vias.push(pts[0], pts[pts.length - 1]);
      }
      // vias nas pontas e algumas espalhadas
      for (let i = 0; i < 120; i++) vias.push([rnd(-7.8, 7.8), rnd(-6, 6)]);
      vias.forEach(([x, z]) => { const X = px(x), Z = pz(z); g.fillStyle = 'rgba(190,160,85,.7)'; g.beginPath(); g.arc(X, Z, 7, 0, 7); g.fill(); g.fillStyle = '#06142e'; g.beginPath(); g.arc(X, Z, 3, 0, 7); g.fill(); });
      // ilhas de solda, contorno em serigrafia branca e nome de cada peça (R12, BC4, RN3...)
      const U = 4096 / 16;
      this.smd.forEach(c => {
        let [cw, cd] = c.t === 'silk' ? [c.w, c.d] : DIM[c.t]; if (c.v) [cw, cd] = [cd, cw];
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
      g.font = '800 70px Barlow, sans-serif'; g.textAlign = 'left'; g.fillText('ALTERA', px(5.05), pz(4.95));
      g.font = '600 34px Barlow, sans-serif'; g.fillText('UNIVERSITY', px(5.1), pz(5.45)); g.fillText('PROGRAM', px(5.1), pz(5.8));
      g.textAlign = 'center'; g.font = '600 34px "DM Mono", monospace';
      g.fillText('GPIO 0', px(3.2), pz(2.15)); g.fillText('GPIO 1', px(5.45), pz(2.15));
      g.font = '600 24px "DM Mono", monospace'; g.fillText('www.terasic.com', px(4.2), pz(-0.6)); g.font = '600 34px "DM Mono", monospace'; g.fillText('POWER', px(-6.2), pz(-4.7)); g.fillText('LOAD', px(-5.0), pz(-4.45));
      g.fillText('USB', px(-3.0), pz(-4.5)); g.fillText('VGA', px(-0.6), pz(-4.75)); g.fillText('PS2', px(2.2), pz(-4.62)); g.fillText('SD CARD', px(4.4), pz(-3.7));
      g.fillText('FLASH', px(1.5), pz(2.15)); g.fillText('RUN', px(-7.55), pz(3.95)); g.fillText('PROG', px(-7.55), pz(2.05));
    };
    const t = tex(2048, 1587, desenha);
    // redesenha quando as fontes terminarem de carregar
    if (document.fonts) Promise.all([document.fonts.load('500 20px "DM Mono"'), document.fonts.load('600 20px Barlow')]).catch(() => {}).then(() => { const c = t.userData.canvas; desenha(c.getContext('2d'), c.width, c.height); t.needsUpdate = true; this.pede(); this._lcdForca = true; if (this.lcdTxt) this.lcd(...this.lcdTxt); this._lcdForca = false; });
    const lados = mat(0x0a1d3a, { roughness: 0.6 });
    const topo = new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0.08 });
    const p = new THREE.Mesh(new THREE.BoxGeometry(16, 0.16, 12.4), [lados, lados, topo, lados, lados, lados]);
    p.position.y = Y - 0.08; p.receiveShadow = true; p.castShadow = true; this.cena.add(p);
  }

  // pernas pequenas (de chips e chaves): todas num só InstancedMesh
  perna(w, h, d, x, y, z) { (this.pernas = this.pernas || []).push([w, h, d, x, y, z]); }
  montarPernas() {
    const lista = this.pernas || []; if (!lista.length) return;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0x9aa0a8, { metalness: 0.9, roughness: 0.3 }), lista.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), e = new THREE.Vector3();
    lista.forEach((b, k) => { m4.compose(p.set(b[3], b[4], b[5]), q, e.set(b[0], b[1], b[2])); im.setMatrixAt(k, m4); });
    im.receiveShadow = true; this.cena.add(im);
  }

  chip(w, d, h, l1, l2, x, z, pernas = true) {
    const t = tex(512, Math.round(512 * d / w), (g, W, H) => { g.fillStyle = '#18191c'; g.fillRect(0, 0, W, H); g.fillStyle = '#8f959e'; g.textAlign = 'center'; g.font = `700 ${Math.round(W / 9)}px Barlow, sans-serif`; g.fillText(l1, W / 2, H / 2 - 6); g.font = `500 ${Math.round(W / 14)}px "DM Mono", monospace`; g.fillText(l2, W / 2, H / 2 + W / 10); g.beginPath(); g.arc(W * .1, H * .14, W * .03, 0, 7); g.fill(); });
    const lado = mat(0x18191c, { roughness: 0.4 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [lado, lado, new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 }), lado, lado, lado]);
    m.position.set(x, Y + h / 2, z); m.castShadow = true; m.receiveShadow = true; this.cena.add(m);
    if (pernas) { const n = Math.floor(w / 0.12); for (let i = 0; i < n; i++) { const px = x - w / 2 + 0.06 + i * (w - 0.12) / (n - 1); this.perna(0.04, 0.03, 0.14, px, Y + 0.02, z - d / 2 - 0.05); this.perna(0.04, 0.03, 0.14, px, Y + 0.02, z + d / 2 + 0.05); } }
    return m;
  }

  componentes() {
    this.chip(2.2, 2.2, 0.2, 'CYCLONE III', 'EP3C16F484C6', 1.65, -0.15, false);
    this.rotulo('FPGA', 1.65, 0.7, -0.15, 'nome');
    this.chip(2.4, 0.62, 0.1, 'SDRAM', '8MB', -0.85, 1.25);
    this.chip(1.3, 0.6, 0.1, 'FLASH', '4MB', 1.5, 1.6);
    this.chip(0.6, 0.6, 0.1, 'EPCS4', 'CONFIG', 0.35, 2.55);
    this.caixa(0.6, 0.2, 0.4, mat(0x8f969f, { metalness: 0.9, roughness: 0.3 }), 2.3, Y + 0.1, 2.55);
    this.rotulo('50 MHz', 2.3, 0.45, 2.55, 'mini');
    // reguladores perto dos conectores do fundo
    [-2.0, -1.2, 0.6, 1.4].forEach(x => { this.caixa(0.55, 0.18, 0.5, 0x1a1b1e, x, Y + 0.09, -4.05); this.caixa(0.5, 0.04, 0.2, mat(0x9aa0a8, { metalness: 0.9 }), x, Y + 0.02, -3.72); });
    // gravador USB embutido (USB Blaster)
    this.chip(0.9, 0.9, 0.1, 'EPM240', 'CPLD', -3.5, -4.1);
    this.chip(0.8, 0.45, 0.08, 'FT245', 'USB', -4.7, -4.15);
    this.chip(0.6, 0.9, 0.08, 'MAX', '3232', 6.75, 1.2);
    this.montarSMD();
    // chave RUN/PROG ao lado dos displays
    this.caixa(0.5, 0.3, 1.1, mat(0x7d828a, { metalness: 0.85, roughness: 0.35 }), -7.55, Y + 0.15, 3.0);
    this.caixa(0.22, 0.2, 0.28, 0x1d1e22, -7.55, Y + 0.38, 3.3);
    // slot de cartão SD
    this.caixa(1.5, 0.18, 1.6, mat(0x7d828a, { metalness: 0.85, roughness: 0.35 }), 4.4, Y + 0.09, -5.2);
  }

  montarSMD() {
    // agrupa caixas pela cor e desenha cada grupo numa InstancedMesh (poucas chamadas de desenho)
    const grupos = new Map();
    const M = {
      preto: mat(0x1b1c1f, { roughness: 0.5 }), bege: mat(0xb08455, { roughness: 0.6 }), metal: mat(0x9ea4ac, { metalness: 0.85, roughness: 0.3 }),
      tantalo: mat(0xc99418, { roughness: 0.45 }), faixa: mat(0x5a3d0c), indutor: mat(0x3a3b40, { roughness: 0.6 }), topoInd: mat(0x4a4d53, { roughness: 0.5 }), cinza: mat(0x8a9098),
    };
    const box = (m, w, h, d, x, y, z) => { if (!grupos.has(m)) grupos.set(m, []); grupos.get(m).push([w, h, d, x, y, z]); };
    this.smd.forEach(c => {
      if (c.t === 'silk') return;
      const [W0, D0, H] = DIM[c.t]; const W = c.v ? D0 : W0, D = c.v ? W0 : D0, x = c.x, z = c.z;
      const ao = (a, b) => c.v ? [x + b, z + a] : [x + a, z + b]; // a = ao longo do comprimento, b = de lado
      const L = c.v ? D : W, Lx = c.v ? W : D; // comprimento e largura
      const caixa = (m, al, la, h, a, b, y) => { const [px, pz] = ao(a, b); box(m, c.v ? la : al, h, c.v ? al : la, px, y, pz); };
      if (c.t === 'r' || c.t === 'c') {
        caixa(c.t === 'r' ? M.preto : M.bege, L * 0.72, Lx, H, 0, 0, Y + H / 2);
        [-1, 1].forEach(sd => caixa(M.metal, L * 0.16, Lx + 0.006, H + 0.006, sd * L * 0.42, 0, Y + H / 2));
      } else if (c.t === 'rn') {
        caixa(M.preto, L, Lx, H, 0, 0, Y + H / 2);
        for (let k = 0; k < 4; k++) [-1, 1].forEach(sd => caixa(M.metal, 0.05, 0.05, 0.03, (k - 1.5) * L * 0.24, sd * (Lx / 2 + 0.02), Y + 0.015));
      } else if (c.t === 'q') {
        caixa(M.preto, L, Lx * 0.7, H, 0, 0, Y + H / 2 + 0.01);
        [[-0.06, 1], [0.06, 1], [0, -1]].forEach(([a, sd]) => caixa(M.metal, 0.035, 0.06, 0.025, a, sd * Lx * 0.42, Y + 0.012));
      } else if (c.t === 'ta') {
        caixa(M.tantalo, L * 0.8, Lx, H, 0, 0, Y + H / 2);
        caixa(M.faixa, L * 0.14, Lx + 0.006, H + 0.006, -L * 0.3, 0, Y + H / 2);
        [-1, 1].forEach(sd => caixa(M.metal, L * 0.1, Lx * 0.7, 0.03, sd * L * 0.45, 0, Y + 0.015));
      } else if (c.t === 'l') {
        caixa(M.indutor, L, Lx, H, 0, 0, Y + H / 2); caixa(M.topoInd, L * 0.7, Lx * 0.7, 0.01, 0, 0, Y + H + 0.005);
      } else if (c.t === 'd') {
        caixa(M.preto, L * 0.8, Lx, H, 0, 0, Y + H / 2); caixa(M.cinza, L * 0.1, Lx + 0.006, H + 0.006, -L * 0.28, 0, Y + H / 2);
        [-1, 1].forEach(sd => caixa(M.metal, L * 0.1, Lx * 0.6, 0.03, sd * L * 0.45, 0, Y + 0.015));
      } else if (c.t === 'osc') {
        caixa(M.metal, L, Lx, H, 0, 0, Y + H / 2);
      }
    });
    const g = new THREE.BoxGeometry(1, 1, 1), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), e = new THREE.Vector3();
    grupos.forEach((lista, m) => {
      const im = new THREE.InstancedMesh(g, m, lista.length);
      lista.forEach((b, k) => { m4.compose(p.set(b[3], b[4], b[5]), q, e.set(b[0], b[1], b[2])); im.setMatrixAt(k, m4); });
      im.receiveShadow = true; this.cena.add(im);
    });
  }

  conectores() {
    const metal = mat(0x7d828a, { metalness: 0.9, roughness: 0.35 });
    const ouro = mat(0xd4af37, { metalness: 0.95, roughness: 0.25 });
    [3.2, 5.45].forEach(x => { // GPIO 0 e GPIO 1, 2 x 20 pinos
      this.caixa(0.85, 0.62, 6.0, 0x111214, x, Y + 0.31, -1.2);
      this.caixa(0.5, 0.05, 5.7, 0x050506, x, Y + 0.63, -1.2, false);
      this.caixa(0.2, 0.3, 0.6, 0x111214, x - 0.5, Y + 0.3, -1.2); // chave da trava
      const g = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.16, 0.07), ouro, 40);
      const m4 = new THREE.Matrix4(); let k = 0;
      for (let i = 0; i < 20; i++) for (let j = 0; j < 2; j++) { m4.setPosition(x - 0.13 + j * 0.26, Y + 0.6, -3.85 + i * 0.28); g.setMatrixAt(k++, m4); }
      this.cena.add(g);
    });
    // VGA DB15
    this.caixa(2.2, 0.15, 1.1, metal, -0.6, Y + 0.6, -5.65);
    this.caixa(1.3, 0.75, 1.0, 0x16171a, -0.6, Y + 0.375, -5.55);
    [-1.45, 0.25].forEach(x => this.cil(0.12, 0.12, 0.45, metal, x, Y + 0.85, -5.6, 6));
    // USB B, PS/2, jack, botão vermelho e LED azul LOAD
    this.caixa(1.0, 0.9, 1.2, metal, -3.0, Y + 0.45, -5.6);
    this.caixa(0.6, 0.5, 0.05, 0x1d1e22, -3.0, Y + 0.45, -6.21, false);
    this.caixa(1.1, 1.0, 1.3, metal, 1.7, Y + 0.5, -5.55);
    this.caixa(0.9, 0.9, 1.4, 0x111214, -4.4, Y + 0.45, -5.5);
    this.caixa(0.9, 0.55, 0.9, 0x2b2d31, -6.2, Y + 0.275, -5.5);
    this.cil(0.36, 0.36, 0.5, mat(0xd2232a, { roughness: 0.35 }), -6.2, Y + 0.8, -5.5);
    this.ledPw = this.caixa(0.22, 0.1, 0.22, mat(0x7fd0ff, { emissive: 0x2a9dff, emissiveIntensity: 3 }), -5.3, Y + 0.05, -5.2, false);
    const glow = this.glowSprite(0x4ab8ff, 1.1); glow.position.set(-5.3, Y + 0.14, -5.2); glow.material.opacity = 0.85; this.cena.add(glow);
  }

  glowSprite(cor, tam) {
    if (!this._glowTex) this._glowTex = tex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._glowTex, color: cor, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.set(tam, tam, 1); return s;
  }

  displays() {
    this.segs = []; this.pontos = [];
    const L = 0.46, T = 0.1, H = 0.46, inc = 0.14;
    const forma = (len) => { const s = new THREE.Shape(); s.moveTo(-len / 2, 0); s.lineTo(-len / 2 + T / 2, T / 2); s.lineTo(len / 2 - T / 2, T / 2); s.lineTo(len / 2, 0); s.lineTo(len / 2 - T / 2, -T / 2); s.lineTo(-len / 2 + T / 2, -T / 2); s.closePath(); return s; };
    const shear = new THREE.Matrix4().set(1, 0, -inc, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    const P = [[0, -H, 0], [L / 2, -H / 2, 1], [L / 2, H / 2, 1], [0, H, 0], [-L / 2, H / 2, 1], [-L / 2, -H / 2, 1], [0, 0, 0]]; // a..g
    // bloco cinza de 4 dígitos
    this.caixa(4.05, 0.3, 1.7, mat(0x141517, { roughness: 0.7 }), (HEX_X(0) + HEX_X(3)) / 2, Y + 0.15, HEX_Z);
    for (let d = 0; d < 4; d++) {
      const cx = HEX_X(d), cz = HEX_Z;
      const face = this.caixa(0.9, 0.02, 1.5, matU(0x1b1c1f, { roughness: 0.35, metalness: 0.0 }), cx, Y + 0.31, cz, false);
      this.alvo(face, { tipo: 'hex', d, pino: 'HEX' + d, nome: 'HEX' + d + ' (clique para ver de perto)' });
      const lista = [];
      P.forEach(([sx, sz, vert], seg) => {
        const len = vert ? H - 0.02 : L - 0.02;
        const g = new THREE.ExtrudeGeometry(forma(len), { depth: 0.025, bevelEnabled: false });
        g.rotateX(-Math.PI / 2); if (vert) g.rotateY(Math.PI / 2); g.translate(sx, 0, sz); g.applyMatrix4(shear);
        const m = new THREE.Mesh(g, matU(0x2a1513, { roughness: 0.8, emissive: 0xff1a08, emissiveIntensity: 0, envMapIntensity: 0.1, toneMapped: false }));
        m.position.set(cx, Y + 0.32, cz); this.cena.add(m);
        this.alvo(m, { tipo: 'seg', d, seg, pino: HEX_PINS[d][seg], nome: `HEX${d}[${seg}] segmento ${'abcdefg'[seg]}` });
        const gl = this.glowSprite(0xff2a10, vert ? 0.5 : 0.55); gl.position.set(cx + sx - inc * sz, Y + 0.38, cz + sz); this.cena.add(gl);
        lista.push({ m, gl, alvo: 0, v: 0 });
      });
      const dp = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.025, 16), matU(0x2a1513, { roughness: 0.8, emissive: 0xff1a08, emissiveIntensity: 0, envMapIntensity: 0.1, toneMapped: false }));
      dp.position.set(cx + 0.32, Y + 0.33, cz + 0.6); this.cena.add(dp);
      this.alvo(dp, { tipo: 'seg', d, seg: 7, pino: DP_PINS[d], nome: `HEX${d} ponto decimal` });
      const dgl = this.glowSprite(0xff2a10, 0.3); dgl.position.set(cx + 0.32, Y + 0.39, cz + 0.6); this.cena.add(dgl);
      this.pontos.push({ m: dp, gl: dgl, alvo: 0, v: 0 });
      this.segs.push(lista);
      this.rotulo('HEX' + d, cx, 1.0, cz - 1.05, 'nome');
    }
    this.letras = 'abcdefg'.split('').map((l, i) => { const [sx, sz] = P[i]; return this.rotulo(l + i, HEX_X(0) + sx * 1.45 - inc * sz, 0.7, HEX_Z + sz * 1.35, 'letra'); });
  }

  leds() {
    this.ledObj = [];
    const lente = new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const x = LED_X(i), z = LED_Z;
      this.caixa(0.26, 0.08, 0.16, 0x2a2c30, x, Y + 0.04, z, false);
      const m = new THREE.Mesh(lente, new THREE.MeshStandardMaterial({ color: 0x1d5c34, emissive: 0x2bff6e, emissiveIntensity: 0, roughness: 0.25, transparent: true, opacity: 0.92, toneMapped: false }));
      m.position.set(x, Y + 0.08, z); m.scale.set(1.1, 0.8, 0.75); this.cena.add(m);
      this.alvo(m, { tipo: 'led', i, pino: LED_PINS[i], nome: 'LEDG' + i });
      const gl = this.glowSprite(0x3dff7a, 0.75); gl.position.set(x, Y + 0.18, z); this.cena.add(gl);
      this.ledObj.push({ m, gl, v: 0, alvo: 0 });
    }
  }

  chavesEBotoes() {
    const corpo = mat(0x1c1d20, { roughness: 0.5, metalness: 0.2 }), alav = mat(0x8a8f96, { metalness: 0.8, roughness: 0.35 }), baseBtn = mat(0x5e636b, { metalness: 0.8, roughness: 0.4 });
    const toque = new THREE.MeshBasicMaterial({ visible: false });
    this.chaves = [];
    for (let i = 0; i < 10; i++) {
      const x = SW_X(i), z = LINHA_CHAVES;
      const base = this.caixa(0.44, 0.36, 1.05, corpo, x, Y + 0.18, z);
      this.caixa(0.16, 0.02, 0.62, 0x0a0a0b, x, Y + 0.365, z, false);
      const al = this.caixa(0.2, 0.32, 0.26, alav, x, Y + 0.5, z + 0.18);
      const dados = { tipo: 'sw', i, pino: SW_PINS[i], nome: 'SW' + i };
      this.alvo(base, dados); this.alvo(al, dados);
      const area = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.7, 1.5), toque); area.position.set(x, Y + 0.3, z); this.cena.add(area); this.alvo(area, dados); // área de toque do tamanho do espaço da chave
      this.chaves.push({ al, z, v: 0.18, pos: 0.18, vel: 0 });
      // pernas
      [-0.15, 0.15].forEach(dz => this.perna(0.05, 0.03, 0.12, x - 0.25, Y + 0.015, z + dz));
    }
    this.botoes = [];
    for (let i = 0; i < 3; i++) {
      const x = BTN_X(i), z = LINHA_CHAVES;
      const base = this.caixa(0.82, 0.3, 0.82, baseBtn, x, Y + 0.15, z);
      this.caixa(0.66, 0.04, 0.66, 0x1a1b1e, x, Y + 0.31, z, false);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => this.perna(0.09, 0.05, 0.09, x + a * 0.31, Y + 0.32, z + b * 0.31));
      const cap = this.cil(0.25, 0.27, 0.26, mat(0x24262b, { roughness: 0.4 }), x, Y + 0.46, z, 32);
      const dados = { tipo: 'btn', i, pino: BUTTON_PINS[i], nome: 'BUTTON' + i + ' (segure para manter apertado)' };
      this.alvo(base, dados); this.alvo(cap, dados);
      const area = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 1.3), toque); area.position.set(x, Y + 0.3, z); this.cena.add(area); this.alvo(area, dados);
      this.botoes.push({ cap, y0: cap.position.y, alvo: cap.position.y, pos: cap.position.y, vel: 0 });
    }
  }

  lcd(l1, l2) {
    if (this.lcdTex && this.lcdTxt && this.lcdTxt[0] === l1 && this.lcdTxt[1] === l2 && !this._lcdForca) return;
    this.lcdTxt = [l1, l2]; this.pede();
    if (!this.lcdTex) {
      this.lcdTex = tex(1024, 256, () => {});
      // módulo 16x2 grande, logo atrás dos displays, com a moldura preta de abas
      const cx = -3.15, cz = -1.55, e = 0.9; // um pouco menor que o original, para não cobrir o nome do FPGA
      this.caixa(7.9 * e, 0.08, 3.5 * e, 0x1b4a7a, cx, Y + 0.3, cz);                    // placa verde-azulada do módulo
      this.caixa(7.6 * e, 0.5, 3.0 * e, mat(0x121316, { roughness: 0.55 }), cx, Y + 0.6, cz);
      [-1, 1].forEach(sd => this.caixa(7.3 * e, 0.06, 0.18, 0x24262b, cx, Y + 0.86, cz + sd * 1.01, false)); // frisos da moldura
      this.caixa(6.3 * e, 0.05, 1.75 * e, 0x050506, cx, Y + 0.86, cz, false);
      const tela = new THREE.Mesh(new THREE.PlaneGeometry(6.0 * e, 1.55 * e), new THREE.MeshStandardMaterial({ map: this.lcdTex, emissive: 0xffffff, emissiveMap: this.lcdTex, emissiveIntensity: 0.75, roughness: 0.2, toneMapped: false }));
      tela.rotation.x = -Math.PI / 2; tela.position.set(cx, Y + 0.89, cz); this.cena.add(tela);
      // pinos do LCD
      const g = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.1, 0.06), mat(0xd4af37, { metalness: 0.9 }), 16); const m4 = new THREE.Matrix4();
      for (let i = 0; i < 16; i++) { m4.setPosition(-4.6 + i * 0.2, Y + 0.05, 0.35); g.setMatrixAt(i, m4); } this.cena.add(g);
    }
    const c = this.lcdTex.userData.canvas, g = c.getContext('2d'), W = c.width, H = c.height;
    g.fillStyle = '#1A2C9E'; g.fillRect(0, 0, W, H);
    const cw = W / 16.6, ch = H / 2.4, ox = (W - cw * 16) / 2, oy = (H - ch * 2) / 2;
    [l1, l2].forEach((txt, r) => {
      for (let k = 0; k < 16; k++) { g.fillStyle = 'rgba(60,85,240,.35)'; g.fillRect(ox + k * cw + 2, oy + r * ch + 3, cw - 4, ch - 6); }
      g.fillStyle = '#F0F4FF'; g.font = `600 ${Math.round(ch * 0.68)}px "DM Mono", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
      [...txt.padEnd(16).slice(0, 16)].forEach((ch2, k) => g.fillText(ch2, ox + k * cw + cw / 2, oy + r * ch + ch / 2 + 2));
    });
    this.lcdTex.needsUpdate = true;
  }

  // ---------- interação ----------
  interacao() {
    const ray = new THREE.Raycaster(), p = new THREE.Vector2(), cv = this.r.domElement;
    const pega = e => { const r = cv.getBoundingClientRect(); p.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(p, this.cam); const h = ray.intersectObjects(this.alvos, false)[0]; return h ? h.object.userData : null; };
    this.dica = document.createElement('div'); this.dica.className = 'dica3d'; this.dica.hidden = true; this.el.appendChild(this.dica);
    let segurando = null;
    cv.addEventListener('pointerdown', e => {
      const u = pega(e); if (!u) return;
      if (u.tipo === 'sw') { this.ctl.enabled = false; this.ev.chave(u.i); }
      else if (u.tipo === 'btn') { this.ctl.enabled = false; segurando = u.i; cv.setPointerCapture(e.pointerId); this.ev.botao(u.i, true); }
      else if (u.tipo === 'hex') this.vista('displays');
    });
    const solta = () => { if (segurando !== null) { this.ev.botao(segurando, false); segurando = null; } this.ctl.enabled = true; };
    cv.addEventListener('pointerup', solta); cv.addEventListener('pointercancel', solta);
    cv.addEventListener('pointermove', e => {
      if (e.buttons && segurando === null) { this.dica.hidden = true; return; }
      const u = pega(e);
      cv.style.cursor = u && (u.tipo === 'sw' || u.tipo === 'btn' || u.tipo === 'hex' || u.tipo === 'seg' || u.tipo === 'led') ? 'pointer' : '';
      if (u) { this.dica.innerHTML = `<b>${u.nome}</b>${u.pino && u.pino.length <= 3 ? ' · pino ' + u.pino : ''}`; this.dica.style.transform = `translate(${Math.min(e.offsetX + 14, this.el.clientWidth - 260)}px, ${e.offsetY + 16}px)`; this.dica.hidden = false; }
      else this.dica.hidden = true;
    });
    cv.addEventListener('pointerleave', () => { this.dica.hidden = true; });
  }

  // devolve true enquanto alguma coisa ainda está se movendo (aí o quadro precisa ser redesenhado)
  anima(dt) {
    let ativo = false;
    const k = 1 - Math.pow(0.0001, dt); // suavização independente do fps
    if (this.voo) {
      const a = this.voo; a.t = Math.min(1, a.t + dt * (a.vel || 1.6)); const e = a.t < .5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2;
      this.cam.position.lerpVectors(a.de, a.para, e); this.ctl.target.lerpVectors(a.ad, a.ap, e); if (a.t >= 1) this.voo = null; ativo = true;
    }
    const h = Math.min(dt, 1 / 30);
    this.chaves.forEach(c => {
      if (Math.abs(c.v - c.pos) < 0.0005 && Math.abs(c.vel) < 0.01) { if (c.pos !== c.v) { c.pos = c.v; c.vel = 0; c.al.position.z = c.z + c.pos; this.sombraSuja = true; ativo = true; } return; }
      c.vel += ((c.v - c.pos) * 900 - c.vel * 38) * h; c.pos += c.vel * h; c.al.position.z = c.z + c.pos; this.sombraSuja = true; ativo = true; // mola com leve repique visual
    });
    this.botoes.forEach(b => {
      if (Math.abs(b.alvo - b.pos) < 0.0003 && Math.abs(b.vel) < 0.01) { if (b.pos !== b.alvo) { b.pos = b.alvo; b.vel = 0; b.cap.position.y = b.pos; this.sombraSuja = true; ativo = true; } return; }
      b.vel += ((b.alvo - b.pos) * 1400 - b.vel * 52) * h; b.pos += b.vel * h; b.cap.position.y = b.pos; this.sombraSuja = true; ativo = true;
    });
    this.segs.forEach(l => l.forEach(s => {
      if (Math.abs(s.alvo - s.v) < 0.004) { if (s.v !== s.alvo) { s.v = s.alvo; this.pintaSeg(s); ativo = true; } return; }
      s.v += (s.alvo - s.v) * Math.min(1, k * 2.2); this.pintaSeg(s); ativo = true;
    }));
    this.pontos.forEach(s => {
      if (Math.abs(s.alvo - s.v) < 0.004) { if (s.v !== s.alvo) { s.v = s.alvo; this.pintaSeg(s); ativo = true; } return; }
      s.v += (s.alvo - s.v) * Math.min(1, k * 2.2); this.pintaSeg(s); ativo = true;
    });
    this.ledObj.forEach(l => {
      if (Math.abs(l.alvo - l.v) < 0.004) { if (l.v !== l.alvo) { l.v = l.alvo; this.pintaLed(l); ativo = true; } return; }
      l.v += (l.alvo - l.v) * Math.min(1, k * 2.2); this.pintaLed(l); ativo = true;
    });
    return ativo;
  }
  pintaSeg(s) {
    s.m.material.emissiveIntensity = s.v * 1.7;
    s.m.material.color.lerpColors(COR_SEG_OFF, COR_SEG_ON, s.v);
    s.gl.material.opacity = s.v * 0.5;
  }
  pintaLed(l) { l.m.material.emissiveIntensity = l.v * 1.1; l.gl.material.opacity = l.v * 0.7; }

  // ---------- API ----------
  mostrar(entradas, saidas) {
    entradas.sw.forEach((v, i) => this.chaves[i].v = v ? -0.18 : 0.18); // para cima = longe de quem olha
    entradas.btn.forEach((v, i) => this.botoes[i].alvo = this.botoes[i].y0 - (v ? 0.13 : 0));
    for (let d = 0; d < 4; d++) {
      for (let s = 0; s < 7; s++) this.segs[d][s].alvo = saidas.seg[d][s] ? 1 : 0;
      this.pontos[d].alvo = saidas.dp[d] ? 1 : 0;
    }
    this.ledObj.forEach((l, i) => l.alvo = saidas.led[i] ? 1 : 0);
    this.pede();
  }
  nomes(v) { this.el.classList.toggle('com-nomes', v); this.pede(); }
}
