import { jest } from "@jest/globals";
import mongoose from "mongoose";
import { createAuthService } from "../../src/modules/auth/auth.service.js";
import { hashRefreshToken } from "../../src/modules/auth/auth.crypto.js";

export const userId = "64b000000000000000000001";
export const sessionId = "64b000000000000000000002";
export const testTime = new Date("2026-12-25T12:00:00.000Z");
export const testConfig = {
  nodeEnv: "test",
  jwtSecret: "test-only-auth-secret-with-adequate-randomness-12345",
  jwtExpiresIn: "15m",
  refreshTokenExpiresIn: "7d",
  workspaceInvitationExpiresIn: "7d",
  jwtIssuer: "taskflow-api",
  jwtAudience: "taskflow-web",
  clientUrl: "http://localhost:5173",
};

function fakeQuery(value) {
  return {
    select: jest.fn(async () => value),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
}

function matchesSession(session, filter) {
  if (filter._id && String(session._id) !== String(filter._id)) return false;
  if (
    filter.refreshTokenHash &&
    session.refreshTokenHash !== filter.refreshTokenHash
  ) {
    return false;
  }
  if (
    filter.usedRefreshTokenHashes &&
    !session.usedRefreshTokenHashes?.includes(filter.usedRefreshTokenHashes)
  ) {
    return false;
  }
  if (
    filter.revokedAt === null &&
    session.revokedAt !== null &&
    session.revokedAt !== undefined
  ) {
    return false;
  }
  if (filter.expiresAt?.$gt && session.expiresAt <= filter.expiresAt.$gt) {
    return false;
  }
  if (filter.$or && !filter.$or.some((condition) => matchesSession(session, condition))) {
    return false;
  }
  if (filter.familyId && session.familyId !== filter.familyId) return false;
  if (filter.userId && String(session.userId) !== String(filter.userId)) {
    return false;
  }
  return true;
}

function snapshotMap(map) {
  return [...map.entries()].map(([key, value]) => [
    key,
    value,
    structuredClone(value),
  ]);
}

function restoreMap(map, snapshots) {
  map.clear();
  for (const [key, value, snapshot] of snapshots) {
    for (const property of Object.keys(value)) {
      delete value[property];
    }
    Object.assign(value, snapshot);
    map.set(key, value);
  }
}

export function createAuthHarness({
  users: initialUsers = [],
  sessions: initialSessions = [],
  duplicateOnSave = false,
  config = testConfig,
  transactionMode = "supported",
  sessionRevocationError,
  endSessionError,
  logger = { error: jest.fn() },
  passwordHasher = jest.fn(async (password) => `bcrypt:${password}`),
} = {}) {
  const users = new Map(initialUsers.map((user) => [String(user._id), user]));
  const sessions = new Map(
    initialSessions.map((session) => [String(session._id), session]),
  );
  let generatedSessionCount = 0;

  class FakeUser {
    constructor(values) {
      Object.assign(this, values);
      this._id ??= userId;
      this.status ??= "ACTIVE";
      this.authRevision ??= 0;
    }

    async save() {
      if (duplicateOnSave) {
        const error = new Error("duplicate key details must not escape");
        error.code = 11000;
        throw error;
      }
      this.authRevision ??= 0;
      users.set(String(this._id), this);
      return this;
    }

    static findOne = jest.fn((filter) =>
      fakeQuery(
        [...users.values()].find(
          (user) => user.email === filter.email,
        ) ?? null,
      ),
    );

    static findById = jest.fn(async (id) => users.get(String(id)) ?? null);

    static updateOne = jest.fn(async (filter, update) => {
      const user = users.get(String(filter._id));
      if (
        !user ||
        (filter.status && user.status !== filter.status) ||
        (filter.authRevision !== undefined &&
          user.authRevision !== filter.authRevision) ||
        (filter.$or &&
          !filter.$or.some((condition) => {
            if (condition.authRevision === 0) {
              return (user.authRevision ?? 0) === 0;
            }
            return (
              condition.authRevision?.$exists === false &&
              user.authRevision === undefined
            );
          }))
      ) {
        return { matchedCount: 0 };
      }
      Object.assign(user, update.$set);
      for (const [field, amount] of Object.entries(update.$inc ?? {})) {
        user[field] = (user[field] ?? 0) + amount;
      }
      return { matchedCount: 1 };
    });
  }

  class FakeAuthSession {
    constructor(values) {
      Object.assign(this, values);
      generatedSessionCount += 1;
      this._id ??=
        generatedSessionCount === 1
          ? sessionId
          : new mongoose.Types.ObjectId().toString();
      this.revokedAt ??= null;
      this.authRevision ??= 0;
      this.usedRefreshTokenHashes ??= [];
    }

    async save() {
      sessions.set(String(this._id), this);
      return this;
    }

    static findOne = jest.fn((filter) => {
      const found = [...sessions.values()].find((session) =>
        matchesSession(session, filter),
      );
      return fakeQuery(found ?? null);
    });

    static findById = jest.fn((id) =>
      fakeQuery(sessions.get(String(id)) ?? null),
    );

    static findOneAndUpdate = jest.fn(async (filter, update) => {
      const session = [...sessions.values()].find((item) =>
        matchesSession(item, filter),
      );
      if (!session) return null;
      Object.assign(session, update.$set);
      for (const value of Object.values(update.$addToSet ?? {})) {
        if (!session.usedRefreshTokenHashes.includes(value)) {
          session.usedRefreshTokenHashes.push(value);
        }
      }
      return session;
    });

    static updateOne = jest.fn(async (filter, update) => {
      const session = sessions.get(String(filter._id));
      if (!session || !matchesSession(session, filter)) {
        return { matchedCount: 0, modifiedCount: 0 };
      }
      Object.assign(session, update.$set);
      return { matchedCount: 1, modifiedCount: 1 };
    });

    static updateMany = jest.fn(async (filter, update) => {
      if (sessionRevocationError) {
        throw sessionRevocationError;
      }
      let modifiedCount = 0;
      for (const session of sessions.values()) {
        if (matchesSession(session, filter)) {
          Object.assign(session, update.$set);
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    });
  }

  let refreshSequence = 1;
  const passwordComparer = jest.fn(
    async (password, hash) => hash === `bcrypt:${password}`,
  );
  const accessTokenIssuer = jest.fn(
    (currentUserId, currentSessionId, _config, revision = 0) =>
      `access:${currentUserId}:${currentSessionId}:${revision}`,
  );
  const accessTokenVerifier = jest.fn((token) => {
    const [, subject, sid, revision] = token.split(":");
    if (!subject || !sid) {
      const error = new Error("Malformed token.");
      error.name = "JsonWebTokenError";
      throw error;
    }
    return { sub: subject, sid, ver: Number(revision ?? 0) };
  });

  const mongooseSession = {
    withTransaction: jest.fn(async (callback) => {
      if (transactionMode === "unsupported") {
        const error = new Error(
          "Transaction numbers are only allowed on a replica set member or mongos",
        );
        error.code = 20;
        error.codeName = "IllegalOperation";
        throw error;
      }
      if (transactionMode === "failure") {
        const userSnapshot = snapshotMap(users);
        const sessionSnapshot = snapshotMap(sessions);
        try {
          await callback();
          throw new Error("Simulated transaction commit failure.");
        } catch (error) {
          restoreMap(users, userSnapshot);
          restoreMap(sessions, sessionSnapshot);
          throw error;
        }
      }

      const userSnapshot = snapshotMap(users);
      const sessionSnapshot = snapshotMap(sessions);
      try {
        return await callback();
      } catch (error) {
        restoreMap(users, userSnapshot);
        restoreMap(sessions, sessionSnapshot);
        throw error;
      }
    }),
    endSession: jest.fn(async () => {
      if (endSessionError) throw endSessionError;
    }),
  };
  const mongooseInstance = {
    startSession: jest.fn(async () => mongooseSession),
  };

  const service = createAuthService({
    UserModel: FakeUser,
    AuthSessionModel: FakeAuthSession,
    configProvider: () => config,
    passwordHasher,
    passwordComparer,
    refreshTokenFactory: () => `refresh-${++refreshSequence}`,
    refreshTokenHasher: hashRefreshToken,
    csrfTokenFactory: (currentSessionId) => `csrf:${currentSessionId}`,
    csrfTokenVerifier: ({
      sessionId: currentSessionId,
      cookieToken,
      headerToken,
    }) =>
      cookieToken === headerToken &&
      cookieToken === `csrf:${currentSessionId}`,
    accessTokenIssuer,
    accessTokenVerifier,
    mongooseInstance,
    logger,
    now: () => new Date(testTime),
    sessionFamilyFactory: () => `family-${refreshSequence + 1}`,
  });

  return {
    service,
    UserModel: FakeUser,
    AuthSessionModel: FakeAuthSession,
    users,
    sessions,
    passwordHasher,
    passwordComparer,
    accessTokenIssuer,
    mongooseInstance,
    mongooseSession,
    logger,
  };
}

export function makeUser(overrides = {}) {
  return {
    _id: userId,
    name: "Avery Morgan",
    email: "avery@example.com",
    passwordHash: "bcrypt:correct horse battery staple",
    status: "ACTIVE",
    authRevision: 0,
    createdAt: testTime,
    updatedAt: testTime,
    ...overrides,
  };
}

export function makeSession(overrides = {}) {
  return {
    _id: sessionId,
    userId,
    familyId: "family-1",
    refreshTokenHash: hashRefreshToken("refresh-1"),
    authRevision: 0,
    usedRefreshTokenHashes: [],
    expiresAt: new Date(testTime.getTime() + 86_400_000),
    revokedAt: null,
    lastUsedAt: null,
    ...overrides,
  };
}
