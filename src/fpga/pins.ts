/** Ligações da Terasic DE0 (Cyclone III), conforme o manual do usuário v1.1. */
export type Part =
  | { kind: "sw" | "btn" | "led" | "dp"; i: number; name: string }
  | { kind: "seg"; i: number; seg: number; name: string }
  | { kind: "clk"; i: number; name: string }
  | { kind: "lcd"; i: number; name: string };

export const SW_PINS = ["J6", "H5", "H6", "G4", "G5", "J7", "H7", "E3", "E4", "D2"];
export const BUTTON_PINS = ["H2", "G3", "F1"];
export const LED_PINS = ["J1", "J2", "J3", "H1", "F2", "E1", "C1", "C2", "B2", "B1"];
/** Por display, do segmento a (índice 0) até g. */
export const HEX_PINS = [
  "E11 F11 H12 H13 G12 F12 F13",
  "A13 B13 C13 A14 B14 E14 A15",
  "D15 A16 B16 E15 A17 B17 F14",
  "B18 F15 A19 B19 C19 D19 G15",
].map((s) => s.split(" "));
export const DP_PINS = ["D13", "B15", "A18", "G16"];
export const CLOCK_PIN = "G21";
/** Módulo LCD (tabela 4.7 do manual): índices 0 a 7 são os dados; depois RS, RW, EN e a luz de fundo. */
export const LCD_PINS = ["D22", "D21", "C22", "C21", "B22", "B21", "D20", "C20", "F22", "E22", "E21", "F21"];
export const LCD_NAMES = ["LCD_DATA0", "LCD_DATA1", "LCD_DATA2", "LCD_DATA3", "LCD_DATA4", "LCD_DATA5", "LCD_DATA6", "LCD_DATA7", "LCD_RS", "LCD_RW", "LCD_EN", "LCD_BLON"];

export const PINS: Record<string, Part> = {};
SW_PINS.forEach((p, i) => (PINS[p] = { kind: "sw", i, name: `SW${i}` }));
BUTTON_PINS.forEach((p, i) => (PINS[p] = { kind: "btn", i, name: `BUTTON${i}` }));
LED_PINS.forEach((p, i) => (PINS[p] = { kind: "led", i, name: `LEDG${i}` }));
HEX_PINS.forEach((list, i) =>
  list.forEach((p, seg) => (PINS[p] = { kind: "seg", i, seg, name: `HEX${i}[${seg}] segmento ${"abcdefg"[seg]}` })),
);
DP_PINS.forEach((p, i) => (PINS[p] = { kind: "dp", i, name: `HEX${i} ponto` }));
LCD_PINS.forEach((p, i) => (PINS[p] = { kind: "lcd", i, name: LCD_NAMES[i] }));
PINS[CLOCK_PIN] = { kind: "clk", i: 0, name: "CLOCK_50" };

export const isInput = (p: Part): boolean => p.kind === "sw" || p.kind === "btn" || p.kind === "clk";
