/** Acesso aos elementos da página e o que depende só do navegador. */

export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
export const boardEl = $<SVGSVGElement>("board");
export const protoEl = $<SVGSVGElement>("proto");
export const coarse = matchMedia("(pointer: coarse)").matches;
