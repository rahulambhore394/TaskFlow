import {
  serializeWorkspace,
  serializeWorkspaceInvitation,
  serializeWorkspaceMember,
} from "../src/modules/workspaces/workspace.serializer.js";

const workspaceId = "64b000000000000000000021";
const userId = "64b000000000000000000011";

describe("workspace serializers", () => {
  test("allowlists workspace and safe owner fields", () => {
    const workspace = serializeWorkspace({
      _id: workspaceId,
      name: "Engineering",
      slug: "engineering",
      description: "",
      owner: {
        _id: userId,
        name: "Owner",
        email: "owner@example.com",
        passwordHash: "hidden",
        authRevision: 9,
      },
      archivedAt: new Date(),
      internalSecret: "hidden",
    });

    expect(workspace).toEqual({
      id: workspaceId,
      name: "Engineering",
      slug: "engineering",
      description: "",
      owner: {
        id: userId,
        name: "Owner",
        email: "owner@example.com",
        status: undefined,
        createdAt: undefined,
        updatedAt: undefined,
      },
      createdAt: undefined,
      updatedAt: undefined,
    });
    expect(JSON.stringify(workspace)).not.toContain("passwordHash");
    expect(JSON.stringify(workspace)).not.toContain("internalSecret");
  });

  test("allows safe member details and excludes internal user fields", () => {
    const member = serializeWorkspaceMember(
      {
        _id: "64b000000000000000000031",
        workspace: workspaceId,
        user: userId,
        role: "MEMBER",
        status: "ACTIVE",
        joinedAt: new Date("2026-01-01T00:00:00.000Z"),
        internalSecret: "hidden",
      },
      {
        _id: userId,
        name: "Member",
        email: "member@example.com",
        status: "ACTIVE",
        passwordHash: "hidden",
      },
    );

    expect(member.user).toMatchObject({
      id: userId,
      name: "Member",
      email: "member@example.com",
      status: "ACTIVE",
    });
    expect(JSON.stringify(member)).not.toContain("passwordHash");
    expect(JSON.stringify(member)).not.toContain("internalSecret");
  });

  test("never serializes invitation token hashes and handles absent values", () => {
    const invitation = serializeWorkspaceInvitation(
      {
        _id: "64b000000000000000000041",
        workspace: workspaceId,
        email: "invitee@example.com",
        role: "MEMBER",
        tokenHash: "a".repeat(64),
        token: "raw",
      },
      { _id: workspaceId, name: "Engineering", slug: "engineering" },
    );

    expect(invitation).toMatchObject({
      email: "invitee@example.com",
      role: "MEMBER",
      workspace: { id: workspaceId },
    });
    expect(JSON.stringify(invitation)).not.toContain("tokenHash");
    expect(JSON.stringify(invitation)).not.toContain('"token"');
    expect(serializeWorkspace(null)).toBeNull();
    expect(serializeWorkspaceMember(null)).toBeNull();
    expect(serializeWorkspaceInvitation(null)).toBeNull();
  });
});
