import Project from "../src/models/Project.js";
import ProjectMember from "../src/models/ProjectMember.js";
import {
  serializeProject,
  serializeProjectMember,
} from "../src/modules/projects/project.serializer.js";

const projectId = "64b000000000000000000031";
const workspaceId = "64b000000000000000000021";
const ownerId = "64b000000000000000000011";

describe("project serializers", () => {
  test("serializes a Mongoose project document without internal fields", () => {
    const project = new Project({
      _id: projectId,
      name: "Roadmap",
      workspace: workspaceId,
      owner: ownerId,
      createdBy: ownerId,
      status: "PLANNING",
      initializing: true,
      membershipMutationLock: "secret-lock",
    });

    const result = serializeProject(project, {
      owner: { _id: ownerId, name: "Owner", email: "owner@example.test" },
      createdBy: {
        _id: ownerId,
        name: "Owner",
        email: "owner@example.test",
      },
    });

    expect(result).toMatchObject({
      id: projectId,
      name: "Roadmap",
      workspaceId,
      status: "PLANNING",
      owner: { id: ownerId, name: "Owner" },
    });
    expect(result).not.toHaveProperty("initializing");
    expect(result).not.toHaveProperty("membershipMutationLock");
    expect(JSON.stringify(result)).not.toContain("secret-lock");
    expect(JSON.stringify(result)).not.toContain("passwordHash");
  });

  test("serializes plain project-member objects and handles nulls safely", () => {
    const member = new ProjectMember({
      _id: "64b000000000000000000041",
      project: projectId,
      workspace: workspaceId,
      user: ownerId,
      role: "PROJECT_ADMIN",
      status: "ACTIVE",
      addedBy: ownerId,
    }).toObject();
    const result = serializeProjectMember(member, {
      _id: ownerId,
      name: "Owner",
      email: "owner@example.test",
      passwordHash: "never-expose",
    });

    expect(result).toMatchObject({
      id: "64b000000000000000000041",
      projectId,
      workspaceId,
      role: "PROJECT_ADMIN",
      user: { id: ownerId, name: "Owner" },
    });
    expect(JSON.stringify(result)).not.toContain("never-expose");
    expect(serializeProject(null)).toBeNull();
    expect(serializeProjectMember(undefined)).toBeNull();
  });
});
