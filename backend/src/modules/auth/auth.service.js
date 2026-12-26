import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import AuthSession from "../../models/AuthSession.js";
import User from "../../models/User.js";
import { loadEnv } from "../../config/env.js";
import {
  changePasswordSchema,
  loginSchema,
} from "./auth.validation.js";
import {
  createCsrfToken,
  createRefreshToken,
  hashRefreshToken,
  verifyCsrfToken,
} from "./auth.crypto.js";
import { getAuthConfig } from "./auth.config.js";
import {
  AuthError,
  badRequest,
  forbidden,
  serviceUnavailable,
  unauthorized,
} from "./auth.errors.js";
import { durationToMilliseconds } from "./auth.time.js";
import { issueAccessToken, verifyAccessToken } from "./auth.tokens.js";
import { createUserSchema } from "../users/user.validation.js";
import { serializeUser } from "../users/user.serializer.js";
import { comparePassword, hashPassword } from "../../utils/password.js";

function select(query, fields) {
  return query && typeof query.select === "function"
    ? query.select(fields)
    : query;
}

function invalidCredentials() {
  return unauthorized("Invalid email or password.");
}

const DUMMY_PASSWORD_HASH =
  "$2b$12$jJvi3288ZrJ2sW7EV8ePvuYvHy1c2bW.Ib5uM8gUF1sZsG01mb67q";
const SHA256_HASH_PATTERN = /^[a-f\d]{64}$/i;

function getAuthRevision(record) {
  const revision = record?.authRevision ?? 0;
  return Number.isSafeInteger(revision) && revision >= 0 ? revision : null;
}

function isUnsupportedTransaction(error) {
  return (
    (error?.code === 20 || error?.codeName === "IllegalOperation") &&
    /transaction numbers are only allowed on a replica set member or mongos/i.test(
      error?.message ?? "",
    )
  );
}

function revisionFilter(userId, revision) {
  const filter = { _id: userId, status: "ACTIVE" };
  if (revision === 0) {
    return {
      ...filter,
      $or: [
        { authRevision: 0 },
        { authRevision: { $exists: false } },
      ],
    };
  }
  return { ...filter, authRevision: revision };
}

export function createAuthService({
  UserModel = User,
  AuthSessionModel = AuthSession,
  configProvider = loadEnv,
  passwordHasher = hashPassword,
  passwordComparer = comparePassword,
  refreshTokenFactory = createRefreshToken,
  refreshTokenHasher = hashRefreshToken,
  csrfTokenFactory = createCsrfToken,
  csrfTokenVerifier = verifyCsrfToken,
  accessTokenIssuer = issueAccessToken,
  accessTokenVerifier = verifyAccessToken,
  mongooseInstance = mongoose,
  logger = console,
  now = () => new Date(),
  sessionFamilyFactory = randomUUID,
} = {}) {
  const getConfig = () => getAuthConfig(configProvider);

  async function revokeSessionFamily(familyId) {
    await AuthSessionModel.updateMany(
      { familyId, revokedAt: null },
      { $set: { revokedAt: now() } },
    );
  }

  async function findSessionByRefreshHash(tokenHash) {
    const query = AuthSessionModel.findOne({
      $or: [
        { refreshTokenHash: tokenHash },
        { usedRefreshTokenHashes: tokenHash },
      ],
    });
    return select(query, "+refreshTokenHash +usedRefreshTokenHashes");
  }

  function assertCsrf({ sessionId, csrfCookie, csrfHeader, origin, config }) {
    if (origin !== config.clientUrl) {
      throw forbidden();
    }
    if (
      !csrfTokenVerifier({
        sessionId: String(sessionId),
        cookieToken: csrfCookie,
        headerToken: csrfHeader,
        secret: config.jwtSecret,
      })
    ) {
      throw forbidden();
    }
  }

  async function createSession(user, config = getConfig()) {
    const revision = getAuthRevision(user);
    if (revision === null) {
      throw serviceUnavailable("Authentication state is unavailable.");
    }
    const createdAt = now();
    const refreshExpiresAt = new Date(
      createdAt.getTime() +
        durationToMilliseconds(config.refreshTokenExpiresIn),
    );
    const refreshToken = refreshTokenFactory();
    const session = new AuthSessionModel({
      userId: user._id,
      familyId: sessionFamilyFactory(),
      authRevision: revision,
      refreshTokenHash: refreshTokenHasher(refreshToken),
      usedRefreshTokenHashes: [],
      expiresAt: refreshExpiresAt,
    });
    const accessToken = accessTokenIssuer(
      user._id,
      session._id,
      config,
      revision,
    );
    const csrfToken = csrfTokenFactory(String(session._id), config.jwtSecret);

    await session.save();

    return {
      user: serializeUser(user),
      accessToken,
      refreshToken,
      csrfToken,
      refreshExpiresAt,
    };
  }

  async function registerUser(input) {
    const parsed = createUserSchema.safeParse(input);
    if (!parsed.success) {
      throw badRequest("Invalid registration details.");
    }

    const passwordHash = await passwordHasher(parsed.data.password);
    const user = new UserModel({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
    });

    try {
      await user.save();
    } catch (error) {
      if (error?.code === 11000) {
        throw new AuthError(
          409,
          "An account with this email already exists.",
        );
      }
      if (error?.name === "ValidationError") {
        throw badRequest("Invalid registration details.");
      }
      throw error;
    }

    return serializeUser(user);
  }

  async function loginUser(input) {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) {
      throw badRequest("Invalid login request.");
    }

    const config = getConfig();
    const userQuery = UserModel.findOne({ email: parsed.data.email });
    const user = await select(userQuery, "+passwordHash +authRevision");
    const passwordMatches = await passwordComparer(
      parsed.data.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (
      !user ||
      user.status !== "ACTIVE" ||
      !passwordMatches
    ) {
      throw invalidCredentials();
    }

    return createSession(user, config);
  }

  async function refreshSession({
    refreshToken,
    csrfCookie,
    csrfHeader,
    origin,
  }) {
    const config = getConfig();
    if (typeof refreshToken !== "string" || !refreshToken) {
      throw unauthorized("Refresh session is invalid.");
    }

    const presentedHash = refreshTokenHasher(refreshToken);
    const session = await findSessionByRefreshHash(presentedHash);
    if (!session) {
      throw unauthorized("Refresh session is invalid.");
    }

    assertCsrf({
      sessionId: session._id,
      csrfCookie,
      csrfHeader,
      origin,
      config,
    });

    const usedHashes = session.usedRefreshTokenHashes;
    if (
      !SHA256_HASH_PATTERN.test(session.refreshTokenHash ?? "") ||
      !Array.isArray(usedHashes) ||
      usedHashes.some((hash) => !SHA256_HASH_PATTERN.test(hash))
    ) {
      await revokeSessionFamily(session.familyId);
      throw unauthorized("Refresh session is invalid.");
    }

    const isReused =
      session.refreshTokenHash !== presentedHash ||
      session.usedRefreshTokenHashes?.includes(presentedHash);
    if (isReused) {
      await revokeSessionFamily(session.familyId);
      throw unauthorized("Refresh session is invalid.");
    }

    const currentTime = now();
    if (
      session.revokedAt ||
      !(session.expiresAt instanceof Date) ||
      session.expiresAt <= currentTime
    ) {
      throw unauthorized("Refresh session is invalid.");
    }

    const user = await select(
      UserModel.findById(session.userId),
      "+authRevision",
    );
    const revision = getAuthRevision(user);
    if (
      !user ||
      user.status !== "ACTIVE" ||
      revision === null ||
      getAuthRevision(session) !== revision
    ) {
      await revokeSessionFamily(session.familyId);
      throw unauthorized("Refresh session is invalid.");
    }

    const nextRefreshToken = refreshTokenFactory();
    const nextRefreshHash = refreshTokenHasher(nextRefreshToken);
    const rotatedSession = await AuthSessionModel.findOneAndUpdate(
      {
        _id: session._id,
        refreshTokenHash: presentedHash,
        revokedAt: null,
        expiresAt: { $gt: currentTime },
      },
      {
        $set: {
          refreshTokenHash: nextRefreshHash,
          lastUsedAt: currentTime,
        },
        $addToSet: { usedRefreshTokenHashes: presentedHash },
      },
      { new: true, runValidators: true },
    );

    if (!rotatedSession) {
      const afterRace = await AuthSessionModel.findOne({
        _id: session._id,
        usedRefreshTokenHashes: presentedHash,
      });
      if (afterRace) {
        await revokeSessionFamily(session.familyId);
      }
      throw unauthorized("Refresh session is invalid.");
    }

    const [currentUser, currentSession] = await Promise.all([
      select(UserModel.findById(session.userId), "+authRevision"),
      AuthSessionModel.findOne({
        _id: session._id,
        revokedAt: null,
        expiresAt: { $gt: now() },
      }),
    ]);
    if (
      !currentUser ||
      currentUser.status !== "ACTIVE" ||
      getAuthRevision(currentUser) !== revision ||
      !currentSession ||
      getAuthRevision(currentSession) !== revision
    ) {
      await revokeSession(session._id);
      throw unauthorized("Refresh session is invalid.");
    }

    const accessToken = accessTokenIssuer(
      currentUser._id,
      session._id,
      config,
      revision,
    );

    return {
      user: serializeUser(currentUser),
      accessToken,
      refreshToken: nextRefreshToken,
      refreshExpiresAt: session.expiresAt,
    };
  }

  async function revokeSession(sessionId) {
    await AuthSessionModel.updateOne(
      { _id: sessionId, revokedAt: null },
      { $set: { revokedAt: now() } },
    );
  }

  async function logoutUser({
    accessToken,
    refreshToken,
    csrfCookie,
    csrfHeader,
    origin,
  }) {
    const config = getConfig();
    if (origin !== config.clientUrl) {
      throw forbidden();
    }

    let session;
    if (typeof accessToken === "string" && accessToken) {
      try {
        const claims = accessTokenVerifier(accessToken, config, {
          ignoreExpiration: true,
        });
        if (claims.sid) {
          session = await select(
            AuthSessionModel.findById(claims.sid),
            "+refreshTokenHash +usedRefreshTokenHashes",
          );
        }
      } catch (error) {
        if (
          [
            "JsonWebTokenError",
            "TokenExpiredError",
            "NotBeforeError",
          ].includes(error?.name)
        ) {
          session = null;
        } else {
          throw error;
        }
      }
    }

    if (!session && typeof refreshToken === "string" && refreshToken) {
      session = await findSessionByRefreshHash(refreshTokenHasher(refreshToken));
    }

    if (
      session &&
      !session.revokedAt &&
      csrfTokenVerifier({
        sessionId: String(session._id),
        cookieToken: csrfCookie,
        headerToken: csrfHeader,
        secret: config.jwtSecret,
      })
    ) {
      await revokeSession(session._id);
    }

    return { success: true };
  }

  async function getCurrentUser(userId) {
    const user = await UserModel.findById(userId);
    if (!user || user.status !== "ACTIVE") {
      throw unauthorized();
    }
    return serializeUser(user);
  }

  async function revokeAllSessions(userId, options = {}) {
    const result = await AuthSessionModel.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: now() } },
      options,
    );
    return result.modifiedCount;
  }

  async function changePassword(userId, input) {
    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
      throw badRequest("Invalid password-change request.");
    }

    const userQuery = UserModel.findById(userId);
    const user = await select(userQuery, "+passwordHash +authRevision");
    if (
      !user ||
      user.status !== "ACTIVE" ||
      !(await passwordComparer(
        parsed.data.currentPassword,
        user.passwordHash,
      ))
    ) {
      throw unauthorized("Current password is incorrect.");
    }

    const passwordHash = await passwordHasher(parsed.data.newPassword);
    const revision = getAuthRevision(user);
    if (revision === null || revision === Number.MAX_SAFE_INTEGER) {
      throw serviceUnavailable("Authentication state is unavailable.");
    }

    const filter = revisionFilter(userId, revision);
    const update = {
      $set: { passwordHash },
      $inc: { authRevision: 1 },
    };
    const revoke = () => revokeAllSessions(userId);
    const transactionSession = await mongooseInstance.startSession();
    let transactionUnavailable = false;
    let transactionCommitted = false;
    let transactionFailed = false;
    let transactionError;

    try {
      await transactionSession.withTransaction(async () => {
        const result = await UserModel.updateOne(filter, update, {
          runValidators: true,
          session: transactionSession,
        });
        if (!result.matchedCount) {
          throw unauthorized("Password change could not be completed.");
        }
        await revokeAllSessions(userId, { session: transactionSession });
      });
      transactionCommitted = true;
    } catch (error) {
      if (isUnsupportedTransaction(error)) {
        transactionUnavailable = true;
      } else {
        transactionFailed = true;
        transactionError = error;
      }
    }

    try {
      await transactionSession.endSession();
    } catch (error) {
      logger.error(
        "MongoDB client session cleanup failed after password change:",
        error instanceof Error ? error.name : "UnknownError",
      );
    }

    if (transactionCommitted) {
      return { success: true };
    }
    if (transactionFailed) {
      throw transactionError;
    }

    if (transactionUnavailable) {
      const result = await UserModel.updateOne(filter, update, {
        runValidators: true,
      });
      if (!result.matchedCount) {
        throw unauthorized("Password change could not be completed.");
      }
      try {
        await revoke();
      } catch (error) {
        const cleanupError = serviceUnavailable(
          "Password changed, but session cleanup failed. Please sign in again.",
        );
        cleanupError.cause = error;
        cleanupError.authStateChanged = true;
        throw cleanupError;
      }
    }

    return { success: true };
  }

  async function issueCsrfToken(sessionId) {
    const config = getConfig();
    const session = await AuthSessionModel.findOne({
      _id: sessionId,
      revokedAt: null,
      expiresAt: { $gt: now() },
    });
    if (!session) {
      throw unauthorized();
    }
    return {
      csrfToken: csrfTokenFactory(String(session._id), config.jwtSecret),
      refreshExpiresAt: session.expiresAt,
    };
  }

  return Object.freeze({
    registerUser,
    loginUser,
    refreshSession,
    logoutUser,
    getCurrentUser,
    changePassword,
    revokeAllSessions,
    revokeSession,
    issueCsrfToken,
  });
}

const authService = createAuthService();
export const {
  registerUser,
  loginUser,
  refreshSession,
  logoutUser,
  getCurrentUser,
  changePassword,
  revokeAllSessions,
  revokeSession,
  issueCsrfToken,
} = authService;

