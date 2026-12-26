import { EventEmitter } from "node:events";
import { createServer as createNetServer } from "node:net";
import { randomBytes } from "node:crypto";
import express from "express";
import { jest } from "@jest/globals";
import {
  registerShutdownHandlers,
  startServer,
  shutdownServer,
} from "../src/server.js";

const testSecret = randomBytes(32).toString("hex");
const productionSource = (port, mongoUri = "mongodb://localhost/taskflow") => ({
  NODE_ENV: "production",
  PORT: String(port),
  CLIENT_URL: "https://taskflow.example.com",
  JWT_SECRET: testSecret,
  JWT_EXPIRES_IN: "15m",
  MONGODB_URI: mongoUri,
});

describe("backend startup and shutdown", () => {
  test("production startup fails without MongoDB configuration", async () => {
    const listen = jest.fn();

    await expect(
      startServer({
        expressApp: { listen },
        logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
        source: {
          NODE_ENV: "production",
          PORT: "5000",
          CLIENT_URL: "https://taskflow.example.com",
          JWT_SECRET: testSecret,
        },
      }),
    ).rejects.toThrow("MONGODB_URI");
    expect(listen).not.toHaveBeenCalled();
  });

  test("development startup can remain disconnected without a MongoDB URI", async () => {
    const server = new EventEmitter();
    server.close = jest.fn((callback) => callback());
    const expressApp = {
      listen: jest.fn(() => {
        queueMicrotask(() => server.emit("listening"));
        return server;
      }),
    };
    const logger = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const disconnect = jest.fn(async () => undefined);

    const result = await startServer({
      expressApp,
      source: {
        NODE_ENV: "development",
        PORT: "5000",
        CLIENT_URL: "http://localhost:5173",
      },
      logger,
      disconnect,
    });

    expect(result).toBe(server);
    expect(logger.warn).toHaveBeenCalledWith(
      "MONGODB_URI is not configured. Starting in disconnected database state.",
    );
    await shutdownServer({ server, disconnect, logger });
  });

  test("rejects listen errors and disconnects database resources", async () => {
    const server = new EventEmitter();
    server.close = jest.fn((callback) => callback());
    const logger = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const connect = jest.fn(async () => undefined);
    const disconnect = jest.fn(async () => undefined);
    const startupError = new Error("port occupied");
    startupError.code = "EADDRINUSE";

    await expect(
      startServer({
        expressApp: {},
        source: productionSource(5000),
        logger,
        connect,
        disconnect,
        createServer: () => {
          queueMicrotask(() => {
            server.emit("error", startupError);
          });
          return server;
        },
      }),
    ).rejects.toBe(startupError);

    expect(logger.error).toHaveBeenCalledWith(
      "HTTP server failed to listen:",
      "EADDRINUSE",
    );
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  test("reports an occupied TCP port as startup failure", async () => {
    const occupiedServer = createNetServer();
    await new Promise((resolve) => occupiedServer.listen(0, resolve));
    const { port } = occupiedServer.address();
    const disconnect = jest.fn(async () => undefined);
    let failedServer;

    try {
      await expect(
        startServer({
          expressApp: express(),
          source: productionSource(port),
          logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
          connect: jest.fn(async () => undefined),
          disconnect,
          createServer: (expressApp, listenPort) => {
            failedServer = expressApp.listen(listenPort);
            jest.spyOn(failedServer, "close");
            return failedServer;
          },
        }),
      ).rejects.toMatchObject({ code: "EADDRINUSE" });
      expect(disconnect).toHaveBeenCalledTimes(1);
      expect(failedServer.close).toHaveBeenCalledTimes(1);
    } finally {
      await new Promise((resolve, reject) =>
        occupiedServer.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  test("cleans up database if HTTP server creation throws", async () => {
    const disconnect = jest.fn(async () => undefined);

    await expect(
      startServer({
        expressApp: {},
        source: productionSource(5000),
        logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
        connect: jest.fn(async () => undefined),
        disconnect,
        createServer: () => {
          throw new Error("listen failed");
        },
      }),
    ).rejects.toThrow("listen failed");

    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  test("preserves startup and cleanup failures together", async () => {
    const startupError = new Error("listen failed");
    const server = new EventEmitter();
    server.close = jest.fn((callback) =>
      callback(new Error("HTTP cleanup failed")),
    );
    const disconnectError = new Error("database cleanup failed");
    const disconnect = jest.fn(async () => {
      throw disconnectError;
    });

    await expect(
      startServer({
        expressApp: {},
        source: productionSource(5000),
        logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
        connect: jest.fn(async () => undefined),
        disconnect,
        createServer: () => {
          queueMicrotask(() => server.emit("error", startupError));
          return server;
        },
      }),
    ).rejects.toMatchObject({
      errors: expect.arrayContaining([
        startupError,
        expect.objectContaining({ message: "HTTP cleanup failed" }),
        disconnectError,
      ]),
    });
  });

  test("shutdown closes HTTP and MongoDB resources", async () => {
    const server = {
      close: jest.fn((callback) => callback()),
    };
    const disconnect = jest.fn(async () => undefined);
    const logger = { log: jest.fn(), error: jest.fn() };

    await shutdownServer({ server, disconnect, logger });

    expect(server.close).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(logger.log).toHaveBeenCalledWith("TaskFlow API shut down cleanly.");
  });

  test("reports HTTP shutdown timeout and still disconnects MongoDB", async () => {
    const server = {
      close: jest.fn(),
      closeAllConnections: jest.fn(),
    };
    const disconnect = jest.fn(async () => undefined);
    const logger = { log: jest.fn(), error: jest.fn() };

    await expect(
      shutdownServer({
        server,
        disconnect,
        logger,
        shutdownTimeoutMs: 10,
      }),
    ).rejects.toMatchObject({
      errors: expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining("HTTP server shutdown timed out"),
        }),
      ]),
    });

    expect(server.closeAllConnections).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(logger.log).not.toHaveBeenCalledWith(
      "TaskFlow API shut down cleanly.",
    );
  });

  test("reports failure when force-closing timed-out HTTP connections fails", async () => {
    const server = {
      close: jest.fn(),
      closeAllConnections: jest.fn(() => {
        throw new Error("force close failure");
      }),
    };
    const disconnect = jest.fn(async () => undefined);

    await expect(
      shutdownServer({
        server,
        disconnect,
        logger: { log: jest.fn(), error: jest.fn() },
        shutdownTimeoutMs: 10,
      }),
    ).rejects.toMatchObject({
      errors: expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining("timed out"),
        }),
        expect.objectContaining({ message: "force close failure" }),
      ]),
    });
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  test("reports MongoDB cleanup failure without logging clean shutdown", async () => {
    const server = {
      close: jest.fn((callback) => callback()),
    };
    const disconnect = jest.fn(async () => {
      throw new Error("disconnect failure");
    });
    const logger = { log: jest.fn(), error: jest.fn() };

    await expect(
      shutdownServer({ server, disconnect, logger }),
    ).rejects.toThrow("shutdown did not complete cleanly");

    expect(logger.log).not.toHaveBeenCalledWith(
      "TaskFlow API shut down cleanly.",
    );
  });

  test("deduplicates concurrent shutdown calls", async () => {
    let finishClose;
    const server = {
      close: jest.fn((callback) => {
        finishClose = callback;
      }),
    };
    const disconnect = jest.fn(async () => undefined);
    const logger = { log: jest.fn(), error: jest.fn() };

    const first = shutdownServer({ server, disconnect, logger });
    const second = shutdownServer({ server, disconnect, logger });
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(disconnect).not.toHaveBeenCalled();
    finishClose();

    await expect(Promise.all([first, second])).resolves.toEqual([
      undefined,
      undefined,
    ]);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  test("shutdown cleanup does not require terminating the process", async () => {
    const disconnect = jest.fn(async () => undefined);
    await expect(
      shutdownServer({ disconnect, logger: { log: jest.fn() } }),
    ).resolves.toBeUndefined();
  });

  test("registers signal handlers once and exits cleanly after shutdown", async () => {
    const fakeProcess = new EventEmitter();
    fakeProcess.exit = jest.fn();
    const shutdown = jest.fn(async () => undefined);
    const logger = { log: jest.fn(), error: jest.fn() };

    registerShutdownHandlers({
      processObject: fakeProcess,
      logger,
      shutdown,
    });
    registerShutdownHandlers({
      processObject: fakeProcess,
      logger,
      shutdown,
    });

    expect(fakeProcess.listenerCount("SIGINT")).toBe(1);
    expect(fakeProcess.listenerCount("SIGTERM")).toBe(1);

    fakeProcess.emit("SIGTERM");
    await new Promise((resolve) => setImmediate(resolve));

    expect(shutdown).toHaveBeenCalledTimes(1);
    expect(fakeProcess.exit).toHaveBeenCalledWith(0);
  });

  test("reports shutdown failure with a nonzero exit status", async () => {
    const fakeProcess = new EventEmitter();
    fakeProcess.exit = jest.fn();
    const shutdown = jest.fn(async () => {
      throw new Error("shutdown failure");
    });
    const logger = { log: jest.fn(), error: jest.fn() };

    registerShutdownHandlers({
      processObject: fakeProcess,
      logger,
      shutdown,
    });
    fakeProcess.emit("SIGINT");
    await new Promise((resolve) => setImmediate(resolve));

    expect(logger.error).toHaveBeenCalledWith(
      "Graceful shutdown failed:",
      "shutdown failure",
    );
    expect(fakeProcess.exit).toHaveBeenCalledWith(1);
  });
});
