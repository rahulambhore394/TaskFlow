import app from "./app.js";
import { loadEnv } from "./config/env.js";
import {
  connectDatabase as defaultConnectDatabase,
  disconnectDatabase as defaultDisconnectDatabase,
} from "./config/database.js";
import { fileURLToPath } from "node:url";
import path from "node:path";

let activeServer = null;
let startPromise = null;
let shutdownPromise = null;
const shutdownHandlersRegistered = new WeakSet();

export function createHttpServer(expressApp = app, port) {
  return expressApp.listen(port);
}

function waitForListening(server) {
  return new Promise((resolve, reject) => {
    const onListening = () => {
      server.removeListener("error", onError);
      resolve(server);
    };
    const onError = (error) => {
      server.removeListener("listening", onListening);
      reject(error);
    };

    server.once("listening", onListening);
    server.once("error", onError);
  });
}

export function startServer({
  expressApp = app,
  source = process.env,
  logger = console,
  connect = defaultConnectDatabase,
  disconnect = defaultDisconnectDatabase,
  createServer = createHttpServer,
} = {}) {
  if (activeServer) {
    return Promise.resolve(activeServer);
  }
  if (startPromise) {
    return startPromise;
  }

  startPromise = (async () => {
    let env;
    try {
      env = loadEnv(source);
    } catch (error) {
      logger.error("Configuration validation failed:", error.message);
      throw new Error(`Configuration error: ${error.message}`);
    }

    let databaseAttempted = false;
    if (env.mongoUri) {
      databaseAttempted = true;
      try {
        await connect(env.mongoUri);
      } catch (error) {
        if (env.nodeEnv === "production") {
          logger.error("Database connection failed during startup.");
          try {
            await disconnect();
          } catch (cleanupError) {
            throw new AggregateError(
              [error, cleanupError],
              "Database startup and cleanup both failed.",
            );
          }
          throw new Error("Database connection failed during startup.");
        }
        logger.warn(
          "Database connection failed. Starting in disconnected database state.",
        );
      }
    } else if (env.nodeEnv === "production") {
      throw new Error("Configuration error: MONGODB_URI is required.");
    } else {
      logger.warn(
        "MONGODB_URI is not configured. Starting in disconnected database state.",
      );
    }

    let server;
    try {
      server = createServer(expressApp, env.port);
      await waitForListening(server);
    } catch (error) {
      logger.error(
        "HTTP server failed to listen:",
        error.code || error.name || "UnknownError",
      );
      const cleanupErrors = [];
      if (server) {
        try {
          await closeHttpServer(server, 10_000);
        } catch (cleanupError) {
          cleanupErrors.push(cleanupError);
          logger.error(
            "HTTP server cleanup failed after startup failure:",
            cleanupError.code || cleanupError.name || "UnknownError",
          );
        }
      }
      if (databaseAttempted) {
        try {
          await disconnect();
        } catch (cleanupError) {
          cleanupErrors.push(cleanupError);
          logger.error(
            "Database cleanup failed after HTTP startup failure:",
            cleanupError instanceof Error ? cleanupError.name : "UnknownError",
          );
        }
      }
      if (cleanupErrors.length > 0) {
        throw new AggregateError(
          [error, ...cleanupErrors],
          "HTTP startup failed and one or more cleanup operations failed.",
        );
      }
      throw error;
    }

    activeServer = server;
    logger.log(`TaskFlow API listening on http://localhost:${env.port}`);
    return server;
  })().finally(() => {
    startPromise = null;
  });

  return startPromise;
}

function closeHttpServer(server, shutdownTimeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const timeoutError = new Error(
        `HTTP server shutdown timed out after ${shutdownTimeoutMs} ms.`,
      );
      try {
        server.closeAllConnections?.();
        reject(timeoutError);
      } catch (error) {
        reject(
          new AggregateError(
            [timeoutError, error],
            "HTTP shutdown timed out and force-closing connections failed.",
          ),
        );
      }
    }, shutdownTimeoutMs);

    const onClosed = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        if (error.code === "ERR_SERVER_NOT_RUNNING") {
          resolve();
        } else {
          reject(error);
        }
      } else {
        resolve();
      }
    };

    try {
      server.close(onClosed);
    } catch (error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error.code === "ERR_SERVER_NOT_RUNNING") {
        resolve();
      } else {
        reject(error);
      }
    }
  });
}

export function shutdownServer({
  server = activeServer,
  logger = console,
  shutdownTimeoutMs = 10_000,
  disconnect = defaultDisconnectDatabase,
} = {}) {
  if (shutdownPromise) {
    return shutdownPromise;
  }

  shutdownPromise = (async () => {
    const errors = [];

    if (server) {
      try {
        await closeHttpServer(server, shutdownTimeoutMs);
      } catch (error) {
        errors.push(
          ...(error instanceof AggregateError ? error.errors : [error]),
        );
      }
    }

    try {
      await disconnect();
    } catch (error) {
      errors.push(error);
    }

    if (activeServer === server) {
      activeServer = null;
    }

    if (errors.length > 0) {
      throw new AggregateError(errors, "TaskFlow shutdown did not complete cleanly.");
    }

    logger.log("TaskFlow API shut down cleanly.");
  })().finally(() => {
    shutdownPromise = null;
  });

  return shutdownPromise;
}

export function registerShutdownHandlers({
  processObject = process,
  logger = console,
  shutdown = shutdownServer,
} = {}) {
  if (shutdownHandlersRegistered.has(processObject)) return;
  shutdownHandlersRegistered.add(processObject);

  const handleSignal = async (signal) => {
    logger.log(`Received ${signal}. Starting graceful shutdown.`);
    try {
      await shutdown({ logger });
      processObject.exit(0);
    } catch (error) {
      logger.error("Graceful shutdown failed:", error.message);
      processObject.exit(1);
    }
  };

  processObject.once("SIGINT", () => handleSignal("SIGINT"));
  processObject.once("SIGTERM", () => handleSignal("SIGTERM"));
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  registerShutdownHandlers();

  startServer().catch((error) => {
    console.error("TaskFlow API startup failed:", error.message);
    process.exit(1);
  });
}
