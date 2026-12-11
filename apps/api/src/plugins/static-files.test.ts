import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { staticFilesPlugin } from "./static-files.js";

describe("static files plugin", () => {
  let app: FastifyInstance | undefined;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "pingdock-static-"));
    await mkdir(path.join(tempDir, "assets"), { recursive: true });
    await writeFile(
      path.join(tempDir, "index.html"),
      "<!doctype html><html><body>PingDock</body></html>",
    );
    await writeFile(
      path.join(tempDir, "assets", "app-abc123.js"),
      "console.log('pingdock');",
    );
    await writeFile(path.join(tempDir, ".secret"), "TOP_SECRET");
  });

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
    await rm(tempDir, { recursive: true, force: true });
  });

  it("serve index.html na rota / com cache-control no-cache", async () => {
    app = Fastify();
    await app.register(staticFilesPlugin, { root: tempDir });

    const response = await app.inject({ method: "GET", url: "/" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.headers["cache-control"]).toBe("no-cache");
    expect(response.body).toContain("PingDock");
  });

  it("serve assets com cache imutável de longo prazo", async () => {
    app = Fastify();
    await app.register(staticFilesPlugin, { root: tempDir });

    const response = await app.inject({
      method: "GET",
      url: "/assets/app-abc123.js",
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("javascript");
    expect(response.headers["cache-control"]).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(response.body).toContain("console.log");
  });

  it("faz fallback para index.html em rotas SPA sem extensão", async () => {
    app = Fastify();
    await app.register(staticFilesPlugin, { root: tempDir });

    const response = await app.inject({
      method: "GET",
      url: "/historico?tab=headers",
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.headers["cache-control"]).toBe("no-cache");
    expect(response.body).toContain("PingDock");
  });

  it("retorna 404 JSON para rotas /api/* inexistentes", async () => {
    app = Fastify();
    await app.register(staticFilesPlugin, { root: tempDir });

    const response = await app.inject({
      method: "GET",
      url: "/api/inexistente",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "Rota não encontrada." });
  });

  it("retorna 404 JSON para assets inexistentes e dotfiles", async () => {
    app = Fastify();
    await app.register(staticFilesPlugin, { root: tempDir });

    const missingAsset = await app.inject({
      method: "GET",
      url: "/assets/nao-existe.js",
    });
    const dotfile = await app.inject({
      method: "GET",
      url: "/.secret",
    });

    expect(missingAsset.statusCode).toBe(404);
    expect(missingAsset.json()).toEqual({ error: "Rota não encontrada." });
    expect(dotfile.statusCode).toBe(404);
    expect(dotfile.json()).toEqual({ error: "Rota não encontrada." });
  });

  it("retorna 404 JSON sem loop quando index.html não existe", async () => {
    const emptyDir = await mkdtemp(path.join(os.tmpdir(), "pingdock-empty-"));
    try {
      app = Fastify();
      await app.register(staticFilesPlugin, { root: emptyDir });

      const response = await app.inject({
        method: "GET",
        url: "/rota-inexistente",
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "Rota não encontrada." });
    } finally {
      await rm(emptyDir, { recursive: true, force: true });
    }
  });
});