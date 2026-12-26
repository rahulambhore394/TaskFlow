import mongoose from "mongoose";

const connectionPromises = new WeakMap();
const disconnectionPromises = new WeakMap();
const monitoredConnections = new WeakSet();
const hasConnected = new WeakSet();
const expectedDisconnections = new WeakSet();
const DEFAULT_DISCONNECT_TIMEOUT_MS = 10_000;

export function getDatabaseStatus(mongooseInstance = mongoose) {
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
    99: "unknown",
  };

  return states[mongooseInstance.connection.readyState] || "unknown";
}

function registerConnectionListeners(mongooseInstance, logger = console) {
  const connection = mongooseInstance.connection;
  if (monitoredConnections.has(connection)) return;

  monitoredConnections.add(connection);
  connection.on("connected", () => {
    hasConnected.add(connection);
    logger.log("MongoDB connection established.");
  });
  connection.on("disconnected", () => {
    if (expectedDisconnections.has(connection)) {
      return;
    }
    if (hasConnected.has(connection)) {
      logger.warn("MongoDB connection was lost.");
    } else {
      logger.log("MongoDB connection is disconnected.");
    }
  });
  connection.on("error", (error) => {
    logger.error(
      "MongoDB connection error:",
      error instanceof Error ? error.name : "UnknownError",
    );
  });
}

export function connectDatabase(
  mongoUri,
  mongooseInstance = mongoose,
  logger = console,
) {
  if (!mongoUri) {
    return Promise.resolve(null);
  }

  registerConnectionListeners(mongooseInstance, logger);

  const status = getDatabaseStatus(mongooseInstance);
  if (status === "connected") {
    return Promise.resolve(mongooseInstance.connection);
  }

  const pendingConnection = connectionPromises.get(mongooseInstance);
  if (pendingConnection) {
    return pendingConnection;
  }

  let connectionPromise;
  if (status === "connecting") {
    connectionPromise = mongooseInstance.connection.asPromise().then(
      () => mongooseInstance.connection,
    );
  } else {
    connectionPromise = mongooseInstance
      .connect(mongoUri, {
        serverSelectionTimeoutMS: 10_000,
        connectTimeoutMS: 10_000,
      })
      .then(() => mongooseInstance.connection);
  }

  const trackedPromise = connectionPromise
    .catch((error) => {
      logger.error(
        "MongoDB connection failed:",
        error instanceof Error ? error.name : "UnknownError",
      );
      throw error;
    })
    .finally(() => {
      if (connectionPromises.get(mongooseInstance) === trackedPromise) {
        connectionPromises.delete(mongooseInstance);
      }
    });

  connectionPromises.set(mongooseInstance, trackedPromise);
  return trackedPromise;
}

function waitForDisconnection(connection, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `Timed out after ${timeoutMs} ms waiting for MongoDB to disconnect.`,
        ),
      );
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      connection.removeListener("disconnected", onDisconnected);
      connection.removeListener("error", onError);
    };
    const onDisconnected = () => {
      cleanup();
      resolve();
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };

    connection.once("disconnected", onDisconnected);
    connection.once("error", onError);
  });
}

export function disconnectDatabase(
  mongooseInstance = mongoose,
  logger = console,
  { timeoutMs = DEFAULT_DISCONNECT_TIMEOUT_MS } = {},
) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("MongoDB disconnect timeout must be a positive number.");
  }

  const pendingDisconnection = disconnectionPromises.get(mongooseInstance);
  if (pendingDisconnection) {
    return pendingDisconnection;
  }

  if (getDatabaseStatus(mongooseInstance) === "disconnected") {
    return Promise.resolve();
  }

  connectionPromises.delete(mongooseInstance);
  const connection = mongooseInstance.connection;
  expectedDisconnections.add(connection);
  const isDisconnecting =
    getDatabaseStatus(mongooseInstance) === "disconnecting";
  const disconnectionPromise = (isDisconnecting
    ? waitForDisconnection(connection, timeoutMs)
    : Promise.resolve().then(() => mongooseInstance.disconnect())
  )
    .then(() => {
      const status = getDatabaseStatus(mongooseInstance);
      if (status !== "disconnected") {
        throw new Error(
          `MongoDB disconnect completed with connection state "${status}".`,
        );
      }
      logger.log("MongoDB connection closed.");
    })
    .finally(() => {
      expectedDisconnections.delete(connection);
      if (disconnectionPromises.get(mongooseInstance) === disconnectionPromise) {
        disconnectionPromises.delete(mongooseInstance);
      }
    });

  disconnectionPromises.set(mongooseInstance, disconnectionPromise);
  return disconnectionPromise;
}
