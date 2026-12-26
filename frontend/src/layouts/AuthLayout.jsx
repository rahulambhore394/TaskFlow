import { CheckCircle2, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { BrandMark } from "../components/common/index.js";

const highlights = [
  "Structured workspaces, projects, and role-based access control",
  "Clear task ownership, priorities, deadlines, and activity history",
  "Cookie-backed sessions with CSRF protection built in",
];

export default function AuthLayout({ title, subtitle, footer, children }) {
  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-12">
      <div className="relative hidden flex-col justify-between border-r border-slate-200 bg-white p-10 lg:col-span-5 lg:flex xl:p-12">
        <div className="auth-subtle-grid pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative">
          <Link to="/" aria-label="TaskFlow home">
            <BrandMark />
          </Link>

          <div className="mt-16 max-w-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Modern project operations
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
              Keep every project moving with clarity.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              TaskFlow brings teams, tasks, comments, and progress tracking into
              one calm, focused workspace.
            </p>

            <ul className="mt-8 space-y-3.5">
              {highlights.map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm text-slate-700">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <span>Protected by HttpOnly cookies and session-bound CSRF tokens.</span>
        </div>
      </div>

      <main className="flex flex-col items-center justify-center px-4 py-10 sm:px-6 lg:col-span-7 lg:px-12">
        <div className="w-full max-w-md">
          <div className="mb-8 flex justify-center lg:hidden">
            <BrandMark />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-sm)] sm:p-8">
            <div className="mb-6">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
              )}
            </div>

            {children}
          </div>

          {footer && (
            <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>
          )}
        </div>
      </main>
    </div>
  );
}
