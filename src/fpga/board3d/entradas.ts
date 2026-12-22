/** Chaves e botões da borda da frente. */
import * as THREE from "three";
import { BUTTON_PINS, SW_PINS } from "../pins.ts";
import { BTN_X, LINHA_CHAVES, SW_X, Y } from "./layout.ts";
import { mat } from "./materiais.ts";
import type { Alvo, Montagem } from "./montagem.ts";

/** Alavanca da chave: posição pedida (v), atual (pos) e velocidade da mola. */
export interface Chave { al: THREE.Mesh; z: number; v: number; pos: number; vel: number }
export interface Botao { cap: THREE.Mesh; y0: number; alvo: number; pos: number; vel: number }

export function chavesEBotoes(m: Montagem) {
  const corpo = mat(0x1c1d20, { roughness: 0.5, metalness: 0.2 }), alav = mat(0x8a8f96, { metalness: 0.8, roughness: 0.35 }), baseBtn = mat(0x5e636b, { metalness: 0.8, roughness: 0.4 });
  const toque = new THREE.MeshBasicMaterial({ visible: false });
  const chaves: Chave[] = [];
  for (let i = 0; i < 10; i++) {
    const x = SW_X(i), z = LINHA_CHAVES;
    const base = m.caixa(0.44, 0.36, 1.05, corpo, x, Y + 0.18, z);
    m.caixa(0.16, 0.02, 0.62, 0x0a0a0b, x, Y + 0.365, z, false);
    const al = m.caixa(0.2, 0.32, 0.26, alav, x, Y + 0.5, z + 0.18);
    const dados: Alvo = { tipo: 'sw', i, pino: SW_PINS[i], nome: 'SW' + i };
    m.alvo(base, dados); m.alvo(al, dados);
    const area = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.7, 1.5), toque); area.position.set(x, Y + 0.3, z); m.cena.add(area); m.alvo(area, dados); // área de toque do tamanho do espaço da chave
    chaves.push({ al, z, v: 0.18, pos: 0.18, vel: 0 });
    // pernas
    [-0.15, 0.15].forEach(dz => m.perna(0.05, 0.03, 0.12, x - 0.25, Y + 0.015, z + dz));
  }
  const botoes: Botao[] = [];
  for (let i = 0; i < 3; i++) {
    const x = BTN_X(i), z = LINHA_CHAVES;
    const base = m.caixa(0.82, 0.3, 0.82, baseBtn, x, Y + 0.15, z);
    m.caixa(0.66, 0.04, 0.66, 0x1a1b1e, x, Y + 0.31, z, false);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => m.perna(0.09, 0.05, 0.09, x + a * 0.31, Y + 0.32, z + b * 0.31));
    const cap = m.cil(0.25, 0.27, 0.26, mat(0x24262b, { roughness: 0.4 }), x, Y + 0.46, z, 32);
    const dados: Alvo = { tipo: 'btn', i, pino: BUTTON_PINS[i], nome: 'BUTTON' + i + ' (segure para manter apertado)' };
    m.alvo(base, dados); m.alvo(cap, dados);
    const area = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 1.3), toque); area.position.set(x, Y + 0.3, z); m.cena.add(area); m.alvo(area, dados);
    botoes.push({ cap, y0: cap.position.y, alvo: cap.position.y, pos: cap.position.y, vel: 0 });
  }
  return { chaves, botoes };
}
