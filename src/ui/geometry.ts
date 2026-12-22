/** Medidas da bancada e contas com pontos da grade. */
import { AREA, type Point } from "../engine/board.ts";

export const CELL = 20;
export const COLS = 32;
export const ROWS = 20;

export const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
export const clamp = ([x, y]: Point): Point => [Math.min(AREA.max[0], Math.max(AREA.min[0], x)), Math.min(AREA.max[1], Math.max(AREA.min[1], y))];
export const px = ([x, y]: Point) => `${x * CELL} ${y * CELL}`;
