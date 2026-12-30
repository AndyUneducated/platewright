import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { entryLimit, fonts, templateIndex, templateThumbs } from "./vite-plugins.ts";

export default defineConfig({
  base: "/platewright/",
  plugins: [react(), fonts(), templateIndex(), templateThumbs(), entryLimit()],
  // HarfBuzz finds its .wasm file next to its own module, which pre-bundling would move.
  optimizeDeps: { exclude: ["harfbuzzjs"] },
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  test: {
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    environment: "node",
    testTimeout: 30_000,
  },
});
