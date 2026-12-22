/** O código vai inteiro no endereço, em base64 próprio para URL: #c=... */
const toBase64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

export const hashFromCode = (code: string): string => `#c=${toBase64(code)}`;

/** Devolve null quando o endereço não traz código; lança se o código estiver quebrado. */
export function codeFromHash(hash: string): string | null {
  const data = /^#c=(.+)$/.exec(hash)?.[1];
  return data ? fromBase64(data) : null;
}
