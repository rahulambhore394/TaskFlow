import Workspace from "../src/models/Workspace.js";
import WorkspaceInvitation from "../src/models/WorkspaceInvitation.js";
import WorkspaceMember from "../src/models/WorkspaceMember.js";

const ownerId = "64b000000000000000000011";
const workspaceId = "64b000000000000000000021";

describe("workspace models", () => {
  test("validates workspace names, URL-safe slugs, and owner references", async () => {
    const workspace = new Workspace({
      name: "  Engineering  ",
      slug: "engineering-team",
      owner: ownerId,
    });

    await expect(workspace.validate()).resolves.toBeUndefined();
    expect(workspace.name).toBe("Engineering");
    await expect(
      new Workspace({ name: " ", slug: "bad slug", owner: ownerId }).validate(),
    ).rejects.toHaveProperty("errors");
  });

  test("declares a unique slug and owner/archive lookup indexes", () => {
    const indexes = Workspace.schema.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        [
          { slug: 1 },
          expect.objectContaining({
            unique: true,
            name: "workspace_slug_unique",
          }),
        ],
        [
          { owner: 1, archivedAt: 1, createdAt: -1 },
          expect.objectContaining({ name: "workspace_owner_archive_created" }),
        ],
      ]),
    );
  });

  test("validates membership roles and declares unique workspace-user pairs", async () => {
    const membership = new WorkspaceMember({
      workspace: workspaceId,
      user: ownerId,
      role: "ADMIN",
    });

    await expect(membership.validate()).resolves.toBeUndefined();
    expect(membership.status).toBe("ACTIVE");
    expect(membership.joinedAt).toBeInstanceOf(Date);
    await expect(
      new WorkspaceMember({
        workspace: workspaceId,
        user: ownerId,
        role: "OWNER",
      }).validate(),
    ).rejects.toHaveProperty("errors.role");

    expect(WorkspaceMember.schema.indexes()).toContainEqual([
      { workspace: 1, user: 1 },
      expect.objectContaining({
        unique: true,
        name: "workspace_member_unique",
      }),
    ]);
  });

  test("normalizes invitation email and declares token, active-email, and TTL indexes", async () => {
    const invitation = new WorkspaceInvitation({
      workspace: workspaceId,
      email: "  PERSON@EXAMPLE.COM ",
      role: "MEMBER",
      invitedBy: ownerId,
      tokenHash: "a".repeat(64),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(invitation.validate()).resolves.toBeUndefined();
    expect(invitation.email).toBe("person@example.com");
    expect(invitation.tokenHash).toBe("a".repeat(64));
    expect(
      WorkspaceInvitation.schema.path("tokenHash").options.select,
    ).toBe(false);

    const indexes = WorkspaceInvitation.schema.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        [
          { tokenHash: 1 },
          expect.objectContaining({
            unique: true,
            name: "workspace_invitation_token_unique",
          }),
        ],
        [
          { workspace: 1, email: 1 },
          expect.objectContaining({
            unique: true,
            name: "workspace_invitation_active_email_unique",
          }),
        ],
        [
          { expiresAt: 1 },
          expect.objectContaining({
            expireAfterSeconds: 0,
            name: "workspace_invitation_expiration_ttl",
          }),
        ],
      ]),
    );
  });

  test("rejects raw invitation-token fields and malformed stored hashes", async () => {
    expect(
      () =>
        new WorkspaceInvitation({
          token: "never-store-this",
        }),
    ).toThrow();

    const invitation = new WorkspaceInvitation({
      workspace: workspaceId,
      email: "person@example.com",
      role: "MEMBER",
      invitedBy: ownerId,
      tokenHash: "raw-token",
      expiresAt: new Date(Date.now() + 60_000),
    });
    await expect(invitation.validate()).rejects.toHaveProperty(
      "errors.tokenHash",
    );
  });
});
