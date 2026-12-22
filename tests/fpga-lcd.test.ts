import { describe, expect, it } from "vitest";
import { Board, emptyInputs } from "../src/fpga/board.ts";
import { EXAMPLES } from "../src/fpga/examples.ts";
import { Hd44780 } from "../src/fpga/hd44780.ts";

const send = (lcd: Hd44780, rs: boolean, ...bytes: number[]) => bytes.forEach((b) => lcd.write(rs, b));
const text = (lcd: Hd44780, s: string) => send(lcd, true, ...[...s].map((c) => c.charCodeAt(0)));

describe("LCD 16x2", () => {
  it("só mostra depois de ligado e escreve nas duas linhas", () => {
    const lcd = new Hd44780();
    text(lcd, "Ola");
    expect(lcd.lines()[0].trim()).toBe("");
    send(lcd, false, 0x38, 0x0c, 0xc0);
    text(lcd, "DE0");
    expect(lcd.lines().map((l) => l.trim())).toEqual(["Ola", "DE0"]);
  });

  it("limpa, volta ao começo, escreve de trás para frente e troca o que não conhece por ?", () => {
    const lcd = new Hd44780();
    send(lcd, false, 0x0c);
    text(lcd, "AB");
    send(lcd, false, 0x02);
    text(lcd, "Z");
    expect(lcd.lines()[0].slice(0, 2)).toBe("ZB");
    send(lcd, false, 0x01);
    expect(lcd.lines()[0].trim()).toBe("");
    send(lcd, false, 0x04, 0x81);
    text(lcd, "12");
    send(lcd, true, 7);
    expect(lcd.lines()[0].slice(0, 2)).toBe("21");
    send(lcd, false, 0x14, 0x08);
    expect(lcd.lines()[0].trim()).toBe("");
  });

  it("o exemplo escreve a mensagem rodando o VHDL", () => {
    const board = new Board(EXAMPLES.find((e) => e.id === "lcd")!.code, emptyInputs());
    expect(board.notes.filter((n) => n.level === "erro")).toEqual([]);
    board.tick(16384 * 41);
    expect(board.outputs().lcd).toEqual(["   CIRCUIT OS   ", "  OLA DA DE0!   "]);
  }, 60_000);
});
