import { forwardRef } from "react";
import { cn } from "../../utils/cn.js";

const Input = forwardRef(function Input(
  { className, error = false, type = "text", disabled = false, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      type={type}
      disabled={disabled}
      aria-invalid={error ? "true" : undefined}
      className={cn(
        "h-10 w-full rounded-lg border bg-white px-3.5 text-sm text-slate-950 placeholder:text-slate-400 shadow-xs transition-colors",
        "focus:outline-none focus:ring-2 focus:ring-offset-0",
        error
          ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20"
          : "border-slate-200 hover:border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/20",
        disabled && "cursor-not-allowed bg-slate-50 text-slate-500",
        className,
      )}
      {...props}
    />
  );
});

export default Input;
