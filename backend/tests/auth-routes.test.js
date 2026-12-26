import cookieParser from "cookie-parser";
import express from "express";
import { jest } from "@jest/globals";
import request from "supertest";
import { createAuthRouter } from "../src/modules/auth/auth.routes.js";
import { createAuthMiddleware } from "../src/modules/auth/auth.middleware.js";
import {
  AUTH_COOKIE_NAMES,
} from "../src/modules/auth/auth.cookies.js";
import { AuthError } from "../src/modules/auth/auth.errors.js";
import {
  createAuthHarness,
  makeSession,
  makeUser,
  testConfig,
  userId,
} from "./helpers/auth-test-helpers.js";

const testUser = {
  id: userId,
  name: "Avery Morgan",
  email: "avery@example.com",
  status: "ACTIVE",
};
const credentials = {
  user: testUser,
  accessToken: "private-access-token",
  refreshToken: "private-refresh-token",
  csrfToken: "signed-csrf-token",
  refreshExpiresAt: new Date(Date.now() + 60_000),
};

function createTestApp({
  service = {},
  config = testConfig,
  rateLimitStoreFactory,
  middleware = createAuthMiddleware({
    configProvider: () => config,
  }),
} = {}) {
  const router = createAuthRouter({
    service,
    middleware,
    configProvider: () => config,
    rateLimitStoreFactory,
  });
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/v1/auth", router);
  app.use((error, _request, response, _next) => {
    const statusCode = error.statusCode || 500;
    response.status(statusCode).json({
      success: false,
      message: statusCode === 500 ? "Internal server error" : error.message,
    });
  });
  return app;
}

function passThroughMiddleware() {
  return {
    requireOrigin: (request, _response, next) => {
      request.headers.origin = testConfig.clientUrl;
      next();
    },
    authenticate: (request, _response, next) => {
      request.auth = { userId, sessionId: "64b000000000000000000002" };
      next();
    },
    csrfBootstrap: (request, _response, next) => {
      request.auth = { userId, sessionId: "64b000000000000000000002" };
      next();
    },
    requireCsrf: (_request, _response, next) => next(),
  };
}

describe("authentication API routes", () => {
  test("uses an injected rate-limit store factory for each limited route", async () => {
    class TestStore {
      hits = new Map();

      init() {}

      increment(key) {
        const totalHits = (this.hits.get(key) ?? 0) + 1;
        this.hits.set(key, totalHits);
        return {
          totalHits,
          resetTime: new Date(Date.now() + 15 * 60 * 1000),
        };
      }

      decrement(key) {
        this.hits.set(key, Math.max(0, (this.hits.get(key) ?? 0) - 1));
      }

      resetKey(key) {
        this.hits.delete(key);
      }
    }

    const stores = [];
    const rateLimitStoreFactory = jest.fn(() => {
      const store = new TestStore();
      stores.push(store);
      return store;
    });
    const service = {
      registerUser: jest.fn(async () => testUser),
    };
    const app = createTestApp({
      service,
      middleware: passThroughMiddleware(),
      rateLimitStoreFactory,
    });

    expect(rateLimitStoreFactory).toHaveBeenCalledTimes(5);
    let response;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      response = await request(app)
        .post("/api/v1/auth/register")
        .set("Origin", testConfig.clientUrl)
        .send({
          name: "Avery",
          email: "avery@example.com",
          password: "a sufficiently strong password",
        });
    }

    expect(response.status).toBe(429);
    expect(stores[0].hits.values().next().value).toBe(6);
  });

  test("registers a user and returns only the safe representation", async () => {
    const service = {
      registerUser: jest.fn(async () => testUser),
    };
    const app = createTestApp({ service, middleware: passThroughMiddleware() });
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", testConfig.clientUrl)
      .send({
        name: "Avery Morgan",
        email: "avery@example.com",
        password: "a sufficiently strong password",
      });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      success: true,
      data: { user: testUser },
    });
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
  });

  test("translates duplicate registration to a conflict without database details", async () => {
    const service = {
      registerUser: jest.fn(async () => {
        throw new AuthError(
          409,
          "An account with this email already exists.",
        );
      }),
    };
    const app = createTestApp({ service, middleware: passThroughMiddleware() });
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", testConfig.clientUrl)
      .send({});

    expect(response.status).toBe(409);
    expect(response.text).not.toContain("MongoServerError");
    expect(response.text).not.toContain("passwordHash");
  });

  test("requires the configured origin for public authentication requests", async () => {
    const service = {
      registerUser: jest.fn(async () => testUser),
    };
    const app = createTestApp({
      service,
      middleware: createAuthMiddleware({
        configProvider: () => testConfig,
      }),
    });
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({});

    expect(response.status).toBe(403);
    expect(service.registerUser).not.toHaveBeenCalled();
  });

  test("rate limits registration attempts with a consistent response", async () => {
    const service = {
      registerUser: jest.fn(async () => testUser),
    };
    const app = createTestApp({ service, middleware: passThroughMiddleware() });
    let response;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      response = await request(app)
        .post("/api/v1/auth/register")
        .set("Origin", testConfig.clientUrl)
        .send({
          name: "Avery",
          email: "avery@example.com",
          password: "a sufficiently strong password",
        });
    }

    expect(response.status).toBe(429);
    expect(response.body).toEqual({
      success: false,
      message: "Too many authentication requests. Try again later.",
    });
    expect(service.registerUser).toHaveBeenCalledTimes(5);
  });

  test("logs in with HttpOnly auth cookies and never returns tokens in JSON", async () => {
    const service = {
      loginUser: jest.fn(async () => credentials),
    };
    const app = createTestApp({ service, middleware: passThroughMiddleware() });
    const response = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", testConfig.clientUrl)
      .send({ email: "avery@example.com", password: "correct password" });
    const cookies = response.headers["set-cookie"];

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      user: testUser,
      csrfToken: credentials.csrfToken,
    });
    expect(JSON.stringify(response.body)).not.toContain(credentials.accessToken);
    expect(JSON.stringify(response.body)).not.toContain(credentials.refreshToken);
    expect(cookies).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`${AUTH_COOKIE_NAMES.access}=`),
        expect.stringContaining(`${AUTH_COOKIE_NAMES.refresh}=`),
        expect.stringContaining(`${AUTH_COOKIE_NAMES.csrf}=`),
      ]),
    );
    const accessCookie = cookies.find((cookie) =>
      cookie.startsWith(`${AUTH_COOKIE_NAMES.access}=`),
    );
    const refreshCookie = cookies.find((cookie) =>
      cookie.startsWith(`${AUTH_COOKIE_NAMES.refresh}=`),
    );
    const csrfCookie = cookies.find((cookie) =>
      cookie.startsWith(`${AUTH_COOKIE_NAMES.csrf}=`),
    );
    expect(accessCookie).toContain("HttpOnly");
    expect(accessCookie).toContain("Path=/api/v1");
    expect(refreshCookie).toContain("HttpOnly");
    expect(refreshCookie).toContain("Path=/api/v1/auth");
    expect(csrfCookie).not.toContain("HttpOnly");
    expect(csrfCookie).toContain("Path=/api/v1");
    expect(csrfCookie).not.toContain("Path=/api/v1/auth");
    expect(csrfCookie).toContain("SameSite=Strict");
  });

  test("sets the Secure attribute on production cookies", async () => {
    const service = {
      loginUser: jest.fn(async () => credentials),
    };
    const app = createTestApp({
      service,
      config: { ...testConfig, nodeEnv: "production" },
      middleware: passThroughMiddleware(),
    });
    const response = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", testConfig.clientUrl)
      .send({ email: "avery@example.com", password: "correct password" });

    expect(response.headers["set-cookie"]).toHaveLength(3);
    expect(response.headers["set-cookie"].every((cookie) =>
      cookie.includes("Secure"),
    )).toBe(true);
  });

  test("refreshes only from cookies and rotates cookies without returning tokens", async () => {
    const service = {
      refreshSession: jest.fn(async () => ({
        ...credentials,
        csrfToken: undefined,
      })),
    };
    const middleware = passThroughMiddleware();
    middleware.requireOrigin = (request, _response, next) => next();
    const app = createTestApp({ service, middleware });
    const response = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", testConfig.clientUrl)
      .set(
        "Cookie",
        `${AUTH_COOKIE_NAMES.refresh}=cookie-refresh; ${AUTH_COOKIE_NAMES.csrf}=cookie-csrf`,
      )
      .set("X-CSRF-Token", "header-csrf")
      .send({ refreshToken: "body-token" });

    expect(response.status).toBe(200);
    expect(service.refreshSession).toHaveBeenCalledWith({
      refreshToken: "cookie-refresh",
      csrfCookie: "cookie-csrf",
      csrfHeader: "header-csrf",
      origin: testConfig.clientUrl,
    });
    expect(JSON.stringify(response.body)).not.toContain(credentials.accessToken);
    expect(JSON.stringify(response.body)).not.toContain(credentials.refreshToken);
  });

  test("returns the authenticated user and supports CSRF-token renewal", async () => {
    const service = {
      getCurrentUser: jest.fn(async () => testUser),
      issueCsrfToken: jest.fn(async () => ({
        csrfToken: "renewed-csrf",
        refreshExpiresAt: credentials.refreshExpiresAt,
      })),
    };
    const app = createTestApp({ service, middleware: passThroughMiddleware() });
    const me = await request(app).get("/api/v1/auth/me");
    const csrf = await request(app).get("/api/v1/auth/csrf");

    expect(me.status).toBe(200);
    expect(me.body.data.user).toEqual(testUser);
    expect(service.getCurrentUser).toHaveBeenCalledWith(userId);
    expect(csrf.status).toBe(200);
    expect(csrf.body.data.csrfToken).toBe("renewed-csrf");
  });

  test("logs out and clears auth cookies", async () => {
    const service = {
      logoutUser: jest.fn(async () => ({ success: true })),
    };
    const app = createTestApp({ service, middleware: passThroughMiddleware() });
    const response = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", testConfig.clientUrl);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: "Logged out.",
    });
    expect(response.headers["set-cookie"]).toHaveLength(4);
    expect(response.headers["set-cookie"].every((cookie) =>
      cookie.includes("Expires="),
    )).toBe(true);

    const repeatedResponse = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", testConfig.clientUrl);
    expect(repeatedResponse.status).toBe(200);
    expect(repeatedResponse.headers["set-cookie"]).toHaveLength(4);
    expect(service.logoutUser).toHaveBeenCalledTimes(2);
  });

  test("changes a password only with authenticated CSRF protection and clears cookies", async () => {
    const service = {
      changePassword: jest.fn(async () => ({ success: true })),
    };
    const app = createTestApp({ service, middleware: passThroughMiddleware() });
    const response = await request(app)
      .patch("/api/v1/auth/change-password")
      .send({
        currentPassword: "correct horse battery staple",
        newPassword: "another secure password",
      });

    expect(response.status).toBe(200);
    expect(service.changePassword).toHaveBeenCalledWith(userId, {
      currentPassword: "correct horse battery staple",
      newPassword: "another secure password",
    });
    expect(response.body.message).toContain("Please log in again");
    expect(response.headers["set-cookie"]).toHaveLength(4);
  });

  test("clears credentials after a committed password change despite endSession failure", async () => {
    const user = makeUser();
    const session = makeSession();
    const harness = createAuthHarness({
      users: [user],
      sessions: [session],
      endSessionError: new Error("session cleanup failed"),
    });
    const app = createTestApp({
      service: harness.service,
      middleware: passThroughMiddleware(),
    });
    const response = await request(app)
      .patch("/api/v1/auth/change-password")
      .send({
        currentPassword: "correct horse battery staple",
        newPassword: "another secure password",
      });

    expect(response.status).toBe(200);
    expect(response.headers["set-cookie"]).toHaveLength(4);
    expect(response.headers["set-cookie"].every((cookie) =>
      cookie.includes("Expires="),
    )).toBe(true);
    expect(user.passwordHash).toBe("bcrypt:another secure password");
    expect(user.authRevision).toBe(1);
    expect(session.revokedAt).not.toBeNull();
  });

  test("clears cookies when fallback password invalidation committed but cleanup failed", async () => {
    const service = {
      changePassword: jest.fn(async () => {
        const error = new Error(
          "Password changed, but session cleanup failed. Please sign in again.",
        );
        error.statusCode = 503;
        error.authStateChanged = true;
        throw error;
      }),
    };
    const app = createTestApp({ service, middleware: passThroughMiddleware() });
    const response = await request(app)
      .patch("/api/v1/auth/change-password")
      .send({
        currentPassword: "correct horse battery staple",
        newPassword: "another secure password",
      });

    expect(response.status).toBe(503);
    expect(response.headers["set-cookie"]).toHaveLength(4);
  });
});
