import type { Plugin, PreviewServer, ViteDevServer } from "vite";

const idleTimeout = 5 * 60 * 1000;

function watchActivity(server: ViteDevServer | PreviewServer) {
  const http = server.httpServer;
  if (!http) return; // Embedded Vite does not own the host server.

  let timer: ReturnType<typeof setTimeout>;
  function reset() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      server.config.logger.info("Stopping Vite after 5 minutes of inactivity.");
      await server.close();
    }, idleTimeout);
  }

  http.once("listening", reset);
  http.on("request", reset);
  // Only explicit input counts over HMR. Idle tabs send automatic WebSocket pings.
  if ("ws" in server) server.ws.on("preview:input", reset);
  http.once("close", () => {
    clearTimeout(timer);
    http.off("request", reset);
    if ("ws" in server) server.ws.off("preview:input", reset);
  });
}

export const idleShutdown: Plugin = {
  name: "idle-shutdown",
  apply: "serve",
  configureServer: watchActivity,
  configurePreviewServer: watchActivity,
  transformIndexHtml() {
    return [{ tag: "script", attrs: { type: "module", src: "/scripts/dev-input.js" } }];
  },
};
