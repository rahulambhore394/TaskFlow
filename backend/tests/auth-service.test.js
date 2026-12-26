import { AuthError } from "../src/modules/auth/auth.errors.js";
import { hashRefreshToken } from "../src/modules/auth/auth.crypto.js";
import {
  createAuthHarness,
  makeSession,
  makeUser,
  testConfig,
  testTime,
  userId,
} from "./helpers/auth-test-helpers.js";

const validPassword = "correct horse battery staple";
const validRegistration = {
  name: " Avery Morgan ",
  email: " AVERY@EXAMPLE.COM ",
  password: validPassword,
};

describe("authentication service", () => {
  test("registers a normalized user without auto-creating a session", async () => {
    const harness = createAuthHarness();
    const user = await harness.service.registerUser(validRegistration);

    expect(user).toEqual(
      expect.objectContaining({
        name: "Avery Morgan",
        email: "avery@example.com",
        status: "ACTIVE",
      }),
    );
    expect(user).not.toHaveProperty("passwordHash");
    expect(harness.passwordHasher).toHaveBeenCalledWith(validPassword);
    expect(harness.UserModel.findOne).not.toHaveBeenCalled();
    expect(harness.sessions.size).toBe(0);
  });

  test("maps a duplicate-key error to a safe conflict", async () => {
    const harness = createAuthHarness({ duplicateOnSave: true });

    await expect(
      harness.service.registerUser(validRegistration),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "An account with this email already exists.",
    });
  });

  test.each([
    {},
    { name: "Avery", email: "bad-email", password: validPassword },
    { name: "Avery", email: "avery@example.com", password: "short" },
    {
      name: "Avery",
      email: "avery@example.com",
      password: "            ",
    },
    {
      name: "Avery",
      email: "avery@example.com",
      password: validPassword,
      status: "ADMIN",
    },
  ])("rejects invalid or mass-assigned registration input", async (input) => {
    const harness = createAuthHarness();
    await expect(harness.service.registerUser(input)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(harness.users.size).toBe(0);
  });

  test("uses one generic credential failure for unknown, incorrect, or disabled users", async () => {
    const scenarios = [
      { users: [], email: "unknown@example.com", password: validPassword },
      {
        users: [makeUser()],
        email: "avery@example.com",
        password: "incorrect password",
      },
      {
        users: [makeUser({ status: "DISABLED" })],
        email: "avery@example.com",
        password: validPassword,
      },
    ];

    for (const scenario of scenarios) {
      const harness = createAuthHarness({ users: scenario.users });
      await expect(
        harness.service.loginUser({
          email: scenario.email,
          password: scenario.password,
        }),
      ).rejects.toMatchObject({
        statusCode: 401,
        message: "Invalid email or password.",
      });
      expect(harness.passwordComparer).toHaveBeenCalledTimes(1);
    }
  });

  test("logs in with a session and stores only a refresh-token hash", async () => {
    const harness = createAuthHarness({ users: [makeUser()] });
    const credentials = await harness.service.loginUser({
      email: " AVERY@EXAMPLE.COM ",
      password: validPassword,
    });
    const [session] = harness.sessions.values();

    expect(credentials.user).not.toHaveProperty("passwordHash");
    expect(credentials.refreshToken).toMatch(/^refresh-/);
    expect(session.refreshTokenHash).toBe(hashRefreshToken(credentials.refreshToken));
    expect(session.authRevision).toBe(0);
    expect(session).not.toHaveProperty("refreshToken");
    expect(session.expiresAt).toEqual(
      new Date(testTime.getTime() + 7 * 24 * 60 * 60 * 1000),
    );
    expect(session.userId).toBe(userId);
    expect(harness.UserModel.findOne.mock.results[0].value.select).toHaveBeenCalledWith(
      "+passwordHash +authRevision",
    );
  });

  test("allows multiple independent active login sessions", async () => {
    const harness = createAuthHarness({ users: [makeUser()] });

    const first = await harness.service.loginUser({
      email: "avery@example.com",
      password: validPassword,
    });
    const second = await harness.service.loginUser({
      email: "avery@example.com",
      password: validPassword,
    });

    expect(harness.sessions.size).toBe(2);
    expect(first.refreshToken).not.toBe(second.refreshToken);
    expect([...harness.sessions.values()][0].familyId).not.toBe(
      [...harness.sessions.values()][1].familyId,
    );
  });

  test("rotates a valid refresh token and retains its old hash for reuse detection", async () => {
    const session = makeSession();
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });
    const csrfToken = `csrf:${session._id}`;

    const credentials = await harness.service.refreshSession({
      refreshToken: "refresh-1",
      csrfCookie: csrfToken,
      csrfHeader: csrfToken,
      origin: testConfig.clientUrl,
    });

    expect(credentials.refreshToken).toBe("refresh-2");
    expect(session.refreshTokenHash).toBe(hashRefreshToken("refresh-2"));
    expect(session.usedRefreshTokenHashes).toContain(
      hashRefreshToken("refresh-1"),
    );
    expect(session).not.toHaveProperty("refreshToken");
    expect(credentials.user).not.toHaveProperty("passwordHash");
  });

  test.each([
    ["expired", makeSession({ expiresAt: new Date(testTime.getTime() - 1) })],
    ["revoked", makeSession({ revokedAt: testTime })],
  ])("rejects a %s refresh session", async (_label, session) => {
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });

    await expect(
      harness.service.refreshSession({
        refreshToken: "refresh-1",
        csrfCookie: `csrf:${session._id}`,
        csrfHeader: `csrf:${session._id}`,
        origin: testConfig.clientUrl,
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(harness.AuthSessionModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(harness.accessTokenIssuer).not.toHaveBeenCalled();
  });

  test("revokes the token family when a rotated refresh token is reused", async () => {
    const session = makeSession({
      refreshTokenHash: hashRefreshToken("refresh-current"),
      usedRefreshTokenHashes: [hashRefreshToken("refresh-1")],
    });
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });
    const csrfToken = `csrf:${session._id}`;

    await expect(
      harness.service.refreshSession({
        refreshToken: "refresh-1",
        csrfCookie: csrfToken,
        csrfHeader: csrfToken,
        origin: testConfig.clientUrl,
      }),
    ).rejects.toMatchObject({ statusCode: 401 });

    expect(session.revokedAt).toEqual(testTime);
    expect(harness.AuthSessionModel.updateMany).toHaveBeenCalledWith(
      { familyId: session.familyId, revokedAt: null },
      { $set: { revokedAt: testTime } },
    );
    expect(harness.accessTokenIssuer).not.toHaveBeenCalled();
  });

  test("rejects refresh when the HttpOnly refresh cookie is absent", async () => {
    const harness = createAuthHarness();

    await expect(
      harness.service.refreshSession({
        csrfCookie: "csrf",
        csrfHeader: "csrf",
        origin: testConfig.clientUrl,
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  test("uses an atomic compare-and-swap to reject concurrent refresh reuse", async () => {
    const session = makeSession();
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });
    const csrfToken = `csrf:${session._id}`;
    const attempts = await Promise.allSettled([
      harness.service.refreshSession({
        refreshToken: "refresh-1",
        csrfCookie: csrfToken,
        csrfHeader: csrfToken,
        origin: testConfig.clientUrl,
      }),
      harness.service.refreshSession({
        refreshToken: "refresh-1",
        csrfCookie: csrfToken,
        csrfHeader: csrfToken,
        origin: testConfig.clientUrl,
      }),
    ]);

    expect(
      attempts.filter((attempt) => attempt.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      attempts.filter((attempt) => attempt.status === "rejected"),
    ).toHaveLength(1);
    expect(harness.accessTokenIssuer).toHaveBeenCalledTimes(1);
    expect(session.revokedAt).toEqual(testTime);
    expect(harness.AuthSessionModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        refreshTokenHash: hashRefreshToken("refresh-1"),
        revokedAt: null,
        expiresAt: { $gt: testTime },
      }),
      expect.objectContaining({
        $addToSet: {
          usedRefreshTokenHashes: hashRefreshToken("refresh-1"),
        },
      }),
      expect.objectContaining({ new: true }),
    );
  });

  test("requires CSRF verification and the configured origin before refresh", async () => {
    const session = makeSession();
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });

    await expect(
      harness.service.refreshSession({
        refreshToken: "refresh-1",
        csrfCookie: "invalid",
        csrfHeader: "invalid",
        origin: "https://attacker.example",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(harness.AuthSessionModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(harness.accessTokenIssuer).not.toHaveBeenCalled();
  });

  test("supports revoking one session and all user sessions", async () => {
    const first = makeSession();
    const second = makeSession({
      _id: "64b000000000000000000003",
      familyId: "family-2",
    });
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [first, second],
    });

    await harness.service.revokeSession(first._id);
    expect(first.revokedAt).toEqual(testTime);

    await expect(
      harness.service.revokeAllSessions(userId),
    ).resolves.toBe(1);
    expect(second.revokedAt).toEqual(testTime);
  });

  test("logs out an active session and treats an already-revoked session as success", async () => {
    const session = makeSession();
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });
    const csrfToken = `csrf:${session._id}`;

    await expect(
      harness.service.logoutUser({
        accessToken: `access:${userId}:${session._id}`,
        csrfCookie: csrfToken,
        csrfHeader: csrfToken,
        origin: testConfig.clientUrl,
      }),
    ).resolves.toEqual({ success: true });
    expect(session.revokedAt).toEqual(testTime);

    await expect(
      harness.service.logoutUser({
        accessToken: `access:${userId}:${session._id}`,
        origin: testConfig.clientUrl,
      }),
    ).resolves.toEqual({ success: true });
  });

  test("changes the password only after current-password verification and revokes sessions", async () => {
    const user = makeUser();
    const session = makeSession();
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
    });

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: "incorrect password",
        newPassword: "another secure password",
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(harness.UserModel.updateOne).not.toHaveBeenCalled();

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: validPassword,
        newPassword: "short",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: validPassword,
        newPassword: "another secure password",
      }),
    ).resolves.toEqual({ success: true });
    expect(user.passwordHash).toBe("bcrypt:another secure password");
    expect(user.authRevision).toBe(1);
    expect(session.revokedAt).toEqual(testTime);
    expect(harness.UserModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: userId, status: "ACTIVE" }),
      expect.objectContaining({ $inc: { authRevision: 1 } }),
      expect.objectContaining({
        runValidators: true,
        session: harness.mongooseSession,
      }),
    );
    expect(harness.AuthSessionModel.updateMany).toHaveBeenCalledWith(
      { userId, revokedAt: null },
      { $set: { revokedAt: testTime } },
      { session: harness.mongooseSession },
    );

    await expect(
      harness.service.refreshSession({
        refreshToken: "refresh-1",
        csrfCookie: `csrf:${session._id}`,
        csrfHeader: `csrf:${session._id}`,
        origin: testConfig.clientUrl,
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  test("preserves a committed password change when endSession cleanup fails", async () => {
    const user = makeUser();
    const session = makeSession();
    const cleanupError = new Error("session cleanup failed");
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
      endSessionError: cleanupError,
    });

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: validPassword,
        newPassword: "another secure password",
      }),
    ).resolves.toEqual({ success: true });

    expect(user.passwordHash).toBe("bcrypt:another secure password");
    expect(user.authRevision).toBe(1);
    expect(session.revokedAt).toEqual(testTime);
    expect(harness.mongooseSession.endSession).toHaveBeenCalledTimes(1);
    expect(harness.logger.error).toHaveBeenCalledWith(
      "MongoDB client session cleanup failed after password change:",
      "Error",
    );
  });

  test("keeps password and sessions unchanged when transaction commit fails", async () => {
    const user = makeUser();
    const session = makeSession();
    const cleanupError = new Error("session cleanup failed");
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
      transactionMode: "failure",
      endSessionError: cleanupError,
    });

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: validPassword,
        newPassword: "another secure password",
      }),
    ).rejects.toThrow("Simulated transaction commit failure.");

    expect(user.passwordHash).toBe("bcrypt:correct horse battery staple");
    expect(user.authRevision).toBe(0);
    expect(session.revokedAt).toBeNull();
    expect(harness.mongooseSession.endSession).toHaveBeenCalledTimes(1);
    expect(harness.logger.error).toHaveBeenCalledWith(
      "MongoDB client session cleanup failed after password change:",
      "Error",
    );
  });

  test("rolls back the password update when transactional session revocation fails", async () => {
    const user = makeUser();
    const session = makeSession();
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
      sessionRevocationError: new Error("session write failed"),
    });

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: validPassword,
        newPassword: "another secure password",
      }),
    ).rejects.toThrow("session write failed");

    expect(user.passwordHash).toBe("bcrypt:correct horse battery staple");
    expect(user.authRevision).toBe(0);
    expect(session.revokedAt).toBeNull();
  });

  test("uses auth revision invalidation when transactions are unsupported", async () => {
    const user = makeUser();
    const session = makeSession();
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
      transactionMode: "unsupported",
    });

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: validPassword,
        newPassword: "another secure password",
      }),
    ).resolves.toEqual({ success: true });

    expect(user.authRevision).toBe(1);
    expect(user.passwordHash).toBe("bcrypt:another secure password");
    expect(session.revokedAt).toEqual(testTime);
  });

  test("keeps old credentials invalid if fallback session cleanup fails", async () => {
    const user = makeUser();
    const session = makeSession();
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
      transactionMode: "unsupported",
      sessionRevocationError: new Error("session write failed"),
    });

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: validPassword,
        newPassword: "another secure password",
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      message: "Password changed, but session cleanup failed. Please sign in again.",
    });

    expect(user.authRevision).toBe(1);
    expect(session.revokedAt).toBeNull();
    const verificationHarness = createAuthHarness({
      users: [user],
      sessions: [session],
    });
    await expect(
      verificationHarness.service.refreshSession({
        refreshToken: "refresh-1",
        csrfCookie: `csrf:${session._id}`,
        csrfHeader: `csrf:${session._id}`,
        origin: testConfig.clientUrl,
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  test("allows immediate login with the new password after password change", async () => {
    const user = makeUser();
    const session = makeSession();
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
    });

    await harness.service.changePassword(userId, {
      currentPassword: validPassword,
      newPassword: "another secure password",
    });
    const credentials = await harness.service.loginUser({
      email: user.email,
      password: "another secure password",
    });

    expect(credentials.user.id).toBe(userId);
    expect([...harness.sessions.values()].at(-1).authRevision).toBe(1);
  });

  test("rejects refresh sessions with malformed stored token hashes", async () => {
    const session = makeSession({ usedRefreshTokenHashes: ["not-a-sha256-hash"] });
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });

    await expect(
      harness.service.refreshSession({
        refreshToken: "refresh-1",
        csrfCookie: `csrf:${session._id}`,
        csrfHeader: `csrf:${session._id}`,
        origin: testConfig.clientUrl,
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(session.revokedAt).toEqual(testTime);
    expect(harness.AuthSessionModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test("logout is idempotent for used refresh tokens and invalid CSRF", async () => {
    const session = makeSession({
      usedRefreshTokenHashes: [hashRefreshToken("refresh-old")],
    });
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });

    await expect(
      harness.service.logoutUser({
        refreshToken: "refresh-old",
        origin: testConfig.clientUrl,
        csrfCookie: "incorrect",
        csrfHeader: "incorrect",
      }),
    ).resolves.toEqual({ success: true });
    expect(session.revokedAt).toBeNull();
    await expect(
      harness.service.logoutUser({
        refreshToken: "refresh-not-found",
        origin: testConfig.clientUrl,
      }),
    ).resolves.toEqual({ success: true });

    await expect(
      harness.service.logoutUser({
        refreshToken: "refresh-old",
        origin: testConfig.clientUrl,
        csrfCookie: `csrf:${session._id}`,
        csrfHeader: `csrf:${session._id}`,
      }),
    ).resolves.toEqual({ success: true });
    expect(session.revokedAt).toEqual(testTime);

    await expect(
      harness.service.logoutUser({
        refreshToken: "refresh-old",
        origin: testConfig.clientUrl,
      }),
    ).resolves.toEqual({ success: true });
    expect(session.revokedAt).toEqual(testTime);
  });

  test("returns safe current-user data and rejects disabled users", async () => {
    const user = makeUser();
    const harness = createAuthHarness({ users: [user] });
    const disabledHarness = createAuthHarness({
      users: [makeUser({ status: "DISABLED" })],
    });

    await expect(harness.service.getCurrentUser(userId)).resolves.toMatchObject({
      id: userId,
      email: user.email,
    });
    await expect(
      disabledHarness.service.getCurrentUser(userId),
    ).rejects.toBeInstanceOf(AuthError);
  });
});
