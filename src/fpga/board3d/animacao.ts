/** Molas das chaves e botões e o acender e apagar das luzes. */
import type { Botao, Chave } from "./entradas.ts";
import { pintaLed, pintaSeg, type Luz } from "./saidas.ts";

export interface Moveis { chaves: Chave[]; botoes: Botao[]; segs: Luz[][]; pontos: Luz[]; leds: Luz[] }

/** `ativo`: algo ainda se move; `sombra`: alguma peça mudou de lugar. */
export function animar({ chaves, botoes, segs, pontos, leds }: Moveis, dt: number) {
  let ativo = false, sombra = false;
  const k = 1 - Math.pow(0.0001, dt); // suavização independente do fps
  const h = Math.min(dt, 1 / 30);
  chaves.forEach(c => {
    if (Math.abs(c.v - c.pos) < 0.0005 && Math.abs(c.vel) < 0.01) { if (c.pos !== c.v) { c.pos = c.v; c.vel = 0; c.al.position.z = c.z + c.pos; sombra = true; ativo = true; } return; }
    c.vel += ((c.v - c.pos) * 900 - c.vel * 38) * h; c.pos += c.vel * h; c.al.position.z = c.z + c.pos; sombra = true; ativo = true; // mola com leve repique visual
  });
  botoes.forEach(b => {
    if (Math.abs(b.alvo - b.pos) < 0.0003 && Math.abs(b.vel) < 0.01) { if (b.pos !== b.alvo) { b.pos = b.alvo; b.vel = 0; b.cap.position.y = b.pos; sombra = true; ativo = true; } return; }
    b.vel += ((b.alvo - b.pos) * 1400 - b.vel * 52) * h; b.pos += b.vel * h; b.cap.position.y = b.pos; sombra = true; ativo = true;
  });
  segs.forEach(l => l.forEach(s => {
    if (Math.abs(s.alvo - s.v) < 0.004) { if (s.v !== s.alvo) { s.v = s.alvo; pintaSeg(s); ativo = true; } return; }
    s.v += (s.alvo - s.v) * Math.min(1, k * 2.2); pintaSeg(s); ativo = true;
  }));
  pontos.forEach(s => {
    if (Math.abs(s.alvo - s.v) < 0.004) { if (s.v !== s.alvo) { s.v = s.alvo; pintaSeg(s); ativo = true; } return; }
    s.v += (s.alvo - s.v) * Math.min(1, k * 2.2); pintaSeg(s); ativo = true;
  });
  leds.forEach(l => {
    if (Math.abs(l.alvo - l.v) < 0.004) { if (l.v !== l.alvo) { l.v = l.alvo; pintaLed(l); ativo = true; } return; }
    l.v += (l.alvo - l.v) * Math.min(1, k * 2.2); pintaLed(l); ativo = true;
  });
  return { ativo, sombra };
}
