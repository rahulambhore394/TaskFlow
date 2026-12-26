import bcrypt from "bcryptjs";
import { Buffer } from "node:buffer";

const BCRYPT_COST_FACTOR = 12;
const BCRYPT_MAX_INPUT_BYTES = 72;
const PASSWORD_MIN_LENGTH = 12;

function validatePassword(value, label = "Password", requireMinimumLength = false) {
  if (typeof value !== "string") {
    throw new TypeError(`${label} must be a string.`);
  }
  if (value.trim().length === 0) {
    throw new Error(`${label} must not be empty.`);
  }
  if (requireMinimumLength && value.length < PASSWORD_MIN_LENGTH) {
    throw new Error(
      `${label} must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
    );
  }
  if (Buffer.byteLength(value, "utf8") > BCRYPT_MAX_INPUT_BYTES) {
    throw new Error(
      `Password must not exceed ${BCRYPT_MAX_INPUT_BYTES} UTF-8 bytes.`,
    );
  }
}

export async function hashPassword(plainPassword) {
  validatePassword(plainPassword, "Password", true);
  return bcrypt.hash(plainPassword, BCRYPT_COST_FACTOR);
}

export async function comparePassword(plainPassword, passwordHash) {
  validatePassword(plainPassword);
  if (typeof passwordHash !== "string" || passwordHash.trim().length === 0) {
    throw new TypeError("Password hash must be a non-empty string.");
  }

  return bcrypt.compare(plainPassword, passwordHash);
}
