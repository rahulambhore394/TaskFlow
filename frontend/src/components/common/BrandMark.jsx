import { Layers } from "lucide-react";
import { cn } from "../../utils/cn.js";

export default function BrandMark({ className, showWordmark = true }) {
  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-950 text-white shadow-xs">
        <Layers className="h-4 w-4" aria-hidden="true" />
      </span>
      {showWordmark && (
        <span className="text-base font-semibold tracking-tight text-slate-950">
          TaskFlow
        </span>
      )}
    </div>
  );
}
