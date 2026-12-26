const STATUS_MESSAGES = {
  400: "The request could not be processed. Please review your input and try again.",
  401: "Your session has expired or your credentials are invalid.",
  403: "You do not have permission to perform this action.",
  404: "The requested resource could not be found.",
  409: "This record conflicts with an existing item.",
  429: "Too many requests. Please wait a moment and try again.",
  500: "Something went wrong on the server. Please try again later.",
  503: "The service is temporarily unavailable. Please try again shortly.",
};

export class ApiError extends Error {
  constructor(message, { status = 0, code = "UNKNOWN_ERROR", isNetworkError = false } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.isNetworkError = isNetworkError;
  }
}

export function normalizeApiError(error) {
  if (error instanceof ApiError) {
    return error;
  }

  if (!error?.response) {
    const isTimeout = error?.code === "ECONNABORTED";
    return new ApiError(
      isTimeout
        ? "The request timed out. Please check your connection and try again."
        : "Unable to connect to the server. Please check your network and try again.",
      {
        status: 0,
        code: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        isNetworkError: true,
      },
    );
  }

  const { status, data } = error.response;
  const serverMessage =
    typeof data?.message === "string" && data.message.trim().length > 0
      ? data.message.trim()
      : null;

  // Never expose raw server error bodies for 5xx responses
  const message =
    status >= 500
      ? STATUS_MESSAGES[status] ?? STATUS_MESSAGES[500]
      : serverMessage ?? STATUS_MESSAGES[status] ?? "An unexpected error occurred.";

  return new ApiError(message, {
    status,
    code: status >= 500 ? "SERVER_ERROR" : `HTTP_${status}`,
    isNetworkError: false,
  });
}

export function getErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  if (error instanceof ApiError) return error.message;
  if (typeof error === "string" && error.trim()) return error.trim();
  if (typeof error?.message === "string" && error.message.trim()) {
    return error.message.trim();
  }
  return fallback;
}
