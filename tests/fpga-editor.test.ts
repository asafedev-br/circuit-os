import { describe, expect, it } from "vitest";
import { colorize, escape } from "../src/fpga/highlight.ts";
import { codeFromHash, hashFromCode } from "../src/fpga/link.ts";

describe("link do código", () => {
  it("vai e volta com acentos e sem caracteres que a URL troca", () => {
    const code = "-- ligação\nled <= chave; -- >>> ???";
    const hash = hashFromCode(code);
    expect(hash).toMatch(/^#c=[A-Za-z0-9_-]+$/);
    expect(codeFromHash(hash)).toBe(code);
  });

  it("ignora endereço sem código e acusa link quebrado", () => {
    expect(codeFromHash("")).toBeNull();
    expect(codeFromHash("#p=abc")).toBeNull();
    expect(() => codeFromHash("#c=%%%")).toThrow();
  });
});

describe("realce", () => {
  it("escapa o texto antes de marcar", () => {
    expect(escape("a<=b & c>d")).toBe("a&lt;=b &amp; c&gt;d");
  });

  it("marca palavra reservada, texto e comentário", () => {
    expect(colorize(`if a = '1' then -- se <x>`)).toBe(
      `<span class="k">if</span> a = <span class="s">'1'</span> <span class="k">then</span> <span class="c">-- se &lt;x&gt;</span>`,
    );
  });
});
