import { cn } from "../../utils/cn.js";

export default function SkeletonLoader({ className, lines = 1 }) {
  if (lines <= 1) {
    return (
      <div
        aria-hidden="true"
        className={cn("animate-pulse rounded-md bg-slate-200/80", className || "h-4 w-full")}
      />
    );
  }

  return (
    <div aria-hidden="true" className="space-y-2.5">
      {Array.from({ length: lines }).map((_, index) => (
        <div
          key={index}
          className={cn(
            "h-3.5 animate-pulse rounded-md bg-slate-200/80",
            index === lines - 1 ? "w-2/3" : "w-full",
            className,
          )}
        />
      ))}
    </div>
  );
}
