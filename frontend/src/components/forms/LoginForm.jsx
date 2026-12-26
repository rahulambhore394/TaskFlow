import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema } from "../../schemas/auth.schema.js";
import { getErrorMessage } from "../../utils/errors.js";
import { Button, FormField, Input, PasswordInput } from "../ui/index.js";
import { ErrorState } from "../common/index.js";

export default function LoginForm({
  onSubmit,
  defaultEmail = "",
  infoMessage = null,
}) {
  const [serverError, setServerError] = useState(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: defaultEmail,
      password: "",
    },
  });

  async function submitHandler(values) {
    setServerError(null);
    try {
      await onSubmit({
        email: values.email.trim().toLowerCase(),
        password: values.password,
      });
    } catch (error) {
      setServerError(
        getErrorMessage(error, "Unable to sign in. Please try again."),
      );
    }
  }

  return (
    <form onSubmit={handleSubmit(submitHandler)} noValidate className="space-y-4">
      {infoMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
        >
          {infoMessage}
        </div>
      )}

      {serverError && <ErrorState compact message={serverError} />}

      <FormField
        id="login-email"
        label="Email address"
        error={errors.email?.message}
        required
      >
        <Input
          id="login-email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          error={Boolean(errors.email)}
          aria-describedby={errors.email ? "login-email-error" : undefined}
          disabled={isSubmitting}
          {...register("email")}
        />
      </FormField>

      <FormField
        id="login-password"
        label="Password"
        error={errors.password?.message}
        required
      >
        <PasswordInput
          id="login-password"
          autoComplete="current-password"
          placeholder="Enter your password"
          error={Boolean(errors.password)}
          aria-describedby={errors.password ? "login-password-error" : undefined}
          disabled={isSubmitting}
          {...register("password")}
        />
      </FormField>

      <div className="pt-1">
        <Button type="submit" fullWidth loading={isSubmitting} size="lg">
          {isSubmitting ? "Signing in..." : "Sign in"}
        </Button>
      </div>
    </form>
  );
}
