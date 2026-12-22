import { describe, expect, it } from "vitest";
import { run } from "../src/fpga/engine/motor.js";

const wrap = (decl: string, body: string) => `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity aula is port(sw: in std_logic_vector(3 downto 0); y: out std_logic_vector(3 downto 0)); end aula;
architecture a of aula is
${decl}
begin
${body}
end a;`;
const sim = (decl: string, body: string, sw: string) =>
  run([{ name: "aula.vhd", src: wrap(decl, body) }], { session: true, inputs: { sw } }).read("y");

const n = (v: string) => `std_logic_vector(to_unsigned(${v}, 4))`;
// [nome, declaracoes, corpo, entrada, saida esperada]
const CASES: [string, string, string, string, string][] = [
  ["concatenacao", "", "y <= sw(1 downto 0) & sw(3 downto 2);", "0111", "1101"],
  ["others", "", "y <= (others => '1');", "0000", "1111"],
  ["agregado por indice", "", "y <= (0 => '1', others => '0');", "0000", "0001"],
  ["variavel e range", "", `process(sw) variable c: integer := 0; begin c := 0; for i in sw'range loop if sw(i) = '1' then c := c + 1; end if; end loop; y <= ${n("c")}; end process;`, "1011", "0011"],
  ["while", "", `process(sw) variable i: integer; begin i := 0; while i < 3 loop i := i + 1; end loop; y <= ${n("i")}; end process;`, "0000", "0011"],
  ["exit e next", "", `process(sw) variable c: integer; begin c := 0; for i in 0 to 7 loop next when i = 1; exit when i = 5; c := c + 1; end loop; y <= ${n("c")}; end process;`, "0000", "0100"],
  ["shift_left", "", "y <= std_logic_vector(shift_left(unsigned(sw), 1));", "0101", "1010"],
  ["shift_right", "", "y <= std_logic_vector(shift_right(unsigned(sw), 1));", "0100", "0010"],
  ["rotate_left", "", "y <= std_logic_vector(rotate_left(unsigned(sw), 1));", "1001", "0011"],
  ["sll", "", "y <= sw sll 1;", "0101", "1010"],
  ["srl", "", "y <= sw srl 1;", "0100", "0010"],
  ["xnor", "", "y <= (others => sw(0) xnor sw(1));", "0011", "1111"],
  ["nand", "", 'y <= sw nand "1111";', "0101", "1010"],
  ["nor", "", 'y <= sw nor "0000";', "0101", "1010"],
  ["not antes de and", "", 'y <= not sw and "1100";', "0101", "1000"],
  ["mod negativo", "signal i: integer;", `i <= (-7) mod 3; y <= ${n("i")};`, "0000", "0010"],
  ["rem negativo", "signal i: integer;", "i <= (-7) rem 3; y <= std_logic_vector(to_signed(i, 4));", "0000", "1111"],
  ["divisao negativa", "signal i: integer;", "i <= (-7) / 2; y <= std_logic_vector(to_signed(i, 4));", "0000", "1101"],
  ["potencia e abs", "", `y <= ${n("abs(2 - 2**3)")};`, "0000", "0110"],
  ["resize com sinal", "", "y <= std_logic_vector(resize(signed(sw(2 downto 0)), 4));", "0101", "1101"],
  ["comparacao com sinal", "", 'y <= "0001" when signed(sw) < 0 else "0000";', "1110", "0001"],
  ["comparacoes", "", 'y <= "0001" when unsigned(sw) > 4 and unsigned(sw) <= 5 and sw /= "0000" else "0000";', "0101", "0001"],
  ["multiplicacao", "", "y <= std_logic_vector(unsigned(sw(1 downto 0)) * unsigned(sw(3 downto 2)));", "1111", "1001"],
  ["subtracao", "", "y <= std_logic_vector(unsigned(sw) - 1);", "0101", "0100"],
  ["literal hexa", "", 'y <= x"A";', "0000", "1010"],
  ["conv_integer", "", "y <= std_logic_vector(conv_std_logic_vector(conv_integer(sw) + 1, 4));", "0101", "0110"],
  ["slv mais inteiro", "", "y <= sw + 1;", "0101", "0110"],
  ["atributos", "", `y <= ${n("sw'length + sw'high - sw'low")};`, "0000", "0111"],
  ["subtype", "subtype t is std_logic_vector(3 downto 0); signal s: t;", "s <= sw; y <= s;", "0110", "0110"],
  ["enum", "type st is (a, b); signal s: st := b;", 'y <= "0001" when s = b else "0000";', "0000", "0001"],
  ["array em variavel", "type m is array(0 to 1) of std_logic_vector(3 downto 0);", "process(sw) variable v: m; begin v(0) := sw; v(1) := not v(0); y <= v(1); end process;", "0101", "1010"],
  ["array em sinal, um elemento por linha", "type m is array(0 to 1) of std_logic_vector(3 downto 0); signal s: m;", "s(0) <= sw; s(1) <= not sw; y <= s(0) xor s(1);", "0101", "1111"],
  ["report e assert", "", `process(sw) begin report "v=" & integer'image(to_integer(unsigned(sw))) severity note; assert sw = "0000" report "ligado" severity warning; y <= sw; end process;`, "0101", "0101"],
  ["select com alternativas", "", 'with sw select y <= "0001" when "0101" | "0000", "0000" when others;', "0101", "0001"],
];

describe("motor VHDL: construcoes aceitas", () => {
  it.each(CASES)("%s", (_, decl, body, sw, expected) => {
    expect(sim(decl, body, sw)).toBe(expected);
  });

  it("port map entre duas entities", () => {
    const src = `library ieee; use ieee.std_logic_1164.all;
entity inv is port(a: in std_logic; b: out std_logic); end inv;
architecture x of inv is begin b <= not a; end x;
library ieee; use ieee.std_logic_1164.all;
entity aula is port(sw: in std_logic; y: out std_logic); end aula;
architecture y of aula is begin u1: entity work.inv port map(a => sw, b => y); end y;`;
    const s = run([{ name: "a.vhd", src }], { session: true, top: "aula", inputs: { sw: "0" } });
    expect(s.read("y")).toBe("1");
    s.poke({ sw: "1" });
    expect(s.read("y")).toBe("0");
  });
});

describe("motor VHDL: recusas explicadas", () => {
  it.each([
    ["generate", "", "g: for i in 0 to 3 generate y(i) <= sw(i); end generate;", "generate"],
    ["function", "function f return integer is begin return 1; end function;", "y <= sw;", "ainda não são suportadas"],
    ["alias", "alias h: std_logic is sw(0);", "y <= sw;", "alias"],
    ["and com or", "", "y <= sw and sw or sw;", "parênteses"],
    ["case incompleto", "", 'process(sw) begin case sw is when "0000" => y <= sw; end case; end process;', "when others"],
    ["faixa do integer", "signal i: integer range 0 to 3;", "i <= to_integer(unsigned(sw)); y <= sw;", "fora da faixa"],
    ["escrever em entrada", "", "sw <= \"0000\"; y <= sw;", "entrada"],
    ["laco sem fim", "signal s: std_logic := '0';", "s <= not s; y <= (others => s);", "sem parar"],
    ["process sem wait", "", "process begin y <= sw; end process;", "wait"],
  ])("%s", (_, decl, body, message) => {
    expect(() => sim(decl, body, "1111")).toThrow(message);
  });
});
