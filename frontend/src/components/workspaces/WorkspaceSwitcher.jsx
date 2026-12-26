import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useWorkspaces } from "../../hooks/useWorkspaces.js";
import { Dropdown } from "../ui/index.js";
import { cn } from "../../utils/cn.js";

export default function WorkspaceSwitcher({ onNavigate }) {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const { data: workspaces = [], isLoading } = useWorkspaces();

  const currentWorkspace = workspaces.find((w) => w.id === workspaceId) ?? null;

  return (
    <div className="w-full">
      <Dropdown
        align="left"
        className="w-60"
        trigger={({ open, toggle }) => (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label="Switch workspace"
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-sm hover:border-slate-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
          >
            <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
              {currentWorkspace?.name ||
                (isLoading ? "Loading workspaces..." : "Select workspace")}
            </span>
            <ChevronsUpDown
              className="h-4 w-4 shrink-0 text-slate-400"
              aria-hidden="true"
            />
          </button>
        )}
      >
        {({ close }) => (
          <div className="space-y-1">
            <p className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Workspaces
            </p>
            {workspaces.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-slate-500">
                No workspaces yet.
              </p>
            ) : (
              workspaces.map((workspace) => {
                const selected = workspace.id === workspaceId;
                return (
                  <button
                    key={workspace.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      onNavigate?.();
                      navigate(`/workspaces/${workspace.id}`);
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm",
                      selected
                        ? "bg-indigo-50 font-medium text-indigo-700"
                        : "text-slate-700 hover:bg-slate-100",
                    )}
                  >
                    <span className="truncate">{workspace.name}</span>
                    {selected && (
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })
            )}
            <div className="border-t border-slate-100 pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  onNavigate?.();
                  navigate("/workspaces");
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Manage workspaces</span>
              </button>
            </div>
          </div>
        )}
      </Dropdown>
    </div>
  );
}
