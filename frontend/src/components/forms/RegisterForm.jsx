import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { registerSchema } from "../../schemas/auth.schema.js";
import { getErrorMessage } from "../../utils/errors.js";
import { Button, FormField, Input, PasswordInput } from "../ui/index.js";
import { ErrorState } from "../common/index.js";

export default function RegisterForm({ onSubmit }) {
  const [serverError, setServerError] = useState(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function submitHandler(values) {
    setServerError(null);
    try {
      await onSubmit({
        name: values.name.trim(),
        email: values.email.trim().toLowerCase(),
        password: values.password,
      });
    } catch (error) {
      setServerError(
        getErrorMessage(error, "Unable to create account. Please try again."),
      );
    }
  }

  return (
    <form onSubmit={handleSubmit(submitHandler)} noValidate className="space-y-4">
      {serverError && <ErrorState compact message={serverError} />}

      <FormField
        id="register-name"
        label="Full name"
        error={errors.name?.message}
        required
      >
        <Input
          id="register-name"
          type="text"
          autoComplete="name"
          placeholder="Jordan Patel"
          error={Boolean(errors.name)}
          aria-describedby={errors.name ? "register-name-error" : undefined}
          disabled={isSubmitting}
          {...register("name")}
        />
      </FormField>

      <FormField
        id="register-email"
        label="Work email"
        error={errors.email?.message}
        required
      >
        <Input
          id="register-email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          error={Boolean(errors.email)}
          aria-describedby={errors.email ? "register-email-error" : undefined}
          disabled={isSubmitting}
          {...register("email")}
        />
      </FormField>

      <FormField
        id="register-password"
        label="Password"
        hint="Use at least 12 characters."
        error={errors.password?.message}
        required
      >
        <PasswordInput
          id="register-password"
          autoComplete="new-password"
          placeholder="Create a strong password"
          error={Boolean(errors.password)}
          aria-describedby={
            errors.password ? "register-password-error" : "register-password-hint"
          }
          disabled={isSubmitting}
          {...register("password")}
        />
      </FormField>

      <FormField
        id="register-confirm-password"
        label="Confirm password"
        error={errors.confirmPassword?.message}
        required
      >
        <PasswordInput
          id="register-confirm-password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          error={Boolean(errors.confirmPassword)}
          aria-describedby={
            errors.confirmPassword ? "register-confirm-password-error" : undefined
          }
          disabled={isSubmitting}
          {...register("confirmPassword")}
        />
      </FormField>

      <div className="pt-1">
        <Button type="submit" fullWidth loading={isSubmitting} size="lg">
          {isSubmitting ? "Creating account..." : "Create account"}
        </Button>
      </div>
    </form>
  );
}
