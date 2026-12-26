import {
  createWorkspaceHarness,
  invitationToken,
  adminAId,
  adminBId,
  makeWorkspaceUser,
  makeWorkspaceMember,
  managerId,
  memberId,
  ownerId,
  ownerMembershipId,
  testTime,
  workspaceConfig,
  workspaceId,
} from "./helpers/workspace-test-helpers.js";

async function createWorkspace(harness, name = "Engineering") {
  return harness.service.createWorkspace(ownerId, { name });
}

async function addMember(
  harness,
  targetWorkspaceId,
  userId,
  role = "MEMBER",
  status = "ACTIVE",
) {
  return harness.WorkspaceMemberModel.create({
    workspace: targetWorkspaceId,
    user: userId,
    role,
    status,
    joinedAt: testTime,
  });
}

async function createTwoAdminHarness(transactionMode = "unsupported") {
  const harness = createWorkspaceHarness({
    users: [
      makeWorkspaceUser(ownerId),
      makeWorkspaceUser(adminAId),
      makeWorkspaceUser(adminBId),
    ],
    transactionMode,
  });
  const created = await createWorkspace(harness);
  harness.members.get(created.membership.id).role = "MEMBER";
  const firstAdmin = await addMember(
    harness,
    created.workspace.id,
    adminAId,
    "ADMIN",
  );
  const secondAdmin = await addMember(
    harness,
    created.workspace.id,
    adminBId,
    "ADMIN",
  );
  return { harness, created, firstAdmin, secondAdmin };
}

function activeAdminCount(harness, targetWorkspaceId) {
  return [...harness.members.values()].filter(
    (membership) =>
      String(membership.workspace) === targetWorkspaceId &&
      membership.role === "ADMIN" &&
      membership.status === "ACTIVE",
  ).length;
}

describe("workspace service", () => {
  test("creates a URL-safe workspace and its creator's ADMIN membership", async () => {
    const harness = createWorkspaceHarness();

    const result = await harness.service.createWorkspace(ownerId, {
      name: "  Product & Design  ",
      description: "  Shared work ",
    });

    expect(result.workspace).toMatchObject({
      name: "Product & Design",
      slug: "product-design",
      description: "Shared work",
      owner: { id: ownerId },
    });
    expect(result.membership).toMatchObject({
      role: "ADMIN",
      status: "ACTIVE",
      user: { id: ownerId },
    });
    expect(harness.workspaces.size).toBe(1);
    expect(harness.members.size).toBe(1);
    expect(harness.mongooseInstance.startSession).toHaveBeenCalledTimes(1);
  });

  test("rejects a duplicate generated slug without creating another membership", async () => {
    const harness = createWorkspaceHarness();
    await createWorkspace(harness, "Same Name");

    await expect(
      createWorkspace(harness, "Same Name"),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "A workspace with a matching slug already exists.",
    });
    expect(harness.workspaces.size).toBe(1);
    expect(harness.members.size).toBe(1);
  });

  test("allows only one concurrent workspace creation for the same slug", async () => {
    const harness = createWorkspaceHarness();

    const results = await Promise.allSettled([
      createWorkspace(harness, "Concurrent Workspace"),
      createWorkspace(harness, "Concurrent Workspace"),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(
      1,
    );
    expect(results.filter((result) => result.status === "rejected")).toEqual([
      expect.objectContaining({
        status: "rejected",
        reason: expect.objectContaining({ statusCode: 409 }),
      }),
    ]);
    expect(harness.workspaces.size).toBe(1);
    expect(harness.members.size).toBe(1);
  });

  test("creates the owner membership through the standalone fallback", async () => {
    const harness = createWorkspaceHarness({ transactionMode: "unsupported" });

    const result = await createWorkspace(harness);

    expect(result.membership.role).toBe("ADMIN");
    expect(harness.workspaces.size).toBe(1);
    expect(harness.members.size).toBe(1);
    expect([...harness.workspaces.values()][0].archivedAt).toBeNull();
  });

  test("compensates a standalone workspace when initial membership creation fails", async () => {
    const harness = createWorkspaceHarness({ transactionMode: "unsupported" });
    harness.WorkspaceMemberModel.create.mockRejectedValueOnce(
      new Error("membership insert failed"),
    );

    await expect(createWorkspace(harness)).rejects.toThrow(
      "membership insert failed",
    );
    expect(harness.workspaces.size).toBe(0);
    expect(harness.members.size).toBe(0);
  });

  test("lists only active memberships and hides private workspace existence", async () => {
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId),
      ],
    });
    harness.workspaces.clear();
    const firstWorkspace = {
      _id: workspaceId,
      name: "First",
      slug: "first",
      description: "",
      owner: ownerId,
      archivedAt: null,
      createdAt: testTime,
      updatedAt: testTime,
    };
    const secondWorkspaceId = "64b000000000000000000022";
    const secondWorkspace = {
      ...firstWorkspace,
      _id: secondWorkspaceId,
      name: "Second",
      slug: "second",
    };
    harness.workspaces.set(workspaceId, firstWorkspace);
    harness.workspaces.set(secondWorkspaceId, secondWorkspace);
    harness.members.clear();
    harness.members.set(
      ownerMembershipId,
      makeWorkspaceMember({ workspace: workspaceId, user: ownerId }),
    );
    await addMember(
      harness,
      secondWorkspaceId,
      managerId,
      "MEMBER",
      "REMOVED",
    );

    await expect(harness.service.listWorkspaces(ownerId)).resolves.toMatchObject({
      workspaces: [{ id: workspaceId, name: "First" }],
    });
    await expect(
      harness.service.listWorkspaces(managerId),
    ).resolves.toEqual({ workspaces: [] });
    await expect(
      harness.service.getWorkspace(managerId, secondWorkspaceId),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("allows ADMIN workspace updates and archives without cascading deletes", async () => {
    const harness = createWorkspaceHarness();
    const created = await createWorkspace(harness);

    await expect(
      harness.service.updateWorkspace(ownerId, created.workspace.id, {
        name: "Platform",
        description: "Core team",
      }),
    ).resolves.toMatchObject({
      workspace: { name: "Platform", description: "Core team" },
    });
    await expect(
      harness.service.archiveWorkspace(ownerId, created.workspace.id),
    ).resolves.toMatchObject({ success: true });
    expect(harness.workspaces.get(created.workspace.id).archivedAt).toEqual(
      testTime,
    );
    expect(harness.WorkspaceMemberModel.deleteMany).not.toHaveBeenCalled();
    await expect(
      harness.service.getWorkspace(ownerId, created.workspace.id),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("prevents members from changing workspace settings or assigning roles", async () => {
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId),
      ],
    });
    const created = await createWorkspace(harness);
    const member = await addMember(
      harness,
      created.workspace.id,
      managerId,
      "MEMBER",
    );

    await expect(
      harness.service.updateWorkspace(managerId, created.workspace.id, {
        name: "Escalated",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      harness.service.updateMemberRole(
        managerId,
        created.workspace.id,
        member._id,
        { role: "ADMIN" },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      harness.service.createInvitation(
        managerId,
        created.workspace.id,
        { email: "member-invite@example.com", role: "MEMBER" },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test("allows ADMIN role changes but never lets an actor assign themselves ADMIN", async () => {
    const harness = createWorkspaceHarness({
    users: [
      makeWorkspaceUser(ownerId),
      makeWorkspaceUser(managerId),
    ],
    });
    const created = await createWorkspace(harness);
    const target = await addMember(
    harness,
    created.workspace.id,
    managerId,
    "MEMBER",
    );

    await expect(
    harness.service.updateMemberRole(
      ownerId,
      created.workspace.id,
      target._id,
      { role: "MANAGER" },
    ),
    ).resolves.toMatchObject({ member: { role: "MANAGER" } });
    await expect(
    harness.service.updateMemberRole(
      ownerId,
      created.workspace.id,
      created.membership.id,
      { role: "ADMIN" },
    ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test("allows normal ADMIN demotion and removal while another ADMIN remains", async () => {
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId),
        makeWorkspaceUser(memberId),
      ],
    });
    const created = await createWorkspace(harness);
    const demotedAdmin = await addMember(
      harness,
      created.workspace.id,
      managerId,
      "ADMIN",
    );
    const removedAdmin = await addMember(
      harness,
      created.workspace.id,
      memberId,
      "ADMIN",
    );

    await expect(
      harness.service.updateMemberRole(
        ownerId,
        created.workspace.id,
        demotedAdmin._id,
        { role: "MEMBER" },
      ),
    ).resolves.toMatchObject({ member: { role: "MEMBER" } });
    await expect(
      harness.service.removeMember(
        ownerId,
        created.workspace.id,
        removedAdmin._id,
      ),
    ).resolves.toEqual({ success: true });
    expect(activeAdminCount(harness, created.workspace.id)).toBe(1);
  });

  test("lists safe active member details and removes membership access", async () => {
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId, {
          name: "Morgan Manager",
          email: "manager@example.com",
        }),
      ],
    });
    const created = await createWorkspace(harness);
    const target = await addMember(
      harness,
      created.workspace.id,
      managerId,
      "MEMBER",
    );

    const listed = await harness.service.listMembers(
      ownerId,
      created.workspace.id,
    );
    expect(listed.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          user: expect.objectContaining({
            id: managerId,
            email: "manager@example.com",
          }),
        }),
      ]),
    );
    expect(JSON.stringify(listed)).not.toContain("passwordHash");

    await expect(
      harness.service.removeMember(
        managerId,
        created.workspace.id,
        target._id,
      ),
    ).resolves.toEqual({ success: true });
    expect(target.status).toBe("REMOVED");
    await expect(
      harness.service.getWorkspace(managerId, created.workspace.id),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("protects the last ADMIN and immutable workspace owner", async () => {
    const onlyAdminId = "64b000000000000000000014";
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(onlyAdminId),
      ],
      workspaces: [
        {
          _id: workspaceId,
          name: "Locked",
          slug: "locked",
          owner: ownerId,
          description: "",
          archivedAt: null,
        },
      ],
      members: [
        makeWorkspaceMember({
          role: "MANAGER",
        }),
        makeWorkspaceMember({
          _id: "64b000000000000000000032",
          user: onlyAdminId,
          role: "ADMIN",
        }),
      ],
    });

    await expect(
      harness.service.updateMemberRole(
        onlyAdminId,
        workspaceId,
        "64b000000000000000000032",
        { role: "MEMBER" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      harness.service.removeMember(ownerId, workspaceId, ownerMembershipId),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test("rejects removal of the last non-owner ADMIN", async () => {
    const harness = createWorkspaceHarness({
      users: [makeWorkspaceUser(ownerId), makeWorkspaceUser(adminAId)],
      workspaces: [
        {
          _id: workspaceId,
          name: "Last Admin",
          slug: "last-admin",
          owner: ownerId,
          description: "",
          archivedAt: null,
          membershipMutationLock: null,
        },
      ],
      members: [
        makeWorkspaceMember({ role: "MANAGER" }),
        makeWorkspaceMember({
          _id: "64b000000000000000000032",
          user: adminAId,
          role: "ADMIN",
        }),
      ],
    });

    await expect(
      harness.service.removeMember(
        adminAId,
        workspaceId,
        "64b000000000000000000032",
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(activeAdminCount(harness, workspaceId)).toBe(1);
  });

  test.each([
    ["demotion", (harness, workspace, first, second) => [
      harness.service.updateMemberRole(adminAId, workspace, second._id, {
        role: "MEMBER",
      }),
      harness.service.updateMemberRole(adminBId, workspace, first._id, {
        role: "MEMBER",
      }),
    ]],
    ["removal", (harness, workspace, first, second) => [
      harness.service.removeMember(adminAId, workspace, second._id),
      harness.service.removeMember(adminBId, workspace, first._id),
    ]],
    ["self-leave", (harness, workspace, first, second) => [
      harness.service.removeMember(adminAId, workspace, first._id),
      harness.service.removeMember(adminBId, workspace, second._id),
    ]],
  ])("serializes concurrent ADMIN %s through standalone fallback", async (
    _kind,
    makeOperations,
  ) => {
    const { harness, created, firstAdmin, secondAdmin } =
      await createTwoAdminHarness();

    const results = await Promise.allSettled(
      makeOperations(
        harness,
        created.workspace.id,
        firstAdmin,
        secondAdmin,
      ),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(
      1,
    );
    expect(activeAdminCount(harness, created.workspace.id)).toBe(1);
  });

  test("serializes concurrent ADMIN mutations in the mocked transaction path", async () => {
    const { harness, created, firstAdmin, secondAdmin } =
      await createTwoAdminHarness("supported");

    const outcomes = await Promise.allSettled([
      harness.service.updateMemberRole(
        adminAId,
        created.workspace.id,
        secondAdmin._id,
        { role: "MEMBER" },
      ),
      harness.service.updateMemberRole(
        adminBId,
        created.workspace.id,
        firstAdmin._id,
        { role: "MEMBER" },
      ),
    ]);

    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    expect(activeAdminCount(harness, created.workspace.id)).toBe(1);
  });

  test("fails closed when a standalone membership lock is left held", async () => {
    const { harness, created, firstAdmin, secondAdmin } =
      await createTwoAdminHarness();
    harness.workspaces.get(created.workspace.id).membershipMutationLock =
      "stale-lock";

    await expect(
      harness.service.updateMemberRole(
        adminAId,
        created.workspace.id,
        secondAdmin._id,
        { role: "MEMBER" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(firstAdmin.role).toBe("ADMIN");
    expect(secondAdmin.role).toBe("ADMIN");
    expect(activeAdminCount(harness, created.workspace.id)).toBe(2);
  });

  test("creates invitations with a token hash and enforces manager role limits", async () => {
    let tokenIndex = 0;
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId),
      ],
      invitationTokenFactory: () => {
        tokenIndex += 1;
        return tokenIndex === 1
          ? invitationToken
          : String(tokenIndex).padStart(43, "T");
      },
    });
    const created = await createWorkspace(harness);
    await addMember(harness, created.workspace.id, managerId, "MANAGER");

    const invitation = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: "  new.person@example.com ", role: "MEMBER" },
    );
    const stored = [...harness.invitations.values()][0];

    expect(invitation.invitationToken).toBe(invitationToken);
    expect(invitation.emailDeliveryConfigured).toBe(false);
    expect(stored.email).toBe("new.person@example.com");
    expect(stored.tokenHash).toMatch(/^[a-f\d]{64}$/);
    expect(stored.tokenHash).not.toBe(invitationToken);
    expect(stored).not.toHaveProperty("token");
    expect(invitation.invitation).not.toHaveProperty("tokenHash");
    expect(stored.expiresAt.getTime() - testTime.getTime()).toBe(
      7 * 24 * 60 * 60 * 1000,
    );
    await expect(
      harness.service.createInvitation(
        managerId,
        created.workspace.id,
        { email: "another@example.com", role: "ADMIN" },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      harness.service.createInvitation(
        ownerId,
        created.workspace.id,
        { email: "admin-invite@example.com", role: "ADMIN" },
      ),
    ).resolves.toMatchObject({
      invitation: { role: "ADMIN" },
    });
  });

  test("allows a MANAGER to revoke only an invitation they created", async () => {
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId),
      ],
    });
    const created = await createWorkspace(harness);
    await addMember(harness, created.workspace.id, managerId, "MANAGER");
    const invitation = await harness.service.createInvitation(
      managerId,
      created.workspace.id,
      { email: "manager-invite@example.com", role: "MEMBER" },
    );

    await expect(
      harness.service.revokeInvitation(
        managerId,
        created.workspace.id,
        invitation.invitation.id,
      ),
    ).resolves.toMatchObject({ invitation: { revokedAt: testTime } });
  });

  test("revokes only the requested active invitation and is idempotent", async () => {
    let tokenIndex = 0;
    const harness = createWorkspaceHarness({
      invitationTokenFactory: () => String(++tokenIndex).padStart(43, "T"),
    });
    const created = await createWorkspace(harness);
    const first = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: "first-invite@example.com", role: "MEMBER" },
    );
    const second = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: "second-invite@example.com", role: "MEMBER" },
    );

    const result = await harness.service.revokeInvitation(
      ownerId,
      created.workspace.id,
      second.invitation.id,
    );

    expect(result.invitation.id).toBe(second.invitation.id);
    expect(result).not.toHaveProperty("invitationToken");
    expect(JSON.stringify(result)).not.toContain("tokenHash");
    expect(harness.invitations.get(first.invitation.id).revokedAt).toBeNull();
    expect(harness.invitations.get(second.invitation.id).revokedAt).toEqual(
      testTime,
    );
    await expect(
      harness.service.revokeInvitation(
        ownerId,
        created.workspace.id,
        second.invitation.id,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("rejects cross-workspace invitation ID reuse", async () => {
    let tokenIndex = 0;
    const harness = createWorkspaceHarness({
      invitationTokenFactory: () => String(++tokenIndex).padStart(43, "T"),
    });
    const firstWorkspace = await createWorkspace(harness, "First Workspace");
    const secondWorkspace = await createWorkspace(harness, "Second Workspace");
    const invitation = await harness.service.createInvitation(
      ownerId,
      firstWorkspace.workspace.id,
      { email: "private-invite@example.com", role: "MEMBER" },
    );

    await expect(
      harness.service.revokeInvitation(
        ownerId,
        secondWorkspace.workspace.id,
        invitation.invitation.id,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(
      harness.invitations.get(invitation.invitation.id).revokedAt,
    ).toBeNull();
  });

  test("allows only one concurrent revocation of the selected invitation", async () => {
    let tokenIndex = 0;
    const harness = createWorkspaceHarness({
      invitationTokenFactory: () => String(++tokenIndex).padStart(43, "T"),
    });
    const created = await createWorkspace(harness);
    const first = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: "keep-active@example.com", role: "MEMBER" },
    );
    const second = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: "revoke-concurrently@example.com", role: "MEMBER" },
    );

    const results = await Promise.allSettled([
      harness.service.revokeInvitation(
        ownerId,
        created.workspace.id,
        second.invitation.id,
      ),
      harness.service.revokeInvitation(
        ownerId,
        created.workspace.id,
        second.invitation.id,
      ),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(
      1,
    );
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(
      1,
    );
    expect(harness.invitations.get(first.invitation.id).revokedAt).toBeNull();
    expect(harness.invitations.get(second.invitation.id).revokedAt).toEqual(
      testTime,
    );
  });

  test("prevents duplicate active invitations and hides tokens in production", async () => {
    const harness = createWorkspaceHarness({
      config: { ...workspaceConfig, nodeEnv: "production" },
    });
    const created = await createWorkspace(harness);
    const input = { email: "new.person@example.com", role: "MEMBER" };
    const first = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      input,
    );

    expect(first).not.toHaveProperty("invitationToken");
    expect(first.emailDeliveryConfigured).toBe(false);
    await expect(
      harness.service.createInvitation(ownerId, created.workspace.id, input),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(harness.invitations.size).toBe(1);
  });

  test("retires an expired invitation before creating a replacement", async () => {
    let tokenIndex = 0;
    const harness = createWorkspaceHarness({
      invitationTokenFactory: () => String(++tokenIndex).padStart(43, "T"),
    });
    const created = await createWorkspace(harness);
    const first = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: "invitee@example.com", role: "MEMBER" },
    );
    harness.setNow(new Date(testTime.getTime() + 8 * 24 * 60 * 60 * 1000));

    await harness.service.createInvitation(ownerId, created.workspace.id, {
      email: "invitee@example.com",
      role: "MEMBER",
    });

    expect(harness.invitations.get(first.invitation.id).revokedAt).toEqual(
      new Date(testTime.getTime() + 8 * 24 * 60 * 60 * 1000),
    );
    expect(
      [...harness.invitations.values()].filter(
        (invitation) => invitation.acceptedAt === null && invitation.revokedAt === null,
      ),
    ).toHaveLength(1);
  });

  test("rejects expired invitations", async () => {
    const harness = createWorkspaceHarness();
    const created = await createWorkspace(harness);
    const invitation = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: "invitee@example.com", role: "MEMBER" },
    );
    harness.setNow(new Date(testTime.getTime() + 7 * 24 * 60 * 60 * 1000));

    await expect(
      harness.service.getInvitationDetails(invitation.invitationToken),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      harness.service.acceptInvitation(ownerId, invitation.invitationToken),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("revokes invitations only for permitted roles", async () => {
    const harness = createWorkspaceHarness({
      users: [
        makeWorkspaceUser(ownerId),
        makeWorkspaceUser(managerId),
      ],
    });
    const created = await createWorkspace(harness);
    await addMember(harness, created.workspace.id, managerId, "MANAGER");
    const invitation = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: "invitee@example.com", role: "MEMBER" },
    );

    await expect(
      harness.service.getInvitationDetails(invitation.invitationToken),
    ).resolves.toMatchObject({
      invitation: {
        workspace: { name: "Engineering" },
        role: "MEMBER",
      },
    });
    await expect(
      harness.service.revokeInvitation(
        managerId,
        created.workspace.id,
        invitation.invitation.id,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      harness.service.revokeInvitation(
        ownerId,
        created.workspace.id,
        invitation.invitation.id,
      ),
    ).resolves.toMatchObject({
      invitation: { revokedAt: testTime },
    });
    await expect(
      harness.service.getInvitationDetails(invitation.invitationToken),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("accepts invitations only for matching active user email and prevents reuse", async () => {
    const invitee = makeWorkspaceUser(memberId, {
      email: "invitee@example.com",
    });
    const wrongUser = makeWorkspaceUser(managerId, {
      email: "different@example.com",
    });
    const harness = createWorkspaceHarness({
      users: [makeWorkspaceUser(ownerId), invitee, wrongUser],
    });
    const created = await createWorkspace(harness);
    const invitation = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: invitee.email, role: "MANAGER" },
    );

    await expect(
      harness.service.acceptInvitation(managerId, invitation.invitationToken),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      harness.service.acceptInvitation(memberId, invitation.invitationToken),
    ).resolves.toMatchObject({
      membership: { role: "MANAGER", user: { id: memberId } },
    });
    expect([...harness.invitations.values()][0].acceptedAt).toEqual(testTime);
    await expect(
      harness.service.acceptInvitation(memberId, invitation.invitationToken),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("does not duplicate or accept an invitation for an already-active member", async () => {
    const invitee = makeWorkspaceUser(memberId, {
      email: "already-member@example.com",
    });
    const harness = createWorkspaceHarness({
      users: [makeWorkspaceUser(ownerId), invitee],
    });
    const created = await createWorkspace(harness);
    const invitation = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: invitee.email, role: "MEMBER" },
    );
    await addMember(harness, created.workspace.id, memberId, "MEMBER");

    await expect(
      harness.service.acceptInvitation(memberId, invitation.invitationToken),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(
      [...harness.members.values()].filter(
        (membership) =>
          String(membership.workspace) === created.workspace.id &&
          String(membership.user) === memberId,
      ),
    ).toHaveLength(1);
    expect(
      harness.invitations.get(invitation.invitation.id).acceptedAt,
    ).toBeNull();
  });

  test("allows only one concurrent invitation acceptance", async () => {
    const invitee = makeWorkspaceUser(memberId, {
      email: "invitee@example.com",
    });
    const harness = createWorkspaceHarness({
      users: [makeWorkspaceUser(ownerId), invitee],
    });
    const created = await createWorkspace(harness);
    const invitation = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: invitee.email, role: "MEMBER" },
    );

    const results = await Promise.allSettled([
      harness.service.acceptInvitation(memberId, invitation.invitationToken),
      harness.service.acceptInvitation(memberId, invitation.invitationToken),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(
      1,
    );
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(
      1,
    );
    expect(
      [...harness.members.values()].filter(
        (item) =>
          String(item.workspace) === created.workspace.id &&
          String(item.user) === memberId &&
          item.status === "ACTIVE",
      ),
    ).toHaveLength(1);
  });

  test("accepts invitations through the standalone compare-and-set fallback", async () => {
    const invitee = makeWorkspaceUser(memberId, {
      email: "invitee@example.com",
    });
    const harness = createWorkspaceHarness({
      users: [makeWorkspaceUser(ownerId), invitee],
      transactionMode: "unsupported",
    });
    const created = await createWorkspace(harness);
    const invitation = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: invitee.email, role: "MEMBER" },
    );

    await expect(
      harness.service.acceptInvitation(memberId, invitation.invitationToken),
    ).resolves.toMatchObject({ membership: { role: "MEMBER" } });
    expect([...harness.invitations.values()][0].acceptedAt).toEqual(testTime);
  });

  test("reactivates a removed membership only through a valid invitation", async () => {
    const invitee = makeWorkspaceUser(memberId, {
      email: "invitee@example.com",
    });
    const harness = createWorkspaceHarness({
      users: [makeWorkspaceUser(ownerId), invitee],
    });
    const created = await createWorkspace(harness);
    const removed = await addMember(
      harness,
      created.workspace.id,
      memberId,
      "MEMBER",
      "REMOVED",
    );
    const invitation = await harness.service.createInvitation(
      ownerId,
      created.workspace.id,
      { email: invitee.email, role: "MEMBER" },
    );

    await harness.service.acceptInvitation(memberId, invitation.invitationToken);
    expect(removed.status).toBe("ACTIVE");
    expect(harness.members.size).toBe(2);
  });

  test("rejects malformed workspace, member, and invitation identifiers", async () => {
    const harness = createWorkspaceHarness();

    await expect(
      harness.service.getWorkspace(ownerId, "$ne"),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      harness.service.updateMemberRole(ownerId, workspaceId, "$ne", {
        role: "MEMBER",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      harness.service.getInvitationDetails("bad-token"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
