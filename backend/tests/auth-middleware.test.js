import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { AUTH_COOKIE_NAMES } from "../src/modules/auth/auth.cookies.js";
import {
  createCsrfToken,
  hashRefreshToken,
} from "../src/modules/auth/auth.crypto.js";
import { createAuthMiddleware } from "../src/modules/auth/auth.middleware.js";
import { issueAccessToken } from "../src/modules/auth/auth.tokens.js";
import {
  createAuthHarness,
  makeSession,
  makeUser,
  testConfig,
  testTime,
  userId,
} from "./helpers/auth-test-helpers.js";

const cookieHeader = (entries) =>
  Object.entries(entries)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");

function createProtectedApp({
  user = makeUser(),
  session = makeSession(),
  harness: suppliedHarness,
} = {}) {
  const harness =
    suppliedHarness ?? createAuthHarness({ users: [user], sessions: [session] });
  const middleware = createAuthMiddleware({
    UserModel: harness.UserModel,
    AuthSessionModel: harness.AuthSessionModel,
    configProvider: () => testConfig,
    now: () => testTime,
  });
  const app = express();
  app.use(cookieParser());
  app.get(
    "/protected",
    middleware.authenticate,
    middleware.requireCsrf,
    (request, response) =>
      response.status(200).json({ success: true, auth: request.auth }),
  );
  app.use((error, _request, response, _next) => {
    response.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  });

  return { app, session };
}

describe("authentication and CSRF middleware", () => {
  const validAccessToken = issueAccessToken(userId, "64b000000000000000000002", testConfig);
  const csrfToken = createCsrfToken(
    "64b000000000000000000002",
    testConfig.jwtSecret,
  );

  test("rejects a missing access cookie", async () => {
    const { app } = createProtectedApp();
    const response = await request(app).get("/protected");

    expect(response.status).toBe(401);
  });

  test("rejects malformed and expired access JWTs", async () => {
    const { app } = createProtectedApp();
    const malformed = await request(app)
      .get("/protected")
      .set("Cookie", cookieHeader({ [AUTH_COOKIE_NAMES.access]: "not-a-jwt" }));
    const expiredToken = jwt.sign(
      { sid: "64b000000000000000000002" },
      testConfig.jwtSecret,
      {
        algorithm: "HS256",
        audience: testConfig.jwtAudience,
        expiresIn: -1,
        issuer: testConfig.jwtIssuer,
        subject: userId,
      },
    );
    const expired = await request(app)
      .get("/protected")
      .set(
        "Cookie",
        cookieHeader({ [AUTH_COOKIE_NAMES.access]: expiredToken }),
      );

    expect(malformed.status).toBe(401);
    expect(expired.status).toBe(401);
  });

  test.each([
    [
      "incorrect issuer",
      jwt.sign(
        { sid: "64b000000000000000000002", ver: 0 },
        testConfig.jwtSecret,
        {
          algorithm: "HS256",
          audience: testConfig.jwtAudience,
          expiresIn: "1m",
          issuer: "wrong-issuer",
          subject: userId,
        },
      ),
    ],
    [
      "incorrect audience",
      jwt.sign(
        { sid: "64b000000000000000000002", ver: 0 },
        testConfig.jwtSecret,
        {
          algorithm: "HS256",
          audience: "wrong-audience",
          expiresIn: "1m",
          issuer: testConfig.jwtIssuer,
          subject: userId,
        },
      ),
    ],
    [
      "invalid signature",
      jwt.sign(
        { sid: "64b000000000000000000002", ver: 0 },
        "incorrect test signing secret",
        {
          algorithm: "HS256",
          audience: testConfig.jwtAudience,
          expiresIn: "1m",
          issuer: testConfig.jwtIssuer,
          subject: userId,
        },
      ),
    ],
    [
      "unsupported algorithm",
      jwt.sign(
        { sid: "64b000000000000000000002", ver: 0 },
        testConfig.jwtSecret,
        {
          algorithm: "HS512",
          audience: testConfig.jwtAudience,
          expiresIn: "1m",
          issuer: testConfig.jwtIssuer,
          subject: userId,
        },
      ),
    ],
    [
      "missing subject",
      jwt.sign(
        { sid: "64b000000000000000000002", ver: 0 },
        testConfig.jwtSecret,
        {
          algorithm: "HS256",
          audience: testConfig.jwtAudience,
          expiresIn: "1m",
          issuer: testConfig.jwtIssuer,
        },
      ),
    ],
    [
      "missing session id",
      jwt.sign(
        { ver: 0 },
        testConfig.jwtSecret,
        {
          algorithm: "HS256",
          audience: testConfig.jwtAudience,
          expiresIn: "1m",
          issuer: testConfig.jwtIssuer,
          subject: userId,
        },
      ),
    ],
  ])("rejects a JWT with %s", async (_label, token) => {
    const { app } = createProtectedApp();
    const response = await request(app)
      .get("/protected")
      .set("Cookie", cookieHeader({ [AUTH_COOKIE_NAMES.access]: token }));

    expect(response.status).toBe(401);
  });

  test.each([
    ["revoked session", makeSession({ revokedAt: testTime }), makeUser()],
    [
      "expired session",
      makeSession({ expiresAt: new Date(testTime.getTime() - 1) }),
      makeUser(),
    ],
    ["disabled user", makeSession(), makeUser({ status: "DISABLED" })],
  ])("rejects a %s", async (_label, session, user) => {
    const { app } = createProtectedApp({ session, user });
    const response = await request(app)
      .get("/protected")
      .set(
        "Cookie",
        cookieHeader({ [AUTH_COOKIE_NAMES.access]: validAccessToken }),
      );

    expect(response.status).toBe(401);
  });

  test("rejects access tokens invalidated by an auth revision change", async () => {
    const { app } = createProtectedApp({
      user: makeUser({ authRevision: 1 }),
      session: makeSession({ authRevision: 0 }),
    });
    const oldToken = issueAccessToken(
      userId,
      "64b000000000000000000002",
      testConfig,
      0,
    );
    const response = await request(app)
      .get("/protected")
      .set(
        "Cookie",
        cookieHeader({ [AUTH_COOKIE_NAMES.access]: oldToken }),
      );

    expect(response.status).toBe(401);
  });

  test("allows an already-started request to finish but rejects the old token after password change", async () => {
    const user = makeUser();
    const session = makeSession();
    let finishHash;
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
      passwordHasher: () =>
        new Promise((resolve) => {
          finishHash = () => resolve("bcrypt:new-password-hash");
        }),
    });
    const { app } = createProtectedApp({ user, session, harness });
    const oldToken = issueAccessToken(userId, session._id, testConfig, 0);
    const changePromise = harness.service.changePassword(userId, {
      currentPassword: "correct horse battery staple",
      newPassword: "another secure password",
    });

    await new Promise((resolve) => setImmediate(resolve));
    const inFlight = await request(app)
      .get("/protected")
      .set(
        "Cookie",
        cookieHeader({
          [AUTH_COOKIE_NAMES.access]: oldToken,
          [AUTH_COOKIE_NAMES.csrf]: csrfToken,
        }),
      )
      .set("Origin", testConfig.clientUrl)
      .set("X-CSRF-Token", csrfToken);
    expect(inFlight.status).toBe(200);

    finishHash();
    await expect(changePromise).resolves.toEqual({ success: true });
    const afterChange = await request(app)
      .get("/protected")
      .set(
        "Cookie",
        cookieHeader({ [AUTH_COOKIE_NAMES.access]: oldToken }),
      );

    expect(afterChange.status).toBe(401);
  });

  test("keeps existing credentials valid when a password-change transaction fails", async () => {
    const user = makeUser();
    const session = makeSession();
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
      transactionMode: "failure",
    });

    await expect(
      harness.service.changePassword(userId, {
        currentPassword: "correct horse battery staple",
        newPassword: "another secure password",
      }),
    ).rejects.toThrow("Simulated transaction commit failure.");

    const { app } = createProtectedApp({ user, session, harness });
    const response = await request(app)
      .get("/protected")
      .set(
        "Cookie",
        cookieHeader({
          [AUTH_COOKIE_NAMES.access]: validAccessToken,
          [AUTH_COOKIE_NAMES.csrf]: csrfToken,
        }),
      )
      .set("Origin", testConfig.clientUrl)
      .set("X-CSRF-Token", csrfToken);

    expect(response.status).toBe(200);
    expect(user.authRevision).toBe(0);
    expect(session.revokedAt).toBeNull();
  });

  test("accepts a valid authenticated request and returns only safe user data", async () => {
    const { app } = createProtectedApp();
    const response = await request(app)
      .get("/protected")
      .set(
        "Cookie",
        cookieHeader({
          [AUTH_COOKIE_NAMES.access]: validAccessToken,
          [AUTH_COOKIE_NAMES.csrf]: csrfToken,
        }),
      )
      .set("Origin", testConfig.clientUrl)
      .set("X-CSRF-Token", csrfToken);

    expect(response.status).toBe(200);
    expect(response.body.auth.user).toMatchObject({
      id: userId,
      email: "avery@example.com",
    });
    expect(response.body.auth.user).not.toHaveProperty("passwordHash");
  });

  test.each([
    ["missing", undefined],
    ["invalid", "invalid-csrf-token"],
    [
      "bound to a different session",
      createCsrfToken("64b000000000000000000099", testConfig.jwtSecret),
    ],
  ])("rejects a %s CSRF token", async (_label, suppliedToken) => {
    const { app } = createProtectedApp();
    let testRequest = request(app)
      .get("/protected")
      .set("Cookie", cookieHeader({ [AUTH_COOKIE_NAMES.access]: validAccessToken }))
      .set("Origin", testConfig.clientUrl);
    if (suppliedToken) {
      testRequest = testRequest
        .set("Cookie", cookieHeader({
          [AUTH_COOKIE_NAMES.access]: validAccessToken,
          [AUTH_COOKIE_NAMES.csrf]: suppliedToken,
        }))
        .set("X-CSRF-Token", suppliedToken);
    }

    const response = await testRequest;
    expect(response.status).toBe(403);
  });

  test("rejects a valid CSRF token from an untrusted origin", async () => {
    const { app } = createProtectedApp();
    const response = await request(app)
      .get("/protected")
      .set(
        "Cookie",
        cookieHeader({
          [AUTH_COOKIE_NAMES.access]: validAccessToken,
          [AUTH_COOKIE_NAMES.csrf]: csrfToken,
        }),
      )
      .set("X-CSRF-Token", csrfToken)
      .set("Origin", "https://attacker.example");

    expect(response.status).toBe(403);
  });

  test("restores a CSRF token using the refresh cookie after access expiry", async () => {
    const refreshToken = "opaque-refresh-for-csrf-bootstrap";
    const session = makeSession({
      refreshTokenHash: hashRefreshToken(refreshToken),
    });
    const harness = createAuthHarness({
      users: [makeUser()],
      sessions: [session],
    });
    const middleware = createAuthMiddleware({
      UserModel: harness.UserModel,
      AuthSessionModel: harness.AuthSessionModel,
      configProvider: () => testConfig,
      now: () => testTime,
    });
    const app = express();
    app.use(cookieParser());
    app.get("/csrf", middleware.csrfBootstrap, (request, response) =>
      response.json({ sessionId: request.auth.sessionId }),
    );
    app.use((error, _request, response, _next) => {
      response.status(error.statusCode || 500).json({
        success: false,
        message: error.message,
      });
    });

    const response = await request(app)
      .get("/csrf")
      .set(
        "Cookie",
        `${AUTH_COOKIE_NAMES.refresh}=${refreshToken}`,
      )
      .set("Origin", testConfig.clientUrl);

    expect(response.status).toBe(200);
    expect(response.body.sessionId).toBe(session._id);
  });
});
