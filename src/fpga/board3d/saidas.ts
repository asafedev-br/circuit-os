/** Displays de sete segmentos e LEDs. */
import * as THREE from "three";
import { DP_PINS, HEX_PINS, LED_PINS } from "../pins.ts";
import { HEX_X, HEX_Z, LED_X, LED_Z, Y } from "./layout.ts";
import { mat, matU } from "./materiais.ts";
import type { Montagem } from "./montagem.ts";

/** Algo que acende: a peça, o halo e o brilho atual (v) indo até o pedido (alvo). */
export interface Luz { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; gl: THREE.Sprite; v: number; alvo: number }

const COR_SEG_OFF = new THREE.Color(0x2a1513), COR_SEG_ON = new THREE.Color(1.0, 0.08, 0.05);

export function displays(mt: Montagem) {
  const segs: Luz[][] = [], pontos: Luz[] = [];
  const L = 0.46, T = 0.1, H = 0.46, inc = 0.14;
  const forma = (len: number) => { const s = new THREE.Shape(); s.moveTo(-len / 2, 0); s.lineTo(-len / 2 + T / 2, T / 2); s.lineTo(len / 2 - T / 2, T / 2); s.lineTo(len / 2, 0); s.lineTo(len / 2 - T / 2, -T / 2); s.lineTo(-len / 2 + T / 2, -T / 2); s.closePath(); return s; };
  const shear = new THREE.Matrix4().set(1, 0, -inc, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  const P: [number, number, number][] = [[0, -H, 0], [L / 2, -H / 2, 1], [L / 2, H / 2, 1], [0, H, 0], [-L / 2, H / 2, 1], [-L / 2, -H / 2, 1], [0, 0, 0]]; // a..g
  // bloco cinza de 4 dígitos
  mt.caixa(4.05, 0.3, 1.7, mat(0x141517, { roughness: 0.7 }), (HEX_X(0) + HEX_X(3)) / 2, Y + 0.15, HEX_Z);
  for (let d = 0; d < 4; d++) {
    const cx = HEX_X(d), cz = HEX_Z;
    const face = mt.caixa(0.9, 0.02, 1.5, matU(0x1b1c1f, { roughness: 0.35, metalness: 0.0 }), cx, Y + 0.31, cz, false);
    mt.alvo(face, { tipo: 'hex', d, pino: 'HEX' + d, nome: 'HEX' + d + ' (clique para ver de perto)' });
    const lista: Luz[] = [];
    P.forEach(([sx, sz, vert], seg) => {
      const len = vert ? H - 0.02 : L - 0.02;
      const g = new THREE.ExtrudeGeometry(forma(len), { depth: 0.025, bevelEnabled: false });
      g.rotateX(-Math.PI / 2); if (vert) g.rotateY(Math.PI / 2); g.translate(sx, 0, sz); g.applyMatrix4(shear);
      const m = new THREE.Mesh(g, matU(0x2a1513, { roughness: 0.8, emissive: 0xff1a08, emissiveIntensity: 0, envMapIntensity: 0.1, toneMapped: false }));
      m.position.set(cx, Y + 0.32, cz); mt.cena.add(m);
      mt.alvo(m, { tipo: 'seg', d, seg, pino: HEX_PINS[d][seg], nome: `HEX${d}[${seg}] segmento ${'abcdefg'[seg]}` });
      const gl = mt.glowSprite(0xff2a10, vert ? 0.5 : 0.55); gl.position.set(cx + sx - inc * sz, Y + 0.38, cz + sz); mt.cena.add(gl);
      lista.push({ m, gl, alvo: 0, v: 0 });
    });
    const dp = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.025, 16), matU(0x2a1513, { roughness: 0.8, emissive: 0xff1a08, emissiveIntensity: 0, envMapIntensity: 0.1, toneMapped: false }));
    dp.position.set(cx + 0.32, Y + 0.33, cz + 0.6); mt.cena.add(dp);
    mt.alvo(dp, { tipo: 'seg', d, seg: 7, pino: DP_PINS[d], nome: `HEX${d} ponto decimal` });
    const dgl = mt.glowSprite(0xff2a10, 0.3); dgl.position.set(cx + 0.32, Y + 0.39, cz + 0.6); mt.cena.add(dgl);
    pontos.push({ m: dp, gl: dgl, alvo: 0, v: 0 });
    segs.push(lista);
    mt.rotulo('HEX' + d, cx, 1.0, cz - 1.05, 'nome hex');
  }
  mt.rotulo('HEX3..HEX0', (HEX_X(0) + HEX_X(3)) / 2, 1.0, HEX_Z - 1.05, 'nome junto'); // em tela estreita os quatro não cabem
  'abcdefg'.split('').forEach((l, i) => { const [sx, sz] = P[i]!; mt.rotulo(l + i, HEX_X(0) + sx * 1.45 - inc * sz, 0.7, HEX_Z + sz * 1.35, 'letra'); });
  return { segs, pontos };
}

export function criarLeds(mt: Montagem) {
  const leds: Luz[] = [];
  const lente = new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  for (let i = 0; i < 10; i++) {
    const x = LED_X(i), z = LED_Z;
    mt.caixa(0.26, 0.08, 0.16, 0x2a2c30, x, Y + 0.04, z, false);
    const m = new THREE.Mesh(lente, new THREE.MeshStandardMaterial({ color: 0x1d5c34, emissive: 0x2bff6e, emissiveIntensity: 0, roughness: 0.25, transparent: true, opacity: 0.92, toneMapped: false }));
    m.position.set(x, Y + 0.08, z); m.scale.set(1.1, 0.8, 0.75); mt.cena.add(m);
    mt.alvo(m, { tipo: 'led', i, pino: LED_PINS[i], nome: 'LEDG' + i });
    const gl = mt.glowSprite(0x3dff7a, 0.75); gl.position.set(x, Y + 0.18, z); mt.cena.add(gl);
    leds.push({ m, gl, v: 0, alvo: 0 });
  }
  return leds;
}

export function pintaSeg(s: Luz) {
  s.m.material.emissiveIntensity = s.v * 1.7;
  s.m.material.color.lerpColors(COR_SEG_OFF, COR_SEG_ON, s.v);
  s.gl.material.opacity = s.v * 0.5;
}
export function pintaLed(l: Luz) { l.m.material.emissiveIntensity = l.v * 1.1; l.gl.material.opacity = l.v * 0.7; }
