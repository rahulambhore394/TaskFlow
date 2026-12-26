import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";
import App from "../App.jsx";
import { AuthProvider } from "./AuthContext.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { ApiError } from "../utils/errors.js";

function StatusProbe() {
  const { user, status, isLoading, isAuthenticated, logout } = useAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="auth">{String(isAuthenticated)}</span>
      <span data-testid="user">{user?.email || "none"}</span>
      <button type="button" onClick={logout}>
        Trigger logout
      </button>
    </div>
  );
}

describe("AuthProvider and route guards", () => {
  test("shows loading state while restoring session and resolves authenticated user", async () => {
    let resolveCsrf;
    const service = {
      bootstrapCsrf: vi.fn(
        () => new Promise((resolve) => {
          resolveCsrf = resolve;
        }),
      ),
      getCurrentUser: vi.fn(async () => ({
        id: "u1",
        name: "Maya",
        email: "maya@example.com",
      })),
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(async () => {}),
      refreshSession: vi.fn(),
    };
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider service={service}>
          <StatusProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("status")).toHaveTextContent("loading");
    expect(screen.getByTestId("loading")).toHaveTextContent("true");

    resolveCsrf("csrf-token");

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    });
    expect(screen.getByTestId("auth")).toHaveTextContent("true");
    expect(screen.getByTestId("user")).toHaveTextContent("maya@example.com");
  });

  test("redirects authenticated users away from public auth routes", async () => {
    const service = {
      bootstrapCsrf: vi.fn(async () => "csrf-token"),
      getCurrentUser: vi.fn(async () => ({
        id: "u1",
        name: "Maya",
        email: "maya@example.com",
      })),
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(async () => {}),
      refreshSession: vi.fn(),
    };
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/login"]}>
          <App authService={service} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole("heading", { name: "Welcome to TaskFlow" }),
    ).toBeInTheDocument();
  });

  test("clears user state and TanStack Query cache on logout", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["workspaces"], [{ id: "w1" }]);

    const service = {
      bootstrapCsrf: vi.fn(async () => "csrf-token"),
      getCurrentUser: vi.fn(async () => ({
        id: "u1",
        name: "Maya",
        email: "maya@example.com",
      })),
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(async () => {}),
      refreshSession: vi.fn(),
    };

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider service={service}>
          <StatusProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("user")).toHaveTextContent("maya@example.com");
    });

    fireEvent.click(screen.getByRole("button", { name: "Trigger logout" }));

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated");
    });
    expect(screen.getByTestId("user")).toHaveTextContent("none");
    expect(service.logout).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(["workspaces"])).toBeUndefined();
  });

  test("handles failed session recovery gracefully without stale data", async () => {
    const service = {
      bootstrapCsrf: vi.fn(async () => {
        throw new ApiError("Server unavailable", { status: 503 });
      }),
      getCurrentUser: vi.fn(),
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
    };
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider service={service}>
          <StatusProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated");
    });
    expect(screen.getByTestId("user")).toHaveTextContent("none");
    expect(service.getCurrentUser).not.toHaveBeenCalled();
  });
});
