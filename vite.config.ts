import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: { rollupOptions: { input: { main: resolve(import.meta.dirname, "index.html"), fpga: resolve(import.meta.dirname, "fpga.html") } } },
});
