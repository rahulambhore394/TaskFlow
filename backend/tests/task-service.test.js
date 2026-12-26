import {
  createTaskHarness,
  inactiveMemberId,
  makeTask,
  managerId,
  memberId,
  otherProjectId,
  otherWorkspaceId,
  ownerId,
  projectId,
  secondMemberId,
  siblingProjectId,
  taskId,
  testTime,
  workspaceId,
} from "./helpers/task-test-helpers.js";

async function makeInitialTask(harness, overrides = {}) {
  const task = makeTask(overrides);
  harness.tasks.set(String(task._id), task);
  return task;
}

describe("task service", () => {
  test("creates trusted scoped tasks with safe defaults and creator attribution", async () => {
    const harness = createTaskHarness();
    const result = await harness.service.createTask(
      ownerId,
      workspaceId,
      projectId,
      {
        title: "  Release checklist ",
        description: "  Coordinate release ",
        dueDate: "2026-12-31",
      },
    );

    expect(result.task).toMatchObject({
      title: "Release checklist",
      description: "Coordinate release",
      workspaceId,
      projectId,
      status: "TODO",
      priority: "MEDIUM",
      assignedTo: null,
      createdBy: { id: ownerId },
    });
    expect(harness.tasks.get(result.task.id)).toMatchObject({
      workspace: workspaceId,
      project: projectId,
      createdBy: ownerId,
      completedAt: null,
      deletedAt: null,
    });
    await expect(
      harness.service.createTask(ownerId, workspaceId, projectId, {
        title: "Spoofed",
        workspace: otherWorkspaceId,
        project: otherProjectId,
        createdBy: managerId,
        completedAt: testTime,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("uses existing project authorization for manager and project-admin access", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness);

    await expect(
      harness.service.listTasks(managerId, workspaceId, projectId),
    ).resolves.toMatchObject({ tasks: [{ id: taskId }] });
    await expect(
      harness.service.createTask(managerId, workspaceId, projectId, {
        title: "Not manageable",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    harness.projectMembers.set("manager-admin", {
      _id: "manager-admin",
      project: projectId,
      workspace: workspaceId,
      user: managerId,
      role: "PROJECT_ADMIN",
      status: "ACTIVE",
    });
    await expect(
      harness.service.createTask(managerId, workspaceId, projectId, {
        title: "Manager administers project",
      }),
    ).resolves.toMatchObject({
      task: { title: "Manager administers project" },
    });
  });

  test("allows project members to view tasks but not create, edit, assign, or delete", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness);
    const result = await harness.service.listTasks(
      memberId,
      workspaceId,
      projectId,
    );
    expect(result.tasks).toHaveLength(1);

    await expect(
      harness.service.createTask(memberId, workspaceId, projectId, {
        title: "Forbidden",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      harness.service.updateTask(
        memberId,
        workspaceId,
        projectId,
        taskId,
        { title: "Forbidden" },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      harness.service.updateTaskAssignee(
        memberId,
        workspaceId,
        projectId,
        taskId,
        { assignedTo: secondMemberId },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      harness.service.deleteTask(memberId, workspaceId, projectId, taskId),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test("supports task reads, updates, and soft deletion for a project administrator", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness);
    const details = await harness.service.getTask(
      ownerId,
      workspaceId,
      projectId,
      taskId,
    );
    expect(details.task.id).toBe(taskId);

    const updated = await harness.service.updateTask(
      ownerId,
      workspaceId,
      projectId,
      taskId,
      { title: "Updated", priority: "HIGH" },
    );
    expect(updated.task).toMatchObject({ title: "Updated", priority: "HIGH" });
    expect(
      await harness.service.deleteTask(
        ownerId,
        workspaceId,
        projectId,
        taskId,
      ),
    ).toEqual({ success: true });
    await expect(
      harness.service.getTask(ownerId, workspaceId, projectId, taskId),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      harness.service.listTasks(ownerId, workspaceId, projectId),
    ).resolves.toMatchObject({ tasks: [], pagination: { total: 0 } });
  });

  test("only active project members can update the status of their assigned tasks", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness, { assignedTo: memberId });

    const completed = await harness.service.updateTaskStatus(
      memberId,
      workspaceId,
      projectId,
      taskId,
      { status: "COMPLETED" },
    );
    expect(completed.task.status).toBe("COMPLETED");
    expect(completed.task.completedAt).toEqual(testTime);
    expect(harness.TaskModel.findOneAndUpdate.mock.calls.at(-1)[0]).toMatchObject({
      assignedTo: memberId,
    });

    const reopened = await harness.service.updateTaskStatus(
      memberId,
      workspaceId,
      projectId,
      taskId,
      { status: "IN_PROGRESS" },
    );
    expect(reopened.task.status).toBe("IN_PROGRESS");
    expect(reopened.task.completedAt).toBeNull();

    await expect(
      harness.service.updateTaskStatus(
        secondMemberId,
        workspaceId,
        projectId,
        taskId,
        { status: "TODO" },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test("validates project dates across partial task updates", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness, {
      startDate: new Date("2026-12-20T00:00:00.000Z"),
      dueDate: new Date("2026-12-30T00:00:00.000Z"),
    });

    await expect(
      harness.service.updateTask(
        ownerId,
        workspaceId,
        projectId,
        taskId,
        { startDate: "2027-01-01" },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test("assigns only active members of this workspace and project", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness);
    await expect(
      harness.service.updateTaskAssignee(
        ownerId,
        workspaceId,
        projectId,
        taskId,
        { assignedTo: memberId },
      ),
    ).resolves.toMatchObject({
      task: { assignedTo: { id: memberId, name: "Task User" } },
    });
    await expect(
      harness.service.updateTaskAssignee(
        ownerId,
        workspaceId,
        projectId,
        taskId,
        { assignedTo: inactiveMemberId },
      ),
    ).rejects.toMatchObject({ statusCode: 404 });

    const crossProjectUser = "64b000000000000000000019";
    const crossProjectHarness = createTaskHarness();
    crossProjectHarness.users.set(crossProjectUser, {
      _id: crossProjectUser,
      status: "ACTIVE",
      name: "Sibling Project User",
      email: "sibling@example.test",
    });
    crossProjectHarness.workspaceMembers.set("sibling-workspace-member", {
      _id: "sibling-workspace-member",
      workspace: workspaceId,
      user: crossProjectUser,
      role: "MEMBER",
      status: "ACTIVE",
    });
    crossProjectHarness.projectMembers.set("sibling-project-member", {
      _id: "sibling-project-member",
      project: siblingProjectId,
      workspace: workspaceId,
      user: crossProjectUser,
      role: "PROJECT_MEMBER",
      status: "ACTIVE",
    });
    await makeInitialTask(crossProjectHarness);
    await expect(
      crossProjectHarness.service.updateTaskAssignee(
        ownerId,
        workspaceId,
        projectId,
        taskId,
        { assignedTo: crossProjectUser },
      ),
    ).rejects.toMatchObject({ statusCode: 404 });

    const crossWorkspaceUser = "64b000000000000000000016";
    const crossWorkspaceHarness = createTaskHarness({
      users: [
        ...[ownerId, managerId, memberId, secondMemberId, inactiveMemberId].map(
          (id) => ({
            _id: id,
            name: "Task User",
            email: `${id.slice(-4)}@example.test`,
            status: "ACTIVE",
          }),
        ),
        {
          _id: crossWorkspaceUser,
          name: "Other User",
          email: "other@example.test",
          status: "ACTIVE",
        },
      ],
      workspaceMembers: [
        {
          _id: "owner-active",
          workspace: workspaceId,
          user: ownerId,
          role: "ADMIN",
          status: "ACTIVE",
        },
        {
          _id: "other-workspace-user",
          workspace: otherWorkspaceId,
          user: crossWorkspaceUser,
          role: "MEMBER",
          status: "ACTIVE",
        },
      ],
      projectMembers: [
        {
          _id: "owner-project-admin",
          project: projectId,
          workspace: workspaceId,
          user: ownerId,
          role: "PROJECT_ADMIN",
          status: "ACTIVE",
        },
        {
          _id: "other-project-user",
          project: otherProjectId,
          workspace: otherWorkspaceId,
          user: crossWorkspaceUser,
          role: "PROJECT_MEMBER",
          status: "ACTIVE",
        },
      ],
    });
    await makeInitialTask(crossWorkspaceHarness);
    await expect(
      crossWorkspaceHarness.service.updateTaskAssignee(
        ownerId,
        workspaceId,
        projectId,
        taskId,
        { assignedTo: crossWorkspaceUser },
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("filters, searches, sorts, and paginates in the scoped database query", async () => {
    const late = makeTask({
      _id: "64b000000000000000000042",
      title: "Design landing page",
      description: "Visual review",
      status: "IN_PROGRESS",
      priority: "HIGH",
      assignedTo: memberId,
      dueDate: new Date("2026-12-30T00:00:00.000Z"),
      createdAt: new Date("2026-12-02T00:00:00.000Z"),
    });
    const early = makeTask({
      _id: "64b000000000000000000043",
      title: "Confirm release",
      description: "Prepare launch",
      status: "TODO",
      priority: "LOW",
      assignedTo: secondMemberId,
      dueDate: new Date("2026-12-28T00:00:00.000Z"),
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
    });
    const harness = createTaskHarness({ tasks: [late, early] });

    await expect(
      harness.service.listTasks(ownerId, workspaceId, projectId, {
        status: "IN_PROGRESS",
        priority: "HIGH",
        assignedTo: memberId,
        dueDateFrom: "2026-12-29",
        dueDateTo: "2026-12-31",
      }),
    ).resolves.toMatchObject({ tasks: [{ id: late._id }], pagination: { total: 1 } });
    await expect(
      harness.service.listTasks(ownerId, workspaceId, projectId, {
        createdBy: ownerId,
        search: "landing",
      }),
    ).resolves.toMatchObject({ tasks: [{ id: late._id }] });
    await expect(
      harness.service.listTasks(ownerId, workspaceId, projectId, {
        sortBy: "dueDate",
        sortOrder: "asc",
        page: "1",
        limit: "1",
      }),
    ).resolves.toMatchObject({
      tasks: [{ id: early._id }],
      pagination: { page: 1, limit: 1, total: 2, totalPages: 2 },
    });
    expect(harness.TaskModel.find).toHaveBeenCalledWith(
      expect.objectContaining({
        workspace: workspaceId,
        project: projectId,
        deletedAt: null,
      }),
    );
  });

  test("hides inaccessible, archived, mismatched, and malformed project/task IDs", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness);
    const siblingTask = makeTask({
      _id: "64b000000000000000000044",
      project: siblingProjectId,
    });
    harness.tasks.set(siblingTask._id, siblingTask);
    await expect(
      harness.service.getTask(ownerId, workspaceId, projectId, siblingTask._id),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      harness.service.getTask(memberId, workspaceId, otherProjectId, taskId),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      harness.service.getTask(
        ownerId,
        otherWorkspaceId,
        projectId,
        taskId,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      harness.service.getTask(ownerId, workspaceId, projectId, "invalid"),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      harness.service.listTasks(
        inactiveMemberId,
        workspaceId,
        projectId,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });

    harness.projects.get(projectId).status = "ARCHIVED";
    await expect(
      harness.service.listTasks(ownerId, workspaceId, projectId),
    ).rejects.toMatchObject({ statusCode: 404 });
    harness.projects.get(projectId).status = "PLANNING";
    harness.workspaces.get(workspaceId).archivedAt = testTime;
    await expect(
      harness.service.listTasks(ownerId, workspaceId, projectId),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test("denies workspace users without active project membership and deleted tasks", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness);
    const nonProjectMember = "64b000000000000000000017";
    harness.users.set(nonProjectMember, {
      _id: nonProjectMember,
      status: "ACTIVE",
    });
    harness.workspaceMembers.set("other-active", {
      _id: "other-active",
      workspace: workspaceId,
      user: nonProjectMember,
      role: "MEMBER",
      status: "ACTIVE",
    });
    await expect(
      harness.service.listTasks(nonProjectMember, workspaceId, projectId),
    ).rejects.toMatchObject({ statusCode: 404 });
    const removedProjectMember = "64b000000000000000000018";
    harness.users.set(removedProjectMember, {
      _id: removedProjectMember,
      status: "ACTIVE",
    });
    harness.workspaceMembers.set("removed-project-user-workspace", {
      _id: "removed-project-user-workspace",
      workspace: workspaceId,
      user: removedProjectMember,
      role: "MEMBER",
      status: "ACTIVE",
    });
    harness.projectMembers.set("removed-project-user-membership", {
      _id: "removed-project-user-membership",
      project: projectId,
      workspace: workspaceId,
      user: removedProjectMember,
      role: "PROJECT_MEMBER",
      status: "REMOVED",
    });
    await expect(
      harness.service.listTasks(removedProjectMember, workspaceId, projectId),
    ).rejects.toMatchObject({ statusCode: 404 });

    harness.tasks.get(taskId).deletedAt = testTime;
    await expect(
      harness.service.getTask(ownerId, workspaceId, projectId, taskId),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      harness.service.listTasks(ownerId, workspaceId, projectId),
    ).resolves.toMatchObject({ tasks: [], pagination: { total: 0 } });
  });

  test("rejects inconsistent task date ranges and invalid list values", async () => {
    const harness = createTaskHarness();
    await makeInitialTask(harness);
    await expect(
      harness.service.updateTask(ownerId, workspaceId, projectId, taskId, {
        title: "No",
        startDate: "2026-12-30",
        dueDate: "2026-12-29",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      harness.service.listTasks(ownerId, workspaceId, projectId, {
        limit: "101",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
