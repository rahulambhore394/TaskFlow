import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuth.js";
import AuthLayout from "../../layouts/AuthLayout.jsx";
import RegisterForm from "../../components/forms/RegisterForm.jsx";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  async function handleRegister(payload) {
    const user = await register(payload);
    toast.success("Account created! Please sign in to continue.");
    navigate("/login", {
      replace: true,
      state: {
        email: user?.email || payload.email,
        message: "Account created successfully. Please sign in to continue.",
      },
    });
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Set up your TaskFlow profile to get started."
      footer={
        <>
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <RegisterForm onSubmit={handleRegister} />
    </AuthLayout>
  );
}
