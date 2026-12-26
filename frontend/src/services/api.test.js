import { beforeEach, describe, expect, test, vi } from "vitest";
import api, {
  clearCsrfToken,
  getCsrfToken,
  setAuthHandlers,
  setCsrfToken,
} from "./api.js";
import { ApiError, normalizeApiError } from "../utils/errors.js";

describe("API error normalization", () => {
  test("normalizes network errors and timeouts", () => {
    const network = normalizeApiError({});
    expect(network).toBeInstanceOf(ApiError);
    expect(network.isNetworkError).toBe(true);
    expect(network.status).toBe(0);

    const timeout = normalizeApiError({ code: "ECONNABORTED" });
    expect(timeout.code).toBe("TIMEOUT");
    expect(timeout.isNetworkError).toBe(true);
  });

  test("maps HTTP statuses cleanly and masks 5xx response bodies", () => {
    expect(
      normalizeApiError({ response: { status: 400, data: { message: "Bad input" } } }).message,
    ).toBe("Bad input");
    expect(
      normalizeApiError({ response: { status: 401, data: {} } }).status,
    ).toBe(401);
    expect(
      normalizeApiError({ response: { status: 403, data: {} } }).status,
    ).toBe(403);
    expect(
      normalizeApiError({ response: { status: 404, data: {} } }).status,
    ).toBe(404);
    expect(
      normalizeApiError({ response: { status: 429, data: {} } }).message,
    ).toMatch(/Too many requests/i);

    const serverErr = normalizeApiError({
      response: { status: 500, data: { message: "MongoServerError: secret stack" } },
    });
    expect(serverErr.status).toBe(500);
    expect(serverErr.message).not.toMatch(/MongoServerError|secret/i);
  });
});

describe("Axios API client", () => {
  beforeEach(() => {
    clearCsrfToken();
    setAuthHandlers({});
    localStorage.clear();
    sessionStorage.clear();
  });

  test("uses withCredentials and keeps CSRF token in memory only", () => {
    expect(api.defaults.withCredentials).toBe(true);
    setCsrfToken("csrf-in-memory");
    expect(getCsrfToken()).toBe("csrf-in-memory");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    clearCsrfToken();
    expect(getCsrfToken()).toBeNull();
  });

  test("deduplicates concurrent 401 refresh requests and replays originals once", async () => {
    setCsrfToken("csrf-abc");
    let refreshCalls = 0;
    let refreshed = false;
    const onSessionRefreshed = vi.fn();
    setAuthHandlers({ onSessionRefreshed });

    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        refreshed = true;
        expect(config.headers["X-CSRF-Token"]).toBe("csrf-abc");
        return {
          status: 200,
          data: { success: true, data: { user: { id: "u1", name: "Alex" } } },
          headers: {},
          config,
        };
      }

      if (!refreshed) {
        const err = new Error("Unauthorized");
        err.config = config;
        err.response = { status: 401, data: { message: "Expired" } };
        throw err;
      }

      return {
        status: 200,
        data: { success: true, url: config.url },
        headers: {},
        config,
      };
    };

    try {
      const results = await Promise.all([
        api.get("/workspaces/1"),
        api.get("/workspaces/2"),
        api.get("/workspaces/3"),
      ]);
      expect(refreshCalls).toBe(1);
      expect(onSessionRefreshed).toHaveBeenCalledTimes(1);
      expect(results.map((r) => r.data.url)).toEqual([
        "/workspaces/1",
        "/workspaces/2",
        "/workspaces/3",
      ]);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  test("does not trigger refresh loops on auth endpoints and clears session on refresh failure", async () => {
    setCsrfToken("csrf-xyz");
    const onSessionExpired = vi.fn();
    setAuthHandlers({ onSessionExpired });
    let refreshCalls = 0;

    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") refreshCalls += 1;
      const err = new Error("Unauthorized");
      err.config = config;
      err.response = { status: 401, data: { message: "Invalid credentials." } };
      throw err;
    };

    try {
      await expect(
        api.post("/auth/login", { email: "a@b.com", password: "wrong" }),
      ).rejects.toMatchObject({ status: 401, message: "Invalid credentials." });
      expect(refreshCalls).toBe(0);

      await expect(api.get("/auth/me")).rejects.toMatchObject({ status: 401 });
      expect(refreshCalls).toBe(1);
      expect(getCsrfToken()).toBeNull();
      expect(onSessionExpired).toHaveBeenCalledTimes(1);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });
});
