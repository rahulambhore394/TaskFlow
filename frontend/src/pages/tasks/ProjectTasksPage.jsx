import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ListTodo, Lock, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuth.js";
import { useProject, useProjectMembers } from "../../hooks/useProjects.js";
import {
  useAssignTask,
  useCreateTask,
  useDeleteTask,
  useTask,
  useTasks,
  useUpdateTask,
  useUpdateTaskStatus,
} from "../../hooks/useTasks.js";
import { useWorkspaceMembers } from "../../hooks/useWorkspaces.js";
import {
  PROJECT_STATUSES,
  TASK_PRIORITIES,
} from "../../constants/domain.js";
import { getErrorMessage } from "../../utils/errors.js";
import {
  canManageProjectTasks,
  canUpdateTaskStatus,
} from "../../utils/permissions.js";
import TaskBoard from "../../components/tasks/TaskBoard.jsx";
import TaskDetailModal from "../../components/tasks/TaskDetailModal.jsx";
import TaskFiltersBar from "../../components/tasks/TaskFiltersBar.jsx";
import TaskFormModal from "../../components/tasks/TaskFormModal.jsx";
import { EmptyState, ErrorState, PageLoader } from "../../components/common/index.js";
import { Button, Card } from "../../components/ui/index.js";

const DEFAULT_PAGE_SIZE = 30;

export default function ProjectTasksPage() {
  const { workspaceId, projectId } = useParams();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = {
    search: searchParams.get("search") ?? "",
    status: searchParams.get("status") ?? "",
    priority: searchParams.get("priority") ?? "",
    assignedTo: searchParams.get("assignedTo") ?? "",
    sortBy: searchParams.get("sortBy") ?? "createdAt",
    sortOrder: searchParams.get("sortOrder") ?? "desc",
    page: Math.max(1, Number(searchParams.get("page")) || 1),
    limit: DEFAULT_PAGE_SIZE,
  };

  const projectQuery = useProject(workspaceId, projectId);
  const projectMembersQuery = useProjectMembers(workspaceId, projectId);
  const workspaceMembersQuery = useWorkspaceMembers(workspaceId);

  const project = projectQuery.data;
  const isArchived = project?.status === PROJECT_STATUSES.ARCHIVED;

  const tasksQuery = useTasks(workspaceId, projectId, filters, {
    enabled: Boolean(project) && !isArchived,
  });

  const createTask = useCreateTask(workspaceId, projectId);
  const updateTask = useUpdateTask(workspaceId, projectId);
  const updateStatus = useUpdateTaskStatus(workspaceId, projectId);
  const assignTask = useAssignTask(workspaceId, projectId);
  const deleteTask = useDeleteTask(workspaceId, projectId);

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [editingTask, setEditingTask] = useState(null);
  const [updatingStatusTaskId, setUpdatingStatusTaskId] = useState(null);

  const selectedTaskDetailQuery = useTask(
    workspaceId,
    projectId,
    isArchived ? null : selectedTaskId,
  );

  function updateFilters(patch) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === null || value === "") {
        next.delete(key);
      } else {
        next.set(key, String(value));
      }
    }
    if (!Object.hasOwn(patch, "page")) {
      next.delete("page");
    }
    setSearchParams(next, { replace: true });
  }

  function resetFilters() {
    setSearchParams({}, { replace: true });
  }

  if (projectQuery.isLoading) {
    return <PageLoader message="Loading project tasks..." />;
  }

  if (projectQuery.isError || !project) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorState
          title="Project unavailable"
          message={getErrorMessage(
            projectQuery.error,
            "This project does not exist or you do not have access.",
          )}
          action={
            <Link to={`/workspaces/${workspaceId}/projects`}>
              <Button variant="secondary">Back to projects</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const workspaceRole =
    (workspaceMembersQuery.data ?? []).find((m) => m.user?.id === user?.id)
      ?.role ?? null;
  const projectMembers = projectMembersQuery.data ?? [];
  const projectMembership =
    projectMembers.find((m) => m.user?.id === user?.id) ?? null;

  const allowManage = canManageProjectTasks(
    workspaceRole,
    projectMembership,
    project,
    user?.id,
  );

  const tasks = tasksQuery.data?.tasks ?? [];
  const pagination = tasksQuery.data?.pagination ?? {
    page: 1,
    limit: DEFAULT_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  };

  const selectedTask =
    selectedTaskDetailQuery.data ??
    tasks.find((task) => task.id === selectedTaskId) ??
    null;

  async function handleCreateTask(values) {
    const created = await createTask.mutateAsync({
      title: values.title,
      description: values.description,
      startDate: values.startDate,
      dueDate: values.dueDate,
    });

    const followUpWarnings = [];
    if (created?.id) {
      if (values.priority && values.priority !== TASK_PRIORITIES.MEDIUM) {
        try {
          await updateTask.mutateAsync({
            taskId: created.id,
            values: { priority: values.priority },
          });
        } catch (error) {
          followUpWarnings.push(
            `priority (${getErrorMessage(error, "failed")})`,
          );
        }
      }
      if (values.assignedTo) {
        try {
          await assignTask.mutateAsync({
            taskId: created.id,
            assignedTo: values.assignedTo,
          });
        } catch (error) {
          followUpWarnings.push(
            `assignee (${getErrorMessage(error, "failed")})`,
          );
        }
      }
    }

    setCreateOpen(false);
    if (followUpWarnings.length > 0) {
      toast.warning(
        `Task created, but updating ${followUpWarnings.join(" and ")} failed. You can adjust it in task details.`,
      );
    } else {
      toast.success("Task created.");
    }
  }

  async function handleEditTask(values) {
    if (!editingTask) return;

    await updateTask.mutateAsync({
      taskId: editingTask.id,
      values: {
        title: values.title,
        description: values.description,
        priority: values.priority,
        startDate: values.startDate,
        dueDate: values.dueDate,
      },
    });

    const previousAssignee = editingTask.assignedTo?.id ?? null;
    const nextAssignee = values.assignedTo ?? null;
    if (previousAssignee !== nextAssignee) {
      await assignTask.mutateAsync({
        taskId: editingTask.id,
        assignedTo: nextAssignee,
      });
    }

    toast.success("Task updated.");
    setEditingTask(null);
  }

  async function handleStatusChange(taskId, status) {
    setUpdatingStatusTaskId(taskId);
    try {
      await updateStatus.mutateAsync({ taskId, status });
      toast.success("Task status updated.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to update task status."));
    } finally {
      setUpdatingStatusTaskId(null);
    }
  }

  async function handleAssignChange(taskId, assignedTo) {
    try {
      await assignTask.mutateAsync({ taskId, assignedTo });
      toast.success(assignedTo ? "Task assignee updated." : "Task unassigned.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to update assignee."));
    }
  }

  async function handleDeleteTask(taskId) {
    try {
      await deleteTask.mutateAsync(taskId);
      toast.success("Task deleted.");
      setSelectedTaskId(null);
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to delete task."));
    }
  }

  const checkCanUpdateStatus = (task) =>
    canUpdateTaskStatus(
      workspaceRole,
      projectMembership,
      project,
      user?.id,
      task,
    );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to={`/workspaces/${workspaceId}/projects/${projectId}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to {project.name}
      </Link>

      <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-slate-500">{project.name}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Tasks
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Track work across To Do, In Progress, and Completed columns.
          </p>
        </div>

        {allowManage && !isArchived && (
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New task
          </Button>
        )}
      </div>

      {isArchived ? (
        <Card padding="lg" className="mt-6 border-amber-200 bg-amber-50/50">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                Archived project — read-only
              </h2>
              <p className="mt-1 text-sm text-amber-900">
                Tasks cannot be viewed or modified through the task API while
                this project is archived.
              </p>
            </div>
          </div>
        </Card>
      ) : (
        <div className="mt-6 space-y-5">
          <TaskFiltersBar
            filters={filters}
            projectMembers={projectMembers}
            onChange={updateFilters}
            onReset={resetFilters}
          />

          {tasksQuery.isError ? (
            <ErrorState
              title="Unable to load tasks"
              message={getErrorMessage(
                tasksQuery.error,
                "Please refresh and try again.",
              )}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => tasksQuery.refetch()}
                >
                  Try again
                </Button>
              }
            />
          ) : !tasksQuery.isLoading && tasks.length === 0 ? (
            <Card padding="lg">
              <EmptyState
                icon={ListTodo}
                title={
                  filters.search || filters.status || filters.priority || filters.assignedTo
                    ? "No matching tasks"
                    : "No tasks yet"
                }
                description={
                  filters.search || filters.status || filters.priority || filters.assignedTo
                    ? "Adjust your search or filters to see other tasks."
                    : allowManage
                      ? "Create the first task to get this project moving."
                      : "Tasks assigned to this project will appear here."
                }
                action={
                  allowManage &&
                  !filters.search &&
                  !filters.status &&
                  !filters.priority &&
                  !filters.assignedTo ? (
                    <Button type="button" onClick={() => setCreateOpen(true)}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Create task
                    </Button>
                  ) : null
                }
              />
            </Card>
          ) : (
            <>
              <TaskBoard
                tasks={tasks}
                isLoading={tasksQuery.isLoading}
                canUpdateTask={checkCanUpdateStatus}
                updatingTaskId={updatingStatusTaskId}
                onSelectTask={(task) => setSelectedTaskId(task.id)}
                onStatusChange={handleStatusChange}
              />

              {pagination.totalPages > 1 && (
                <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                  <p className="text-xs text-slate-500">
                    Page {pagination.page} of {pagination.totalPages} ({pagination.total} tasks total — board columns reflect the current page)
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={filters.page <= 1}
                      onClick={() =>
                        updateFilters({ page: Math.max(1, filters.page - 1) })
                      }
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={filters.page >= pagination.totalPages}
                      onClick={() => updateFilters({ page: filters.page + 1 })}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <TaskFormModal
        open={createOpen}
        mode="create"
        projectMembers={projectMembers}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateTask}
        isSubmitting={
          createTask.isPending || updateTask.isPending || assignTask.isPending
        }
      />

      <TaskFormModal
        open={Boolean(editingTask)}
        mode="edit"
        initialTask={editingTask}
        projectMembers={projectMembers}
        onClose={() => setEditingTask(null)}
        onSubmit={handleEditTask}
        isSubmitting={updateTask.isPending || assignTask.isPending}
      />

      <TaskDetailModal
        open={Boolean(selectedTaskId) && !editingTask}
        task={selectedTask}
        workspaceId={workspaceId}
        projectId={projectId}
        currentUserId={user?.id}
        readOnly={isArchived}
        projectMembers={projectMembers}
        canManage={allowManage}
        canChangeStatus={
          selectedTask ? checkCanUpdateStatus(selectedTask) : false
        }
        isUpdatingStatus={updatingStatusTaskId === selectedTask?.id}
        isAssigning={assignTask.isPending}
        isDeleting={deleteTask.isPending}
        onClose={() => setSelectedTaskId(null)}
        onEdit={(task) => setEditingTask(task)}
        onStatusChange={handleStatusChange}
        onAssignChange={handleAssignChange}
        onDelete={handleDeleteTask}
      />
    </div>
  );
}
