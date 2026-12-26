import "dotenv/config";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import AuthSession from "../../src/models/AuthSession.js";
import User from "../../src/models/User.js";
import {
  createCsrfToken,
  createRefreshToken,
  hashRefreshToken,
} from "../../src/modules/auth/auth.crypto.js";
import { createAuthService } from "../../src/modules/auth/auth.service.js";
import { hashPassword } from "../../src/utils/password.js";

const mongoTestUri = process.env.MONGODB_TEST_URI;
const testSuite = mongoTestUri ? describe : describe.skip;
const config = {
  nodeEnv: "test",
  jwtSecret: "integration-test-secret-not-for-production-123456",
  jwtExpiresIn: "15m",
  refreshTokenExpiresIn: "7d",
  jwtIssuer: "taskflow-api-test",
  jwtAudience: "taskflow-test",
  clientUrl: "http://localhost:5173",
};

if (!mongoTestUri) {
  console.warn(
    "MongoDB integration tests skipped: MONGODB_TEST_URI is not configured.",
  );
}

function assertDedicatedTestDatabase(uri) {
  const match =
    typeof uri === "string" &&
    uri.trim().match(/^(mongodb(?:\+srv)?):\/\/[^/?#]+\/([^?#]*)/i);
  if (!match) {
    throw new Error("MONGODB_TEST_URI must be a valid MongoDB test URI.");
  }
  const databaseName = decodeURIComponent(match[2] || "");
  if (!databaseName || !/test/i.test(databaseName)) {
    throw new Error(
      "MONGODB_TEST_URI must target a dedicated database with 'test' in its name.",
    );
  }
}

testSuite("MongoDB authentication integration", () => {
  const userIds = new Set();
  const emails = new Set();
  let transactionCapable = false;

  beforeAll(async () => {
    assertDedicatedTestDatabase(mongoTestUri);
    if (mongoose.connection.readyState !== 0) {
      throw new Error(
        "MongoDB integration tests require an unused default Mongoose connection.",
      );
    }
    await mongoose.connect(mongoTestUri, {
      serverSelectionTimeoutMS: 10_000,
    });
    await Promise.all([User.createIndexes(), AuthSession.createIndexes()]);

    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionCapable = Boolean(hello.setName || hello.msg === "isdbgrid");
    if (!transactionCapable) {
      console.warn(
        "MongoDB test server is standalone; transaction behavior is not verified and password invalidation uses auth revisions.",
      );
    }
  }, 20_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1 && userIds.size > 0) {
        await AuthSession.deleteMany({ userId: { $in: [...userIds] } });
        await User.deleteMany({ email: { $in: [...emails] } });
      }
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    }
  }, 20_000);

  async function createTestUser(email = `phase41-${randomUUID()}@example.test`) {
    const user = await User.create({
      name: "Phase 4.1 Integration",
      email,
      passwordHash: await hashPassword("integration test password"),
    });
    userIds.add(String(user._id));
    emails.add(user.email);
    return user;
  }

  async function createTestSession(user, familyId = randomUUID()) {
    const refreshToken = createRefreshToken();
    const session = await AuthSession.create({
      userId: user._id,
      familyId,
      authRevision: user.authRevision ?? 0,
      refreshTokenHash: hashRefreshToken(refreshToken),
      usedRefreshTokenHashes: [],
      expiresAt: new Date(Date.now() + 60_000),
    });
    return { session, refreshToken };
  }

  function createService() {
    return createAuthService({
      configProvider: () => config,
    });
  }

  test("enforces the normalized unique email index and maps registration duplicates", async () => {
    const email = `phase41-${randomUUID()}@example.test`;
    const user = await createTestUser(email);

    await expect(
      User.create({
        name: "Duplicate",
        email: user.email.toUpperCase(),
        passwordHash: user.passwordHash,
      }),
    ).rejects.toMatchObject({ code: 11000 });

    const duplicateEmail = `phase41-${randomUUID()}@example.test`;
    const service = createService();
    const input = {
      name: "Registration Duplicate",
      email: duplicateEmail,
      password: "integration registration password",
    };
    const created = await service.registerUser(input);
    userIds.add(created.id);
    emails.add(duplicateEmail);

    await expect(service.registerUser(input)).rejects.toMatchObject({
      statusCode: 409,
      message: "An account with this email already exists.",
    });
  });

  test("conditionally rotates refresh hashes in MongoDB", async () => {
    const user = await createTestUser();
    const { session, refreshToken } = await createTestSession(user);
    const csrfToken = createCsrfToken(String(session._id), config.jwtSecret);

    const result = await createService().refreshSession({
      refreshToken,
      csrfCookie: csrfToken,
      csrfHeader: csrfToken,
      origin: config.clientUrl,
    });
    const storedSession = await AuthSession.findById(session._id).select(
      "+refreshTokenHash +usedRefreshTokenHashes",
    );

    expect(result.refreshToken).not.toBe(refreshToken);
    expect(storedSession.refreshTokenHash).toBe(
      hashRefreshToken(result.refreshToken),
    );
    expect(storedSession.usedRefreshTokenHashes).toContain(
      hashRefreshToken(refreshToken),
    );
  });

  test("concurrent refresh requests allow one rotation and revoke the token family on reuse", async () => {
    const user = await createTestUser();
    const familyId = randomUUID();
    const { session, refreshToken } = await createTestSession(user, familyId);
    await createTestSession(user, familyId);
    const csrfToken = createCsrfToken(String(session._id), config.jwtSecret);
    const service = createService();

    const outcomes = await Promise.allSettled([
      service.refreshSession({
        refreshToken,
        csrfCookie: csrfToken,
        csrfHeader: csrfToken,
        origin: config.clientUrl,
      }),
      service.refreshSession({
        refreshToken,
        csrfCookie: csrfToken,
        csrfHeader: csrfToken,
        origin: config.clientUrl,
      }),
    ]);

    expect(outcomes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter(({ status }) => status === "rejected")).toHaveLength(1);
    const family = await AuthSession.find({ familyId });
    expect(family).toHaveLength(2);
    expect(family.every(({ revokedAt }) => revokedAt instanceof Date)).toBe(true);
  });

  test("declares the TTL index on the live session collection", async () => {
    const indexes = await AuthSession.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "auth_session_expiration_ttl",
          expireAfterSeconds: 0,
        }),
      ]),
    );
  });

  test("password change invalidates all sessions and supports immediate login", async () => {
    const user = await createTestUser();
    const { session } = await createTestSession(user);
    const service = createService();
    const passwordChange = service.changePassword(String(user._id), {
      currentPassword: "integration test password",
      newPassword: "updated integration password",
    });

    await expect(passwordChange).resolves.toEqual({ success: true });
    const updatedUser = await User.findById(user._id).select(
      "+passwordHash +authRevision",
    );
    const revokedSession = await AuthSession.findById(session._id);

    expect(updatedUser.authRevision).toBe(1);
    expect(revokedSession.revokedAt).toBeInstanceOf(Date);
    await expect(
      service.loginUser({
        email: user.email,
        password: "updated integration password",
      }),
    ).resolves.toMatchObject({
      user: { id: String(user._id) },
    });
    if (transactionCapable) {
      expect(updatedUser.authRevision).toBe(1);
    }
  });

  test("declares required refresh-token uniqueness and reuse indexes", async () => {
    const indexes = await AuthSession.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "auth_session_refresh_hash_unique",
          unique: true,
        }),
        expect.objectContaining({
          name: "auth_session_used_refresh_hashes",
        }),
      ]),
    );
  });
});
