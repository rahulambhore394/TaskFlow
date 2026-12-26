export class AuthError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
  }
}

export function badRequest(message = "Invalid request.") {
  return new AuthError(400, message);
}

export function unauthorized(message = "Authentication required.") {
  return new AuthError(401, message);
}

export function forbidden(message = "Request verification failed.") {
  return new AuthError(403, message);
}

export function serviceUnavailable(message = "Authentication is unavailable.") {
  return new AuthError(503, message);
}
