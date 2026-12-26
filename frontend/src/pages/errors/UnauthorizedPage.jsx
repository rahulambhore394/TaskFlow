import { ShieldAlert, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { BrandMark } from "../../components/common/index.js";
import { Button, Card } from "../../components/ui/index.js";

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="mb-8">
        <BrandMark />
      </div>
      <Card padding="lg" className="w-full max-w-md text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-amber-700">
          403 · Access denied
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
          Unauthorized access
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          You do not have permission to view this page. Sign in with an
          authorized account or return to your dashboard.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Link to="/">
            <Button variant="primary" fullWidth>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to dashboard
            </Button>
          </Link>
          <Link to="/login">
            <Button variant="secondary" fullWidth>
              Sign in
            </Button>
          </Link>
        </div>
      </Card>
    </main>
  );
}
