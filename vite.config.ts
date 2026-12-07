import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: "src/web",
  plugins: [react()],
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
  },
  server: {
    proxy: {
      "/api": "http://localhost:8090",
      "/auth": "http://localhost:8090",
      "/healthz": "http://localhost:8090",
    },
  },
  test: {
    root: ".",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
