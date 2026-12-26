import mongoose from "mongoose";
import User from "../../models/User.js";
import AuthSession from "../../models/AuthSession.js";
import { loadEnv } from "../../config/env.js";
import {
  hashRefreshToken,
  verifyCsrfToken,
} from "./auth.crypto.js";
import { getAuthConfig } from "./auth.config.js";
import { forbidden, unauthorized } from "./auth.errors.js";
import { verifyAccessToken } from "./auth.tokens.js";
import { serializeUser } from "../users/user.serializer.js";
import { AUTH_COOKIE_NAMES } from "./auth.cookies.js";

function select(query, fields) {
  return query && typeof query.select === "function"
    ? query.select(fields)
    : query;
}

function getTokenRevision(claims) {
  const revision = claims.ver ?? 0;
  return Number.isSafeInteger(revision) && revision >= 0 ? revision : null;
}

function getAuthRevision(record) {
  const revision = record?.authRevision ?? 0;
  return Number.isSafeInteger(revision) && revision >= 0 ? revision : null;
}

function isJwtError(error) {
  return [
    "JsonWebTokenError",
    "TokenExpiredError",
    "NotBeforeError",
  ].includes(error?.name);
}

export function createAuthMiddleware({
  UserModel = User,
  AuthSessionModel = AuthSession,
  configProvider = loadEnv,
  now = () => new Date(),
} = {}) {
  const authenticate = async (request, _response, next) => {
    try {
      const config = getAuthConfig(configProvider);
      const accessToken = request.cookies?.[AUTH_COOKIE_NAMES.access];
      if (!accessToken) {
        throw unauthorized();
      }

      let claims;
      try {
        claims = verifyAccessToken(accessToken, config);
      } catch (error) {
        if (isJwtError(error)) {
          throw unauthorized();
        }
        throw error;
      }

      if (
        typeof claims.sub !== "string" ||
        typeof claims.sid !== "string" ||
        !mongoose.isValidObjectId(claims.sub) ||
        !mongoose.isValidObjectId(claims.sid) ||
        getTokenRevision(claims) === null
      ) {
        throw unauthorized();
      }

      const tokenRevision = getTokenRevision(claims);
      const [session, user] = await Promise.all([
        AuthSessionModel.findOne({
          _id: claims.sid,
          userId: claims.sub,
          revokedAt: null,
          expiresAt: { $gt: now() },
        }),
        select(UserModel.findById(claims.sub), "+authRevision"),
      ]);

      if (
        !session ||
        !user ||
        user.status !== "ACTIVE" ||
        getAuthRevision(user) !== tokenRevision ||
        getAuthRevision(session) !== tokenRevision
      ) {
        throw unauthorized();
      }

      request.auth = Object.freeze({
        user: serializeUser(user),
        userId: String(user._id),
        sessionId: String(session._id),
      });
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireCsrf = (request, _response, next) => {
    try {
      const config = getAuthConfig(configProvider);
      const origin = request.get("origin");
      const csrfToken = request.get("x-csrf-token");
      const csrfCookie = request.cookies?.[AUTH_COOKIE_NAMES.csrf];

      if (
        origin !== config.clientUrl ||
        !request.auth?.sessionId ||
        !verifyCsrfToken({
          sessionId: request.auth.sessionId,
          cookieToken: csrfCookie,
          headerToken: csrfToken,
          secret: config.jwtSecret,
        })
      ) {
        throw forbidden();
      }
      next();
    } catch (error) {
      next(error);
    }
  };

  const csrfBootstrap = async (request, _response, next) => {
    try {
      const config = getAuthConfig(configProvider);
      if (request.get("origin") !== config.clientUrl) {
        throw forbidden("Untrusted request origin.");
      }

      const accessToken = request.cookies?.[AUTH_COOKIE_NAMES.access];
      if (accessToken) {
        try {
          const claims = verifyAccessToken(accessToken, config);
          if (
            typeof claims.sub === "string" &&
            typeof claims.sid === "string" &&
            mongoose.isValidObjectId(claims.sub) &&
            mongoose.isValidObjectId(claims.sid) &&
            getTokenRevision(claims) !== null
          ) {
            const tokenRevision = getTokenRevision(claims);
            const [session, user] = await Promise.all([
              AuthSessionModel.findOne({
                _id: claims.sid,
                userId: claims.sub,
                revokedAt: null,
                expiresAt: { $gt: now() },
              }),
              select(UserModel.findById(claims.sub), "+authRevision"),
            ]);
            if (
              session &&
              user?.status === "ACTIVE" &&
              getAuthRevision(session) === tokenRevision &&
              getAuthRevision(user) === tokenRevision
            ) {
              request.auth = Object.freeze({
                user: serializeUser(user),
                userId: String(user._id),
                sessionId: String(session._id),
              });
              return next();
            }
          }
        } catch (error) {
          if (!isJwtError(error)) {
            throw error;
          }
        }
      }

      const refreshToken = request.cookies?.[AUTH_COOKIE_NAMES.refresh];
      if (refreshToken) {
        const session = await AuthSessionModel.findOne({
          refreshTokenHash: hashRefreshToken(refreshToken),
          revokedAt: null,
          expiresAt: { $gt: now() },
        });
        if (session) {
          const user = await select(
            UserModel.findById(session.userId),
            "+authRevision",
          );
          if (
            user?.status === "ACTIVE" &&
            getAuthRevision(session) === getAuthRevision(user)
          ) {
            request.auth = Object.freeze({
              user: serializeUser(user),
              userId: String(user._id),
              sessionId: String(session._id),
            });
            return next();
          }
        }
      }

      throw unauthorized();
    } catch (error) {
      next(error);
    }
  };

  const requireOrigin = (request, _response, next) => {
    try {
      const config = configProvider();
      if (request.get("origin") !== config.clientUrl) {
        throw forbidden("Untrusted request origin.");
      }
      next();
    } catch (error) {
      next(error);
    }
  };

  return Object.freeze({
    authenticate,
    csrfBootstrap,
    requireCsrf,
    requireOrigin,
  });
}

const authMiddleware = createAuthMiddleware();
export const {
  authenticate,
  csrfBootstrap,
  requireCsrf,
  requireOrigin,
} = authMiddleware;
