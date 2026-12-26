import { useEffect, useRef, useState } from "react";
import { cn } from "../../utils/cn.js";

export default function Dropdown({
  trigger,
  align = "right",
  className,
  children,
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    function handleOutsideClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      {typeof trigger === "function"
        ? trigger({ open, toggle: () => setOpen((prev) => !prev), close })
        : (
          <button
            type="button"
            aria-expanded={open}
            aria-haspopup="menu"
            onClick={() => setOpen((prev) => !prev)}
            className="cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
          >
            {trigger}
          </button>
        )}

      {open && (
        <div
          role="menu"
          className={cn(
            "absolute z-40 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[var(--shadow-md)]",
            align === "left" ? "left-0" : "right-0",
            className,
          )}
        >
          {typeof children === "function" ? children({ close }) : children}
        </div>
      )}
    </div>
  );
}
