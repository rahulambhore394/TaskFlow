import { cn } from "../../utils/cn.js";

const VARIANT_CLASSES = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
  accent: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  warning: "bg-amber-50 text-amber-800 border-amber-200/80",
  danger: "bg-rose-50 text-rose-700 border-rose-200/80",
};

export default function Badge({
  variant = "neutral",
  className,
  children,
  ...props
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.neutral,
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
