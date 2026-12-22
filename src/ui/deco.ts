/**
 * Trilhas de fundo da placa: feixes paralelos que saem das bordas, dobram a 45 graus
 * e terminam em vias. Desenhadas uma única vez, sempre iguais.
 */
export function decoration(width = 1440, height = 900): string {
  let seed = 11;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let traces = "";
  let vias = "";
  // Cada borda é descrita por onde começa e para que lado fica o "dentro".
  const edges = [
    { length: width, at: (u: number, v: number) => [u, height - v] },
    { length: height, at: (u: number, v: number) => [v, u] },
    { length: height, at: (u: number, v: number) => [width - v, u] },
  ];
  for (const edge of edges) {
    // O topo fica sem cobre, para o nome e os comandos; as laterais começam abaixo dele.
    for (let u = (edge.length === height ? 130 : 30) + random(40); u < edge.length - 60; u += 90 + random(70)) {
      const lines = 3 + random(5);
      const straight = 6 + random(30);
      const bend = 12 + random(34);
      const side = random(2) ? 1 : -1;
      const tail = 8 + random(60);
      for (let i = 0; i < lines; i++) {
        const from = u + i * 9;
        const turn = straight + (side > 0 ? lines - i : i) * 4;
        const end = from + side * bend;
        const reach = turn + bend + tail - (i % 2) * 8;
        traces += `M${edge.at(from, 0)}L${edge.at(from, turn)}L${edge.at(end, turn + bend)}L${edge.at(end, reach)}`;
        const [x, y] = edge.at(end, reach + 3);
        vias += `M${x - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0-6 0`;
      }
    }
  }
  return `<path d="${traces}" fill="none" stroke="#17427c" stroke-width="4" stroke-linejoin="round"/><path d="${vias}" fill="#0a2652" stroke="#2d5c9c" stroke-width="1.6"/>`;
}
