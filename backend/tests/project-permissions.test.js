import { canViewProject } from "../src/modules/projects/project.permissions.js";
import { PROJECT_STATUSES } from "../src/modules/projects/project.constants.js";

const project = {
  owner: "project-owner",
  status: PROJECT_STATUSES.ARCHIVED,
};

describe("archived project permissions", () => {
  test.each([
    ["workspace ADMIN without project membership", "ADMIN", null, "other", true],
    ["owner who is a workspace MEMBER", "MEMBER", null, "project-owner", true],
    [
      "owner who is a workspace MANAGER",
      "MANAGER",
      { role: "PROJECT_MEMBER", status: "ACTIVE" },
      "project-owner",
      true,
    ],
    [
      "PROJECT_ADMIN who is a workspace MANAGER",
      "MANAGER",
      { role: "PROJECT_ADMIN", status: "ACTIVE" },
      "other",
      true,
    ],
    [
      "PROJECT_ADMIN who is a workspace MEMBER",
      "MEMBER",
      { role: "PROJECT_ADMIN", status: "ACTIVE" },
      "other",
      true,
    ],
    [
      "ordinary project member who is a workspace MEMBER",
      "MEMBER",
      { role: "PROJECT_MEMBER", status: "ACTIVE" },
      "other",
      false,
    ],
    [
      "ordinary project member who is a workspace MANAGER",
      "MANAGER",
      { role: "PROJECT_MEMBER", status: "ACTIVE" },
      "other",
      false,
    ],
    [
      "removed project ADMIN who is a workspace MEMBER",
      "MEMBER",
      { role: "PROJECT_ADMIN", status: "REMOVED" },
      "other",
      false,
    ],
    ["missing actor and owner identifiers", "MEMBER", null, undefined, false],
  ])("applies policy to %s", (_scenario, workspaceRole, membership, actorId, expected) => {
    expect(
      canViewProject(workspaceRole, membership, project, actorId),
    ).toBe(expected);
  });
});
