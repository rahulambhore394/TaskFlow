import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
} from "../../constants/domain.js";
import { taskFormSchema } from "../../schemas/task.schema.js";
import { getErrorMessage } from "../../utils/errors.js";
import { ErrorState } from "../common/index.js";
import { Button, FormField, Input, Modal } from "../ui/index.js";

function toInputDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

export default function TaskFormModal({
  open,
  mode = "create",
  initialTask = null,
  projectMembers = [],
  onClose,
  onSubmit,
  isSubmitting = false,
}) {
  const isEdit = mode === "edit";
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(taskFormSchema),
    defaultValues: {
      title: "",
      description: "",
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: "",
      startDate: "",
      dueDate: "",
    },
  });

  useEffect(() => {
    if (open) {
      reset({
        title: initialTask?.title ?? "",
        description: initialTask?.description ?? "",
        priority: initialTask?.priority ?? TASK_PRIORITIES.MEDIUM,
        assignedTo: initialTask?.assignedTo?.id ?? "",
        startDate: toInputDate(initialTask?.startDate),
        dueDate: toInputDate(initialTask?.dueDate),
      });
      setServerError(null);
    }
  }, [open, initialTask, reset]);

  async function submitHandler(values) {
    setServerError(null);
    try {
      await onSubmit({
        title: values.title.trim(),
        description: values.description?.trim() ?? "",
        priority: values.priority,
        assignedTo: values.assignedTo || null,
        startDate: values.startDate || (isEdit ? null : undefined),
        dueDate: values.dueDate || (isEdit ? null : undefined),
      });
    } catch (error) {
      setServerError(
        getErrorMessage(
          error,
          isEdit ? "Unable to update task." : "Unable to create task.",
        ),
      );
    }
  }

  return (
    <Modal
      open={open}
      onClose={isSubmitting ? undefined : onClose}
      title={isEdit ? "Edit task" : "Create task"}
      description={
        isEdit
          ? "Update task details, priority, schedule, or assignee."
          : "New tasks start in To Do status. Priority and assignee updates apply via their dedicated backend endpoints."
      }
      className="max-w-lg"
    >
      <form onSubmit={handleSubmit(submitHandler)} noValidate className="space-y-4">
        {serverError && <ErrorState compact message={serverError} />}

        <FormField
          id="task-title"
          label="Title"
          error={errors.title?.message}
          required
        >
          <Input
            id="task-title"
            placeholder="Design onboarding checklist"
            error={Boolean(errors.title)}
            disabled={isSubmitting}
            {...register("title")}
          />
        </FormField>

        <FormField
          id="task-description"
          label="Description"
          error={errors.description?.message}
        >
          <textarea
            id="task-description"
            rows={3}
            disabled={isSubmitting}
            placeholder="Add context, acceptance criteria, or notes..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
            {...register("description")}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="task-priority"
            label="Priority"
            error={errors.priority?.message}
          >
            <select
              id="task-priority"
              disabled={isSubmitting}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
              {...register("priority")}
            >
              {Object.values(TASK_PRIORITIES).map((priority) => (
                <option key={priority} value={priority}>
                  {TASK_PRIORITY_LABELS[priority]}
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            id="task-assignee"
            label="Assignee"
            hint="Active project members only."
            error={errors.assignedTo?.message}
          >
            <select
              id="task-assignee"
              disabled={isSubmitting}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
              {...register("assignedTo")}
            >
              <option value="">Unassigned</option>
              {projectMembers
                .filter((member) => member.user?.id)
                .map((member) => (
                  <option key={member.user.id} value={member.user.id}>
                    {member.user.name}
                  </option>
                ))}
            </select>
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="task-start-date"
            label="Start date"
            error={errors.startDate?.message}
          >
            <Input
              id="task-start-date"
              type="date"
              error={Boolean(errors.startDate)}
              disabled={isSubmitting}
              {...register("startDate")}
            />
          </FormField>

          <FormField
            id="task-due-date"
            label="Due date"
            error={errors.dueDate?.message}
          >
            <Input
              id="task-due-date"
              type="date"
              error={Boolean(errors.dueDate)}
              disabled={isSubmitting}
              {...register("dueDate")}
            />
          </FormField>
        </div>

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
            {isSubmitting
              ? isEdit
                ? "Saving..."
                : "Creating..."
              : isEdit
                ? "Save changes"
                : "Create task"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
