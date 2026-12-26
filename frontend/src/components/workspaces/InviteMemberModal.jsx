import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, Info } from "lucide-react";
import { toast } from "sonner";
import {
  WORKSPACE_ROLE_OPTIONS,
  WORKSPACE_ROLES,
} from "../../constants/domain.js";
import { createInvitationSchema } from "../../schemas/workspace.schema.js";
import { getErrorMessage } from "../../utils/errors.js";
import { getAllowedInviteRoles } from "../../utils/permissions.js";
import { ErrorState } from "../common/index.js";
import { Badge, Button, FormField, Input, Modal } from "../ui/index.js";

export default function InviteMemberModal({
  open,
  actorRole,
  onClose,
  onSubmit,
  isSubmitting = false,
}) {
  const allowedRoles = getAllowedInviteRoles(actorRole);
  const [serverError, setServerError] = useState(null);
  const [createdResult, setCreatedResult] = useState(null);
  const [copied, setCopied] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createInvitationSchema),
    defaultValues: { email: "", role: WORKSPACE_ROLES.MEMBER },
  });

  useEffect(() => {
    if (!open) {
      reset({ email: "", role: WORKSPACE_ROLES.MEMBER });
      setServerError(null);
      setCreatedResult(null);
      setCopied(false);
    }
  }, [open, reset]);

  async function submitHandler(values) {
    setServerError(null);
    try {
      const result = await onSubmit({
        email: values.email.trim().toLowerCase(),
        role: values.role,
      });
      setCreatedResult(result);
    } catch (error) {
      setServerError(
        getErrorMessage(error, "Unable to create invitation. Please try again."),
      );
    }
  }

  async function handleCopy(text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Unable to copy automatically. Select and copy manually.");
    }
  }

  const devToken = createdResult?.invitationToken || null;
  const inviteUrl = devToken
    ? `${window.location.origin}/invitations/${devToken}`
    : null;

  return (
    <Modal
      open={open}
      onClose={isSubmitting ? undefined : onClose}
      title={createdResult ? "Invitation created" : "Invite member"}
      description={
        createdResult
          ? "Share the invitation according to your environment configuration."
          : "Create a workspace invitation. Email delivery is not currently configured."
      }
    >
      {createdResult ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <p>
              <strong>Email delivery is not configured</strong> (
              <code>emailDeliveryConfigured: false</code>). Invitations are not
              emailed automatically.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="text-slate-700">
              <span className="font-medium text-slate-950">Invited:</span>{" "}
              {createdResult.invitation?.email}
            </p>
            <p className="mt-1 flex items-center gap-2 text-slate-700">
              <span className="font-medium text-slate-950">Role:</span>
              <Badge variant="neutral">{createdResult.invitation?.role}</Badge>
            </p>
          </div>

          {devToken ? (
            <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/70 p-3">
              <div className="flex items-center justify-between">
                <Badge variant="accent">Development-only token</Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleCopy(inviteUrl || devToken)}
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copied ? "Copied" : "Copy link"}
                </Button>
              </div>
              <p className="text-xs text-slate-700">
                Returned by the backend only outside production. Treat it as a
                secret — it will not be shown again once you close this dialog.
              </p>
              <code className="block break-all rounded-md border border-indigo-200/80 bg-white p-2 text-xs text-slate-900">
                {inviteUrl}
              </code>
            </div>
          ) : (
            <p className="text-xs text-slate-600">
              No raw invitation token is returned by the backend in production.
            </p>
          )}

          <div className="flex justify-end pt-1">
            <Button type="button" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(submitHandler)} noValidate className="space-y-4">
          {serverError && <ErrorState compact message={serverError} />}

          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span>
              Email delivery is not configured on this server. Only roles
              permitted for your workspace role are listed.
            </span>
          </div>

          <FormField
            id="invite-email"
            label="Email address"
            error={errors.email?.message}
            required
          >
            <Input
              id="invite-email"
              type="email"
              placeholder="colleague@company.com"
              error={Boolean(errors.email)}
              disabled={isSubmitting}
              {...register("email")}
            />
          </FormField>

          <FormField
            id="invite-role"
            label="Workspace role"
            error={errors.role?.message}
            required
          >
            <select
              id="invite-role"
              disabled={isSubmitting}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
              {...register("role")}
            >
              {WORKSPACE_ROLE_OPTIONS.filter((option) =>
                allowedRoles.includes(option.value),
              ).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </FormField>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {isSubmitting ? "Creating..." : "Create invitation"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
