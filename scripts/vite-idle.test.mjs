import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { idleShutdown } from "./vite-idle.ts";

function start(t, preview = false) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const server = {
    httpServer: new EventEmitter(),
    config: { logger: { info() {} } },
    close: t.mock.fn(() => server.httpServer.emit("close")),
  };
  if (preview) {
    idleShutdown.configurePreviewServer(server);
  } else {
    server.ws = new EventEmitter();
    idleShutdown.configureServer(server);
  }
  server.httpServer.emit("listening");
  return server;
}

test("a dev server without requests expires after five minutes despite HMR pings", (t) => {
  const server = start(t);
  t.mock.timers.tick(299_999);
  server.ws.emit("ping");
  assert.equal(server.close.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(server.close.mock.callCount(), 1);
});

test("dev input and HTTP requests each renew the full timeout", (t) => {
  const server = start(t);
  t.mock.timers.tick(240_000);
  server.httpServer.emit("request");
  t.mock.timers.tick(240_000);
  server.ws.emit("preview:input");
  t.mock.timers.tick(299_999);
  assert.equal(server.close.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(server.close.mock.callCount(), 1);
});

test("preview requests renew the timeout without a WebSocket server", (t) => {
  const server = start(t, true);
  t.mock.timers.tick(240_000);
  server.httpServer.emit("request");
  t.mock.timers.tick(299_999);
  assert.equal(server.close.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(server.close.mock.callCount(), 1);
});

test("manual shutdown cancels the timer and removes listeners", (t) => {
  const server = start(t);
  server.close();
  t.mock.timers.tick(300_000);
  assert.equal(server.close.mock.callCount(), 1);
  assert.equal(server.httpServer.listenerCount("request"), 0);
  assert.equal(server.ws.listenerCount("preview:input"), 0);
});
