import { durationToMilliseconds } from "./auth.time.js";

export const AUTH_COOKIE_NAMES = Object.freeze({
  access: "taskflow_access",
  refresh: "taskflow_refresh",
  csrf: "taskflow_csrf",
});

function commonCookieOptions(config) {
  return {
    secure: config.nodeEnv === "production",
    sameSite: "strict",
  };
}

export function setAuthenticationCookies(
  response,
  { accessToken, refreshToken, csrfToken, refreshExpiresAt },
  config,
) {
  const common = commonCookieOptions(config);
  const accessMaxAge = durationToMilliseconds(config.jwtExpiresIn);
  const refreshMaxAge = Math.max(0, refreshExpiresAt.getTime() - Date.now());

  response.cookie(AUTH_COOKIE_NAMES.access, accessToken, {
    ...common,
    httpOnly: true,
    path: "/api/v1",
    maxAge: accessMaxAge,
  });
  response.cookie(AUTH_COOKIE_NAMES.refresh, refreshToken, {
    ...common,
    httpOnly: true,
    path: "/api/v1/auth",
    maxAge: refreshMaxAge,
  });
  if (csrfToken !== undefined) {
    setCsrfCookie(response, csrfToken, refreshExpiresAt, config);
  }
}

export function setCsrfCookie(response, csrfToken, refreshExpiresAt, config) {
  response.cookie(AUTH_COOKIE_NAMES.csrf, csrfToken, {
    ...commonCookieOptions(config),
    httpOnly: false,
    path: "/api/v1",
    maxAge: Math.max(0, refreshExpiresAt.getTime() - Date.now()),
  });
}

export function clearAuthenticationCookies(response, config) {
  const common = commonCookieOptions(config);
  response.clearCookie(AUTH_COOKIE_NAMES.access, {
    ...common,
    httpOnly: true,
    path: "/api/v1",
  });
  response.clearCookie(AUTH_COOKIE_NAMES.refresh, {
    ...common,
    httpOnly: true,
    path: "/api/v1/auth",
  });
  response.clearCookie(AUTH_COOKIE_NAMES.csrf, {
    ...common,
    httpOnly: false,
    path: "/api/v1",
  });
  // Clear legacy cookie path so upgraded browsers do not retain stale CSRF cookies.
  response.clearCookie(AUTH_COOKIE_NAMES.csrf, {
    ...common,
    httpOnly: false,
    path: "/api/v1/auth",
  });
}
