import express from "express";
import { rateLimit } from "express-rate-limit";
import { createAuthController } from "./auth.controller.js";
import { createAuthMiddleware } from "./auth.middleware.js";
import { loadEnv } from "../../config/env.js";

function createRateLimiter(limit, rateLimitStoreFactory) {
  const options = {
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        message: "Too many authentication requests. Try again later.",
      });
    },
  };
  if (rateLimitStoreFactory) {
    options.store = rateLimitStoreFactory();
  }
  return rateLimit(options);
}

export function createAuthRouter({
  service,
  middleware = createAuthMiddleware(),
  controller,
  configProvider = loadEnv,
  rateLimitStoreFactory,
} = {}) {
  if (
    rateLimitStoreFactory !== undefined &&
    typeof rateLimitStoreFactory !== "function"
  ) {
    throw new TypeError("rateLimitStoreFactory must be a function.");
  }

  const resolvedController =
    controller ?? createAuthController(service, configProvider);
  const router = express.Router();
  const limiter = (limit) =>
    createRateLimiter(limit, rateLimitStoreFactory);

  router.post(
    "/register",
    limiter(5),
    middleware.requireOrigin,
    resolvedController.register,
  );
  router.post(
    "/login",
    limiter(10),
    middleware.requireOrigin,
    resolvedController.login,
  );
  router.post(
    "/refresh",
    limiter(60),
    middleware.requireOrigin,
    resolvedController.refresh,
  );
  router.post(
    "/logout",
    limiter(20),
    middleware.requireOrigin,
    resolvedController.logout,
  );
  router.get("/me", middleware.authenticate, resolvedController.me);
  router.get("/csrf", middleware.csrfBootstrap, resolvedController.csrf);
  router.patch(
    "/change-password",
    limiter(5),
    middleware.authenticate,
    middleware.requireCsrf,
    resolvedController.changePassword,
  );

  return router;
}

const authRouter = createAuthRouter();
export default authRouter;
