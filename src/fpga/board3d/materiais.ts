/** Texturas desenhadas em canvas e materiais. */
import * as THREE from "three";

export function tex(w: number, h: number, f: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  f(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.userData.canvas = c; return t;
}

// materiais iguais são compartilhados (menos trabalho para a GPU). matU cria um material só da peça, para quem muda de cor depois.
const cacheMat = new Map<string, THREE.MeshStandardMaterial>();
export const mat = (cor: number, o: THREE.MeshStandardMaterialParameters = {}) => { const k = cor + JSON.stringify(o); if (!cacheMat.has(k)) cacheMat.set(k, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55, metalness: 0.05, ...o })); return cacheMat.get(k)!; };
export const matU = (cor: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55, metalness: 0.05, ...o });
