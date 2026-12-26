import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createWorkspaceSchema } from "../../schemas/workspace.schema.js";
import { getErrorMessage } from "../../utils/errors.js";
import { ErrorState } from "../common/index.js";
import { Button, FormField, Input, Modal } from "../ui/index.js";

export default function WorkspaceFormModal({
  open,
  onClose,
  onSubmit,
  isSubmitting = false,
}) {
  const [serverError, setServerError] = useState(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: "", description: "" },
  });

  useEffect(() => {
    if (!open) {
      reset({ name: "", description: "" });
      setServerError(null);
    }
  }, [open, reset]);

  async function submitHandler(values) {
    setServerError(null);
    try {
      await onSubmit({
        name: values.name.trim(),
        description: values.description?.trim() ?? "",
      });
      reset({ name: "", description: "" });
    } catch (error) {
      setServerError(
        getErrorMessage(error, "Unable to create workspace. Please try again."),
      );
    }
  }

  return (
    <Modal
      open={open}
      onClose={isSubmitting ? undefined : onClose}
      title="Create workspace"
      description="Organize related projects, members, and permissions under a single workspace."
    >
      <form onSubmit={handleSubmit(submitHandler)} noValidate className="space-y-4">
        {serverError && <ErrorState compact message={serverError} />}

        <FormField
          id="workspace-name"
          label="Workspace name"
          error={errors.name?.message}
          required
        >
          <Input
            id="workspace-name"
            placeholder="Product Engineering"
            error={Boolean(errors.name)}
            disabled={isSubmitting}
            {...register("name")}
          />
        </FormField>

        <FormField
          id="workspace-description"
          label="Description"
          hint="Optional summary shown to workspace members."
          error={errors.description?.message}
        >
          <textarea
            id="workspace-description"
            rows={3}
            disabled={isSubmitting}
            placeholder="What does this workspace manage?"
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
            {...register("description")}
          />
        </FormField>

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {isSubmitting ? "Creating..." : "Create workspace"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
