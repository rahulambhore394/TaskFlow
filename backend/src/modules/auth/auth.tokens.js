import jwt from "jsonwebtoken";

export function issueAccessToken(userId, sessionId, config, authRevision = 0) {
  return jwt.sign(
    { sid: String(sessionId), ver: authRevision },
    config.jwtSecret,
    {
      algorithm: "HS256",
      audience: config.jwtAudience,
      expiresIn: config.jwtExpiresIn,
      issuer: config.jwtIssuer,
      subject: String(userId),
    },
  );
}

export function verifyAccessToken(token, config, { ignoreExpiration = false } = {}) {
  return jwt.verify(token, config.jwtSecret, {
    algorithms: ["HS256"],
    audience: config.jwtAudience,
    ignoreExpiration,
    issuer: config.jwtIssuer,
  });
}
