import { describe, expect, it } from "vitest";
import { STEPS, dialShare, turnDial } from "../src/engine/dial.ts";

describe("botão giratório", () => {
  it("anda pela série comercial e para nas pontas", () => {
    expect(turnDial("R", 330, 1)).toBe(390);
    expect(turnDial("R", 330, -1)).toBe(270);
    expect(turnDial("R", 1000, 12)).toBe(10000);
    expect(turnDial("R", 1, -3)).toBe(1);
    expect(turnDial("R", 1e7, 3)).toBe(1e7);
    expect(turnDial("V", 9, 1)).toBe(12);
    expect(turnDial("S", 0, 1)).toBe(1);
    expect(turnDial("S", 1, -1)).toBe(0);
  });
  it("valor fora da escala entra no degrau vizinho", () => {
    expect(turnDial("R", 1234, 1)).toBe(1500);
    expect(turnDial("R", 1234, -1)).toBe(1200);
    expect(turnDial("R", 5e7, 1)).toBe(1e7);
    expect(turnDial("R", 1234, 0)).toBe(1234);
  });
  it("posição do ponteiro vai de 0 a 1", () => {
    expect(dialShare("R", STEPS.R[0])).toBe(0);
    expect(dialShare("R", 1e9)).toBe(1);
    expect(dialShare("LED", 2)).toBeCloseTo(18 / 47);
  });
});
