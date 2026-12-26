import { Loader2 } from "lucide-react";
import { cn } from "../../utils/cn.js";

const VARIANT_CLASSES = {
  primary:
    "bg-slate-950 text-white shadow-xs hover:bg-slate-800 active:bg-slate-900 border border-transparent",
  secondary:
    "bg-white text-slate-900 border border-slate-200 shadow-xs hover:bg-slate-50 hover:border-slate-300",
  ghost:
    "bg-transparent text-slate-700 border border-transparent hover:bg-slate-100 hover:text-slate-950",
  danger:
    "bg-rose-600 text-white shadow-xs hover:bg-rose-700 active:bg-rose-800 border border-transparent",
  accent:
    "bg-indigo-600 text-white shadow-xs hover:bg-indigo-700 active:bg-indigo-800 border border-transparent",
};

const SIZE_CLASSES = {
  sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
  md: "h-10 px-4 text-sm rounded-lg gap-2",
  lg: "h-11 px-5 text-sm rounded-lg gap-2",
  icon: "h-9 w-9 rounded-lg justify-center",
};

export default function Button({
  type = "button",
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  fullWidth = false,
  className,
  children,
  ...props
}) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center font-medium whitespace-nowrap select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60",
        VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] ?? SIZE_CLASSES.md,
        fullWidth && "w-full",
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}
