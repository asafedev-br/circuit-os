/** Realce de VHDL do editor. */
const KEYWORDS = /\b(library|use|entity|is|port|in|out|inout|buffer|end|architecture|of|signal|variable|constant|begin|process|if|then|elsif|else|case|when|others|with|select|for|loop|while|wait|until|attribute|type|subtype|array|downto|to|and|or|not|xor|nand|nor|xnor|std_logic|std_logic_vector|unsigned|signed|integer|range|string|generic|map|component)\b/gi;

export const escape = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Uma linha do código como HTML: textos, palavras reservadas e comentário. */
export function colorize(line: string): string {
  const at = line.indexOf("--");
  const code = at < 0 ? line : line.slice(0, at);
  const painted = code
    .split(/("[^"]*"|'.')/)
    .map((part, i) => (i % 2 ? `<span class="s">${escape(part)}</span>` : escape(part).replace(KEYWORDS, '<span class="k">$1</span>')))
    .join("");
  return painted + (at < 0 ? "" : `<span class="c">${escape(line.slice(at))}</span>`);
}
