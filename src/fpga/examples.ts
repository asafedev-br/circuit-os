/** Exemplos curtos, sem acento (o Quartus reclama) e com os pinos da DE0. */
export interface Example { id: string; name: string; hint: string; code: string }

const head = (ports: string, pins: string) => `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity aula is
  port (
${ports}
  );
  attribute chip_pin : string;
${pins}
end aula;
`;
const SW = `  attribute chip_pin of chave : signal is "D2,E4,E3,H7,J7,G5,G4,H6,H5,J6";`;
const LED = `  attribute chip_pin of led : signal is "B1,B2,C2,C1,E1,F2,H1,J3,J2,J1";`;
const HEX0 = `  attribute chip_pin of hex0 : signal is "F13,F12,G12,H13,H12,F11,E11";`;

export const EXAMPLES: Example[] = [
  {
    id: "chaves",
    name: "Chaves acendem LEDs",
    hint: "Levante uma chave: o LED de mesmo número acende.",
    code: `${head(
      `    chave : in  std_logic_vector(9 downto 0);
    led   : out std_logic_vector(9 downto 0)`,
      `${SW}\n${LED}`,
    )}
architecture logica of aula is
begin
  led <= chave;
end logica;
`,
  },
  {
    id: "display",
    name: "Número das chaves no display",
    hint: "SW3 a SW0 formam um número em binário; HEX0 mostra de 0 a 9. O segmento acende com 0.",
    code: `${head(
      `    chave : in  std_logic_vector(3 downto 0);
    hex0  : out std_logic_vector(6 downto 0)`,
      `  attribute chip_pin of chave : signal is "G4,H6,H5,J6";\n${HEX0}`,
    )}
architecture logica of aula is
begin
  -- ordem dos segmentos: g f e d c b a
  with chave select
    hex0 <= "1000000" when "0000",
            "1111001" when "0001",
            "0100100" when "0010",
            "0110000" when "0011",
            "0011001" when "0100",
            "0010010" when "0101",
            "0000010" when "0110",
            "1111000" when "0111",
            "0000000" when "1000",
            "0010000" when "1001",
            "1111111" when others;
end logica;
`,
  },
  {
    id: "botao",
    name: "Botão conta apertos",
    hint: "Aperte BUTTON0 para contar e BUTTON1 para zerar. Ligue o repique para ver um contato ruim.",
    code: `${head(
      `    botao : in  std_logic_vector(1 downto 0);
    led   : out std_logic_vector(9 downto 0)`,
      `  attribute chip_pin of botao : signal is "G3,H2";\n${LED}`,
    )}
architecture logica of aula is
  signal total : unsigned(9 downto 0) := (others => '0');
begin
  -- botao apertado vale 0
  process (botao)
  begin
    if botao(1) = '0' then
      total <= (others => '0');
    elsif falling_edge(botao(0)) then
      total <= total + 1;
    end if;
  end process;

  led <= std_logic_vector(total);
end logica;
`,
  },
  {
    id: "clock",
    name: "Pisca com o clock",
    hint: "Ligue o clock. No navegador a placa anda bem mais devagar que 50 MHz, por isso META é pequena.",
    code: `${head(
      `    clk : in  std_logic;
    led : out std_logic_vector(9 downto 0)`,
      `  attribute chip_pin of clk : signal is "G21";\n${LED}`,
    )}
architecture logica of aula is
  -- na placa real use 24999999 para trocar 2 vezes por segundo
  constant META : integer := 49999;
  signal conta  : integer range 0 to 24999999 := 0;
  signal fila   : std_logic_vector(9 downto 0) := "0000000001";
begin
  process (clk)
  begin
    if rising_edge(clk) then
      if conta = META then
        conta <= 0;
        fila  <= fila(8 downto 0) & fila(9);
      else
        conta <= conta + 1;
      end if;
    end if;
  end process;

  led <= fila;
end logica;
`,
  },
];
