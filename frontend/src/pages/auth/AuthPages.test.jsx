import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";
import App from "../../App.jsx";
import { ApiError } from "../../utils/errors.js";

function makeAuthService(overrides = {}) {
  return {
    bootstrapCsrf: vi.fn(async () => {
      throw new ApiError("Unauthorized", { status: 401 });
    }),
    getCurrentUser: vi.fn(async () => null),
    login: vi.fn(async () => ({ id: "u1", name: "Sam Lee", email: "sam@example.com" })),
    register: vi.fn(async () => ({ id: "u1", name: "Sam Lee", email: "sam@example.com" })),
    logout: vi.fn(async () => {}),
    refreshSession: vi.fn(async () => null),
    ...overrides,
  };
}

function renderWithAuth(initialPath, authService) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <App authService={authService} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Authentication pages", () => {
  test("renders login form, validates inputs, toggles password visibility, and shows link to register", async () => {
    const authService = makeAuthService();
    renderWithAuth("/login", authService);

    expect(
      await screen.findByRole("heading", { name: "Sign in to TaskFlow" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Create an account/i }),
    ).toHaveAttribute("href", "/register");

    const passwordInput = screen.getByLabelText(/^Password/i);
    expect(passwordInput).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(passwordInput).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(passwordInput).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Email is required.")).toBeInTheDocument();
    expect(await screen.findByText("Password is required.")).toBeInTheDocument();
    expect(authService.login).not.toHaveBeenCalled();
  });

  test("handles failed and successful login flows", async () => {
    const failingService = makeAuthService({
      login: vi.fn(async () => {
        throw new ApiError("Invalid email or password.", { status: 401 });
      }),
    });
    const { unmount } = renderWithAuth("/login", failingService);

    fireEvent.change(await screen.findByLabelText(/Email address/i), {
      target: { value: "sam@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText("Invalid email or password."),
    ).toBeInTheDocument();
    unmount();

    const successService = makeAuthService();
    renderWithAuth("/login", successService);

    fireEvent.change(await screen.findByLabelText(/Email address/i), {
      target: { value: "sam@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: "super-secure-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByRole("heading", { name: "Welcome to TaskFlow" }),
    ).toBeInTheDocument();
    expect(successService.login).toHaveBeenCalledWith({
      email: "sam@example.com",
      password: "super-secure-password",
    });
  });

  test("renders register form, validates rules matching backend, and redirects to login on success", async () => {
    const authService = makeAuthService();
    renderWithAuth("/register", authService);

    expect(
      await screen.findByRole("heading", { name: "Create your account" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );

    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: "Sam Lee" },
    });
    fireEvent.change(screen.getByLabelText(/Work email/i), {
      target: { value: "sam@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: "short" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: "different" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText("Password must be at least 12 characters long."),
    ).toBeInTheDocument();
    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();
    expect(authService.register).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: "StrongPassword123!" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: "StrongPassword123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Sign in to TaskFlow" }),
      ).toBeInTheDocument();
    });
    expect(authService.register).toHaveBeenCalledWith({
      name: "Sam Lee",
      email: "sam@example.com",
      password: "StrongPassword123!",
    });
    expect(authService.login).not.toHaveBeenCalled();
  });
});
