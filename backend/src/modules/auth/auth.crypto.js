import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function createRefreshToken() {
  return randomBytes(32).toString("base64url");
}

export function hashRefreshToken(refreshToken) {
  return createHash("sha256").update(refreshToken).digest("hex");
}

export function createCsrfToken(sessionId, secret) {
  const nonce = randomBytes(32).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(`taskflow-csrf-v1:${sessionId}:${nonce}`)
    .digest("base64url");
  return `${nonce}.${signature}`;
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export function verifyCsrfToken({
  sessionId,
  cookieToken,
  headerToken,
  secret,
}) {
  if (
    typeof cookieToken !== "string" ||
    typeof headerToken !== "string" ||
    !safeEqual(cookieToken, headerToken)
  ) {
    return false;
  }

  const [nonce, signature, ...extraParts] = cookieToken.split(".");
  if (
    !nonce ||
    !signature ||
    extraParts.length > 0 ||
    !/^[A-Za-z0-9_-]{43}$/.test(nonce) ||
    !/^[A-Za-z0-9_-]{43}$/.test(signature)
  ) {
    return false;
  }

  const expectedSignature = createHmac("sha256", secret)
    .update(`taskflow-csrf-v1:${sessionId}:${nonce}`)
    .digest("base64url");
  return safeEqual(signature, expectedSignature);
}
