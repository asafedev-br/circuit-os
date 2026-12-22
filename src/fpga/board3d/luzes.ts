/** Iluminação e o chão que recebe a sombra. */
import * as THREE from "three";

export function luzes(cena: THREE.Scene) {
  cena.add(new THREE.HemisphereLight(0xdfe6ff, 0x1a1d22, 0.7));
  const sol = new THREE.DirectionalLight(0xfff6ea, 2.4); sol.position.set(-7, 16, 9); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.02; sol.shadow.radius = 6;
  Object.assign(sol.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 });
  cena.add(sol);
  const fill = new THREE.DirectionalLight(0xdbe6ff, 0.6); fill.position.set(9, 6, -8); cena.add(fill);
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.22 }));
  chao.rotation.x = -Math.PI / 2; chao.position.y = -0.93; chao.receiveShadow = true; cena.add(chao); // logo abaixo dos pés, senão a placa parece flutuar
}
