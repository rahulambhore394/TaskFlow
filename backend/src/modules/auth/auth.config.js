import { loadEnv } from "../../config/env.js";
import { serviceUnavailable } from "./auth.errors.js";

export function getAuthConfig(configProvider = loadEnv) {
  let config;
  try {
    config = configProvider();
  } catch {
    throw serviceUnavailable();
  }

  if (!config.jwtSecret) {
    throw serviceUnavailable();
  }

  return config;
}
