import { EventEmitter } from "node:events";
import { jest } from "@jest/globals";
import {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus,
} from "../src/config/database.js";

function createFakeMongoose(readyState = 0) {
  const connection = new EventEmitter();
  connection.readyState = readyState;
  connection.asPromise = jest.fn();

  return {
    connection,
    connect: jest.fn(),
    disconnect: jest.fn(async () => {
      connection.readyState = 0;
    }),
  };
}

const logger = {
  log: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("database connection management", () => {
  test("reports Mongoose connection states", () => {
    const fakeMongoose = createFakeMongoose(0);
    expect(getDatabaseStatus(fakeMongoose)).toBe("disconnected");
    fakeMongoose.connection.readyState = 1;
    expect(getDatabaseStatus(fakeMongoose)).toBe("connected");
    fakeMongoose.connection.readyState = 2;
    expect(getDatabaseStatus(fakeMongoose)).toBe("connecting");
  });

  test("does not reconnect when already connected", async () => {
    const fakeMongoose = createFakeMongoose(1);

    const result = await connectDatabase(
      "mongodb://localhost/taskflow",
      fakeMongoose,
      logger,
    );

    expect(result).toBe(fakeMongoose.connection);
    expect(fakeMongoose.connect).not.toHaveBeenCalled();
  });

  test("reuses an already-connecting Mongoose connection", async () => {
    const fakeMongoose = createFakeMongoose(2);
    let resolveConnection;
    fakeMongoose.connection.asPromise.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConnection = resolve;
        }),
    );

    const first = connectDatabase(
      "mongodb://localhost/taskflow",
      fakeMongoose,
      logger,
    );
    const second = connectDatabase(
      "mongodb://localhost/taskflow",
      fakeMongoose,
      logger,
    );
    resolveConnection();

    await expect(Promise.all([first, second])).resolves.toEqual([
      fakeMongoose.connection,
      fakeMongoose.connection,
    ]);
    expect(fakeMongoose.connection.asPromise).toHaveBeenCalledTimes(1);
    expect(fakeMongoose.connect).not.toHaveBeenCalled();
  });

  test("deduplicates concurrent connection attempts", async () => {
    const fakeMongoose = createFakeMongoose();
    let resolveConnection;
    fakeMongoose.connect.mockImplementation(() => {
      fakeMongoose.connection.readyState = 2;
      return new Promise((resolve) => {
        resolveConnection = () => {
          fakeMongoose.connection.readyState = 1;
          fakeMongoose.connection.emit("connected");
          resolve({ connection: fakeMongoose.connection });
        };
      });
    });

    const first = connectDatabase(
      "mongodb://localhost/taskflow",
      fakeMongoose,
      logger,
    );
    const second = connectDatabase(
      "mongodb://localhost/taskflow",
      fakeMongoose,
      logger,
    );

    expect(fakeMongoose.connect).toHaveBeenCalledTimes(1);
    resolveConnection();
    await expect(Promise.all([first, second])).resolves.toEqual([
      fakeMongoose.connection,
      fakeMongoose.connection,
    ]);
  });

  test("registers MongoDB event listeners once and logs safely", async () => {
    const fakeMongoose = createFakeMongoose(1);

    await connectDatabase("mongodb://localhost/taskflow", fakeMongoose, logger);
    await connectDatabase("mongodb://localhost/taskflow", fakeMongoose, logger);

    expect(fakeMongoose.connection.listenerCount("connected")).toBe(1);
    expect(fakeMongoose.connection.listenerCount("disconnected")).toBe(1);
    expect(fakeMongoose.connection.listenerCount("error")).toBe(1);

    fakeMongoose.connection.emit("connected");
    fakeMongoose.connection.emit("disconnected");
    const privateError = new Error(
      "mongodb://user:password@private-host.example/database",
    );
    fakeMongoose.connection.emit("error", privateError);

    expect(logger.warn).toHaveBeenCalledWith("MongoDB connection was lost.");
    expect(logger.error).toHaveBeenCalledWith(
      "MongoDB connection error:",
      "Error",
    );
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("password");
  });

  test("readiness state reflects disconnection after a successful connection", async () => {
    const fakeMongoose = createFakeMongoose(1);
    await connectDatabase("mongodb://localhost/taskflow", fakeMongoose, logger);

    fakeMongoose.connection.emit("connected");
    fakeMongoose.connection.readyState = 0;
    fakeMongoose.connection.emit("disconnected");

    expect(getDatabaseStatus(fakeMongoose)).toBe("disconnected");
    expect(logger.warn).toHaveBeenCalledWith("MongoDB connection was lost.");
  });

  test("resets a failed connection attempt so a later attempt can retry", async () => {
    const fakeMongoose = createFakeMongoose();
    fakeMongoose.connect
      .mockRejectedValueOnce(new Error("mock failure"))
      .mockImplementationOnce(async () => {
        fakeMongoose.connection.readyState = 1;
        return { connection: fakeMongoose.connection };
      });

    await expect(
      connectDatabase("mongodb://localhost/taskflow", fakeMongoose, logger),
    ).rejects.toThrow("mock failure");

    await expect(
      connectDatabase("mongodb://localhost/taskflow", fakeMongoose, logger),
    ).resolves.toBe(fakeMongoose.connection);
    expect(fakeMongoose.connect).toHaveBeenCalledTimes(2);
  });

  test("does nothing when no URI is provided", async () => {
    const fakeMongoose = createFakeMongoose();

    await expect(
      connectDatabase(undefined, fakeMongoose, logger),
    ).resolves.toBeNull();
    expect(fakeMongoose.connect).not.toHaveBeenCalled();
  });

  test("safely handles a disconnected connection", async () => {
    const fakeMongoose = createFakeMongoose();

    await expect(
      disconnectDatabase(fakeMongoose, logger),
    ).resolves.toBeUndefined();
    expect(fakeMongoose.disconnect).not.toHaveBeenCalled();
  });

  test("disconnects an active connection", async () => {
    const fakeMongoose = createFakeMongoose(1);
    fakeMongoose.disconnect.mockImplementation(async () => {
      fakeMongoose.connection.readyState = 0;
      fakeMongoose.connection.emit("disconnected");
    });

    await disconnectDatabase(fakeMongoose, logger);
    expect(fakeMongoose.disconnect).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalledWith(
      "MongoDB connection was lost.",
    );
  });

  test("deduplicates concurrent disconnect calls", async () => {
    const fakeMongoose = createFakeMongoose(1);
    let finishDisconnect;
    fakeMongoose.disconnect.mockImplementation(() => {
      fakeMongoose.connection.readyState = 3;
      return new Promise((resolve) => {
        finishDisconnect = () => {
          fakeMongoose.connection.readyState = 0;
          fakeMongoose.connection.emit("disconnected");
          resolve();
        };
      });
    });

    const first = disconnectDatabase(fakeMongoose, logger);
    const second = disconnectDatabase(fakeMongoose, logger);
    await Promise.resolve();
    expect(fakeMongoose.disconnect).toHaveBeenCalledTimes(1);
    finishDisconnect();

    await expect(Promise.all([first, second])).resolves.toEqual([
      undefined,
      undefined,
    ]);
    expect(logger.log).toHaveBeenCalledWith("MongoDB connection closed.");
  });

  test("waits for an already-disconnecting Mongoose connection", async () => {
    const fakeMongoose = createFakeMongoose(3);
    const disconnectPromise = disconnectDatabase(fakeMongoose, logger);

    expect(fakeMongoose.disconnect).not.toHaveBeenCalled();
    fakeMongoose.connection.readyState = 0;
    fakeMongoose.connection.emit("disconnected");

    await expect(disconnectPromise).resolves.toBeUndefined();
    expect(logger.log).toHaveBeenCalledWith("MongoDB connection closed.");
    expect(fakeMongoose.connection.listenerCount("disconnected")).toBe(0);
    expect(fakeMongoose.connection.listenerCount("error")).toBe(0);
  });

  test("times out and removes listeners while waiting for disconnection", async () => {
    const fakeMongoose = createFakeMongoose(3);

    await expect(
      disconnectDatabase(fakeMongoose, logger, { timeoutMs: 15 }),
    ).rejects.toThrow(
      "Timed out after 15 ms waiting for MongoDB to disconnect.",
    );

    expect(getDatabaseStatus(fakeMongoose)).toBe("disconnecting");
    expect(fakeMongoose.connection.listenerCount("disconnected")).toBe(0);
    expect(fakeMongoose.connection.listenerCount("error")).toBe(0);
    expect(logger.log).not.toHaveBeenCalledWith(
      "MongoDB connection closed.",
    );
  });

  test("deduplicates concurrent waits for an already-disconnecting connection", async () => {
    const fakeMongoose = createFakeMongoose(3);
    const first = disconnectDatabase(fakeMongoose, logger, { timeoutMs: 100 });
    const second = disconnectDatabase(fakeMongoose, logger, { timeoutMs: 100 });

    expect(second).toBe(first);
    fakeMongoose.connection.readyState = 0;
    fakeMongoose.connection.emit("disconnected");

    await expect(first).resolves.toBeUndefined();
    expect(fakeMongoose.connection.listenerCount("disconnected")).toBe(0);
    expect(fakeMongoose.connection.listenerCount("error")).toBe(0);
  });

  test("propagates errors from an already-running disconnect", async () => {
    const fakeMongoose = createFakeMongoose(3);
    const disconnectPromise = disconnectDatabase(fakeMongoose, logger);
    const error = new Error("disconnect event failure");
    fakeMongoose.connection.emit("error", error);

    await expect(disconnectPromise).rejects.toBe(error);
    expect(logger.log).not.toHaveBeenCalledWith("MongoDB connection closed.");
    expect(fakeMongoose.connection.listenerCount("disconnected")).toBe(0);
    expect(fakeMongoose.connection.listenerCount("error")).toBe(0);
  });

  test("propagates direct disconnect failures and preserves connection status", async () => {
    const fakeMongoose = createFakeMongoose(1);
    const disconnectError = new Error("mongoose disconnect rejected");
    fakeMongoose.disconnect.mockRejectedValue(disconnectError);

    await expect(
      disconnectDatabase(fakeMongoose, logger),
    ).rejects.toBe(disconnectError);

    expect(getDatabaseStatus(fakeMongoose)).toBe("connected");
    expect(logger.log).not.toHaveBeenCalledWith(
      "MongoDB connection closed.",
    );
  });

  test("retries after a direct disconnect failure", async () => {
    const fakeMongoose = createFakeMongoose(1);
    fakeMongoose.disconnect
      .mockRejectedValueOnce(new Error("temporary disconnect failure"))
      .mockImplementationOnce(async () => {
        fakeMongoose.connection.readyState = 0;
      });

    await expect(
      disconnectDatabase(fakeMongoose, logger),
    ).rejects.toThrow("temporary disconnect failure");
    expect(getDatabaseStatus(fakeMongoose)).toBe("connected");

    await expect(
      disconnectDatabase(fakeMongoose, logger),
    ).resolves.toBeUndefined();
    expect(fakeMongoose.disconnect).toHaveBeenCalledTimes(2);
    expect(getDatabaseStatus(fakeMongoose)).toBe("disconnected");
  });

  test("does not log success if Mongoose remains connected after disconnect resolves", async () => {
    const fakeMongoose = createFakeMongoose(1);
    fakeMongoose.disconnect.mockResolvedValue(undefined);

    await expect(
      disconnectDatabase(fakeMongoose, logger),
    ).rejects.toThrow('connection state "connected"');
    expect(logger.log).not.toHaveBeenCalledWith("MongoDB connection closed.");
  });
});
