import { download } from "../download.ts";

const STYLES = ["fill", "stroke", "stroke-width", "font", "opacity", "text-anchor", "stroke-dasharray", "stroke-linecap", "stroke-linejoin"];
/** O que só faz sentido na tela. */
const SCREEN_ONLY = ".cursor, .ghost, .anchor, .zone, .tip, .hit, .courtyard";

/** Baixa o desenho em SVG, com os estilos já calculados para abrir fora da página. */
export function exportSvg(shown: SVGSVGElement): void {
  shown.querySelector(".tip")?.remove();
  const copy = shown.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute("style");
  const source = [...shown.querySelectorAll("*")];
  [...copy.querySelectorAll("*")].forEach((el, i) => {
    const style = getComputedStyle(source[i]);
    for (const prop of STYLES) (el as SVGElement).style.setProperty(prop, style.getPropertyValue(prop));
  });
  copy.querySelectorAll(SCREEN_ONLY).forEach((el) => el.remove());
  // Leva o fundo da bancada junto: o traço claro sumiria num visualizador branco.
  const area = shown.viewBox.baseVal;
  const paper = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  const fill = getComputedStyle(document.documentElement).getPropertyValue("--mesa").trim();
  for (const [name, value] of Object.entries({ x: area.x, y: area.y, width: area.width, height: area.height, fill })) paper.setAttribute(name, String(value));
  copy.prepend(paper);
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  download("circuito.svg", "image/svg+xml", copy.outerHTML);
}
