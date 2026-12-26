import mongoose from "mongoose";
import Project from "../src/models/Project.js";
import ProjectMember from "../src/models/ProjectMember.js";

const workspaceId = "64b000000000000000000021";
const ownerId = "64b000000000000000000011";
const projectId = "64b000000000000000000031";

describe("project models", () => {
  test("validates project fields, defaults, references, and date ranges", async () => {
    const project = new Project({
      name: "  Release Plan ",
      workspace: workspaceId,
      owner: ownerId,
      createdBy: ownerId,
      startDate: "2026-01-10T00:00:00.000Z",
      dueDate: "2026-02-10T00:00:00.000Z",
    });

    await expect(project.validate()).resolves.toBeUndefined();
    expect(project.name).toBe("Release Plan");
    expect(project.description).toBe("");
    expect(project.status).toBe("PLANNING");
    expect(project.startDate).toBeInstanceOf(Date);
    expect(project.workspace).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(project.owner).toBeInstanceOf(mongoose.Types.ObjectId);

    await expect(
      new Project({
        name: "Invalid Range",
        workspace: workspaceId,
        owner: ownerId,
        createdBy: ownerId,
        startDate: "2026-02-10",
        dueDate: "2026-01-10",
      }).validate(),
    ).rejects.toHaveProperty("errors.dueDate");
  });

  test("requires names and references and rejects unsupported status values", async () => {
    await expect(
      new Project({
        name: " ",
        workspace: workspaceId,
        owner: ownerId,
        createdBy: ownerId,
      }).validate(),
    ).rejects.toHaveProperty("errors.name");

    await expect(
      new Project({
        name: "Invalid Status",
        workspace: workspaceId,
        owner: ownerId,
        createdBy: ownerId,
        status: "ON_HOLD",
      }).validate(),
    ).rejects.toHaveProperty("errors.status");

    await expect(
      new Project({ name: "Missing References" }).validate(),
    ).rejects.toHaveProperty("errors.workspace");
  });

  test("declares useful workspace-scoped project indexes", () => {
    const indexes = Project.schema.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        [
          { workspace: 1, createdAt: -1 },
          expect.objectContaining({ name: "project_workspace_created" }),
        ],
        [
          { workspace: 1, updatedAt: -1 },
          expect.objectContaining({ name: "project_workspace_updated" }),
        ],
        [
          { workspace: 1, status: 1, createdAt: -1 },
          expect.objectContaining({
            name: "project_workspace_status_created",
          }),
        ],
        [
          { workspace: 1, owner: 1, createdAt: -1 },
          expect.objectContaining({ name: "project_workspace_owner_created" }),
        ],
        [
          { workspace: 1, dueDate: 1 },
          expect.objectContaining({ name: "project_workspace_due_date" }),
        ],
      ]),
    );
    expect(Project.schema.path("owner").options.immutable).toBe(true);
    expect(Project.schema.path("createdBy").options.immutable).toBe(true);
    expect(Project.schema.path("initializing").options.select).toBe(false);
  });

  test("validates project membership roles and declares unique project-user pairs", async () => {
    const membership = new ProjectMember({
      project: projectId,
      workspace: workspaceId,
      user: ownerId,
      role: "PROJECT_ADMIN",
      addedBy: ownerId,
    });

    await expect(membership.validate()).resolves.toBeUndefined();
    expect(membership.status).toBe("ACTIVE");
    expect(membership.joinedAt).toBeInstanceOf(Date);
    await expect(
      new ProjectMember({
        project: projectId,
        workspace: workspaceId,
        user: ownerId,
        role: "WORKSPACE_ADMIN",
        addedBy: ownerId,
      }).validate(),
    ).rejects.toHaveProperty("errors.role");
    expect(ProjectMember.schema.indexes()).toEqual(
      expect.arrayContaining([
        [
          { project: 1, user: 1 },
          expect.objectContaining({
            unique: true,
            name: "project_member_unique",
          }),
        ],
        [
          { workspace: 1, project: 1, status: 1, role: 1 },
          expect.objectContaining({
            name: "project_member_workspace_project_status_role",
          }),
        ],
      ]),
    );
  });
});
