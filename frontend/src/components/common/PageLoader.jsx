import LoadingSpinner from "../ui/LoadingSpinner.jsx";

export default function PageLoader({ message = "Loading TaskFlow..." }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4"
    >
      <LoadingSpinner size="lg" label={message} />
      <p className="mt-3 text-sm font-medium text-slate-600">{message}</p>
    </div>
  );
}
