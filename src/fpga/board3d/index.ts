// Modelo 3D da placa Terasic DE0 (Three.js), vindo da Bancada DE0.
// Só desenha quando algo muda: não há laço contínuo.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import type { Inputs, Outputs } from "../board.ts";
import { animar, type Moveis } from "./animacao.ts";
import { componentes, conectores, parafusos } from "./componentes.ts";
import { chavesEBotoes } from "./entradas.ts";
import { ligarInteracao, type Eventos } from "./interacao.ts";
import { Lcd } from "./lcd.ts";
import { luzes } from "./luzes.ts";
import { Montagem } from "./montagem.ts";
import { criarPcb } from "./pcb.ts";
import { criarLeds, displays } from "./saidas.ts";
import { gerarSMD } from "./smd.ts";
import { VISTAS, type View } from "./vistas.ts";

export type { View };

/** O que o LCD mostra quando o código não usa os pinos dele. */
const SEM_LCD: [string, string] = ['   CIRCUIT OS   ', '  DE0 EM VHDL'];

interface Voo { de: THREE.Vector3; para: THREE.Vector3; ad: THREE.Vector3; ap: THREE.Vector3; t: number }

export class Board3D {
  private cena = new THREE.Scene();
  private cam: THREE.PerspectiveCamera;
  private r: THREE.WebGLRenderer;
  private rot: CSS2DRenderer;
  private ctl: OrbitControls;
  private lcd: Lcd;
  private pecas!: ReturnType<typeof conectores> & { alavanca: THREE.Mesh };
  private moveis: Moveis;
  private voo: Voo | null = null;
  private quadroPedido = 0;
  private antes = 0;
  private sombraSuja = false;
  private usuario = false;
  private vistaAtual: View = "angulo";

  constructor(private el: HTMLElement, ev: Eventos) {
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
    // O esquerdo fica livre para as chaves e botões; a câmera gira com o direito.
    this.ctl.mouseButtons = { MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.vista('angulo', false);
    luzes(this.cena);
    const m = new Montagem(this.cena);
    const pede = () => this.pede();
    this.lcd = new Lcd(m, pede);
    this.moveis = this.montar(m);
    ligarInteracao({ el, cv: r.domElement, cam: this.cam, ctl: this.ctl, alvos: m.alvos, ev, verDisplays: () => this.vista("displays") });
    new ResizeObserver(() => this.tamanho()).observe(el); this.tamanho();
    this.ctl.addEventListener('change', () => this.pede());
    this.ctl.addEventListener('start', () => { this.usuario = true; this.voo = null; });
  }

  // pede um quadro; a sequência só continua enquanto houver algo se mexendo
  private pede() {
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

  private tamanho() {
    const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return;
    this.el.classList.toggle('estreito', w < 600);
    this.cam.aspect = w / h;
    this.cam.fov = w / h < 1.1 ? 36 : 30; // tela estreita: abre um pouco o ângulo
    this.cam.updateProjectionMatrix();
    this.r.setSize(w, h); this.rot.setSize(w, h);
    if (!this.usuario && !this.voo) this.vista(this.vistaAtual, false);
    this.pede();
  }

  // enquadra a região pedida: a distância vem do tamanho dela e do formato do quadro
  vista(tipo: View, suave = true) {
    const D = VISTAS[tipo] || VISTAS.angulo; this.vistaAtual = VISTAS[tipo] ? tipo : 'angulo';
    this.el.classList.toggle('perto', tipo === 'displays'); // as letras dos segmentos só cabem de perto
    const asp = this.el.clientWidth / Math.max(1, this.el.clientHeight) || 1.6;
    const F = asp < 1.5 ? { ...D, ...D.alto } : D, a = new THREE.Vector3(...F.alvo);
    const tg = Math.tan(this.cam.fov * Math.PI / 360);
    const dist = Math.min(48, Math.max(7, F.lw * 1.02 / (tg * asp), F.lh * 1.02 / tg));
    const p = new THREE.Vector3(...D.dir).normalize().multiplyScalar(dist).add(a);
    if (!suave || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.cam.position.copy(p); this.ctl.target.copy(a); this.voo = null; this.ctl?.update(); this.pede(); return; }
    this.usuario = false; this.voo = { de: this.cam.position.clone(), para: p, ad: this.ctl.target.clone(), ap: a, t: 0 }; this.pede();
  }

  private montar(m: Montagem): Moveis {
    const smd = gerarSMD();
    parafusos(m);
    criarPcb(m.cena, smd, () => { this.pede(); this.lcd.repintar(); });
    const alavanca = componentes(m, smd);
    this.pecas = { alavanca, ...conectores(m) };
    const { segs, pontos } = displays(m);
    const leds = criarLeds(m);
    const { chaves, botoes } = chavesEBotoes(m);
    m.montarPernas();
    this.lcd.escrever(...SEM_LCD);
    this.pecas.botao.position.y -= 0.1; // a placa começa ligada
    return { chaves, botoes, segs, pontos, leds };
  }

  // devolve true enquanto alguma coisa ainda está se movendo (aí o quadro precisa ser redesenhado)
  private anima(dt: number) {
    let voando = false;
    if (this.voo) {
      const a = this.voo; a.t = Math.min(1, a.t + dt * 1.6); const e = a.t < .5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2;
      this.cam.position.lerpVectors(a.de, a.para, e); this.ctl.target.lerpVectors(a.ad, a.ap, e); if (a.t >= 1) this.voo = null; voando = true;
    }
    const { ativo, sombra } = animar(this.moveis, dt);
    if (sombra) this.sombraSuja = true;
    return voando || ativo;
  }

  // ---------- API ----------
  mostrar(entradas: Inputs, saidas: Outputs) {
    const { chaves, botoes, segs, pontos, leds } = this.moveis;
    entradas.sw.forEach((v, i) => chaves[i].v = v ? -0.18 : 0.18); // para cima = longe de quem olha
    entradas.btn.forEach((v, i) => botoes[i].alvo = botoes[i].y0 - (v ? 0.13 : 0));
    for (let d = 0; d < 4; d++) {
      for (let s = 0; s < 7; s++) segs[d][s].alvo = saidas.seg[d][s] ? 1 : 0;
      pontos[d].alvo = saidas.dp[d] ? 1 : 0;
    }
    leds.forEach((l, i) => l.alvo = saidas.led[i] ? 1 : 0);
    this.lcd.escrever(...(saidas.lcd ?? SEM_LCD));
    this.pede();
  }
  modo(prog: boolean) { this.pecas.alavanca.position.z = prog ? 2.7 : 3.3; this.r.shadowMap.needsUpdate = true; this.pede(); }
  energia(ligada: boolean) {
    const { botao, luzes: acesas } = this.pecas;
    botao.position.y += (ligada ? -0.1 : 0.1); // ligado fica afundado
    acesas.forEach(l => l.visible = ligada);
    this.lcd.energia(ligada);
    this.r.shadowMap.needsUpdate = true; this.pede();
  }
  nomes(v: boolean) { this.el.classList.toggle('com-nomes', v); this.pede(); }
}
