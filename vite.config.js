import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  // The React plugin is only needed for the lazily-loaded Tab mode. Skipping it
  // under Vitest keeps the node-based model tests free of browser transforms.
  plugins: mode === "test" ? [] : [react()],
  build: { outDir: "dist" },
  test: { environment: "node" },
}));
