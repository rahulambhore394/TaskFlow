import "dotenv/config";
import { z } from "zod";
import { isIP } from "node:net";

const nodeEnvSchema = z.enum(["development", "test", "production"]);
const durationPattern = /^[1-9]\d*(?:ms|s|m|h|d|w|y)$/i;

const mongoUriSchema = z
  .string()
  .trim()
  .refine(
    (value) => /^mongodb(?:\+srv)?:\/\/[^/?#\s]+(?:[/?#]|$)/i.test(value),
    "MONGODB_URI must be a MongoDB connection string starting with mongodb:// or mongodb+srv://",
  );

const placeholderSecretPattern =
  /^(?:change(?:me|[-_ ]?this)?|replace(?:me|[-_ ]?this)?|your[-_ ]?(?:jwt[-_ ]?)?secret|secret|password|test(?:[-_ ]?secret)?|placeholder)$/i;

export function validateClientUrl(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error("Invalid CLIENT_URL. A non-empty HTTP or HTTPS URL is required.");
  }

  const input = value.trim();
  const originParts = input.match(/^https?:\/\/([^/?#]*)(.*)$/i);
  if (!originParts || !originParts[1]) {
    throw new Error("Invalid CLIENT_URL. Expected a valid HTTP or HTTPS origin.");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(input);
  } catch {
    throw new Error("Invalid CLIENT_URL. Expected a valid HTTP or HTTPS URL.");
  }

  if (
    !["http:", "https:"].includes(parsedUrl.protocol) ||
    !parsedUrl.hostname
  ) {
    throw new Error(
      "Invalid CLIENT_URL. Expected a URL with an HTTP or HTTPS protocol and hostname.",
    );
  }

  const [, authority, suffix] = originParts;
  if (parsedUrl.username || parsedUrl.password || authority.includes("@")) {
    throw new Error("Invalid CLIENT_URL. Credentials are not allowed.");
  }
  if (
    parsedUrl.pathname !== "/" ||
    parsedUrl.search ||
    parsedUrl.hash ||
    (suffix !== "" && suffix !== "/")
  ) {
    throw new Error(
      "Invalid CLIENT_URL. Only an HTTP or HTTPS origin is allowed; paths, queries, and fragments are not permitted.",
    );
  }

  const hostname = parsedUrl.hostname;
  const ipHostname = hostname.startsWith("[")
    ? hostname.slice(1, -1)
    : hostname;
  if (!isIP(ipHostname)) {
    const domain = hostname.endsWith(".") ? hostname.slice(0, -1) : hostname;
    const labels = domain.split(".");
    const validHostname =
      domain.length <= 253 &&
      labels.every(
        (label) =>
          label.length > 0 &&
          label.length <= 63 &&
          /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label),
      );
    if (!validHostname) {
      throw new Error("Invalid CLIENT_URL. The hostname is malformed.");
    }
  }

  return parsedUrl.origin;
}

function hasLowVariety(secret) {
  if (new Set(secret).size < 8) return true;

  for (let periodLength = 1; periodLength <= 16; periodLength += 1) {
    if (
      secret.length % periodLength === 0 &&
      secret ===
        secret
          .slice(0, periodLength)
          .repeat(secret.length / periodLength)
    ) {
      return true;
    }
  }

  return false;
}

export function validateEnv(source = process.env) {
  const nodeEnv = source.NODE_ENV || "development";
  const port = source.PORT || "5000";

  const nodeEnvResult = nodeEnvSchema.safeParse(nodeEnv);
  if (!nodeEnvResult.success) {
    throw new Error(
      "Invalid NODE_ENV. Expected one of: development, test, production.",
    );
  }

  const portNumber = Number(port);
  if (!/^\d+$/.test(String(port)) || portNumber < 1 || portNumber > 65535) {
    throw new Error("Invalid PORT. Expected a valid TCP port from 1 to 65535.");
  }

  const mongoUri =
    typeof source.MONGODB_URI === "string" && source.MONGODB_URI.trim()
      ? source.MONGODB_URI.trim()
      : undefined;

  if (mongoUri) {
    const mongoUriResult = mongoUriSchema.safeParse(mongoUri);
    if (!mongoUriResult.success) {
      throw new Error(mongoUriResult.error.issues[0].message);
    }
  } else if (nodeEnv === "production") {
    throw new Error("MONGODB_URI is required when NODE_ENV=production.");
  }

  const jwtSecret =
    typeof source.JWT_SECRET === "string" && source.JWT_SECRET.trim()
      ? source.JWT_SECRET
      : undefined;
  if (!jwtSecret && nodeEnv === "production") {
    throw new Error("JWT_SECRET is required when NODE_ENV=production.");
  }
  if (nodeEnv === "production" && jwtSecret) {
    const normalizedSecret = jwtSecret.trim();
    if (normalizedSecret.length < 32) {
      throw new Error(
        "JWT_SECRET must be at least 32 characters in production.",
      );
    }
    if (
      hasLowVariety(normalizedSecret) ||
      placeholderSecretPattern.test(normalizedSecret) ||
      /(?:placeholder|change[-_ ]?me|replace[-_ ]?me|your[-_ ]?secret)/i.test(
        jwtSecret,
      )
    ) {
      throw new Error(
        "JWT_SECRET must not be a placeholder or low-variety value in production.",
      );
    }
  }

  const jwtExpiresIn =
    source.JWT_EXPIRES_IN === undefined ? "15m" : source.JWT_EXPIRES_IN;
  if (
    typeof jwtExpiresIn !== "string" ||
    !durationPattern.test(jwtExpiresIn.trim())
  ) {
    throw new Error(
      "Invalid JWT_EXPIRES_IN. Use a positive duration with a unit, such as 15m or 7d.",
    );
  }

  const refreshTokenExpiresIn =
    source.REFRESH_TOKEN_EXPIRES_IN === undefined
      ? "7d"
      : source.REFRESH_TOKEN_EXPIRES_IN;
  if (
    typeof refreshTokenExpiresIn !== "string" ||
    !durationPattern.test(refreshTokenExpiresIn.trim())
  ) {
    throw new Error(
      "Invalid REFRESH_TOKEN_EXPIRES_IN. Use a positive duration with a unit, such as 7d.",
    );
  }

  const workspaceInvitationExpiresIn =
    source.WORKSPACE_INVITATION_EXPIRES_IN === undefined
      ? "7d"
      : source.WORKSPACE_INVITATION_EXPIRES_IN;
  if (
    typeof workspaceInvitationExpiresIn !== "string" ||
    !durationPattern.test(workspaceInvitationExpiresIn.trim())
  ) {
    throw new Error(
      "Invalid WORKSPACE_INVITATION_EXPIRES_IN. Use a positive duration with a unit, such as 7d.",
    );
  }

  const jwtIssuer = source.JWT_ISSUER || "taskflow-api";
  const jwtAudience = source.JWT_AUDIENCE || "taskflow-web";
  if (
    typeof jwtIssuer !== "string" ||
    !jwtIssuer.trim() ||
    typeof jwtAudience !== "string" ||
    !jwtAudience.trim()
  ) {
    throw new Error("JWT_ISSUER and JWT_AUDIENCE must be non-empty strings.");
  }

  const clientUrl = validateClientUrl(
    source.CLIENT_URL === undefined ? "http://localhost:5173" : source.CLIENT_URL,
  );

  return Object.freeze({
    port: portNumber,
    nodeEnv,
    mongoUri,
    jwtSecret,
    jwtExpiresIn: jwtExpiresIn.trim(),
    refreshTokenExpiresIn: refreshTokenExpiresIn.trim(),
    workspaceInvitationExpiresIn: workspaceInvitationExpiresIn.trim(),
    jwtIssuer: jwtIssuer.trim(),
    jwtAudience: jwtAudience.trim(),
    clientUrl,
  });
}

export function loadEnv(source = process.env) {
  return validateEnv(source);
}
