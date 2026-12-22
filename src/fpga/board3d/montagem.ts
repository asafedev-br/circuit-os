/** Ajudantes que criam as peças na cena e guardam o que é clicável. */
import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { Y } from "./layout.ts";
import { mat, tex } from "./materiais.ts";

type Material = THREE.Material | number;

export type Alvo = { pino: string; nome: string } & (
  | { tipo: "sw" | "btn" | "led"; i: number }
  | { tipo: "hex"; d: number }
  | { tipo: "seg"; d: number; seg: number }
  | { tipo: 'prog' | 'power' }
);

export class Montagem {
  readonly alvos: THREE.Object3D[] = [];
  private pernas: [number, number, number, number, number, number][] = [];
  private glowTex?: THREE.CanvasTexture;

  constructor(readonly cena: THREE.Scene) {}

  caixa(w: number, h: number, d: number, m: Material, x: number, y: number, z: number, sombra = true) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'number' ? mat(m) : m);
    o.position.set(x, y, z); o.castShadow = sombra; o.receiveShadow = true; this.cena.add(o); return o;
  }
  cil(rt: number, rb: number, h: number, m: Material, x: number, y: number, z: number, seg = 24) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof m === 'number' ? mat(m) : m);
    o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; this.cena.add(o); return o;
  }
  rotulo(txt: string, x: number, y: number, z: number, cls = '') {
    const d = document.createElement('div'); d.className = 'rot ' + cls; d.textContent = txt;
    const o = new CSS2DObject(d); o.position.set(x, y, z); this.cena.add(o); return o;
  }
  alvo(obj: THREE.Object3D, dados: Alvo) { obj.userData = dados; this.alvos.push(obj); }

  // pernas pequenas (de chips e chaves): todas num só InstancedMesh
  perna(w: number, h: number, d: number, x: number, y: number, z: number) { this.pernas.push([w, h, d, x, y, z]); }
  montarPernas() {
    const lista = this.pernas; if (!lista.length) return;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0x9aa0a8, { metalness: 0.9, roughness: 0.3 }), lista.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), e = new THREE.Vector3();
    lista.forEach((b, k) => { m4.compose(p.set(b[3], b[4], b[5]), q, e.set(b[0], b[1], b[2])); im.setMatrixAt(k, m4); });
    im.receiveShadow = true; this.cena.add(im);
  }

  chip(w: number, d: number, h: number, l1: string, l2: string, x: number, z: number, pernas = true) {
    const t = tex(512, Math.round(512 * d / w), (g, W, H) => { g.fillStyle = '#18191c'; g.fillRect(0, 0, W, H); g.fillStyle = '#8f959e'; g.textAlign = 'center'; g.font = `700 ${Math.round(W / 9)}px Barlow, sans-serif`; g.fillText(l1, W / 2, H / 2 - 6); g.font = `500 ${Math.round(W / 14)}px "DM Mono", monospace`; g.fillText(l2, W / 2, H / 2 + W / 10); g.beginPath(); g.arc(W * .1, H * .14, W * .03, 0, 7); g.fill(); });
    const lado = mat(0x18191c, { roughness: 0.4 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [lado, lado, new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 }), lado, lado, lado]);
    m.position.set(x, Y + h / 2, z); m.castShadow = true; m.receiveShadow = true; this.cena.add(m);
    if (pernas) { const n = Math.floor(w / 0.12); for (let i = 0; i < n; i++) { const px = x - w / 2 + 0.06 + i * (w - 0.12) / (n - 1); this.perna(0.04, 0.03, 0.14, px, Y + 0.02, z - d / 2 - 0.05); this.perna(0.04, 0.03, 0.14, px, Y + 0.02, z + d / 2 + 0.05); } }
    return m;
  }

  glowSprite(cor: number, tam: number) {
    if (!this.glowTex) this.glowTex = tex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: cor, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.set(tam, tam, 1); return s;
  }
}
