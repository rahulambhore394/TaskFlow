import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";
import App from "./App.jsx";
import { ApiError } from "./utils/errors.js";

function createMockAuthService({ user = null } = {}) {
  return {
    bootstrapCsrf: vi.fn(async () => {
      if (!user) throw new ApiError("Unauthorized", { status: 401 });
      return "csrf-token-123";
    }),
    getCurrentUser: vi.fn(async () => user),
    login: vi.fn(async () => user),
    register: vi.fn(async () => user),
    logout: vi.fn(async () => {}),
    refreshSession: vi.fn(async () => user),
  };
}

function renderApp(initialEntries, authService) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <App authService={authService} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TaskFlow application", () => {
  test("renders the initial dashboard heading when authenticated", async () => {
    const authService = createMockAuthService({
      user: { id: "u1", name: "Jordan Patel", email: "jordan@example.com" },
    });

    renderApp(["/"], authService);

    expect(
      await screen.findByRole("heading", { name: "Welcome to TaskFlow" }),
    ).toBeInTheDocument();
  });

  test("redirects unauthenticated users from protected routes to login", async () => {
    const authService = createMockAuthService({ user: null });

    renderApp(["/"], authService);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Sign in to TaskFlow" }),
      ).toBeInTheDocument();
    });
  });

  test("renders the not-found page for an unknown route", async () => {
    const authService = createMockAuthService({ user: null });

    renderApp(["/unknown"], authService);

    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
  });

  test("renders the unauthorized page", async () => {
    const authService = createMockAuthService({ user: null });

    renderApp(["/unauthorized"], authService);

    expect(
      await screen.findByRole("heading", { name: "Unauthorized access" }),
    ).toBeInTheDocument();
  });
});
