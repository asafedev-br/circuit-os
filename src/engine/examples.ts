import { route, type Board, type Part, type Point } from "./board.ts";
import type { Kind } from "./types.ts";

const part = (id: string, kind: Kind, at: Point, turn: number, value: number): Part => ({ id, kind, at, turn, value });

/** Malha de uma fonte à esquerda, um componente em cima e outro à direita. */
function loop(supply: number, top: Part, right: Part, source: Partial<Part> = {}, series = 0): Board {
  return {
    parts: [{ ...part("V1", "V", [6, 8], 1, supply), ...source }, top, right, ...(series ? [part("R1", "R", [15, 14], 0, series)] : [])],
    wires: [...route([6, 8], [10, 6]), ...route([14, 6], [20, 8]), ...(series ? [...route([20, 12], [19, 14]), ...route([15, 14], [6, 14])] : route([20, 12], [6, 14])), ...route([6, 14], [6, 12])],
    grounds: [[6, 14]],
  };
}

export const EXAMPLES: Record<string, { name: string; board: Board; duration: number }> = {
  led: { name: "LED com resistor", duration: 0.005, board: loop(5, part("R1", "R", [10, 6], 0, 330), part("LED1", "LED", [20, 8], 1, 2)) },
  divisor: { name: "Divisor de tensão", duration: 0.005, board: loop(12, part("R1", "R", [10, 6], 0, 1000), part("R2", "R", [20, 8], 1, 2200)) },
  rc: { name: "Carga de capacitor (RC)", duration: 0.005, board: loop(5, part("R1", "R", [10, 6], 0, 1000), part("C1", "C", [20, 8], 1, 1e-6)) },
  rl: { name: "Corrente no indutor (RL)", duration: 0.005, board: loop(10, part("R1", "R", [10, 6], 0, 1000), part("L1", "L", [20, 8], 1, 1)) },
  senoide: { name: "Filtro passa-baixa (senoide)", duration: 0.005, board: loop(5, part("R1", "R", [10, 6], 0, 1000), part("C1", "C", [20, 8], 1, 1e-7), { kind: "AC", id: "AC1", freq: 1000 }) },
  zener: { name: "Zener estabilizando em 5,1 V", duration: 0.005, board: loop(9, part("R1", "R", [10, 6], 0, 470), part("ZD1", "ZD", [20, 12], 3, 5.1)) },
  chave: { name: "Chave e LED", duration: 0.005, board: loop(5, part("S1", "S", [10, 6], 0, 1), part("LED1", "LED", [20, 8], 1, 2), {}, 330) },
  erro: { name: "Com defeito: LED sem resistor", duration: 0.005, board: loop(9, part("R1", "R", [10, 6], 0, 10), part("LED1", "LED", [20, 8], 1, 2)) },
};
