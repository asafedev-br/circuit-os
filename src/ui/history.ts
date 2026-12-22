/** Pilha do desfazer: guarda o projeto como texto, até um limite. */
export class History {
  private past: string[] = [];
  private onChange: () => void;
  private limit: number;

  /** `onChange` é chamado a cada alteração do projeto, inclusive ao desfazer. */
  constructor(onChange: () => void = () => {}, limit = 100) {
    this.onChange = onChange;
    this.limit = limit;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  record(before: string): void {
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
    this.onChange();
  }

  undo(): string | undefined {
    const previous = this.past.pop();
    if (previous !== undefined) this.onChange();
    return previous;
  }
}
