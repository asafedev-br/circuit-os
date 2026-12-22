export class VErr extends Error {
  line?: number;
  file?: string;
}
export interface Signal { name: string; path: string }
export interface Msg { t: number; sev?: string; text: string }
export interface Session {
  readonly signals: Signal[];
  readonly msgs: Msg[];
  readonly now: number;
  readonly stopped: string | null;
  poke(changes: Record<string, string>): void;
  clock(paths: string[], cycles: number): void;
  read(path: string): string | null;
}
export interface Source { name: string; src: string }
export function run(files: Source[], opts: { session: true; top?: string; inputs?: Record<string, string> }): Session;
