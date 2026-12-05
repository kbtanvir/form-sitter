import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "extension",
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, rollupOptions: { input: "extension/sidebar.html" } },
});
