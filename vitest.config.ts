import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/engine/**", "src/fpga/**/*.ts", "src/fpga/engine/motor.js"],
      exclude: ["src/fpga/main.ts", "src/fpga/**/*.d.ts"],
      thresholds: { lines: 95, functions: 95, branches: 85, statements: 95 },
    },
  },
});
