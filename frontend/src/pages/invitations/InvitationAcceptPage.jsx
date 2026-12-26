import { Link, useNavigate, useParams } from "react-router-dom";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuth.js";
import {
  useAcceptInvitation,
  useInvitationDetails,
} from "../../hooks/useWorkspaces.js";
import { getErrorMessage } from "../../utils/errors.js";
import { BrandMark, ErrorState, PageLoader } from "../../components/common/index.js";
import { Badge, Button, Card } from "../../components/ui/index.js";

export default function InvitationAcceptPage() {
  const { token } = useParams();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const invitationQuery = useInvitationDetails(token);
  const acceptMutation = useAcceptInvitation();

  if (authLoading || invitationQuery.isLoading) {
    return <PageLoader message="Loading invitation..." />;
  }

  const invitation = invitationQuery.data;

  async function handleAccept() {
    try {
      const result = await acceptMutation.mutateAsync(token);
      toast.success("Invitation accepted!");
      const wsId =
        result?.membership?.workspaceId || invitation?.workspace?.id;
      navigate(wsId ? `/workspaces/${wsId}` : "/workspaces", { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error, "Unable to accept invitation."));
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="mb-8">
        <BrandMark />
      </div>

      <Card padding="lg" className="w-full max-w-md">
        {invitationQuery.isError || !invitation ? (
          <ErrorState
            title="Invitation unavailable"
            message={getErrorMessage(
              invitationQuery.error,
              "This invitation is invalid, expired, or has been revoked.",
            )}
            action={
              <Link to="/">
                <Button variant="secondary">Go to TaskFlow</Button>
              </Link>
            }
          />
        ) : (
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700">
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-xl font-semibold text-slate-950">
              Join {invitation.workspace?.name || "workspace"}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              You have been invited to join as{" "}
              <Badge variant="accent">{invitation.role}</Badge>.
            </p>
            {invitation.expiresAt && (
              <p className="mt-2 text-xs text-slate-500">
                Expires {new Date(invitation.expiresAt).toLocaleString()}
              </p>
            )}

            <div className="mt-6 space-y-2">
              {isAuthenticated ? (
                <Button
                  type="button"
                  fullWidth
                  loading={acceptMutation.isPending}
                  onClick={handleAccept}
                >
                  Accept invitation
                </Button>
              ) : (
                <Link
                  to="/login"
                  state={{ from: `/invitations/${token}` }}
                  className="block"
                >
                  <Button type="button" fullWidth>
                    Sign in to accept
                  </Button>
                </Link>
              )}
              <Link to="/" className="block">
                <Button type="button" variant="ghost" fullWidth>
                  Cancel
                </Button>
              </Link>
            </div>
          </div>
        )}
      </Card>
    </main>
  );
}
