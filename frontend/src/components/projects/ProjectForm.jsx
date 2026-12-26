import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUSES,
} from "../../constants/domain.js";
import {
  createProjectSchema,
  updateProjectSchema,
} from "../../schemas/project.schema.js";
import { getErrorMessage } from "../../utils/errors.js";
import { ErrorState } from "../common/index.js";
import { Button, FormField, Input } from "../ui/index.js";

function toInputDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

export default function ProjectForm({
  mode = "create",
  initialProject = null,
  onSubmit,
  onCancel,
  isSubmitting = false,
}) {
  const isEdit = mode === "edit";
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(isEdit ? updateProjectSchema : createProjectSchema),
    defaultValues: {
      name: initialProject?.name ?? "",
      description: initialProject?.description ?? "",
      ...(isEdit
        ? {
            status:
              initialProject?.status &&
              initialProject.status !== PROJECT_STATUSES.ARCHIVED
                ? initialProject.status
                : PROJECT_STATUSES.PLANNING,
          }
        : {}),
      startDate: toInputDate(initialProject?.startDate),
      dueDate: toInputDate(initialProject?.dueDate),
    },
  });

  async function submitHandler(values) {
    setServerError(null);
    try {
      await onSubmit({
        name: values.name.trim(),
        description: values.description?.trim() ?? "",
        ...(isEdit ? { status: values.status } : {}),
        startDate: values.startDate || (isEdit ? null : undefined),
        dueDate: values.dueDate || (isEdit ? null : undefined),
      });
    } catch (error) {
      setServerError(
        getErrorMessage(
          error,
          isEdit ? "Unable to update project." : "Unable to create project.",
        ),
      );
    }
  }

  return (
    <form onSubmit={handleSubmit(submitHandler)} noValidate className="space-y-4">
      {serverError && <ErrorState compact message={serverError} />}

      <FormField
        id="project-name"
        label="Project name"
        error={errors.name?.message}
        required
      >
        <Input
          id="project-name"
          placeholder="Q1 Website Redesign"
          error={Boolean(errors.name)}
          disabled={isSubmitting}
          {...register("name")}
        />
      </FormField>

      <FormField
        id="project-description"
        label="Description"
        error={errors.description?.message}
      >
        <textarea
          id="project-description"
          rows={3}
          disabled={isSubmitting}
          placeholder="Goals, scope, and key deliverables..."
          className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
          {...register("description")}
        />
      </FormField>

      {isEdit && (
        <FormField
          id="project-status"
          label="Status"
          hint="Use the Archive action below to archive a project."
          error={errors.status?.message}
          required
        >
          <select
            id="project-status"
            disabled={isSubmitting}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
            {...register("status")}
          >
            {[
              PROJECT_STATUSES.PLANNING,
              PROJECT_STATUSES.ACTIVE,
              PROJECT_STATUSES.COMPLETED,
            ].map((status) => (
              <option key={status} value={status}>
                {PROJECT_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </FormField>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="project-start-date"
          label="Start date"
          error={errors.startDate?.message}
        >
          <Input
            id="project-start-date"
            type="date"
            error={Boolean(errors.startDate)}
            disabled={isSubmitting}
            {...register("startDate")}
          />
        </FormField>

        <FormField
          id="project-due-date"
          label="Due date"
          error={errors.dueDate?.message}
        >
          <Input
            id="project-due-date"
            type="date"
            error={Boolean(errors.dueDate)}
            disabled={isSubmitting}
            {...register("dueDate")}
          />
        </FormField>
      </div>

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button
            type="button"
            variant="secondary"
            disabled={isSubmitting}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
        <Button type="submit" loading={isSubmitting}>
          {isSubmitting
            ? isEdit
              ? "Saving..."
              : "Creating..."
            : isEdit
              ? "Save changes"
              : "Create project"}
        </Button>
      </div>
    </form>
  );
}
