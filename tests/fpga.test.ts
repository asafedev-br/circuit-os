import { describe, expect, it } from "vitest";
import { run } from "../src/fpga/engine/motor.js";
import { Board, emptyInputs, glyph, toError } from "../src/fpga/board.ts";
import { EXAMPLES } from "../src/fpga/examples.ts";
import { PINS } from "../src/fpga/pins.ts";
import { checkDesign, readDesign } from "../src/fpga/wiring.ts";

const PORTS = "sw: in std_logic_vector(3 downto 0); y: out std_logic_vector(3 downto 0)";
const wrap = (decl: string, body: string, ports = PORTS) => `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity aula is port(${ports}); end aula;
architecture a of aula is
${decl}
begin
${body}
end a;`;

/** Liga o circuito com as entradas dadas e devolve a saida y. */
const y = (body: string, sw = "0101", decl = "") =>
  run([{ name: "aula.vhd", src: wrap(decl, body) }], { session: true, inputs: { sw } }).read("y");

const CLOCKED = "clk: in std_logic; button: in std_logic_vector(2 downto 0); y: out std_logic_vector(3 downto 0)";
function seq(decl: string, body: string) {
  const s = run([{ name: "aula.vhd", src: wrap(decl, body, CLOCKED) }], { session: true, inputs: { clk: "0", button: "111" } });
  return {
    read: () => s.read("y"),
    clock: (n: number) => s.clock(["clk"], n),
    press: () => (s.poke({ button: "110" }), s.poke({ button: "111" })),
  };
}
const COUNT = "signal c: integer range 0 to 15 := 0;";
const SHOW = "y <= std_logic_vector(to_unsigned(c, 4));";

describe("motor VHDL", () => {
  it("combinacional: atribuicao, soma, when, case e tabela", () => {
    expect(y("y <= sw;")).toBe("0101");
    expect(y("y <= std_logic_vector(unsigned(sw) + 1);")).toBe("0110");
    expect(y('y <= "1111" when sw = "0101" else "0000";')).toBe("1111");
    expect(y('process(sw) begin case sw is when "0101" => y <= "0001"; when others => y <= "0000"; end case; end process;')).toBe("0001");
    expect(y("y <= R(to_integer(unsigned(sw(1 downto 0))));", "0101", 'type rom is array(0 to 3) of std_logic_vector(3 downto 0); constant R: rom := ("0001","0010","0100","1000");')).toBe("0010");
  });

  // Regressoes: os tres casos abaixo devolviam U ou nem compilavam.
  it("laco for atribuindo bit a bit no mesmo process", () => {
    expect(y("process(sw) begin for i in 0 to 3 loop y(i) <= sw(3 - i); end loop; end process;", "0011")).toBe("1100");
  });
  it("atribuicoes concorrentes a fatias diferentes do mesmo vetor", () => {
    expect(y("y(3 downto 2) <= sw(1 downto 0); y(1 downto 0) <= sw(3 downto 2);", "0111")).toBe("1101");
  });
  it("dois process, cada um dono de um bit", () => {
    const s = seq('signal q: std_logic_vector(3 downto 0) := "0000";', "process(clk) begin if rising_edge(clk) then q(0) <= not q(0); end if; end process; process(button(0)) begin if falling_edge(button(0)) then q(3) <= '1'; end if; end process; y <= q;");
    s.clock(1);
    s.press();
    expect(s.read()).toBe("1001");
    s.clock(1);
    expect(s.read()).toBe("1000");
  });
  it("borda de um bit de vetor, com o bit ou o vetor na lista de sensibilidade", () => {
    for (const list of ["button(0)", "button"]) {
      const s = seq(COUNT, `process(${list}) begin if falling_edge(button(0)) then c <= c + 1; end if; end process; ${SHOW}`);
      s.press();
      s.press();
      expect(s.read()).toBe("0010");
    }
  });

  it("clock: rising_edge, clk'event e wait until", () => {
    for (const body of [
      "process(clk) begin if rising_edge(clk) then c <= c + 1; end if; end process;",
      "process(clk) begin if clk'event and clk = '1' then c <= c + 1; end if; end process;",
      "process begin wait until rising_edge(clk); c <= c + 1; end process;",
    ]) {
      const s = seq(COUNT, `${body} ${SHOW}`);
      s.clock(3);
      expect(s.read()).toBe("0011");
    }
  });

  it("aponta a linha do erro", () => {
    const fail = (body: string) => {
      try {
        y(body);
      } catch (e) {
        return toError(e);
      }
      throw new Error("deveria falhar");
    };
    expect(fail("y <= swx;")).toMatchObject({ line: 8, message: expect.stringContaining("swx") });
    expect(fail("y <= sw(2 downto 0);").message).toContain("tamanhos diferentes");
    expect(fail("y <= sw").message).toContain("ponto e v");
  });
  it("erro que nao veio do motor tambem vira mensagem", () => {
    expect(toError(new Error("x")).line).toBeNull();
  });
});

describe("placa", () => {
  const example = (id: string) => EXAMPLES.find((e) => e.id === id)!.code;

  it("os exemplos compilam sem erro nem aviso", () => {
    for (const e of EXAMPLES) expect(new Board(e.code, emptyInputs()).notes, e.id).toEqual([]);
  });
  it("chaves acendem os LEDs de mesmo numero", () => {
    const board = new Board(example("chaves"), emptyInputs());
    const inputs = emptyInputs();
    inputs.sw[0] = inputs.sw[9] = true;
    board.set(inputs);
    expect(board.outputs().led).toEqual([true, false, false, false, false, false, false, false, false, true]);
  });
  it("display acende com 0", () => {
    const inputs = emptyInputs();
    inputs.sw[0] = inputs.sw[2] = true;
    expect(glyph(new Board(example("display"), inputs).outputs().seg[0])).toBe("5");
  });
  it("botao conta e zera", () => {
    const inputs = emptyInputs();
    const board = new Board(example("botao"), inputs);
    for (const down of [true, false, true, false]) {
      inputs.btn[0] = down;
      board.set(inputs);
    }
    expect(board.outputs().led.slice(0, 2)).toEqual([false, true]);
    inputs.btn[1] = true;
    board.set(inputs);
    expect(board.outputs().led.every((v) => v === false)).toBe(true);
  });
  it("clock de 50 MHz no pino G21", () => {
    const board = new Board(example("clock"), emptyInputs());
    expect(board.hasClock).toBe(true);
    board.tick(50000);
    expect(board.outputs().led[1]).toBe(true);
    expect(board.cycles).toBe(50000);
  });
  it("ponto decimal, saida indefinida e report", () => {
    const src = `library ieee; use ieee.std_logic_1164.all;
entity aula is port(dp: out std_logic; solto: out std_logic);
attribute chip_pin : string;
attribute chip_pin of dp : signal is "D13";
attribute chip_pin of solto : signal is "J1";
end aula;
architecture a of aula is begin
  dp <= '0';
  process begin report "ligou"; wait; end process;
end a;`;
    const board = new Board(src, emptyInputs());
    board.tick(10);
    expect(board.outputs().dp[0]).toBe(true);
    expect(board.outputs().led[0]).toBeNull();
    expect(board.log()).toEqual(["ligou"]);
  });
  it("sem entity, explica em vez de quebrar", () => {
    expect(() => new Board("isso nao e vhdl", emptyInputs())).toThrow();
  });
  it("pinos do manual", () => {
    expect(PINS["J6"].name).toBe("SW0");
    expect(PINS["G16"].name).toBe("HEX3 ponto");
    expect(PINS["E11"]).toMatchObject({ kind: "seg", i: 0, seg: 0 });
  });
});

describe("conferencia de pinos", () => {
  const check = (src: string) => checkDesign(src, readDesign(src)!).map((n) => n.text).join(" | ");
  const file = (pins: string, body: string, decl = "") =>
    wrap(decl, body).replace("end aula;", `attribute chip_pin : string;\n${pins}\nend aula;`);
  const OK = 'attribute chip_pin of sw : signal is "G4,H6,H5,J6";\nattribute chip_pin of y : signal is "H1,J3,J2,J1";';

  it("comparar com <= nao conta como atribuir", () => {
    const body = "process(sw) begin if c <= 2 then y <= sw; end if; end process; process(sw) begin if c <= 1 then null; end if; c <= 0; end process;";
    expect(check(file(OK, body, COUNT))).not.toContain("mais de um lugar");
  });
  it("atribuir por fatia conta como atribuir", () => {
    expect(check(file(OK, "y(3 downto 0) <= sw;"))).not.toContain("nunca recebe");
    expect(check(file(OK, "process(sw) begin for i in 0 to 3 loop y(i) <= sw(i); end loop; end process;"))).not.toContain("nunca recebe");
  });
  it("aponta pino faltando, repetido, desconhecido e trocado", () => {
    expect(check(file("", "y <= sw;"))).toContain("chip_pin");
    const bad = 'attribute chip_pin of sw : signal is "J1,J1,ZZ9";\nattribute chip_pin of y : signal is "J6,H5,H6,G4,G5";';
    const out = check(file(bad, "y <= sw; y <= sw;"));
    for (const part of ["duas vezes", "ZZ9", "que é saída", "que é entrada", "Tire os que sobram", "só 3 com pino", "10028"])
      expect(out).toContain(part);
  });
  it("saida sem valor, case incompleto e acento", () => {
    const decl = "signal n: integer range 0 to 3;";
    const out = check(file(OK, "-- é\nprocess(sw) begin case n is when 0 to 1 => null; end case; end process;", decl));
    for (const part of ["nunca recebe", "não cobre 2, 3", "acentos"]) expect(out).toContain(part);
  });
});
