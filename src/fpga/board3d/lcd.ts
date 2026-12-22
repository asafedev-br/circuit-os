/** Módulo LCD 16x2. */
import * as THREE from "three";
import { Y } from "./layout.ts";
import { mat, tex } from "./materiais.ts";
import type { Montagem } from "./montagem.ts";

export class Lcd {
  private textura?: THREE.CanvasTexture;
  private linhas?: [string, string];
  private tela?: THREE.MeshStandardMaterial;

  /** Sem energia a tela fica preta. */
  energia(ligada: boolean) {
    if (!this.tela) return;
    this.tela.emissiveIntensity = ligada ? 0.75 : 0;
    this.tela.color.setScalar(ligada ? 1 : 0.12);
    this.pede();
  }

  constructor(private m: Montagem, private pede: () => void) {}

  /** Repete o texto já escrito, para quando a fonte termina de carregar. */
  repintar() {
    if (this.linhas) this.escrever(...this.linhas, true);
  }

  escrever(l1: string, l2: string, forcar = false) {
    if (this.textura && this.linhas && this.linhas[0] === l1 && this.linhas[1] === l2 && !forcar) return;
    this.linhas = [l1, l2]; this.pede();
    if (!this.textura) {
      this.textura = tex(1024, 256, () => {});
      // módulo 16x2 grande, logo atrás dos displays, com a moldura preta de abas
      const cx = -3.15, cz = -1.55, e = 0.9; // um pouco menor que o original, para não cobrir o nome do FPGA
      this.m.caixa(7.9 * e, 0.08, 3.5 * e, 0x1b4a7a, cx, Y + 0.3, cz);                    // placa verde-azulada do módulo
      this.m.caixa(7.6 * e, 0.5, 3.0 * e, mat(0x121316, { roughness: 0.55 }), cx, Y + 0.6, cz);
      [-1, 1].forEach(sd => this.m.caixa(7.3 * e, 0.06, 0.18, 0x24262b, cx, Y + 0.86, cz + sd * 1.01, false)); // frisos da moldura
      this.m.caixa(6.3 * e, 0.05, 1.75 * e, 0x050506, cx, Y + 0.86, cz, false);
      const tela = new THREE.Mesh(new THREE.PlaneGeometry(6.0 * e, 1.55 * e), new THREE.MeshStandardMaterial({ map: this.textura, emissive: 0xffffff, emissiveMap: this.textura, emissiveIntensity: 0.75, roughness: 0.2, toneMapped: false }));
      this.tela = tela.material;
      tela.rotation.x = -Math.PI / 2; tela.position.set(cx, Y + 0.89, cz); this.m.cena.add(tela);
      // pinos do LCD
      const g = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.1, 0.06), mat(0xd4af37, { metalness: 0.9 }), 16); const m4 = new THREE.Matrix4();
      for (let i = 0; i < 16; i++) { m4.setPosition(-4.6 + i * 0.2, Y + 0.05, 0.35); g.setMatrixAt(i, m4); } this.m.cena.add(g);
    }
    const c = this.textura.userData.canvas as HTMLCanvasElement, g = c.getContext('2d')!, W = c.width, H = c.height;
    g.fillStyle = '#1A2C9E'; g.fillRect(0, 0, W, H);
    const cw = W / 16.6, ch = H / 2.4, ox = (W - cw * 16) / 2, oy = (H - ch * 2) / 2;
    [l1, l2].forEach((txt, r) => {
      for (let k = 0; k < 16; k++) { g.fillStyle = 'rgba(60,85,240,.35)'; g.fillRect(ox + k * cw + 2, oy + r * ch + 3, cw - 4, ch - 6); }
      g.fillStyle = '#F0F4FF'; g.font = `600 ${Math.round(ch * 0.68)}px "DM Mono", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
      [...txt.padEnd(16).slice(0, 16)].forEach((ch2, k) => g.fillText(ch2, ox + k * cw + cw / 2, oy + r * ch + ch / 2 + 2));
    });
    this.textura.needsUpdate = true;
  }
}
