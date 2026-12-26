import { randomBytes } from "node:crypto";
import { validateEnv } from "../src/config/env.js";

describe("environment configuration", () => {
  test("accepts development configuration without MongoDB or JWT secrets", () => {
    const config = validateEnv({
      NODE_ENV: "development",
      PORT: "5000",
      CLIENT_URL: "http://localhost:5173",
    });

    expect(config.port).toBe(5000);
    expect(config.nodeEnv).toBe("development");
    expect(config.mongoUri).toBeUndefined();
    expect(config.jwtExpiresIn).toBe("15m");
    expect(config.refreshTokenExpiresIn).toBe("7d");
    expect(config.workspaceInvitationExpiresIn).toBe("7d");
    expect(config.jwtIssuer).toBe("taskflow-api");
    expect(config.jwtAudience).toBe("taskflow-web");
  });

  test("rejects an invalid port", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "test",
        PORT: "70000",
      }),
    ).toThrow("Invalid PORT");
  });

  test("rejects an invalid NODE_ENV", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "staging",
        PORT: "5000",
      }),
    ).toThrow("Invalid NODE_ENV");
  });

  test("rejects an invalid MongoDB URI", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "development",
        PORT: "5000",
        MONGODB_URI: "https://example.com/database",
      }),
    ).toThrow("MONGODB_URI");
    expect(() =>
      validateEnv({
        NODE_ENV: "development",
        PORT: "5000",
        MONGODB_URI: "mongodb://",
      }),
    ).toThrow("MONGODB_URI");
  });

  test.each(["invalid", "0m", ""])(
    "rejects invalid JWT_EXPIRES_IN value %s",
    (jwtExpiresIn) => {
      expect(() =>
        validateEnv({
          NODE_ENV: "development",
          PORT: "5000",
          JWT_EXPIRES_IN: jwtExpiresIn,
        }),
      ).toThrow("JWT_EXPIRES_IN");
    },
  );

  test("accepts a configured JWT expiration duration", () => {
    expect(
      validateEnv({
        NODE_ENV: "development",
        PORT: "5000",
        JWT_EXPIRES_IN: "2h",
      }).jwtExpiresIn,
    ).toBe("2h");
  });

  test.each(["invalid", "0d", " "])(
    "rejects invalid workspace invitation duration %s",
    (duration) => {
      expect(() =>
        validateEnv({
          NODE_ENV: "test",
          WORKSPACE_INVITATION_EXPIRES_IN: duration,
        }),
      ).toThrow("WORKSPACE_INVITATION_EXPIRES_IN");
    },
  );

  test.each(["invalid", "0d", " "])(
    "rejects invalid refresh-token duration %s",
    (duration) => {
      expect(() =>
        validateEnv({
          NODE_ENV: "test",
          REFRESH_TOKEN_EXPIRES_IN: duration,
        }),
      ).toThrow("REFRESH_TOKEN_EXPIRES_IN");
    },
  );

  test.each([
    ["malformed URL", "https://[invalid"],
    ["malformed authority", "https:////taskflow.example.com"],
    ["missing hostname", "http:///"],
    ["unsupported protocol", "ftp://taskflow.example.com"],
    ["credentials", "https://user:password@host.com"],
    ["empty user information", "https://@host.com"],
    ["non-root path", "https://taskflow.example.com/app"],
    ["query string", "https://taskflow.example.com?test=true"],
    ["empty query delimiter", "https://taskflow.example.com?"],
    ["fragment", "https://taskflow.example.com#section"],
    ["empty fragment delimiter", "https://taskflow.example.com#"],
    ["normalized non-root path", "https://taskflow.example.com/./"],
    ["malformed hostname", "https://taskflow..example.com"],
    ["malformed label", "https://-taskflow.example.com"],
    ["whitespace-only value", "   "],
  ])("rejects CLIENT_URL with %s", (_label, clientUrl) => {
    expect(() =>
      validateEnv({
        NODE_ENV: "development",
        PORT: "5000",
        CLIENT_URL: clientUrl,
      }),
    ).toThrow("CLIENT_URL");
  });

  test.each([
    ["http://localhost:5173", "http://localhost:5173"],
    ["http://localhost:5173/", "http://localhost:5173"],
    ["https://taskflow.example.com", "https://taskflow.example.com"],
    ["https://taskflow.example.com/", "https://taskflow.example.com"],
    [
      "https://taskflow.example.com:8443",
      "https://taskflow.example.com:8443",
    ],
  ])("normalizes valid CLIENT_URL %s", (clientUrl, expectedOrigin) => {
      expect(
        validateEnv({
          NODE_ENV: "development",
          PORT: "5000",
          CLIENT_URL: clientUrl,
        }).clientUrl,
      ).toBe(expectedOrigin);
    });

  test("requires MongoDB and JWT configuration in production", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        PORT: "5000",
        CLIENT_URL: "https://taskflow.example.com",
      }),
    ).toThrow("MONGODB_URI");

    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        PORT: "5000",
        CLIENT_URL: "https://taskflow.example.com",
        MONGODB_URI: "mongodb://localhost:27017/taskflow",
      }),
    ).toThrow("JWT_SECRET");
  });

  test("rejects short and placeholder production JWT secrets", () => {
    const productionConfig = {
      NODE_ENV: "production",
      PORT: "5000",
      CLIENT_URL: "https://taskflow.example.com",
      MONGODB_URI: "mongodb://localhost:27017/taskflow",
    };

    expect(() =>
      validateEnv({ ...productionConfig, JWT_SECRET: "short-secret" }),
    ).toThrow("at least 32 characters");
    expect(() =>
      validateEnv({
        ...productionConfig,
        JWT_SECRET: "change-me-change-me-change-me-1234",
      }),
    ).toThrow("placeholder");
    expect(() =>
      validateEnv({ ...productionConfig, JWT_SECRET: "a".repeat(64) }),
    ).toThrow("placeholder");
    expect(() =>
      validateEnv({
        ...productionConfig,
        JWT_SECRET: "a1b2c3d4".repeat(8),
      }),
    ).toThrow("placeholder");
  });

  test("accepts a sufficiently long production JWT secret", () => {
    const jwtSecret = randomBytes(32).toString("hex");
    const config = validateEnv({
      NODE_ENV: "production",
      PORT: "5000",
      CLIENT_URL: "https://taskflow.example.com",
      MONGODB_URI: "mongodb://localhost:27017/taskflow",
      JWT_SECRET: jwtSecret,
    });

    expect(config.jwtSecret).toBe(jwtSecret);
  });
});
