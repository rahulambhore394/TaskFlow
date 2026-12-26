import {
  createTaskHarness,
  ownerId as taskOwnerId,
  memberId as taskMemberId,
  projectId as taskProjectId,
  workspaceId as taskWorkspaceId,
} from "./helpers/task-test-helpers.js";
import {
  createProjectHarness,
  ownerId as projectOwnerId,
  workspaceId as projectWorkspaceId,
} from "./helpers/project-test-helpers.js";
import {
  createWorkspaceHarness,
  ownerId as workspaceOwnerId,
} from "./helpers/workspace-test-helpers.js";

describe("activity events emitted by existing mutations", () => {
  test("records task creation, edits, status, assignment, and soft deletion", async () => {
    const harness = createTaskHarness();
    const created = await harness.service.createTask(
      taskOwnerId,
      taskWorkspaceId,
      taskProjectId,
      { title: "Record event" },
    );
    await harness.service.updateTask(
      taskOwnerId,
      taskWorkspaceId,
      taskProjectId,
      created.task.id,
      { title: "Changed title" },
    );
    await harness.service.updateTaskStatus(
      taskOwnerId,
      taskWorkspaceId,
      taskProjectId,
      created.task.id,
      { status: "IN_PROGRESS" },
    );
    await harness.service.updateTaskAssignee(
      taskOwnerId,
      taskWorkspaceId,
      taskProjectId,
      created.task.id,
      { assignedTo: taskMemberId },
    );
    await harness.service.deleteTask(
      taskOwnerId,
      taskWorkspaceId,
      taskProjectId,
      created.task.id,
    );

    expect(
      harness.activityRecorder.mock.calls.map(([event]) => event.action),
    ).toEqual([
      "TASK_CREATED",
      "TASK_UPDATED",
      "TASK_STATUS_CHANGED",
      "TASK_ASSIGNED",
      "TASK_DELETED",
    ]);
    expect(harness.activityRecorder.mock.calls[2][0].metadata).toEqual({
      oldStatus: "TODO",
      newStatus: "IN_PROGRESS",
    });
    expect(harness.activityRecorder.mock.calls[3][0].metadata).toEqual({
      oldAssigneeId: null,
      newAssigneeId: taskMemberId,
    });
    expect(harness.activityRecorder.mock.calls[0][0]).toMatchObject({
      actorId: taskOwnerId,
      projectId: taskProjectId,
      taskId: created.task.id,
    });
    expect(harness.tasks.get(created.task.id).deletedAt).toBeTruthy();
  });

  test("records workspace and project mutations through current transaction paths", async () => {
    const workspaceHarness = createWorkspaceHarness();
    const workspaceResult = await workspaceHarness.service.createWorkspace(
      workspaceOwnerId,
      { name: "Activity Workspace" },
    );
    expect(workspaceHarness.activityRecorder).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "WORKSPACE_CREATED",
        entityId: workspaceResult.workspace.id,
      }),
      workspaceHarness.session,
    );
    await workspaceHarness.service.updateWorkspace(
      workspaceOwnerId,
      workspaceResult.workspace.id,
      { name: "Renamed Workspace" },
    );
    expect(
      workspaceHarness.activityRecorder.mock.calls.map(([event]) => event.action),
    ).toEqual(["WORKSPACE_CREATED", "WORKSPACE_UPDATED"]);
    expect(workspaceHarness.activityRecorder.mock.calls[1][0].metadata).toEqual({
      changedFields: ["name"],
    });

    const projectHarness = createProjectHarness();
    const createdProject = await projectHarness.service.createProject(
      projectOwnerId,
      projectWorkspaceId,
      { name: "Activity Project" },
    );
    expect(projectHarness.activityRecorder).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "PROJECT_CREATED",
        entityId: createdProject.project.id,
      }),
    );
    await projectHarness.service.updateProject(
      projectOwnerId,
      projectWorkspaceId,
      createdProject.project.id,
      { name: "Updated Project" },
    );
    expect(
      projectHarness.activityRecorder.mock.calls.map(([event]) => event.action),
    ).toEqual(["PROJECT_CREATED", "PROJECT_UPDATED"]);
  });
});
