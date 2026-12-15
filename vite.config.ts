import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import path from "node:path";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    {
      name: "tutorial-page",
      apply: "build",
      generateBundle: {
        order: "post",
        handler(_options, bundle) {
          const page = bundle["index.html"];
          if (page?.type === "asset") {
            this.emitFile({ type: "asset", fileName: "tutorial/index.html", source: page.source });
          }
        },
      },
    },
  ],
  root: rootDir,
  publicDir: "public",
  // Bind explicitly so Playwright's `http://127.0.0.1:3000` readiness check matches (localhost/IPv6 mismatches time out).
  server: {
    host: "127.0.0.1",
    port: 3000,
    strictPort: true,
    open: false,
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      input: {
        main: path.join(rootDir, "index.html"),
        mapBuilder: path.join(rootDir, "map-builder.html"),
        visualShowcase: path.join(rootDir, "visual-showcase.html"),
      },
    },
  },
  resolve: {
    alias: {
      "@game": path.join(rootDir, "src/game"),
    },
  },
});
