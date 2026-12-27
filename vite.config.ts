import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { fonts, templateIndex } from "./vite-plugins.ts";

export default defineConfig({
  base: "/platewright/",
  plugins: [react(), fonts(), templateIndex()],
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  test: {
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    environment: "node",
    testTimeout: 30_000,
  },
});
