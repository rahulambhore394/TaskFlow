import api, {
  clearCsrfToken,
  getCsrfToken,
  refreshAuthSession,
  setCsrfToken,
} from "./api.js";

export async function register({ name, email, password }) {
  const response = await api.post(
    "/auth/register",
    { name, email, password },
    { _skipAuthRefresh: true },
  );
  return response.data?.data?.user;
}

export async function login({ email, password }) {
  const response = await api.post(
    "/auth/login",
    { email, password },
    { _skipAuthRefresh: true },
  );
  const { user, csrfToken } = response.data?.data ?? {};
  setCsrfToken(csrfToken);
  return user;
}

export async function bootstrapCsrf() {
  const response = await api.get("/auth/csrf", { _skipAuthRefresh: true });
  const csrfToken = response.data?.data?.csrfToken ?? null;
  setCsrfToken(csrfToken);
  return csrfToken;
}

export async function getCurrentUser() {
  const response = await api.get("/auth/me");
  return response.data?.data?.user ?? null;
}

export async function refreshSession() {
  return refreshAuthSession();
}

export async function logout() {
  try {
    let token = getCsrfToken();
    if (!token) {
      try {
        token = await bootstrapCsrf();
      } catch {
        // Session may already be expired; still clear local state cleanly.
      }
    }

    if (token) {
      await api.post(
        "/auth/logout",
        undefined,
        {
          headers: { "X-CSRF-Token": token },
          _skipAuthRefresh: true,
        },
      );
    }
  } finally {
    clearCsrfToken();
  }
}

export const authService = {
  register,
  login,
  bootstrapCsrf,
  getCurrentUser,
  refreshSession,
  logout,
};

export default authService;
