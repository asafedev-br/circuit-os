import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/engine/**", "src/fpga/**/*.ts", "src/fpga/engine/motor.js"],
      // board3d precisa de WebGL: é conferido por captura no navegador.
      exclude: ["src/fpga/main.ts", "src/fpga/board3d/**", "src/fpga/**/*.d.ts"],
      // Metas separadas: o motor VHDL veio de outro projeto e ainda tem caminhos sem teste.
      thresholds: {
        "src/engine/**": { lines: 95, functions: 95, branches: 85, statements: 95 },
        "src/fpga/*.ts": { lines: 95, functions: 85, branches: 80, statements: 90 },
        "src/fpga/engine/motor.js": { lines: 85, functions: 80, branches: 55, statements: 70 },
      },
    },
  },
});
