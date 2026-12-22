/** Textos e desenhos fixos do editor. */
import type { Kind } from "../engine/types.ts";

/** Indicadores do visor: nome e desenho. */
export const SEGMENTS: [string, string][] = [
  ["Terra", '<path d="M12 1v7M4 8h16M7 12h10M10 16h4"/>'],
  ["Fonte", '<path d="M2 9h7M15 9h7M9 2v14M15 5v8"/>'],
  ["Senoide", '<path d="M2 9c3-9 7-9 10 0s7 9 10 0"/>'],
  ["LED", '<path d="M5 4v10l9-5zM14 4v10M18 6l4-4M19 11l4-2"/>'],
  ["Aviso", '<path d="M12 2 22 16H2zM12 7v4M12 13.5h.01"/>'],
  ["Erro", '<path d="M8 2h8l5 5v4l-5 5H8l-5-5V7zM9 6l6 6M15 6l-6 6"/>'],
];

/** O que cada peça faz, em duas linhas. O resistor mostra o código de cores no lugar. */
export const ABOUT: Record<Kind, string> = {
  R: "Limita a corrente. Quanto maior o valor, menos corrente passa.",
  V: "Mantém a tensão entre os dois terminais e empurra a corrente pelo circuito.",
  I: "Entrega sempre a mesma corrente, ajustando a tensão que for preciso.",
  C: "Guarda carga. Depois de carregado, não deixa passar corrente contínua.",
  L: "Resiste a mudanças de corrente, guardando energia no campo magnético.",
  D: "Deixa a corrente passar em um só sentido e fica com uma pequena queda de tensão.",
  LED: "Acende quando a corrente passa no sentido certo. Precisa de um resistor junto.",
  S: "Fechada deixa passar, aberta interrompe. Dois toques nela também alternam.",
  AC: "Tensão que sobe e desce em onda. O pico e a frequência definem a forma.",
  SQ: "Liga e desliga sozinha entre 0 V e o pico, como um clock.",
  ZD: "Conduz ao contrário quando chega na tensão dele e a mantém ali. Usado para estabilizar.",
  LA: "Acende e aquece quando passa corrente. Aqui vale como uma resistência fixa.",
  FU: "Queima e abre o circuito quando a corrente passa do valor dele. Protege o resto.",
  LDR: "Resistência que cai quando há mais luz. Gire o botão para mudar a luz.",
  NTC: "Resistência que cai quando esquenta. Gire o botão para mudar a temperatura.",
  POT: "Resistor com um cursor no meio: divide a tensão. Ajuste a posição do cursor.",
  VM: "Mede a tensão entre os dois pontos. Vai em paralelo e quase não puxa corrente.",
  AM: "Mede a corrente. Vai em série, abrindo o circuito para ele entrar no caminho.",
  NPN: "Uma corrente pequena na base controla uma grande no coletor. Serve de chave ou amplificador.",
  PNP: "Como o NPN ao contrário: conduz quando a base fica abaixo do emissor.",
  OP: "Amplifica a diferença entre + e −. Com realimentação vira amplificador; sem ela, comparador.",
};

const MOUSE: Record<string, string> = {
  proto: "A placa é montada sozinha a partir do esquema. Clique numa peça para ver ou mudar o valor.",
  select: "Arraste uma peça para mover. R gira, Delete apaga, Ctrl+Z desfaz.",
  wire: "Clique no ponto inicial e depois no final. Esc cancela.",
  ground: "Clique no ponto que será o terra (0 V).",
  part: "Clique para posicionar. R gira antes de colocar.",
};

const TOUCH: Record<string, string> = {
  proto: "A placa é montada sozinha a partir do esquema. Toque numa peça para ver ou mudar o valor.",
  select: "Arraste para mover. Toque numa peça para girar ou apagar.",
  wire: "Toque no ponto inicial e depois no final.",
  ground: "Toque no ponto que será o terra (0 V).",
  part: "Toque para posicionar.",
};

/** A dica embaixo da bancada, na linguagem de mouse ou de toque. */
export const hints = (coarse: boolean): Record<string, string> => (coarse ? TOUCH : MOUSE);
