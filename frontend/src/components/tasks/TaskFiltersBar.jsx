import { RotateCcw, Search } from "lucide-react";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_SORT_OPTIONS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
} from "../../constants/domain.js";
import { Button, Card, Input } from "../ui/index.js";

export default function TaskFiltersBar({
  filters,
  projectMembers = [],
  onChange,
  onReset,
}) {
  const hasActiveFilters = Boolean(
    filters.search ||
      filters.status ||
      filters.priority ||
      filters.assignedTo ||
      filters.sortBy !== "createdAt" ||
      filters.sortOrder !== "desc",
  );

  return (
    <Card padding="sm">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        <div className="relative md:col-span-2">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <Input
            aria-label="Search tasks"
            placeholder="Search tasks by title or description..."
            value={filters.search}
            onChange={(event) => onChange({ search: event.target.value })}
            className="pl-9"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={filters.status}
          onChange={(event) => onChange({ status: event.target.value })}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="">All statuses</option>
          {Object.values(TASK_STATUSES).map((status) => (
            <option key={status} value={status}>
              {TASK_STATUS_LABELS[status]}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by priority"
          value={filters.priority}
          onChange={(event) => onChange({ priority: event.target.value })}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="">All priorities</option>
          {Object.values(TASK_PRIORITIES).map((priority) => (
            <option key={priority} value={priority}>
              {TASK_PRIORITY_LABELS[priority]}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by assignee"
          value={filters.assignedTo}
          onChange={(event) => onChange({ assignedTo: event.target.value })}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="">All assignees</option>
          {projectMembers
            .filter((member) => member.user?.id)
            .map((member) => (
              <option key={member.user.id} value={member.user.id}>
                {member.user.name}
              </option>
            ))}
        </select>

        <div className="flex gap-2">
          <select
            aria-label="Sort tasks by"
            value={`${filters.sortBy}:${filters.sortOrder}`}
            onChange={(event) => {
              const [sortBy, sortOrder] = event.target.value.split(":");
              onChange({ sortBy, sortOrder });
            }}
            className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            {TASK_SORT_OPTIONS.flatMap((option) => [
              <option key={`${option.value}:desc`} value={`${option.value}:desc`}>
                {option.label} (desc)
              </option>,
              <option key={`${option.value}:asc`} value={`${option.value}:asc`}>
                {option.label} (asc)
              </option>,
            ])}
          </select>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="h-10 w-10 shrink-0"
              aria-label="Reset task filters"
              title="Reset filters"
              onClick={onReset}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
