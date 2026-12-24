import react from "@vitejs/plugin-react";
import { defineConfig, type Connect } from "vite";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { idleShutdown } from "./scripts/vite-idle.js";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const serveGamePage: Connect.NextHandleFunction = (req, _res, next) => {
  if ("url" in req && typeof req.url === "string") {
    req.url = req.url.replace(
      /^\/(?:play\/?|tutorial(?:\/(?:index\.html)?)?)(?=\?|$)/,
      "/play/index.html",
    );
  }
  next();
};

export default defineConfig({
  plugins: [
    react(),
    idleShutdown,
    {
      name: "game-pages",
      configureServer(server) {
        server.middlewares.use(serveGamePage);
      },
      configurePreviewServer(server) {
        server.middlewares.use(serveGamePage);
      },
      generateBundle: {
        order: "post",
        handler(_options, bundle) {
          const page = bundle["play/index.html"];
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
        play: path.join(rootDir, "play/index.html"),
        mapBuilder: path.join(rootDir, "map-builder.html"),
        colossusMotionLab: path.join(rootDir, "colossus-motion-lab.html"),
        visualShowcase: path.join(rootDir, "visual-showcase.html"),
        bubbleBurstLab: path.join(rootDir, "bubble-burst-lab.html"),
        terrainLab: path.join(rootDir, "terrain-lab.html"),
        tutorialV2: path.join(rootDir, "tutorial-v2.html"),
        harpoonerLab: path.join(rootDir, "arpoeiro.html"),
        shoalLab: path.join(rootDir, "stoneclaw-horde.html"),
        stoneclawLab: path.join(rootDir, "stoneclaw-lab.html"),
      },
    },
  },
  resolve: {
    alias: {
      "@game": path.join(rootDir, "src/game"),
    },
  },
});
