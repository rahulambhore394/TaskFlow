import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuth.js";
import AuthLayout from "../../layouts/AuthLayout.jsx";
import LoginForm from "../../components/forms/LoginForm.jsx";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const fromPath =
    typeof location.state?.from === "string" &&
    location.state.from.startsWith("/") &&
    !location.state.from.startsWith("//")
      ? location.state.from
      : "/";

  const defaultEmail =
    typeof location.state?.email === "string" ? location.state.email : "";
  const infoMessage =
    typeof location.state?.message === "string" ? location.state.message : null;

  async function handleLogin(credentials) {
    await login(credentials);
    toast.success("Welcome back to TaskFlow.");
    navigate(fromPath, { replace: true });
  }

  return (
    <AuthLayout
      title="Sign in to TaskFlow"
      subtitle="Enter your email and password to access your account."
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link
            to="/register"
            className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm
        onSubmit={handleLogin}
        defaultEmail={defaultEmail}
        infoMessage={infoMessage}
      />
    </AuthLayout>
  );
}
