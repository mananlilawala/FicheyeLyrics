import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  build: {
    target: ["es2022", "chrome105", "safari15"],
    minify: "esbuild",
    sourcemap: false,
    rollupOptions: {
      input: {
        wallpaper: resolve(__dirname, "index.html"),
        settings: resolve(__dirname, "settings.html"),
        pill: resolve(__dirname, "pill.html"),
      },
    },
  },
});
