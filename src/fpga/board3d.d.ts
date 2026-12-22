import type { Inputs, Outputs } from "./board.ts";

export type View = "angulo" | "cima" | "chaves" | "displays";
export class Board3D {
  constructor(el: HTMLElement, events: { chave(i: number): void; botao(i: number, down: boolean): void });
  mostrar(inputs: Inputs, outputs: Outputs): void;
  vista(view: View, smooth?: boolean): void;
  nomes(show: boolean): void;
}
