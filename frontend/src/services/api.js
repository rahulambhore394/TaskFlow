import axios from "axios";
import { normalizeApiError } from "../utils/errors.js";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1";

const MUTATING_METHODS = new Set(["post", "put", "patch", "delete"]);

const AUTH_NO_REFRESH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/csrf",
];

// Kept strictly in memory — never persisted to localStorage or sessionStorage.
let csrfToken = null;
let refreshPromise = null;
let authHandlers = {
  onSessionRefreshed: null,
  onSessionExpired: null,
};

export function setCsrfToken(token) {
  csrfToken = typeof token === "string" && token.length > 0 ? token : null;
}

export function getCsrfToken() {
  return csrfToken;
}

export function clearCsrfToken() {
  csrfToken = null;
}

export function setAuthHandlers(handlers = {}) {
  authHandlers = {
    onSessionRefreshed:
      typeof handlers.onSessionRefreshed === "function"
        ? handlers.onSessionRefreshed
        : null,
    onSessionExpired:
      typeof handlers.onSessionExpired === "function"
        ? handlers.onSessionExpired
        : null,
  };
}

function isNoRefreshUrl(url = "") {
  return AUTH_NO_REFRESH_PATHS.some((path) => url.includes(path));
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 15_000,
});

api.interceptors.request.use((config) => {
  const method = String(config.method || "get").toLowerCase();
  if (MUTATING_METHODS.has(method) && csrfToken) {
    config.headers = config.headers ?? {};
    if (typeof config.headers.set === "function") {
      if (!config.headers.get("X-CSRF-Token")) {
        config.headers.set("X-CSRF-Token", csrfToken);
      }
    } else if (!config.headers["X-CSRF-Token"]) {
      config.headers["X-CSRF-Token"] = csrfToken;
    }
  }
  return config;
});

async function performSingleFlightRefresh() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      if (!csrfToken) {
        const csrfResponse = await api.get("/auth/csrf", {
          _skipAuthRefresh: true,
        });
        setCsrfToken(csrfResponse.data?.data?.csrfToken);
      }

      const headers = csrfToken ? { "X-CSRF-Token": csrfToken } : {};
      const refreshResponse = await api.post("/auth/refresh", undefined, {
        headers,
        _skipAuthRefresh: true,
      });
      const refreshedUser = refreshResponse.data?.data?.user ?? null;
      if (authHandlers.onSessionRefreshed && refreshedUser) {
        authHandlers.onSessionRefreshed(refreshedUser);
      }
      return refreshedUser;
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

export function refreshAuthSession() {
  return performSingleFlightRefresh();
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest._skipAuthRefresh &&
      !isNoRefreshUrl(originalRequest.url)
    ) {
      originalRequest._retry = true;
      try {
        await performSingleFlightRefresh();
        return api(originalRequest);
      } catch (refreshError) {
        clearCsrfToken();
        if (authHandlers.onSessionExpired) {
          authHandlers.onSessionExpired();
        }
        return Promise.reject(normalizeApiError(refreshError));
      }
    }

    return Promise.reject(normalizeApiError(error));
  },
);

export default api;
