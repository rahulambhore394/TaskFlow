import { ArrowLeft, Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { BrandMark } from "../../components/common/index.js";
import { Button, Card } from "../../components/ui/index.js";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="mb-8">
        <BrandMark />
      </div>
      <Card padding="lg" className="w-full max-w-md text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-600">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">
          404 · Missing route
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you requested does not exist or may have been moved.
        </p>
        <div className="mt-6 flex justify-center">
          <Link to="/">
            <Button variant="primary">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to dashboard
            </Button>
          </Link>
        </div>
      </Card>
    </main>
  );
}
