import { Inbox } from "lucide-react";
import { cn } from "../../utils/cn.js";

export default function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-xs">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      {title && (
        <h3 className="mt-4 text-sm font-semibold text-slate-950">{title}</h3>
      )}
      {description && (
        <p className="mt-1.5 max-w-sm text-sm text-slate-600">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
