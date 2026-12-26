import { useState } from "react";
import { useParams } from "react-router-dom";
import { ACTIVITY_ACTION_LABELS } from "../../constants/activity.js";
import { useWorkspaceActivities } from "../../hooks/useActivities.js";
import { useWorkspace } from "../../hooks/useWorkspaces.js";
import ActivityTimeline from "../../components/activity/ActivityTimeline.jsx";
import { Card } from "../../components/ui/index.js";

export default function WorkspaceActivityPage() {
  const { workspaceId } = useParams();
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);

  const workspaceQuery = useWorkspace(workspaceId);
  const activitiesQuery = useWorkspaceActivities(workspaceId, {
    ...(action ? { action } : {}),
    page,
    limit: 20,
    sortOrder: "desc",
  });

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-slate-500">
            {workspaceQuery.data?.name || "Workspace"}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Activity timeline
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            History of workspace, project, task, and comment events visible to you.
          </p>
        </div>

        <select
          aria-label="Filter activity by action"
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="">All actions</option>
          {Object.entries(ACTIVITY_ACTION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <Card padding="md" className="mt-6">
        <ActivityTimeline
          activities={activitiesQuery.data?.activities ?? []}
          isLoading={activitiesQuery.isLoading}
          isError={activitiesQuery.isError}
          error={activitiesQuery.error}
          workspaceId={workspaceId}
          pagination={activitiesQuery.data?.pagination}
          onPageChange={setPage}
        />
      </Card>
    </div>
  );
}
