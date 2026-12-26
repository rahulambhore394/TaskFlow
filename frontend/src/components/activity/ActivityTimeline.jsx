import { Link } from "react-router-dom";
import { Activity as ActivityIcon } from "lucide-react";
import {
  formatActivityAction,
  summarizeActivityMetadata,
} from "../../constants/activity.js";
import { getErrorMessage } from "../../utils/errors.js";
import { EmptyState, ErrorState } from "../common/index.js";
import { Avatar, Badge, Button, SkeletonLoader } from "../ui/index.js";

function formatTime(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return "";
  }
}

export default function ActivityTimeline({
  activities = [],
  isLoading = false,
  isError = false,
  error = null,
  workspaceId = null,
  pagination = null,
  onPageChange = null,
  emptyTitle = "No activity yet",
  emptyDescription = "Recent changes will appear here as your team works.",
}) {
  if (isLoading) {
    return <SkeletonLoader lines={4} />;
  }

  if (isError) {
    return (
      <ErrorState
        compact
        message={getErrorMessage(error, "Unable to load activity history.")}
      />
    );
  }

  if (activities.length === 0) {
    return (
      <EmptyState
        icon={ActivityIcon}
        title={emptyTitle}
        description={emptyDescription}
        className="py-8"
      />
    );
  }

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-slate-100" aria-label="Activity timeline">
        {activities.map((entry) => {
          const details = summarizeActivityMetadata(entry.metadata);
          const targetHref =
            workspaceId && entry.projectId
              ? entry.taskId
                ? `/workspaces/${workspaceId}/projects/${entry.projectId}/tasks`
                : `/workspaces/${workspaceId}/projects/${entry.projectId}`
              : null;

          return (
            <li key={entry.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <Avatar
                name={entry.actor?.name || "System"}
                size="sm"
                className="mt-0.5 h-7 w-7 text-[10px]"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-700">
                  <span className="font-semibold text-slate-950">
                    {entry.actor?.name || "System"}
                  </span>{" "}
                  {formatActivityAction(entry.action)}
                </p>

                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {entry.entityType && (
                    <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">
                      {entry.entityType}
                    </Badge>
                  )}
                  {details.map((text) => (
                    <span
                      key={text}
                      className="text-xs text-slate-500"
                    >
                      · {text}
                    </span>
                  ))}
                  {targetHref && (
                    <Link
                      to={targetHref}
                      className="text-xs font-medium text-indigo-600 hover:underline"
                    >
                      View {entry.taskId ? "project tasks" : "project"}
                    </Link>
                  )}
                </div>

                <p className="mt-1 text-[11px] text-slate-400">
                  {formatTime(entry.createdAt)}
                </p>
              </div>
            </li>
          );
        })}
      </ul>

      {pagination && pagination.totalPages > 1 && onPageChange && (
        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} events)
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => onPageChange(Math.max(1, pagination.page - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => onPageChange(pagination.page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
