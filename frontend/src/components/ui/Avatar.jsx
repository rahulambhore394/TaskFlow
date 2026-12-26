import { cn } from "../../utils/cn.js";

function getInitials(name) {
  if (!name || typeof name !== "string") return "TF";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SIZE_CLASSES = {
  sm: "h-7 w-7 text-xs",
  md: "h-9 w-9 text-xs",
  lg: "h-11 w-11 text-sm",
};

export default function Avatar({ name, size = "md", className }) {
  return (
    <span
      title={name || undefined}
      aria-label={name ? `${name} avatar` : "User avatar"}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border border-indigo-200/70 bg-indigo-50 font-semibold text-indigo-700 select-none",
        SIZE_CLASSES[size] ?? SIZE_CLASSES.md,
        className,
      )}
    >
      {getInitials(name)}
    </span>
  );
}
