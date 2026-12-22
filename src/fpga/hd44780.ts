/** O controlador do LCD 16x2 (HD44780) em 8 bits: recebe comandos e letras e guarda o que está na tela. */
export class Hd44780 {
  private ram = Array<string>(128).fill(" ");
  private address = 0;
  private step = 1;
  private on = false;

  /** `rs` falso é comando; verdadeiro é letra. */
  write(rs: boolean, byte: number): void {
    if (rs) {
      this.ram[this.address] = byte >= 32 && byte < 127 ? String.fromCharCode(byte) : "?";
      this.address = (this.address + this.step) & 127;
    } else if (byte & 0x80) this.address = byte & 127;
    else if (byte >= 0x10) return; // deslocamento, modo do barramento e gerador de caracteres
    else if (byte & 0x08) this.on = (byte & 0x04) !== 0;
    else if (byte & 0x04) this.step = byte & 0x02 ? 1 : -1;
    else if (byte & 0x02) this.address = 0;
    else if (byte === 0x01) {
      this.ram.fill(" ");
      this.address = 0;
      this.step = 1;
    }
  }

  /** As duas linhas visíveis; a segunda começa no endereço 0x40. Desligado, fica em branco. */
  lines(): [string, string] {
    const line = (from: number) => (this.on ? this.ram.slice(from, from + 16).join("") : " ".repeat(16));
    return [line(0), line(0x40)];
  }
}
