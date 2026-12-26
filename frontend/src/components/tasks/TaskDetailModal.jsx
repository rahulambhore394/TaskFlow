import { useEffect, useState } from "react";
import { Calendar, Clock, Pencil, Trash2, User } from "lucide-react";
import {
  TASK_PRIORITY_BADGE_VARIANTS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_BADGE_VARIANTS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
} from "../../constants/domain.js";
import { useTaskActivities } from "../../hooks/useActivities.js";
import ActivityTimeline from "../activity/ActivityTimeline.jsx";
import TaskCommentsSection from "../comments/TaskCommentsSection.jsx";
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  Modal,
} from "../ui/index.js";
import { cn } from "../../utils/cn.js";

function formatDateTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return "—";
  }
}

function formatDate(value) {
  if (!value) return "Not set";
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return "Not set";
  }
}

export default function TaskDetailModal({
  open,
  task,
  workspaceId = null,
  projectId = null,
  currentUserId = null,
  readOnly = false,
  projectMembers = [],
  canManage = false,
  canChangeStatus = false,
  isUpdatingStatus = false,
  isAssigning = false,
  isDeleting = false,
  onClose,
  onEdit,
  onStatusChange,
  onAssignChange,
  onDelete,
}) {
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("details");
  const [activityPage, setActivityPage] = useState(1);

  useEffect(() => {
    if (open) {
      setActiveTab("details");
      setActivityPage(1);
    }
  }, [open, task?.id]);

  const effectiveWorkspaceId = workspaceId ?? task?.workspaceId ?? null;
  const effectiveProjectId = projectId ?? task?.projectId ?? null;

  const taskActivityQuery = useTaskActivities(
    effectiveWorkspaceId,
    effectiveProjectId,
    task?.id,
    { page: activityPage, limit: 10, sortOrder: "desc" },
    { enabled: Boolean(open && activeTab === "activity" && task?.id) },
  );

  if (!task) return null;

  async function handleConfirmDelete() {
    await onDelete?.(task.id);
    setConfirmDeleteOpen(false);
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={task.title}
        className="max-w-2xl"
      >
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Task detail sections"
            className="flex gap-1 border-b border-slate-200 pb-2"
          >
            {[
              { id: "details", label: "Details" },
              { id: "comments", label: "Comments" },
              { id: "activity", label: "Activity" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium",
                  activeTab === tab.id
                    ? "bg-slate-950 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-950",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "comments" ? (
            <TaskCommentsSection
              workspaceId={effectiveWorkspaceId}
              projectId={effectiveProjectId}
              taskId={task.id}
              currentUserId={currentUserId}
              canModerate={canManage}
              readOnly={readOnly}
            />
          ) : activeTab === "activity" ? (
            <ActivityTimeline
              activities={taskActivityQuery.data?.activities ?? []}
              isLoading={taskActivityQuery.isLoading}
              isError={taskActivityQuery.isError}
              error={taskActivityQuery.error}
              pagination={taskActivityQuery.data?.pagination}
              onPageChange={setActivityPage}
              emptyTitle="No task activity yet"
              emptyDescription="Updates, assignments, and comments on this task will appear here."
            />
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={TASK_STATUS_BADGE_VARIANTS[task.status] || "neutral"}
                >
                  {TASK_STATUS_LABELS[task.status] || task.status}
                </Badge>
                <Badge
                  variant={TASK_PRIORITY_BADGE_VARIANTS[task.priority] || "neutral"}
                >
                  {TASK_PRIORITY_LABELS[task.priority] || task.priority}
                </Badge>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Description
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {task.description || "No description provided."}
                </p>
              </div>

              <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="detail-task-status"
                    className="block text-xs font-semibold text-slate-500"
                  >
                    Status
                  </label>
                  {canChangeStatus ? (
                    <select
                      id="detail-task-status"
                      value={task.status}
                      disabled={isUpdatingStatus}
                      onChange={(event) =>
                        onStatusChange?.(task.id, event.target.value)
                      }
                      className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {Object.values(TASK_STATUSES).map((status) => (
                        <option key={status} value={status}>
                          {TASK_STATUS_LABELS[status]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="mt-1.5 text-sm font-medium text-slate-900">
                      {TASK_STATUS_LABELS[task.status] || task.status}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="detail-task-assignee"
                    className="block text-xs font-semibold text-slate-500"
                  >
                    Assignee
                  </label>
                  {canManage ? (
                    <select
                      id="detail-task-assignee"
                      value={task.assignedTo?.id ?? ""}
                      disabled={isAssigning}
                      onChange={(event) =>
                        onAssignChange?.(task.id, event.target.value || null)
                      }
                      className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-60"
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
                  ) : (
                    <div className="mt-1.5 flex items-center gap-2 text-sm text-slate-800">
                      {task.assignedTo ? (
                        <>
                          <Avatar name={task.assignedTo.name} size="sm" className="h-6 w-6 text-[10px]" />
                          <span>{task.assignedTo.name || "Assigned"}</span>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <User className="h-3.5 w-3.5" aria-hidden="true" />
                          Unassigned
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>
                    <strong className="font-medium text-slate-800">Start:</strong>{" "}
                    {formatDate(task.startDate)}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>
                    <strong className="font-medium text-slate-800">Due:</strong>{" "}
                    {formatDate(task.dueDate)}
                  </span>
                </div>
              </div>

              <dl className="grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                {task.createdBy?.name && (
                  <div>
                    <dt className="font-medium text-slate-600">Created by</dt>
                    <dd className="mt-0.5">{task.createdBy.name}</dd>
                  </div>
                )}
                {task.completedAt && (
                  <div>
                    <dt className="font-medium text-slate-600">Completed at</dt>
                    <dd className="mt-0.5">{formatDateTime(task.completedAt)}</dd>
                  </div>
                )}
                {task.createdAt && (
                  <div className="flex items-start gap-1.5">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <div>
                      <dt className="font-medium text-slate-600">Created</dt>
                      <dd className="mt-0.5">{formatDateTime(task.createdAt)}</dd>
                    </div>
                  </div>
                )}
                {task.updatedAt && (
                  <div className="flex items-start gap-1.5">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <div>
                      <dt className="font-medium text-slate-600">Updated</dt>
                      <dd className="mt-0.5">{formatDateTime(task.updatedAt)}</dd>
                    </div>
                  </div>
                )}
              </dl>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <div className="flex gap-2">
              {activeTab === "details" && canManage && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onEdit?.(task)}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </Button>
                </>
              )}
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={`Delete "${task.title}"?`}
        description="This task will be soft-deleted and hidden from the project board."
        confirmLabel="Delete task"
        loading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
