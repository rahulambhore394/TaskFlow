import { Loader2 } from "lucide-react";
import { cn } from "../../utils/cn.js";

const SIZE_CLASSES = {
  sm: "h-4 w-4",
  md: "h-6 w-6",
  lg: "h-8 w-8",
};

export default function LoadingSpinner({
  size = "md",
  label = "Loading",
  className,
}) {
  return (
    <span role="status" aria-label={label} className={cn("inline-flex items-center", className)}>
      <Loader2
        className={cn(
          "animate-spin text-indigo-600",
          SIZE_CLASSES[size] ?? SIZE_CLASSES.md,
        )}
        aria-hidden="true"
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}
