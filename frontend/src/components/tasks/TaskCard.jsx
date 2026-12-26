import { Calendar, User } from "lucide-react";
import {
  TASK_PRIORITY_BADGE_VARIANTS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_BADGE_VARIANTS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
} from "../../constants/domain.js";
import { Avatar, Badge, Card } from "../ui/index.js";

function formatShortDate(value) {
  if (!value) return null;
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return null;
  }
}

export default function TaskCard({
  task,
  canChangeStatus = false,
  isUpdatingStatus = false,
  onSelect,
  onStatusChange,
}) {
  const dueLabel = formatShortDate(task.dueDate);
  const isOverdue =
    task.dueDate &&
    task.status !== TASK_STATUSES.COMPLETED &&
    new Date(task.dueDate).getTime() <
      Date.UTC(
        new Date().getUTCFullYear(),
        new Date().getUTCMonth(),
        new Date().getUTCDate(),
      );

  return (
    <Card
      padding="sm"
      className="group cursor-pointer border-slate-200 bg-white transition-colors hover:border-slate-300"
      onClick={() => onSelect?.(task)}
    >
      <div className="flex items-start justify-between gap-2">
        <Badge
          variant={TASK_PRIORITY_BADGE_VARIANTS[task.priority] || "neutral"}
        >
          {TASK_PRIORITY_LABELS[task.priority] || task.priority}
        </Badge>

        {canChangeStatus ? (
          <select
            aria-label={`Change status for ${task.title}`}
            value={task.status}
            disabled={isUpdatingStatus}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
              event.stopPropagation();
              onStatusChange?.(task.id, event.target.value);
            }}
            className="h-7 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 hover:border-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {Object.values(TASK_STATUSES).map((status) => (
              <option key={status} value={status}>
                {TASK_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        ) : (
          <Badge variant={TASK_STATUS_BADGE_VARIANTS[task.status] || "neutral"}>
            {TASK_STATUS_LABELS[task.status] || task.status}
          </Badge>
        )}
      </div>

      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onSelect?.(task);
        }}
        className="mt-2.5 block w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 rounded"
      >
        <h3 className="text-sm font-semibold leading-snug text-slate-950 group-hover:text-indigo-700">
          {task.title}
        </h3>
        {task.description && (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
            {task.description}
          </p>
        )}
      </button>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {task.assignedTo ? (
            <>
              <Avatar name={task.assignedTo.name} size="sm" className="h-6 w-6 text-[10px]" />
              <span className="truncate text-xs text-slate-700">
                {task.assignedTo.name || "Assigned"}
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Unassigned
            </span>
          )}
        </div>

        {dueLabel && (
          <span
            className={
              isOverdue
                ? "inline-flex shrink-0 items-center gap-1 text-xs font-medium text-rose-600"
                : "inline-flex shrink-0 items-center gap-1 text-xs text-slate-500"
            }
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            {dueLabel}
          </span>
        )}
      </div>
    </Card>
  );
}
