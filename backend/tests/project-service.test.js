import { jest } from "@jest/globals";
import {
  createProjectHarness,
  makeUser,
  makeWorkspace,
  makeWorkspaceMembership,
  managerId,
  memberId,
  otherWorkspaceId,
  ownerId,
  secondMemberId,
  workspaceId,
} from "./helpers/project-test-helpers.js";

async function createProject(harness, name = "Roadmap") {
  return harness.service.createProject(ownerId, workspaceId, { name });
}

async function addWorkspaceUser(harness, userId, role = "MEMBER") {
  harness.users.set(userId, makeUser(userId));
  return harness.WorkspaceMemberModel.create({
    workspace: workspaceId,
    user: userId,
    role,
    status: "ACTIVE",
  });
}

function activeProjectMembers(harness, projectId, role) {
  return [...harness.projectMembers.values()].filter(
    (membership) =>
      String(membership.project) === projectId &&
      membership.status === "ACTIVE" &&
      (!role || membership.role === role),
  );
}

describe("project service", () => {
  test("creates a project with trusted workspace ownership and initial PROJECT_ADMIN", async () => {
    const harness = createProjectHarness();
    const created = await harness.service.createProject(
      ownerId,
      workspaceId,
      {
        name: "  Launch Plan ",
        description: "  Product delivery ",
        startDate: "2026-01-01",
        dueDate: "2026-02-01",
      },
    );

    expect(created.project).toMatchObject({
      name: "Launch Plan",
      description: "Product delivery",
      workspaceId,
      owner: { id: ownerId },
      createdBy: { id: ownerId },
      status: "PLANNING",
    });
    expect(created.membership).toMatchObject({
      projectId: created.project.id,
      workspaceId,
      user: { id: ownerId },
      role: "PROJECT_ADMIN",
      status: "ACTIVE",
    });
    expect(harness.projects.get(created.project.id).initializing).toBe(false);
    await expect(
      harness.service.createProject(ownerId, workspaceId, {
        name: "Spoofed",
        owner: managerId,
        workspace: otherWorkspaceId,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("compensates project creation when standalone membership creation fails", async () => {
    const harness = createProjectHarness();
    const membershipError = new Error("membership write failed");
    harness.ProjectMemberModel.create.mockRejectedValueOnce(membershipError);

    await expect(
      createProject(harness, "Compensated"),
    ).rejects.toBe(membershipError);
    expect(harness.projects.size).toBe(0);
    expect(harness.projectMembers.size).toBe(0);
  });

  test("does not run standalone fallback after an unrelated transaction failure", async () => {
    const harness = createProjectHarness();
    const transactionError = new Error("transaction write failed");
    const session = {
      withTransaction: jest.fn(async () => {
        throw transactionError;
      }),
      endSession: jest.fn(async () => {}),
    };
    harness.mongooseInstance.startSession.mockResolvedValue(session);

    await expect(createProject(harness)).rejects.toBe(transactionError);
    expect(harness.ProjectModel.create).not.toHaveBeenCalled();
    expect(harness.ProjectMemberModel.create).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  test("mock transaction control flow commits project creation and membership mutations", async () => {
    const harness = createProjectHarness({ transactionMode: "supported" });
    const created = await createProject(harness, "Transactional");
    const createSession = harness.sessions[0];

    expect(created.membership).toMatchObject({
      projectId: created.project.id,
      role: "PROJECT_ADMIN",
      status: "ACTIVE",
    });
    expect(createSession.callbackSessions).toEqual([createSession]);
    expect(createSession.commitCount).toBe(1);
    expect(createSession.abortCount).toBe(0);
    expect(harness.ProjectModel.create.mock.calls[0][1]).toEqual({
      session: createSession,
    });
    expect(harness.ProjectMemberModel.create.mock.calls[0][1]).toEqual({
      session: createSession,
    });

    await addWorkspaceUser(harness, memberId);
    const added = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      { userId: memberId },
    );
    const membershipSession = harness.sessions[1];

    expect(added.member).toMatchObject({
      user: { id: memberId },
      status: "ACTIVE",
    });
    expect(membershipSession.callbackSessions).toEqual([membershipSession]);
    expect(membershipSession.commitCount).toBe(1);
    expect(membershipSession.abortCount).toBe(0);
    expect(
      harness.ProjectMemberModel.create.mock.calls.at(-1)[1],
    ).toEqual({ session: membershipSession });
  });

  test("mock transaction callback failures roll back project and membership writes", async () => {
    const harness = createProjectHarness({ transactionMode: "supported" });
    const membershipError = new Error("simulated membership write failure");
    harness.ProjectMemberModel.create.mockRejectedValueOnce(membershipError);

    await expect(createProject(harness)).rejects.toBe(membershipError);

    expect(harness.projects.size).toBe(0);
    expect(harness.projectMembers.size).toBe(0);
    expect(harness.sessions[0].callbackSessions).toEqual([
      harness.sessions[0],
    ]);
    expect(harness.sessions[0].commitCount).toBe(0);
    expect(harness.sessions[0].abortCount).toBe(1);
  });

  test("mock transaction callback failures roll back membership mutations and project locks", async () => {
    const harness = createProjectHarness({ transactionMode: "supported" });
    const project = await createProject(harness);
    await addWorkspaceUser(harness, memberId);
    const mutationError = new Error("simulated membership mutation failure");
    harness.ProjectMemberModel.create.mockRejectedValueOnce(mutationError);

    await expect(
      harness.service.addProjectMember(
        ownerId,
        workspaceId,
        project.project.id,
        { userId: memberId },
      ),
    ).rejects.toBe(mutationError);

    expect(harness.projects.get(project.project.id).membershipMutationLock).toBeNull();
    expect(activeProjectMembers(harness, project.project.id)).toHaveLength(1);
    expect(harness.sessions[1].commitCount).toBe(0);
    expect(harness.sessions[1].abortCount).toBe(1);
  });

  test("mock transaction commit failures abort and restore all in-memory writes", async () => {
    const harness = createProjectHarness({ transactionMode: "commit-failure" });

    await expect(createProject(harness)).rejects.toMatchObject({
      message: "Simulated transaction commit failure.",
    });

    expect(harness.projects.size).toBe(0);
    expect(harness.projectMembers.size).toBe(0);
    expect(harness.sessions[0].commitCount).toBe(0);
    expect(harness.sessions[0].abortCount).toBe(1);
  });

  test("returns a safe operational error and logs identifiers if creation compensation fails", async () => {
    const harness = createProjectHarness();
    const membershipError = new Error("membership write failed");
    const cleanupError = Object.assign(new Error("database details"), {
      code: 91,
    });
    harness.ProjectMemberModel.create.mockRejectedValueOnce(membershipError);
    harness.ProjectModel.deleteOne.mockRejectedValueOnce(cleanupError);

    await expect(createProject(harness, "Needs recovery")).rejects.toMatchObject({
      statusCode: 503,
      message: "Project creation could not be completed cleanly.",
      cause: expect.any(AggregateError),
    });

    const [projectId, project] = [...harness.projects.entries()][0];
    expect(project.initializing).toBe(true);
    expect(harness.logger.error).toHaveBeenCalledWith(
      "Project creation compensation failed:",
      expect.objectContaining({
        projectId,
        creationError: "Error",
        cleanupError: "Error",
        cleanupErrorCode: 91,
      }),
    );
  });

  test("allows workspace MANAGER project creation but not workspace MEMBER creation", async () => {
    const harness = createProjectHarness();
    await addWorkspaceUser(harness, managerId, "MANAGER");
    await addWorkspaceUser(harness, memberId, "MEMBER");

    await expect(
      harness.service.createProject(managerId, workspaceId, {
        name: "Manager Project",
      }),
    ).resolves.toMatchObject({
      project: { owner: { id: managerId } },
    });
    await expect(
      harness.service.createProject(memberId, workspaceId, {
        name: "Unauthorized Project",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test("lists workspace-wide projects to ADMINs and MANAGERs, and assigned projects to MEMBERs", async () => {
    const harness = createProjectHarness();
    const alpha = await createProject(harness, "Alpha Plan");
    const beta = await createProject(harness, "Beta Plan");
    const gamma = await createProject(harness, "Gamma Plan");
    await addWorkspaceUser(harness, memberId);
    await harness.service.addProjectMember(ownerId, workspaceId, alpha.project.id, {
      userId: memberId,
    });

    const managerWorkspaceMembership = await addWorkspaceUser(
      harness,
      managerId,
      "MANAGER",
    );
    expect(managerWorkspaceMembership.status).toBe("ACTIVE");
    await expect(
      harness.service.listProjects(managerId, workspaceId),
    ).resolves.toMatchObject({
      pagination: { total: 3 },
      projects: expect.arrayContaining([
        expect.objectContaining({ id: alpha.project.id }),
        expect.objectContaining({ id: beta.project.id }),
        expect.objectContaining({ id: gamma.project.id }),
      ]),
    });
    await expect(
      harness.service.listProjects(memberId, workspaceId),
    ).resolves.toMatchObject({
      pagination: { total: 1 },
      projects: [expect.objectContaining({ id: alpha.project.id })],
    });

    await harness.service.updateProject(ownerId, workspaceId, beta.project.id, {
      status: "ACTIVE",
    });
    const filtered = await harness.service.listProjects(ownerId, workspaceId, {
      page: "2",
      limit: "1",
      search: "plan",
      sortBy: "name",
      sortOrder: "asc",
    });
    expect(filtered).toMatchObject({
      pagination: { page: 2, limit: 1, total: 3, totalPages: 3 },
      projects: [expect.objectContaining({ name: "Beta Plan" })],
    });
    await expect(
      harness.service.listProjects(ownerId, workspaceId, {
        status: "ACTIVE",
        owner: ownerId,
      }),
    ).resolves.toMatchObject({
      pagination: { total: 1 },
      projects: [expect.objectContaining({ id: beta.project.id })],
    });
    await expect(
      harness.service.listProjects(ownerId, workspaceId, {
        status: "ARCHIVED",
      }),
    ).resolves.toMatchObject({ pagination: { total: 0 } });
  });

  test("hides cross-workspace projects and requires project membership for workspace MEMBERs", async () => {
    const harness = createProjectHarness();
    const primary = await createProject(harness, "Primary");
    harness.workspaces.set(
      otherWorkspaceId,
      makeWorkspace({ _id: otherWorkspaceId, slug: "other-workspace" }),
    );
    await harness.WorkspaceMemberModel.create({
      workspace: otherWorkspaceId,
      user: ownerId,
      role: "ADMIN",
      status: "ACTIVE",
    });
    const foreign = await harness.service.createProject(
      ownerId,
      otherWorkspaceId,
      { name: "Foreign" },
    );
    await expect(
      harness.service.getProject(ownerId, workspaceId, foreign.project.id),
    ).rejects.toMatchObject({ statusCode: 404 });

    await addWorkspaceUser(harness, memberId);
    await expect(
      harness.service.getProject(memberId, workspaceId, primary.project.id),
    ).rejects.toMatchObject({ statusCode: 404 });
    const member = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      primary.project.id,
      { userId: memberId },
    );
    expect(member.member.user.id).toBe(memberId);
    await expect(
      harness.service.getProject(memberId, workspaceId, primary.project.id),
    ).resolves.toMatchObject({ project: { id: primary.project.id } });

    harness.workspaceMembers
      .get(
        [...harness.workspaceMembers.values()].find(
          (item) =>
            String(item.workspace) === workspaceId &&
            String(item.user) === memberId,
        )._id,
      ).status = "REMOVED";
    await expect(
      harness.service.getProject(memberId, workspaceId, primary.project.id),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("rejects disabled users and archived workspaces", async () => {
    const harness = createProjectHarness();
    const created = await createProject(harness);
    await addWorkspaceUser(harness, memberId);
    await harness.service.addProjectMember(ownerId, workspaceId, created.project.id, {
      userId: memberId,
    });
    harness.users.get(memberId).status = "DISABLED";
    await expect(
      harness.service.getProject(memberId, workspaceId, created.project.id),
    ).rejects.toMatchObject({ statusCode: 401 });

    harness.workspaces.get(workspaceId).archivedAt = new Date();
    await expect(
      harness.service.getProject(ownerId, workspaceId, created.project.id),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("updates allowlisted fields and validates dates against existing values", async () => {
    const harness = createProjectHarness();
    const created = await harness.service.createProject(ownerId, workspaceId, {
      name: "Initial",
      startDate: "2026-01-10",
      dueDate: "2026-02-10",
    });

    await expect(
      harness.service.updateProject(ownerId, workspaceId, created.project.id, {
        name: "Updated",
        status: "ACTIVE",
      }),
    ).resolves.toMatchObject({
      project: { name: "Updated", status: "ACTIVE" },
    });
    await expect(
      harness.service.updateProject(ownerId, workspaceId, created.project.id, {
        dueDate: "2026-01-01",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      harness.service.updateProject(ownerId, workspaceId, created.project.id, {
        createdBy: managerId,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(harness.projects.get(created.project.id).dueDate).toEqual(
      new Date("2026-02-10T00:00:00.000Z"),
    );
  });

  test("enforces project administration and archives without deleting project data", async () => {
    const harness = createProjectHarness();
    await addWorkspaceUser(harness, managerId, "MANAGER");
    await addWorkspaceUser(harness, memberId, "MEMBER");
    const project = await harness.service.createProject(
      managerId,
      workspaceId,
      { name: "Managed" },
    );

    await expect(
      harness.service.updateProject(ownerId, workspaceId, project.project.id, {
        name: "Admin Update",
      }),
    ).resolves.toMatchObject({ project: { name: "Admin Update" } });
    await expect(
      harness.service.archiveProject(memberId, workspaceId, project.project.id),
    ).rejects.toMatchObject({ statusCode: 404 });

    await expect(
      harness.service.archiveProject(
        managerId,
        workspaceId,
        project.project.id,
      ),
    ).resolves.toMatchObject({
      project: { status: "ARCHIVED" },
    });
    expect(harness.projects.has(project.project.id)).toBe(true);
    await expect(
      harness.service.listProjects(managerId, workspaceId),
    ).resolves.toMatchObject({ pagination: { total: 0 } });
    await expect(
      harness.service.getProject(managerId, workspaceId, project.project.id),
    ).resolves.toMatchObject({
      project: { id: project.project.id, status: "ARCHIVED" },
    });
    await expect(
      harness.service.getProject(ownerId, workspaceId, project.project.id),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });
    await expect(
      harness.service.listProjects(ownerId, workspaceId, {
        status: "ARCHIVED",
      }),
    ).resolves.toMatchObject({ pagination: { total: 1 } });
  });

  test("adds only active workspace members and handles duplicate/reactivated membership", async () => {
    const harness = createProjectHarness();
    const created = await createProject(harness);
    await addWorkspaceUser(harness, memberId);

    const added = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      { userId: memberId, role: "PROJECT_MEMBER" },
    );
    await expect(
      harness.service.addProjectMember(ownerId, workspaceId, created.project.id, {
        userId: memberId,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await harness.service.removeProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      added.member.id,
    );
    await expect(
      harness.service.getProject(memberId, workspaceId, created.project.id),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      harness.service.addProjectMember(ownerId, workspaceId, created.project.id, {
        userId: memberId,
      }),
    ).resolves.toMatchObject({ member: { status: "ACTIVE" } });
    await expect(
      harness.service.addProjectMember(ownerId, workspaceId, created.project.id, {
        userId: secondMemberId,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });

    harness.users.set(secondMemberId, makeUser(secondMemberId));
    harness.workspaces.set(
      otherWorkspaceId,
      makeWorkspace({ _id: otherWorkspaceId, slug: "other-workspace" }),
    );
    await harness.WorkspaceMemberModel.create({
      workspace: otherWorkspaceId,
      user: secondMemberId,
      role: "MEMBER",
      status: "ACTIVE",
    });
    await expect(
      harness.service.addProjectMember(ownerId, workspaceId, created.project.id, {
        userId: secondMemberId,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("lists safe project members and excludes inactive workspace membership", async () => {
    const harness = createProjectHarness();
    const created = await createProject(harness);
    await addWorkspaceUser(harness, memberId);
    const added = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      { userId: memberId },
    );
    const listed = await harness.service.listProjectMembers(
      memberId,
      workspaceId,
      created.project.id,
    );
    expect(listed.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: created.membership.id,
          user: expect.objectContaining({
            id: ownerId,
            email: "0011@example.test",
          }),
        }),
        expect.objectContaining({
          id: added.member.id,
          user: expect.objectContaining({
            id: memberId,
            email: "0013@example.test",
          }),
        }),
      ]),
    );
    expect(listed.members).toHaveLength(2);
    expect(JSON.stringify(listed)).not.toContain("passwordHash");
    const workspaceMember = [...harness.workspaceMembers.values()].find(
      (item) =>
        String(item.workspace) === workspaceId &&
        String(item.user) === memberId,
    );
    workspaceMember.status = "REMOVED";
    await expect(
      harness.service.listProjectMembers(
        ownerId,
        workspaceId,
        created.project.id,
      ),
    ).resolves.toMatchObject({
      members: [
        expect.objectContaining({
          user: expect.objectContaining({ id: ownerId }),
        }),
      ],
    });
  });

  test("protects the project owner and the last PROJECT_ADMIN", async () => {
    const harness = createProjectHarness();
    const created = await createProject(harness);
    await addWorkspaceUser(harness, memberId);
    const otherAdmin = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      { userId: memberId, role: "PROJECT_ADMIN" },
    );
    await expect(
      harness.service.updateProjectMemberRole(
        ownerId,
        workspaceId,
        created.project.id,
        created.membership.id,
        { role: "PROJECT_MEMBER" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      harness.service.removeProjectMember(
        ownerId,
        workspaceId,
        created.project.id,
        created.membership.id,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      harness.service.updateProjectMemberRole(
        ownerId,
        workspaceId,
        created.project.id,
        otherAdmin.member.id,
        { role: "PROJECT_MEMBER" },
      ),
    ).resolves.toMatchObject({ member: { role: "PROJECT_MEMBER" } });
  });

  test("rejects demotion and removal of the final project administrator", async () => {
    const harness = createProjectHarness();
    const created = await createProject(harness);
    const ownerMember = harness.projectMembers.get(created.membership.id);
    ownerMember.role = "PROJECT_MEMBER";
    await addWorkspaceUser(harness, memberId);
    const onlyAdmin = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      { userId: memberId, role: "PROJECT_ADMIN" },
    );

    await expect(
      harness.service.updateProjectMemberRole(
        ownerId,
        workspaceId,
        created.project.id,
        onlyAdmin.member.id,
        { role: "PROJECT_MEMBER" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      harness.service.removeProjectMember(
        ownerId,
        workspaceId,
        created.project.id,
        onlyAdmin.member.id,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(
      activeProjectMembers(harness, created.project.id, "PROJECT_ADMIN"),
    ).toHaveLength(1);
  });

  test("allows workspace ADMINs to bypass project membership checks", async () => {
    const harness = createProjectHarness();
    const project = await harness.service.createProject(ownerId, workspaceId, {
      name: "Admin Visible",
    });
    await expect(
      harness.service.getProject(ownerId, workspaceId, project.project.id),
    ).resolves.toMatchObject({ project: { id: project.project.id } });
    await expect(
      harness.service.listProjectMembers(
        ownerId,
        workspaceId,
        project.project.id,
      ),
    ).resolves.toMatchObject({ members: expect.any(Array) });
  });

  test.each(["demotion", "removal", "self-removal"])(
    "serializes concurrent project ADMIN %s operations",
    async (operation) => {
      const harness = createProjectHarness({
        users: [
          makeUser(ownerId),
          makeUser(managerId),
          makeUser(memberId),
          makeUser(secondMemberId),
        ],
        workspaceMembers: [
          makeWorkspaceMembership(),
          makeWorkspaceMembership({
            _id: "64b000000000000000000032",
            user: managerId,
            role: "MEMBER",
          }),
          makeWorkspaceMembership({
            _id: "64b000000000000000000033",
            user: memberId,
            role: "MEMBER",
          }),
          makeWorkspaceMembership({
            _id: "64b000000000000000000034",
            user: secondMemberId,
            role: "MEMBER",
          }),
        ],
      });
      const project = await createProject(harness);
      harness.projectMembers.get(project.membership.id).role =
        "PROJECT_MEMBER";
      const first = await harness.service.addProjectMember(
        ownerId,
        workspaceId,
        project.project.id,
        { userId: memberId, role: "PROJECT_ADMIN" },
      );
      const second = await harness.service.addProjectMember(
        ownerId,
        workspaceId,
        project.project.id,
        { userId: secondMemberId, role: "PROJECT_ADMIN" },
      );
      const operations =
        operation === "demotion"
          ? [
              harness.service.updateProjectMemberRole(
                memberId,
                workspaceId,
                project.project.id,
                second.member.id,
                { role: "PROJECT_MEMBER" },
              ),
              harness.service.updateProjectMemberRole(
                secondMemberId,
                workspaceId,
                project.project.id,
                first.member.id,
                { role: "PROJECT_MEMBER" },
              ),
            ]
          : operation === "removal"
          ? [
              harness.service.removeProjectMember(
                memberId,
                workspaceId,
                project.project.id,
                second.member.id,
              ),
              harness.service.removeProjectMember(
                secondMemberId,
                workspaceId,
                project.project.id,
                first.member.id,
              ),
            ]
          : [
              harness.service.removeProjectMember(
                memberId,
                workspaceId,
                project.project.id,
                first.member.id,
              ),
              harness.service.removeProjectMember(
                secondMemberId,
                workspaceId,
                project.project.id,
                second.member.id,
              ),
            ];

      const outcomes = await Promise.allSettled(operations);
      expect(
        outcomes.filter((outcome) => outcome.status === "fulfilled"),
      ).toHaveLength(1);
      expect(
        activeProjectMembers(harness, project.project.id, "PROJECT_ADMIN"),
      ).toHaveLength(1);
    },
  );

  test("acquires and releases membership locks only with the acquired token", async () => {
    const harness = createProjectHarness();
    const project = await createProject(harness);
    await addWorkspaceUser(harness, memberId);
    harness.ProjectModel.updateOne.mockClear();

    await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      project.project.id,
      { userId: memberId },
    );

    const [acquireCall, releaseCall] = harness.ProjectModel.updateOne.mock.calls;
    const [acquireFilter, acquireUpdate] = acquireCall;
    const [releaseFilter, releaseUpdate] = releaseCall;
    const lockToken = acquireUpdate.$set.membershipMutationLock;
    expect(acquireFilter.membershipMutationLock).toBeNull();
    expect(typeof lockToken).toBe("string");
    expect(releaseFilter.membershipMutationLock).toBe(lockToken);
    expect(releaseUpdate.$set.membershipMutationLock).toBeNull();
    expect(harness.projects.get(project.project.id).membershipMutationLock).toBeNull();
  });

  test("fails closed on a stale lock and preserves it for administrative recovery", async () => {
    const harness = createProjectHarness();
    const project = await createProject(harness);
    await addWorkspaceUser(harness, memberId);
    const staleToken = "stale-lock-owner-token";
    harness.projects.get(project.project.id).membershipMutationLock = staleToken;

    await expect(
      harness.service.addProjectMember(
        ownerId,
        workspaceId,
        project.project.id,
        { userId: memberId },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(harness.projects.get(project.project.id).membershipMutationLock).toBe(
      staleToken,
    );
    expect(
      activeProjectMembers(harness, project.project.id),
    ).toHaveLength(1);
  });

  test("rejects release when the project lock owner changes during an operation", async () => {
    const harness = createProjectHarness();
    const project = await createProject(harness);
    await addWorkspaceUser(harness, memberId);
    const otherToken = "different-process-lock-token";
    const originalUpdateOne =
      harness.ProjectModel.updateOne.getMockImplementation();
    let lockWrites = 0;
    harness.ProjectModel.updateOne.mockImplementation(
      async (filter, update, options) => {
        lockWrites += 1;
        if (lockWrites === 2) {
          harness.projects.get(project.project.id).membershipMutationLock =
            otherToken;
        }
        return originalUpdateOne(filter, update, options);
      },
    );

    await expect(
      harness.service.addProjectMember(
        ownerId,
        workspaceId,
        project.project.id,
        { userId: memberId },
      ),
    ).rejects.toMatchObject({
      statusCode: 503,
      message: "Project membership update could not be finalized.",
    });

    expect(harness.projects.get(project.project.id).membershipMutationLock).toBe(
      otherToken,
    );
    expect(
      activeProjectMembers(harness, project.project.id),
    ).toHaveLength(2);
  });

  test("releases a standalone lock after a mutation callback fails", async () => {
    const harness = createProjectHarness();
    const project = await createProject(harness);
    await addWorkspaceUser(harness, memberId);
    const mutationError = new Error("simulated membership failure");
    harness.ProjectMemberModel.create.mockRejectedValueOnce(mutationError);

    await expect(
      harness.service.addProjectMember(
        ownerId,
        workspaceId,
        project.project.id,
        { userId: memberId },
      ),
    ).rejects.toBe(mutationError);

    expect(harness.projects.get(project.project.id).membershipMutationLock).toBeNull();
    expect(activeProjectMembers(harness, project.project.id)).toHaveLength(1);
  });

  test("applies archived-project view policy and keeps archived projects read-only", async () => {
    const harness = createProjectHarness();
    const created = await createProject(harness);
    await addWorkspaceUser(harness, managerId, "MANAGER");
    await addWorkspaceUser(harness, memberId, "MEMBER");
    await addWorkspaceUser(harness, secondMemberId, "MEMBER");
    const managerAdmin = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      { userId: managerId, role: "PROJECT_ADMIN" },
    );
    const memberAdmin = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      { userId: memberId, role: "PROJECT_ADMIN" },
    );
    const regularMember = await harness.service.addProjectMember(
      ownerId,
      workspaceId,
      created.project.id,
      { userId: secondMemberId },
    );

    await harness.service.archiveProject(ownerId, workspaceId, created.project.id);
    harness.workspaceMembers
      .get(
        [...harness.workspaceMembers.values()].find(
          (item) => String(item.user) === ownerId,
        )._id,
      ).role = "MEMBER";
    harness.projectMembers.get(created.membership.id).role = "PROJECT_MEMBER";
    harness.workspaceMembers
      .get(
        [...harness.workspaceMembers.values()].find(
          (item) => String(item.user) === secondMemberId,
        )._id,
      ).role = "ADMIN";

    await expect(
      harness.service.getProject(ownerId, workspaceId, created.project.id),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });
    await expect(
      harness.service.getProject(managerId, workspaceId, created.project.id),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });
    await expect(
      harness.service.getProject(memberId, workspaceId, created.project.id),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });
    await expect(
      harness.service.getProject(secondMemberId, workspaceId, created.project.id),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });

    await expect(
      harness.service.listProjects(ownerId, workspaceId),
    ).resolves.toMatchObject({ pagination: { total: 0 } });
    await expect(
      harness.service.listProjects(ownerId, workspaceId, {
        status: "ARCHIVED",
      }),
    ).resolves.toMatchObject({
      pagination: { total: 1 },
      projects: [expect.objectContaining({ id: created.project.id })],
    });
    await expect(
      harness.service.listProjects(managerId, workspaceId, {
        status: "ARCHIVED",
      }),
    ).resolves.toMatchObject({ pagination: { total: 1 } });
    await expect(
      harness.service.listProjects(memberId, workspaceId, {
        status: "ARCHIVED",
      }),
    ).resolves.toMatchObject({ pagination: { total: 1 } });
    await expect(
      harness.service.listProjects(secondMemberId, workspaceId, {
        status: "ARCHIVED",
      }),
    ).resolves.toMatchObject({ pagination: { total: 1 } });

    await expect(
      harness.service.updateProject(ownerId, workspaceId, created.project.id, {
        name: "No edits",
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      harness.service.addProjectMember(ownerId, workspaceId, created.project.id, {
        userId: secondMemberId,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      harness.service.updateProjectMemberRole(
        ownerId,
        workspaceId,
        created.project.id,
        managerAdmin.member.id,
        { role: "PROJECT_MEMBER" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      harness.service.removeProjectMember(
        ownerId,
        workspaceId,
        created.project.id,
        memberAdmin.member.id,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    harness.workspaceMembers
      .get(
        [...harness.workspaceMembers.values()].find(
          (item) => String(item.user) === memberId,
        )._id,
      ).status = "REMOVED";
    await expect(
      harness.service.getProject(memberId, workspaceId, created.project.id),
    ).rejects.toMatchObject({ statusCode: 404 });
    harness.workspaces.get(workspaceId).archivedAt = new Date();
    await expect(
      harness.service.getProject(ownerId, workspaceId, created.project.id),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(regularMember.member.status).toBe("ACTIVE");
  });
});
