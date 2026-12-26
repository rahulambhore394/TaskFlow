import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { clearCsrfToken, setAuthHandlers } from "../services/api.js";
import * as authService from "../services/auth.service.js";
import { getErrorMessage } from "../utils/errors.js";

export const AuthContext = createContext(null);

export const AUTH_STATUSES = Object.freeze({
  LOADING: "loading",
  AUTHENTICATED: "authenticated",
  UNAUTHENTICATED: "unauthenticated",
});

export function AuthProvider({ children, service = authService }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(AUTH_STATUSES.LOADING);
  const [sessionError, setSessionError] = useState(null);

  const clearAuthenticatedState = useCallback(() => {
    clearCsrfToken();
    setUser(null);
    setStatus(AUTH_STATUSES.UNAUTHENTICATED);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setAuthHandlers({
      onSessionRefreshed: (refreshedUser) => {
        if (refreshedUser) {
          setUser(refreshedUser);
          setStatus(AUTH_STATUSES.AUTHENTICATED);
          setSessionError(null);
        }
      },
      onSessionExpired: () => {
        clearAuthenticatedState();
      },
    });
    return () => {
      setAuthHandlers({});
    };
  }, [clearAuthenticatedState]);

  useEffect(() => {
    let active = true;

    async function recoverSession() {
      try {
        await service.bootstrapCsrf();
        const currentUser = await service.getCurrentUser();
        if (!active) return;

        if (currentUser) {
          setUser(currentUser);
          setStatus(AUTH_STATUSES.AUTHENTICATED);
          setSessionError(null);
        } else {
          clearCsrfToken();
          setUser(null);
          setStatus(AUTH_STATUSES.UNAUTHENTICATED);
        }
      } catch (error) {
        if (!active) return;
        clearCsrfToken();
        setUser(null);
        setStatus(AUTH_STATUSES.UNAUTHENTICATED);
        // 401 is the expected state for an unauthenticated visitor.
        if (error?.status !== 401) {
          setSessionError(getErrorMessage(error, null));
        }
      }
    }

    recoverSession();

    return () => {
      active = false;
    };
  }, [service]);

  const login = useCallback(
    async (credentials) => {
      const authenticatedUser = await service.login(credentials);
      queryClient.clear();
      setUser(authenticatedUser);
      setStatus(AUTH_STATUSES.AUTHENTICATED);
      setSessionError(null);
      return authenticatedUser;
    },
    [queryClient, service],
  );

  const register = useCallback(
    async (payload) => {
      return service.register(payload);
    },
    [service],
  );

  const logout = useCallback(async () => {
    try {
      await service.logout();
    } finally {
      clearAuthenticatedState();
      setSessionError(null);
    }
  }, [clearAuthenticatedState, service]);

  const refreshSession = useCallback(async () => {
    try {
      const refreshedUser = await service.refreshSession();
      if (refreshedUser) {
        setUser(refreshedUser);
        setStatus(AUTH_STATUSES.AUTHENTICATED);
        setSessionError(null);
      }
      return refreshedUser;
    } catch (error) {
      clearAuthenticatedState();
      throw error;
    }
  }, [clearAuthenticatedState, service]);

  const value = useMemo(
    () => ({
      user,
      status,
      sessionError,
      isLoading: status === AUTH_STATUSES.LOADING,
      isAuthenticated: status === AUTH_STATUSES.AUTHENTICATED && Boolean(user),
      login,
      register,
      logout,
      refreshSession,
    }),
    [user, status, sessionError, login, register, logout, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default AuthProvider;
