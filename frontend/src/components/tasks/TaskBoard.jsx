import { CheckCircle2, Circle, Clock } from "lucide-react";
import {
  TASK_STATUS_LABELS,
  TASK_STATUSES,
} from "../../constants/domain.js";
import { EmptyState } from "../common/index.js";
import { Badge, Card, SkeletonLoader } from "../ui/index.js";
import TaskCard from "./TaskCard.jsx";

const COLUMNS = [
  { status: TASK_STATUSES.TODO, icon: Circle, tone: "text-slate-500" },
  { status: TASK_STATUSES.IN_PROGRESS, icon: Clock, tone: "text-indigo-600" },
  { status: TASK_STATUSES.COMPLETED, icon: CheckCircle2, tone: "text-emerald-600" },
];

export default function TaskBoard({
  tasks = [],
  isLoading = false,
  canUpdateTask,
  updatingTaskId = null,
  onSelectTask,
  onStatusChange,
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {COLUMNS.map(({ status, icon: Icon, tone }) => {
        const columnTasks = tasks.filter((task) => task.status === status);
        return (
          <section
            key={status}
            aria-label={`${TASK_STATUS_LABELS[status]} column`}
            className="flex flex-col rounded-xl border border-slate-200 bg-slate-100/70 p-3"
          >
            <header className="mb-3 flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  {TASK_STATUS_LABELS[status]}
                </h2>
              </div>
              <Badge variant="neutral">{isLoading ? "…" : columnTasks.length}</Badge>
            </header>

            <div className="flex-1 space-y-2.5">
              {isLoading ? (
                [1, 2].map((item) => (
                  <Card key={item} padding="sm">
                    <SkeletonLoader lines={3} />
                  </Card>
                ))
              ) : columnTasks.length === 0 ? (
                <EmptyState
                  icon={Icon}
                  title={`No ${TASK_STATUS_LABELS[status].toLowerCase()} tasks`}
                  className="bg-white/60 py-6"
                />
              ) : (
                columnTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    canChangeStatus={Boolean(canUpdateTask?.(task))}
                    isUpdatingStatus={updatingTaskId === task.id}
                    onSelect={onSelectTask}
                    onStatusChange={onStatusChange}
                  />
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
