/** Mouse e toque: clicar nas chaves, segurar os botões e a dica com o pino. */
import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Alvo } from "./montagem.ts";

export interface Eventos { chave(i: number): void; botao(i: number, down: boolean): void; modo(): void; energia(): void }

interface Opcoes {
  el: HTMLElement; cv: HTMLCanvasElement; cam: THREE.Camera; ctl: OrbitControls;
  alvos: THREE.Object3D[]; ev: Eventos; verDisplays(): void;
}

export function ligarInteracao({ el, cv, cam, ctl, alvos, ev, verDisplays }: Opcoes) {
  const ray = new THREE.Raycaster(), p = new THREE.Vector2();
  const pega = (e: PointerEvent): Alvo | null => { const r = cv.getBoundingClientRect(); p.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(p, cam); const h = ray.intersectObjects(alvos, false)[0]; return h ? (h.object.userData as Alvo) : null; };
  const dica = document.createElement('div'); dica.className = 'dica3d'; dica.hidden = true; el.appendChild(dica);
  let segurando: number | null = null;
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; // o direito é da câmera
    const u = pega(e); if (!u) return;
    if (u.tipo === 'sw') { ctl.enabled = false; ev.chave(u.i); }
    else if (u.tipo === 'btn') { ctl.enabled = false; segurando = u.i; cv.setPointerCapture(e.pointerId); ev.botao(u.i, true); }
    else if (u.tipo === 'hex') verDisplays();
    else if (u.tipo === 'prog') ev.modo();
    else if (u.tipo === 'power') ev.energia();
  });
  const solta = () => { if (segurando !== null) { ev.botao(segurando, false); segurando = null; } ctl.enabled = true; };
  cv.addEventListener('pointerup', solta); cv.addEventListener('pointercancel', solta);
  cv.addEventListener('pointermove', e => {
    if (e.buttons && segurando === null) { dica.hidden = true; return; }
    const u = pega(e);
    cv.style.cursor = u && (u.tipo === 'sw' || u.tipo === 'btn' || u.tipo === 'hex' || u.tipo === 'prog' || u.tipo === 'power' || u.tipo === 'seg' || u.tipo === 'led') ? 'pointer' : '';
    if (u) { dica.innerHTML = `<b>${u.nome}</b>${u.pino && u.pino.length <= 3 ? ' · pino ' + u.pino : ''}`; dica.style.transform = `translate(${Math.min(e.offsetX + 14, el.clientWidth - 260)}px, ${e.offsetY + 16}px)`; dica.hidden = false; }
    else dica.hidden = true;
  });
  cv.addEventListener('pointerleave', () => { dica.hidden = true; });
}
