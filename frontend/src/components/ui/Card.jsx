import { cn } from "../../utils/cn.js";

export default function Card({ className, padding = "md", children, ...props }) {
  const paddingClasses = {
    none: "",
    sm: "p-4",
    md: "p-5 sm:p-6",
    lg: "p-6 sm:p-8",
  };

  return (
    <div
      className={cn(
        "rounded-xl border border-slate-200 bg-white shadow-[var(--shadow-xs)]",
        paddingClasses[padding] ?? paddingClasses.md,
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
