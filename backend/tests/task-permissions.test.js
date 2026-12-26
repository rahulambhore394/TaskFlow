import {
  canManageProjectTasks,
  canUpdateTaskStatus,
  canViewProjectTasks,
} from "../src/modules/tasks/task.permissions.js";

const project = { owner: "owner-id", status: "PLANNING" };

function context(workspaceRole, projectMembership, actorId = "actor-id") {
  return {
    actorId,
    workspaceMembership: { role: workspaceRole },
    projectMembership,
    project,
  };
}

describe("task permissions reuse project permissions", () => {
  test.each([
    ["workspace ADMIN", "ADMIN", null, "other", true, true],
    ["workspace MANAGER", "MANAGER", null, "other", true, false],
    [
      "project owner",
      "MEMBER",
      { user: "owner-id", role: "PROJECT_ADMIN", status: "ACTIVE" },
      "owner-id",
      true,
      true,
    ],
    [
      "PROJECT_ADMIN",
      "MEMBER",
      { user: "actor-id", role: "PROJECT_ADMIN", status: "ACTIVE" },
      "actor-id",
      true,
      true,
    ],
    [
      "PROJECT_MEMBER",
      "MEMBER",
      { user: "actor-id", role: "PROJECT_MEMBER", status: "ACTIVE" },
      "actor-id",
      true,
      false,
    ],
    [
      "removed project member",
      "MEMBER",
      { user: "actor-id", role: "PROJECT_ADMIN", status: "REMOVED" },
      "actor-id",
      false,
      false,
    ],
  ])(
    "applies the established policy to %s",
    (_name, workspaceRole, membership, actorId, expectedView, expectedManage) => {
      const value = context(workspaceRole, membership, actorId);
      expect(canViewProjectTasks(value)).toBe(expectedView);
      expect(canManageProjectTasks(value)).toBe(expectedManage);
    },
  );

  test("allows a project member to change status only on their own assigned task", () => {
    const value = context("MEMBER", {
      user: "actor-id",
      role: "PROJECT_MEMBER",
      status: "ACTIVE",
    });
    expect(canUpdateTaskStatus(value, { assignedTo: "actor-id" })).toBe(true);
    expect(canUpdateTaskStatus(value, { assignedTo: "someone-else" })).toBe(
      false,
    );
    expect(
      canUpdateTaskStatus(
        context("MEMBER", {
          user: "actor-id",
          role: "PROJECT_MEMBER",
          status: "REMOVED",
        }),
        { assignedTo: "actor-id" },
      ),
    ).toBe(false);
  });
});
