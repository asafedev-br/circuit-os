/** Medidas da placa, tiradas das fotos da DE0 real. */

export const Y = 0.1;              // topo da placa
// layout medido nas fotos da placa real: chaves e botões na borda da frente,
// displays logo atrás das chaves, LEDs à direita deles, LCD grande atrás, GPIO à direita
export const SW_X = (i: number) => -0.4 - i * 0.74;
export const BTN_X = (i: number) => 4.1 - i * 1.5;
export const HEX_X = (d: number) => -3.25 - d * 0.98;
export const HEX_Z = 3.0;
export const LED_X = (i: number) => 3.7 - i * 0.64;
export const LED_Z = 3.5;
export const LINHA_CHAVES = 5.05;
