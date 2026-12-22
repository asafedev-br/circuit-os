/** Enquadramentos da câmera. */

// regiões que a câmera enquadra: direção, alvo, meia largura (lw) e meia altura (lh) a caber no quadro.
// "alto" substitui valores quando o quadro é mais alto (celular)
interface Enquadramento { dir: [number, number, number]; alvo: [number, number, number]; lw: number; lh: number }
export type View = "angulo" | "cima" | "chaves" | "displays";
export const VISTAS: Record<View, Enquadramento & { alto?: Partial<Enquadramento> }> = {
  angulo: { dir: [-0.3, 16, 14], alvo: [0, 0.3, 0.1], lw: 9.7, lh: 6.4 },
  cima: { dir: [0, 24, 0.5], alvo: [0, 0.6, -0.55], lw: 8.6, lh: 8 },
  chaves: { dir: [0, 10, 8], alvo: [-1.05, 0, 1.6], lw: 8.1, lh: 3.6, alto: { alvo: [-1.3, 0, 0.3], lw: 7.4 } },
  displays: { dir: [0, 8, 5.6], alvo: [-3.75, 0, 3.9], lw: 4.5, lh: 2.8, alto: { alvo: [-3.75, 0, 3] } },
};
