import { AlertCircle } from "lucide-react";
import { cn } from "../../utils/cn.js";

export default function ErrorState({
  title = "Something went wrong",
  message,
  action,
  compact = false,
  className,
}) {
  if (compact) {
    return (
      <div
        role="alert"
        className={cn(
          "flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800",
          className,
        )}
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="leading-snug">{message || title}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/50 px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 shadow-xs">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-slate-950">{title}</h3>
      {message && (
        <p className="mt-1.5 max-w-sm text-sm text-slate-600">{message}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
