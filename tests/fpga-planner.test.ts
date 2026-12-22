import { describe, expect, it } from "vitest";
import { setPin } from "../src/fpga/planner.ts";
import { readDesign } from "../src/fpga/wiring.ts";

const code = (attributes: string) => `entity aula is
  port (
    a, b : in  std_logic;
    led  : out std_logic_vector(1 downto 0)
  );
${attributes}end aula;
`;
const pins = (src: string, name: string) => readDesign(src)!.ports.find((p) => p.name === name)!.bits.map((b) => b.pin || null);

describe("pin planner", () => {
  it("cria o atributo dentro da entity quando ainda não existe", () => {
    const out = setPin(code(""), "a", 0, "J6");
    expect(out).toContain("attribute chip_pin : string;");
    expect(pins(out, "a")).toEqual(["J6"]);
    expect(out.indexOf("chip_pin of a")).toBeLessThan(out.indexOf("end aula"));
  });

  it("muda um bit do vetor sem mexer nos outros, mesmo deixando buraco", () => {
    const start = code('  attribute chip_pin : string;\n  attribute chip_pin of led : signal is "J2,J1";\n');
    expect(pins(setPin(start, "led", 0, "B1"), "led")).toEqual(["B1", "J1"]);
    expect(pins(setPin(start, "led", 0, ""), "led")).toEqual([null, "J1"]);
  });

  it("separa um nome que dividia o atributo com outro", () => {
    const start = code('  attribute chip_pin : string;\n  attribute chip_pin of a, b : signal is "J6";\n');
    const out = setPin(start, "a", 0, "H5");
    expect(pins(out, "a")).toEqual(["H5"]);
    expect(pins(out, "b")).toEqual(["J6"]);
    expect(pins(setPin(start, "a", 0, ""), "a")).toEqual([null]);
  });

  it("apaga a linha quando o sinal fica sem pino e ignora pedido impossível", () => {
    const start = code('  attribute chip_pin : string;\n  attribute chip_pin of a : signal is "J6";\n');
    expect(setPin(start, "a", 0, "")).not.toContain("chip_pin of a");
    expect(setPin(start, "nada", 0, "J6")).toBe(start);
    expect(setPin(start, "a", 3, "J6")).toBe(start);
    expect(setPin(code(""), "a", 0, "")).toBe(code(""));
    expect(setPin("sem entity", "a", 0, "J6")).toBe("sem entity");
  });

  it("mexe na entity da placa, não em outra com portas de mesmo nome", () => {
    const other = 'entity apoio is\n  port (a : in std_logic);\n  attribute chip_pin : string;\n  attribute chip_pin of a : signal is "H2";\nend apoio;\n';
    const out = setPin(other + code('  attribute chip_pin of a : signal is "J6";\n'), "a", 0, "H5");
    expect(out).toContain('of a : signal is "H2"');
    expect(pins(out, "a")).toEqual(["H5"]);
  });

  it("entende lista quebrada em linhas e conserva o comentário do fim", () => {
    const broken = code('  attribute chip_pin : string;\n  attribute chip_pin of a,\n    b : signal is "J6"; -- chaves\n');
    const out = setPin(broken, "a", 0, "H5");
    expect(out.match(/chip_pin of a\b/g)).toHaveLength(1);
    expect(out).toContain("-- chaves");
  });

  it("não se engana com atributo comentado nem com end na mesma linha", () => {
    expect(setPin(code("  -- attribute chip_pin : string;\n"), "a", 0, "J6")).toContain("\n  attribute chip_pin : string;");
    const short = "entity aula is port (a : in std_logic); end aula;";
    expect(pins(setPin(short, "a", 0, "J6"), "a")).toEqual(["J6"]);
  });
});
