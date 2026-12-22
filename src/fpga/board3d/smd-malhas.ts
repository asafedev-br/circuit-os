/** Os componentes SMD em 3D. */
import * as THREE from "three";
import { Y } from "./layout.ts";
import { mat } from "./materiais.ts";
import { DIM, type Smd } from "./smd.ts";

export function montarSMD(cena: THREE.Scene, smd: Smd[]) {
  // agrupa caixas pela cor e desenha cada grupo numa InstancedMesh (poucas chamadas de desenho)
  const grupos = new Map<THREE.Material, number[][]>();
  const M = {
    preto: mat(0x1b1c1f, { roughness: 0.5 }), bege: mat(0xb08455, { roughness: 0.6 }), metal: mat(0x9ea4ac, { metalness: 0.85, roughness: 0.3 }),
    tantalo: mat(0xc99418, { roughness: 0.45 }), faixa: mat(0x5a3d0c), indutor: mat(0x3a3b40, { roughness: 0.6 }), topoInd: mat(0x4a4d53, { roughness: 0.5 }), cinza: mat(0x8a9098),
  };
  const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => { if (!grupos.has(m)) grupos.set(m, []); grupos.get(m)!.push([w, h, d, x, y, z]); };
  smd.forEach(c => {
    if (c.t === 'silk') return;
    const [W0, D0, H] = DIM[c.t]; const W = c.v ? D0 : W0, D = c.v ? W0 : D0, x = c.x, z = c.z;
    const ao = (a: number, b: number) => c.v ? [x + b, z + a] : [x + a, z + b]; // a = ao longo do comprimento, b = de lado
    const L = c.v ? D : W, Lx = c.v ? W : D; // comprimento e largura
    const caixa = (m: THREE.Material, al: number, la: number, h: number, a: number, b: number, y: number) => { const [px, pz] = ao(a, b); box(m, c.v ? la : al, h, c.v ? al : la, px, y, pz); };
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
    im.receiveShadow = true; cena.add(im);
  });
}
