import { loadEnv } from "../../config/env.js";
import {
  AUTH_COOKIE_NAMES,
  clearAuthenticationCookies,
  setAuthenticationCookies,
  setCsrfCookie,
} from "./auth.cookies.js";
import { createCsrfToken } from "./auth.crypto.js";
import { getAuthConfig } from "./auth.config.js";
import * as defaultAuthService from "./auth.service.js";

export function createAuthController(
  service = defaultAuthService,
  configProvider = loadEnv,
) {
  return Object.freeze({
    register: async (request, response, next) => {
      try {
        const user = await service.registerUser(request.body);
        response.status(201).json({
          success: true,
          data: { user },
        });
      } catch (error) {
        next(error);
      }
    },

    login: async (request, response, next) => {
      try {
        const credentials = await service.loginUser(request.body);
        const config = getAuthConfig(configProvider);
        setAuthenticationCookies(response, credentials, config);
        response.status(200).json({
          success: true,
          data: {
            user: credentials.user,
            csrfToken: credentials.csrfToken,
          },
        });
      } catch (error) {
        next(error);
      }
    },

    refresh: async (request, response, next) => {
      try {
        const credentials = await service.refreshSession({
          refreshToken: request.cookies?.[AUTH_COOKIE_NAMES.refresh],
          csrfCookie: request.cookies?.[AUTH_COOKIE_NAMES.csrf],
          csrfHeader: request.get("x-csrf-token"),
          origin: request.get("origin"),
        });
        const config = getAuthConfig(configProvider);
        setAuthenticationCookies(response, credentials, config);
        response.status(200).json({
          success: true,
          data: { user: credentials.user },
        });
      } catch (error) {
        next(error);
      }
    },

    logout: async (request, response, next) => {
      try {
        await service.logoutUser({
          accessToken: request.cookies?.[AUTH_COOKIE_NAMES.access],
          refreshToken: request.cookies?.[AUTH_COOKIE_NAMES.refresh],
          csrfCookie: request.cookies?.[AUTH_COOKIE_NAMES.csrf],
          csrfHeader: request.get("x-csrf-token"),
          origin: request.get("origin"),
        });
        clearAuthenticationCookies(response, getAuthConfig(configProvider));
        response.status(200).json({
          success: true,
          message: "Logged out.",
        });
      } catch (error) {
        next(error);
      }
    },

    me: async (request, response, next) => {
      try {
        const user = await service.getCurrentUser(request.auth.userId);
        response.status(200).json({
          success: true,
          data: { user },
        });
      } catch (error) {
        next(error);
      }
    },

    csrf: async (request, response, next) => {
      try {
        const result = await service.issueCsrfToken(request.auth.sessionId);
        const config = getAuthConfig(configProvider);
        setCsrfCookie(
          response,
          result.csrfToken,
          result.refreshExpiresAt,
          config,
        );
        response.status(200).json({
          success: true,
          data: { csrfToken: result.csrfToken },
        });
      } catch (error) {
        next(error);
      }
    },

    changePassword: async (request, response, next) => {
      try {
        await service.changePassword(request.auth.userId, request.body);
        clearAuthenticationCookies(response, getAuthConfig(configProvider));
        response.status(200).json({
          success: true,
          message: "Password changed. Please log in again.",
        });
      } catch (error) {
        if (error?.authStateChanged) {
          clearAuthenticationCookies(response, getAuthConfig(configProvider));
        }
        next(error);
      }
    },
  });
}
