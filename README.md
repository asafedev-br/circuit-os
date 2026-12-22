# CIRCUIT OS

Monte um circuito no navegador, veja tensões e correntes e receba um diagnóstico em português do que está errado. O simulador é próprio, escrito em TypeScript, sem biblioteca de cálculo.

**[Abrir no navegador](https://asafedev-br.github.io/circuit-os/)**

![Editor com um circuito de LED, diagnóstico e tabela de medições](docs/tela.png)

## O que faz

- **Transistor NPN e PNP** (Ebers-Moll) e **amplificador operacional** com saturação na alimentação: chave, amplificador, comparador e oscilador.
- **Potenciômetro**, **voltímetro** e **amperímetro**, com a leitura no desenho.
- Vista **Placa**: o mesmo circuito montado como uma placa de circuito impresso, com as peças, as trilhas e a serigrafia.
- Botão giratório para mudar o valor da peça, e faixas de cor do resistor com os nomes.
- Editor em grade: resistor, fonte de tensão e de corrente, capacitor, indutor, diodo, zener, LED, lâmpada, fusível, LDR, termistor NTC, chave, fonte senoidal, onda quadrada, fio e terra.
- Regime permanente em corrente contínua e resposta no tempo de circuitos RC, RL e RLC.
- A cor do fio mostra a tensão em três degraus, e setas mostram o sentido da corrente.
- Nos erros com saída segura, o botão **Consertar** aplica o valor sugerido.
- Passe o ponteiro (ou toque) num fio para ler a tensão daquele ponto.
- Diagnóstico: curto, falta de terra, terminal solto, laço sem resistência, corrente sem retorno, resistor acima da potência, LED com corrente demais (com sugestão de resistor) ou invertido.
- Características de catálogo por peça (tolerância, corrente e tensão máximas, tensão reversa), editáveis, com aviso quando o circuito passa do limite.
- Fonte senoidal com picos, potência média e a entrada tracejada no gráfico: dá para ver um filtro atenuando.
- **Ajustar ao circuito** escolhe a duração do gráfico pela constante de tempo.
- **Copiar link** compartilha o circuito dentro do próprio endereço, sem servidor.
- Salva no navegador, abre e grava arquivo JSON, exporta SVG.
- Funciona com mouse, toque ou teclado.

## Área FPGA (Terasic DE0)

![Placa DE0 em 3D, chaves, displays e o editor de VHDL](docs/fpga.png)

O botão **FPGA** no topo abre `fpga.html`: escreva VHDL, grave na placa e mexa nela. A página e o Three.js só são baixados quando você entra.

- Simulado: chaves SW0 a SW9, botões BUTTON0 a 2 (já sem repique, como na placa; dá para ligar o repique para estudar), LEDG0 a 9, displays HEX0 a HEX3 com ponto decimal e o clock CLOCK_50 (pino G21).
- Os pinos vêm do `attribute chip_pin` no próprio código. A conferência avisa o que o Quartus recusaria.
- O motor VHDL é próprio (`src/fpga/engine/motor.js`): ciclos delta, process, numeric_std, arrays, enum, port map entre entities.
- Limites: não há generate, function, procedure, record nem alias; alguns erros de nome só aparecem quando a linha roda. O clock anda na casa de 0,3 milhão de ciclos por segundo (depende da máquina), cerca de 150 vezes mais devagar que os 50 MHz.
- Da DE0 ficam de fora: LCD, VGA, PS/2, RS-232, cartão SD, memórias, GPIO e PLL. O LCD do modelo é decorativo.
- O teste final continua sendo compilar no Quartus e gravar na placa.

## Como usar

Escolha um exemplo no topo ou monte do zero. Selecione a ferramenta, clique na grade e ligue com **Fio**. Todo circuito precisa de um **Terra**. Valores aceitam notação de bancada: `4k7`, `10u`, `0,5`.

| Tecla | Ação |
|---|---|
| S, W, G | mover, fio, terra |
| R, V, I, C, L, D, E, K, A | resistor, tensão, corrente, capacitor, indutor, diodo, LED, chave, senoide (com uma peça selecionada, R gira) |
| Setas e Enter | mover o cursor e usar a ferramenta (com a bancada em foco) |
| Delete, Ctrl+Z, Esc | apagar, desfazer, cancelar |

## Rodar na sua máquina

Precisa de Node 22 ou mais novo.

```bash
npm install
npm run dev            # abre em http://localhost:5173
npm run test:coverage  # testes e cobertura
npm run build          # gera dist/
```

## Como funciona por dentro

1. **Desenho vira circuito** (`src/engine/board.ts`): busca e união juntam os pontos ligados por fios e dão nome aos nós. Fios que só se cruzam não se ligam.
2. **Análise nodal modificada** (`src/engine/solve.ts`): cada componente soma sua parte numa matriz. Fontes de tensão e indutores ganham a própria corrente como incógnita.
3. **Sistema linear** (`src/engine/linear.ts`): eliminação de Gauss com pivoteamento parcial.
4. **Diodos e LEDs**: a curva é exponencial, então o sistema é resolvido por Newton-Raphson, limitando o salto de tensão na junção para não divergir.
5. **Tempo**: capacitor e indutor viram uma condutância mais uma fonte que guarda o passo anterior. O primeiro passo usa Euler implícito e os demais, a regra do trapézio.
6. **Diagnóstico** (`src/engine/diagnose.ts`): primeiro regras sobre a topologia (antes de calcular), depois limites elétricos sobre o resultado.

Os testes comparam o simulador com as contas feitas à mão e com as exponenciais teóricas de RC e RL.

## Limites

- Diodo e LED usam o modelo de Shockley ajustado para conduzir 10 mA na queda informada, não o de uma peça específica.
- Com fonte senoidal, as medições vêm do sexto período simulado; circuitos muito lentos podem não ter assentado.
- A chave fechada vale 1 miliohm.
- A resposta no tempo parte de capacitores descarregados e indutores sem corrente.
- A bancada tem tamanho fixo (112 por 68 casas) e ainda não tem arrastar o fundo nem zoom manual.

## Próximas etapas

Ainda não existem:

- [ ] Leitura de sensores de um ESP32 por MQTT, com painel em tempo real
- [ ] API, banco de dados e contas
- [ ] Transistores e gráfico de resposta em frequência
- [ ] Editor de C/C++ para firmware

## Licença

MIT

### Bibliotecas e fontes de terceiros

- [Three.js](https://github.com/mrdoob/three.js), licença MIT, Copyright 2010-2025 three.js authors. Texto completo em `public/licencas/three-LICENSE.txt`.
- [Barlow e Barlow Condensed](https://github.com/jpt/barlow) e [DM Mono](https://github.com/googlefonts/dm-mono), SIL Open Font License 1.1, carregadas do Google Fonts.

Altera, Cyclone, Quartus, Terasic e DE0 são marcas dos seus donos. Este projeto não é afiliado a eles.

