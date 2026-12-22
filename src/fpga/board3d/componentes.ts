/** Parafusos, chips, peças soltas e conectores: o que só enfeita a placa. */
import * as THREE from "three";
import { Y } from "./layout.ts";
import { mat } from "./materiais.ts";
import type { Montagem } from "./montagem.ts";
import { montarSMD } from "./smd-malhas.ts";
import type { Smd } from "./smd.ts";

export function parafusos(m: Montagem) {
  const latao = mat(0xc9a227, { metalness: 0.85, roughness: 0.3 }), furo = mat(0xd8b64a, { metalness: 0.9, roughness: 0.35 });
  [[-7.68, -5.88], [7.68, -5.88], [-7.68, 5.9], [7.68, 5.9]].forEach(([x, z]) => {
    m.cil(0.17, 0.17, 0.86, latao, x, -0.49, z, 6);              // pé sob a placa
    m.cil(0.3, 0.3, 0.03, furo, x, Y + 0.015, z, 32);            // arruela
    m.cil(0.19, 0.19, 0.12, mat(0x9aa1ab, { metalness: 0.95, roughness: 0.3 }), x, Y + 0.09, z, 24);
    m.caixa(0.24, 0.01, 0.045, 0x3c4046, x, Y + 0.156, z, false).rotation.y = 0.6;
    m.caixa(0.24, 0.01, 0.045, 0x3c4046, x, Y + 0.1565, z, false).rotation.y = 0.6 + Math.PI / 2;
  });
}

export function componentes(m: Montagem, smd: Smd[]) {
  m.chip(2.2, 2.2, 0.2, 'CYCLONE III', 'EP3C16F484C6', 1.65, -0.15, false);
  m.rotulo('FPGA', 1.65, 0.7, -0.15, 'nome');
  m.chip(2.4, 0.62, 0.1, 'SDRAM', '8MB', -0.85, 1.25);
  m.chip(1.3, 0.6, 0.1, 'FLASH', '4MB', 1.5, 1.6);
  m.chip(0.6, 0.6, 0.1, 'EPCS4', 'CONFIG', 0.35, 2.55);
  m.caixa(0.6, 0.2, 0.4, mat(0x8f969f, { metalness: 0.9, roughness: 0.3 }), 2.3, Y + 0.1, 2.55);
  m.rotulo('50 MHz', 2.3, 0.45, 2.55, 'mini');
  // reguladores perto dos conectores do fundo
  [-2.0, -1.2, 0.6, 1.4].forEach(x => { m.caixa(0.55, 0.18, 0.5, 0x1a1b1e, x, Y + 0.09, -4.05); m.caixa(0.5, 0.04, 0.2, mat(0x9aa0a8, { metalness: 0.9 }), x, Y + 0.02, -3.72); });
  // gravador USB embutido (USB Blaster)
  m.chip(0.9, 0.9, 0.1, 'EPM240', 'CPLD', -3.5, -4.1);
  m.chip(0.8, 0.45, 0.08, 'FT245', 'USB', -4.7, -4.15);
  m.chip(0.6, 0.9, 0.08, 'MAX', '3232', 6.75, 1.2);
  montarSMD(m.cena, smd);
  // chave RUN/PROG ao lado dos displays
  const base = m.caixa(0.5, 0.3, 1.1, mat(0x7d828a, { metalness: 0.85, roughness: 0.35 }), -7.55, Y + 0.15, 3.0);
  const alavanca = m.caixa(0.22, 0.2, 0.28, 0x1d1e22, -7.55, Y + 0.38, 3.3);
  const area = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 1.7), new THREE.MeshBasicMaterial({ visible: false })); // área de toque folgada
  area.position.set(-7.55, Y + 0.3, 3.0); m.cena.add(area);
  const dados = { tipo: 'prog' as const, pino: '', nome: 'SW11: RUN grava na FPGA, PROG grava na flash' };
  [base, alavanca, area].forEach(o => m.alvo(o, dados));
  // slot de cartão SD
  m.caixa(1.5, 0.18, 1.6, mat(0x7d828a, { metalness: 0.85, roughness: 0.35 }), 4.4, Y + 0.09, -5.2);
  return alavanca;
}

export function conectores(m: Montagem) {
  const metal = mat(0x7d828a, { metalness: 0.9, roughness: 0.35 });
  const ouro = mat(0xd4af37, { metalness: 0.95, roughness: 0.25 });
  [3.2, 5.45].forEach(x => { // GPIO 0 e GPIO 1, 2 x 20 pinos
    m.caixa(0.85, 0.62, 6.0, 0x111214, x, Y + 0.31, -1.2);
    m.caixa(0.5, 0.05, 5.7, 0x050506, x, Y + 0.63, -1.2, false);
    m.caixa(0.2, 0.3, 0.6, 0x111214, x - 0.5, Y + 0.3, -1.2); // chave da trava
    const g = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.16, 0.07), ouro, 40);
    const m4 = new THREE.Matrix4(); let k = 0;
    for (let i = 0; i < 20; i++) for (let j = 0; j < 2; j++) { m4.setPosition(x - 0.13 + j * 0.26, Y + 0.6, -3.85 + i * 0.28); g.setMatrixAt(k++, m4); }
    m.cena.add(g);
  });
  // VGA DB15
  m.caixa(2.2, 0.15, 1.1, metal, -0.6, Y + 0.6, -5.65);
  m.caixa(1.3, 0.75, 1.0, 0x16171a, -0.6, Y + 0.375, -5.55);
  [-1.45, 0.25].forEach(x => m.cil(0.12, 0.12, 0.45, metal, x, Y + 0.85, -5.6, 6));
  // USB B, PS/2, jack, botão vermelho e LED azul LOAD
  m.caixa(1.0, 0.9, 1.2, metal, -3.0, Y + 0.45, -5.6);
  m.caixa(0.6, 0.5, 0.05, 0x1d1e22, -3.0, Y + 0.45, -6.21, false);
  m.caixa(1.1, 1.0, 1.3, metal, 1.7, Y + 0.5, -5.55);
  m.caixa(0.9, 0.9, 1.4, 0x111214, -4.4, Y + 0.45, -5.5);
  m.caixa(0.9, 0.55, 0.9, 0x2b2d31, -6.2, Y + 0.275, -5.5);
  const botao = m.cil(0.36, 0.36, 0.5, mat(0xd2232a, { roughness: 0.35 }), -6.2, Y + 0.8, -5.5);
  const power = { tipo: 'power' as const, pino: '', nome: 'POWER: liga e desliga a placa' };
  m.alvo(botao, power);
  const luz = m.caixa(0.22, 0.1, 0.22, mat(0x7fd0ff, { emissive: 0x2a9dff, emissiveIntensity: 3 }), -5.3, Y + 0.05, -5.2, false);
  const glow = m.glowSprite(0x4ab8ff, 1.1); glow.position.set(-5.3, Y + 0.14, -5.2); glow.material.opacity = 0.85; m.cena.add(glow);
  return { botao, luzes: [luz, glow] as THREE.Object3D[] };
}
