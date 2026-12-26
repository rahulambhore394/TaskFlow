import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { getDatabaseStatus } from "./config/database.js";
import { validateClientUrl } from "./config/env.js";
import authRouter from "./modules/auth/auth.routes.js";
import projectRouter from "./modules/projects/project.routes.js";
import taskRouter from "./modules/tasks/task.routes.js";
import commentRouter from "./modules/comments/comment.routes.js";
import activityRouter from "./modules/activities/activity.routes.js";
import analyticsRouter from "./modules/analytics/analytics.routes.js";
import workspaceRouter, {
  invitationRouter,
} from "./modules/workspaces/workspace.routes.js";

export function createApp(
  configuredClientUrl = process.env.CLIENT_URL || "http://localhost:5173",
  {
    configuredAuthRouter = authRouter,
    configuredProjectRouter = projectRouter,
    configuredTaskRouter = taskRouter,
    configuredCommentRouter = commentRouter,
    configuredActivityRouter = activityRouter,
    configuredAnalyticsRouter = analyticsRouter,
    configuredWorkspaceRouter = workspaceRouter,
    configuredInvitationRouter = invitationRouter,
  } = {},
) {
  const clientUrl = validateClientUrl(configuredClientUrl);
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        callback(null, origin === clientUrl);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "10kb" }));
  app.use(express.urlencoded({ extended: true, limit: "10kb" }));
  app.use(cookieParser());

  app.get("/api/v1/health", (_request, response) => {
    response.status(200).json({
      success: true,
      message: "TaskFlow API is running",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/v1/health/ready", (_request, response) => {
    const databaseStatus = getDatabaseStatus();

    if (databaseStatus === "connected") {
      return response.status(200).json({
        success: true,
        status: "ready",
        database: "connected",
      });
    }

    return response.status(503).json({
      success: false,
      status: "not_ready",
      database: "disconnected",
    });
  });

  app.use("/api/v1/auth", configuredAuthRouter);
  app.use("/api/v1/workspaces", configuredAnalyticsRouter);
  app.use("/api/v1/workspaces", configuredActivityRouter);
  app.use(
    "/api/v1/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/comments",
    configuredCommentRouter,
  );
  app.use(
    "/api/v1/workspaces/:workspaceId/projects/:projectId/tasks",
    configuredTaskRouter,
  );
  app.use(
    "/api/v1/workspaces/:workspaceId/projects",
    configuredProjectRouter,
  );
  app.use("/api/v1/workspaces", configuredWorkspaceRouter);
  app.use("/api/v1/invitations", configuredInvitationRouter);

  app.use((request, _response, next) => {
    const error = new Error(
      `Not found: ${request.method} ${request.originalUrl}`,
    );
    error.statusCode = 404;
    next(error);
  });

  app.use((error, _request, response, _next) => {
    const statusCode = error.statusCode || 500;

    response.status(statusCode).json({
      success: false,
      message: statusCode === 500 ? "Internal server error" : error.message,
    });
  });

  return app;
}

const app = createApp();

export default app;
