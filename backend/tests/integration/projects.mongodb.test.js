import "dotenv/config";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import Activity from "../../src/models/Activity.js";
import Project from "../../src/models/Project.js";
import ProjectMember from "../../src/models/ProjectMember.js";
import User from "../../src/models/User.js";
import Workspace from "../../src/models/Workspace.js";
import WorkspaceMember from "../../src/models/WorkspaceMember.js";
import { createProjectService } from "../../src/modules/projects/project.service.js";
import { hashPassword } from "../../src/utils/password.js";

const mongoTestUri = process.env.MONGODB_TEST_URI;
const testSuite = mongoTestUri ? describe : describe.skip;
let transactionCapable = false;

if (!mongoTestUri) {
  console.warn(
    "Project MongoDB integration tests skipped: MONGODB_TEST_URI is not configured.",
  );
}

function assertDedicatedTestDatabase(uri) {
  const match =
    typeof uri === "string" &&
    uri.trim().match(/^(mongodb(?:\+srv)?):\/\/[^/?#]+\/([^?#]*)/i);
  if (!match) {
    throw new Error("MONGODB_TEST_URI must be a valid MongoDB test URI.");
  }
  const databaseName = decodeURIComponent(match[2] || "");
  if (!databaseName || !/test/i.test(databaseName)) {
    throw new Error(
      "MONGODB_TEST_URI must target a dedicated database with 'test' in its name.",
    );
  }
}

testSuite("MongoDB project integration", () => {
  const userIds = new Set();
  const workspaceIds = new Set();
  const projectIds = new Set();

  beforeAll(async () => {
    assertDedicatedTestDatabase(mongoTestUri);
    if (mongoose.connection.readyState !== 0) {
      throw new Error(
        "MongoDB integration tests require an unused default Mongoose connection.",
      );
    }
    await mongoose.connect(mongoTestUri, {
      serverSelectionTimeoutMS: 20_000,
    });
    const topology = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionCapable = Boolean(topology.setName || topology.msg === "isdbgrid");
    await Promise.all([
      User.createIndexes(),
      Workspace.createIndexes(),
      WorkspaceMember.createIndexes(),
      Project.createIndexes(),
      ProjectMember.createIndexes(),
      Activity.createIndexes(),
    ]);
    if (!transactionCapable) {
      console.warn(
        "Project MongoDB integration is using a standalone server; multi-document transaction behavior is not verified.",
      );
    }
  }, 60_000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        if (workspaceIds.size > 0) {
          await Activity.deleteMany({ workspace: { $in: [...workspaceIds] } });
        }
        if (projectIds.size > 0) {
          await ProjectMember.deleteMany({ project: { $in: [...projectIds] } });
          await Project.deleteMany({ _id: { $in: [...projectIds] } });
        }
        if (workspaceIds.size > 0) {
          await WorkspaceMember.deleteMany({
            workspace: { $in: [...workspaceIds] },
          });
          await Workspace.deleteMany({ _id: { $in: [...workspaceIds] } });
        }
        if (userIds.size > 0) {
          await User.deleteMany({ _id: { $in: [...userIds] } });
        }
      }
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    }
  }, 60_000);

  async function createTestUser(prefix) {
    const user = await User.create({
      name: "Project Integration",
      email: `${prefix}-${randomUUID()}@example.test`,
      passwordHash: await hashPassword("project integration password"),
    });
    userIds.add(String(user._id));
    return user;
  }

  async function createWorkspaceWithMembers(owner, members = []) {
    const workspace = await Workspace.create({
      name: `Project Test ${randomUUID()}`,
      slug: `project-test-${randomUUID()}`,
      owner: owner._id,
    });
    workspaceIds.add(String(workspace._id));
    await WorkspaceMember.create([
      {
        workspace: workspace._id,
        user: owner._id,
        role: "ADMIN",
        status: "ACTIVE",
      },
      ...members.map((user) => ({
        workspace: workspace._id,
        user: user._id,
        role: "MEMBER",
        status: "ACTIVE",
      })),
    ]);
    return workspace;
  }

  async function createTestProject(workspace, owner, members = []) {
    const project = await Project.create({
      name: `Project ${randomUUID()}`,
      workspace: workspace._id,
      owner: owner._id,
      createdBy: owner._id,
      status: "PLANNING",
    });
    projectIds.add(String(project._id));
    if (members.length > 0) {
      await ProjectMember.create(
        members.map(({ user, role = "PROJECT_MEMBER" }) => ({
          project: project._id,
          workspace: workspace._id,
          user: user._id,
          role,
          status: "ACTIVE",
          addedBy: owner._id,
        })),
      );
    }
    return project;
  }

  test("creates a project with its initial administrator through the database path", async () => {
    const owner = await createTestUser("project-create-owner");
    const workspace = await createWorkspaceWithMembers(owner);
    const created = await createProjectService().createProject(
      String(owner._id),
      String(workspace._id),
      { name: `Created ${randomUUID()}` },
    );
    projectIds.add(created.project.id);

    expect(created.membership).toMatchObject({
      projectId: created.project.id,
      user: { id: String(owner._id) },
      role: "PROJECT_ADMIN",
      status: "ACTIVE",
    });
    await expect(
      ProjectMember.findOne({
        project: created.project.id,
        workspace: workspace._id,
        user: owner._id,
      }),
    ).resolves.toMatchObject({ role: "PROJECT_ADMIN", status: "ACTIVE" });
    await expect(
      Project.findById(created.project.id).select("+initializing"),
    ).resolves.toMatchObject({ initializing: false });
  }, 30_000);

  test("aborts project creation after an initial-membership failure when transactions are supported", async () => {
    if (!transactionCapable) {
      console.warn(
        "Project creation rollback integration test not applicable: configured MongoDB server is standalone.",
      );
      return;
    }

    const owner = await createTestUser("project-create-rollback-owner");
    const workspace = await createWorkspaceWithMembers(owner);
    let attemptedProjectId;
    const failingMemberModel = {
      create: async (values, options) => {
        const [membership] = await ProjectMember.create(values, options);
        attemptedProjectId = String(membership.project);
        projectIds.add(attemptedProjectId);
        throw new Error("Simulated initial-membership failure.");
      },
    };

    await expect(
      createProjectService({
        ProjectMemberModel: failingMemberModel,
      }).createProject(
        String(owner._id),
        String(workspace._id),
        { name: `Rollback ${randomUUID()}` },
      ),
    ).rejects.toThrow("Simulated initial-membership failure.");
    expect(attemptedProjectId).toBeDefined();
    expect(await Project.exists({ _id: attemptedProjectId })).toBeNull();
    expect(
      await ProjectMember.countDocuments({ project: attemptedProjectId }),
    ).toBe(0);
  }, 30_000);

  test("enforces the unique project/user membership index", async () => {
    const owner = await createTestUser("project-index-owner");
    const workspace = await createWorkspaceWithMembers(owner);
    const project = await createTestProject(workspace, owner, [
      { user: owner, role: "PROJECT_ADMIN" },
    ]);

    await expect(
      ProjectMember.create({
        project: project._id,
        workspace: workspace._id,
        user: owner._id,
        role: "PROJECT_MEMBER",
        status: "ACTIVE",
        addedBy: owner._id,
      }),
    ).rejects.toMatchObject({ code: 11000 });

    const indexes = await ProjectMember.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "project_member_unique",
          unique: true,
          key: { project: 1, user: 1 },
        }),
      ]),
    );
  });

  test("serializes concurrent project membership creation in MongoDB", async () => {
    const owner = await createTestUser("project-race-owner");
    const invitee = await createTestUser("project-race-invitee");
    const workspace = await createWorkspaceWithMembers(owner, [invitee]);
    const project = await createTestProject(workspace, owner, [
      { user: owner, role: "PROJECT_ADMIN" },
    ]);
    const service = createProjectService();

    const outcomes = await Promise.allSettled([
      service.addProjectMember(String(owner._id), String(workspace._id), String(project._id), {
        userId: String(invitee._id),
      }),
      service.addProjectMember(String(owner._id), String(workspace._id), String(project._id), {
        userId: String(invitee._id),
      }),
    ]);

    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => outcome.status === "rejected"),
    ).toHaveLength(1);
    expect(
      await ProjectMember.countDocuments({
        project: project._id,
        workspace: workspace._id,
        user: invitee._id,
        status: "ACTIVE",
      }),
    ).toBe(1);
  }, 30_000);

  test.each(["demotion", "removal"])(
    "keeps an active project administrator during concurrent %s",
    async (operation) => {
    const workspaceOwner = await createTestUser("project-admin-workspace-owner");
    const projectOwner = await createTestUser("project-admin-project-owner");
    const firstAdmin = await createTestUser("project-admin-first");
    const secondAdmin = await createTestUser("project-admin-second");
    const workspace = await createWorkspaceWithMembers(workspaceOwner, [
      projectOwner,
      firstAdmin,
      secondAdmin,
    ]);
    const project = await createTestProject(workspace, projectOwner, [
      { user: projectOwner },
      { user: firstAdmin, role: "PROJECT_ADMIN" },
      { user: secondAdmin, role: "PROJECT_ADMIN" },
    ]);
    const [firstMembership, secondMembership] = await Promise.all([
      ProjectMember.findOne({
        project: project._id,
        user: firstAdmin._id,
      }),
      ProjectMember.findOne({
        project: project._id,
        user: secondAdmin._id,
      }),
    ]);
    const service = createProjectService();
    const operations =
      operation === "demotion"
        ? [
            service.updateProjectMemberRole(
              String(workspaceOwner._id),
              String(workspace._id),
              String(project._id),
              String(firstMembership._id),
              { role: "PROJECT_MEMBER" },
            ),
            service.updateProjectMemberRole(
              String(workspaceOwner._id),
              String(workspace._id),
              String(project._id),
              String(secondMembership._id),
              { role: "PROJECT_MEMBER" },
            ),
          ]
        : [
            service.removeProjectMember(
              String(workspaceOwner._id),
              String(workspace._id),
              String(project._id),
              String(firstMembership._id),
            ),
            service.removeProjectMember(
              String(workspaceOwner._id),
              String(workspace._id),
              String(project._id),
              String(secondMembership._id),
            ),
          ];
    const outcomes = await Promise.allSettled(operations);

    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      await ProjectMember.countDocuments({
        project: project._id,
        role: "PROJECT_ADMIN",
        status: "ACTIVE",
      }),
    ).toBeGreaterThanOrEqual(1);
    },
    30_000,
  );

  test("fails closed on a stale lock and permits exact-token administrative recovery", async () => {
    const owner = await createTestUser("project-lock-recovery-owner");
    const member = await createTestUser("project-lock-recovery-member");
    const workspace = await createWorkspaceWithMembers(owner, [member]);
    const project = await createTestProject(workspace, owner, [
      { user: owner, role: "PROJECT_ADMIN" },
    ]);
    const staleToken = "verified-stale-lock-token";
    await Project.updateOne(
      { _id: project._id, workspace: workspace._id },
      { $set: { membershipMutationLock: staleToken } },
    );
    const service = createProjectService();

    await expect(
      service.addProjectMember(
        String(owner._id),
        String(workspace._id),
        String(project._id),
        { userId: String(member._id) },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      Project.findById(project._id).select("+membershipMutationLock"),
    ).resolves.toMatchObject({ membershipMutationLock: staleToken });

    const recovered = await Project.updateOne(
      {
        _id: project._id,
        workspace: workspace._id,
        membershipMutationLock: staleToken,
      },
      { $set: { membershipMutationLock: null } },
      { timestamps: false },
    );
    expect(recovered.matchedCount).toBe(1);
    await expect(
      service.addProjectMember(
        String(owner._id),
        String(workspace._id),
        String(project._id),
        { userId: String(member._id) },
      ),
    ).resolves.toMatchObject({ member: { status: "ACTIVE" } });
  }, 30_000);

  test("enforces archived-project access and read-only behavior in MongoDB", async () => {
    const workspaceAdmin = await createTestUser("project-archive-workspace-admin");
    const owner = await createTestUser("project-archive-owner");
    const manager = await createTestUser("project-archive-manager");
    const memberAdmin = await createTestUser("project-archive-member-admin");
    const regularMember = await createTestUser("project-archive-member");
    const workspace = await createWorkspaceWithMembers(workspaceAdmin, [
      owner,
      manager,
      memberAdmin,
      regularMember,
    ]);
    await WorkspaceMember.updateOne(
      { workspace: workspace._id, user: manager._id },
      { $set: { role: "MANAGER" } },
    );
    const project = await createTestProject(workspace, owner, [
      { user: owner },
      { user: manager, role: "PROJECT_ADMIN" },
      { user: memberAdmin, role: "PROJECT_ADMIN" },
      { user: regularMember, role: "PROJECT_MEMBER" },
    ]);
    await Project.updateOne(
      { _id: project._id, workspace: workspace._id },
      { $set: { status: "ARCHIVED" } },
    );
    const service = createProjectService();

    await expect(
      service.getProject(String(owner._id), String(workspace._id), String(project._id)),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });
    await expect(
      service.getProject(String(manager._id), String(workspace._id), String(project._id)),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });
    await expect(
      service.getProject(String(memberAdmin._id), String(workspace._id), String(project._id)),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });
    await expect(
      service.getProject(String(regularMember._id), String(workspace._id), String(project._id)),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      service.getProject(String(workspaceAdmin._id), String(workspace._id), String(project._id)),
    ).resolves.toMatchObject({ project: { status: "ARCHIVED" } });

    await expect(
      service.listProjects(String(owner._id), String(workspace._id)),
    ).resolves.toMatchObject({ pagination: { total: 0 } });
    await expect(
      service.listProjects(String(owner._id), String(workspace._id), {
        status: "ARCHIVED",
      }),
    ).resolves.toMatchObject({ pagination: { total: 1 } });
    await expect(
      service.updateProject(
        String(owner._id),
        String(workspace._id),
        String(project._id),
        { name: "Archived update rejected" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    await WorkspaceMember.updateOne(
      { workspace: workspace._id, user: memberAdmin._id },
      { $set: { status: "REMOVED" } },
    );
    await expect(
      service.getProject(String(memberAdmin._id), String(workspace._id), String(project._id)),
    ).rejects.toMatchObject({ statusCode: 404 });
    await Workspace.updateOne(
      { _id: workspace._id },
      { $set: { archivedAt: new Date() } },
    );
    await expect(
      service.getProject(String(owner._id), String(workspace._id), String(project._id)),
    ).rejects.toMatchObject({ statusCode: 404 });
  }, 30_000);

  test("rolls back the transaction lock and final-admin mutation when transactions are supported", async () => {
    if (!transactionCapable) {
      console.warn(
        "Project transaction rollback integration test not applicable: configured MongoDB server is standalone.",
      );
      return;
    }

    const workspaceOwner = await createTestUser("project-transaction-owner");
    const projectOwner = await createTestUser("project-transaction-project-owner");
    const admin = await createTestUser("project-transaction-admin");
    const workspace = await createWorkspaceWithMembers(workspaceOwner, [
      projectOwner,
      admin,
    ]);
    const project = await createTestProject(workspace, projectOwner, [
      { user: projectOwner },
      { user: admin, role: "PROJECT_ADMIN" },
    ]);
    const membership = await ProjectMember.findOne({
      project: project._id,
      user: admin._id,
    });

    await expect(
      createProjectService().removeProjectMember(
        String(workspaceOwner._id),
        String(workspace._id),
        String(project._id),
        String(membership._id),
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      ProjectMember.findById(membership._id),
    ).resolves.toMatchObject({
      role: "PROJECT_ADMIN",
      status: "ACTIVE",
    });
    await expect(
      Project.findById(project._id).select("+membershipMutationLock"),
    ).resolves.toMatchObject({ membershipMutationLock: null });
  }, 30_000);

  test("rolls back a membership mutation if lock release fails inside a transaction", async () => {
    if (!transactionCapable) {
      console.warn(
        "Project mutation rollback integration test not applicable: configured MongoDB server is standalone.",
      );
      return;
    }

    const workspaceOwner = await createTestUser("project-mutation-rollback-owner");
    const projectOwner = await createTestUser("project-mutation-rollback-project-owner");
    const targetAdmin = await createTestUser("project-mutation-rollback-admin");
    const workspace = await createWorkspaceWithMembers(workspaceOwner, [
      projectOwner,
      targetAdmin,
    ]);
    const project = await createTestProject(workspace, projectOwner, [
      { user: projectOwner },
      { user: targetAdmin, role: "PROJECT_ADMIN" },
    ]);
    const membership = await ProjectMember.findOne({
      project: project._id,
      user: targetAdmin._id,
    });
    const failingReleaseModel = {
      findOne: (...args) => Project.findOne(...args),
      updateOne: async (filter, update, options) => {
        const result = await Project.updateOne(filter, update, options);
        if (
          typeof filter.membershipMutationLock === "string" &&
          update.$set?.membershipMutationLock === null
        ) {
          throw new Error("Simulated lock-release failure.");
        }
        return result;
      },
    };

    await expect(
      createProjectService({
        ProjectModel: failingReleaseModel,
      }).updateProjectMemberRole(
        String(workspaceOwner._id),
        String(workspace._id),
        String(project._id),
        String(membership._id),
        { role: "PROJECT_MEMBER" },
      ),
    ).rejects.toMatchObject({
      statusCode: 503,
      message: "Project membership update could not be finalized.",
      cause: expect.objectContaining({
        message: "Simulated lock-release failure.",
      }),
    });

    await expect(
      ProjectMember.findById(membership._id),
    ).resolves.toMatchObject({ role: "PROJECT_ADMIN", status: "ACTIVE" });
    await expect(
      Project.findById(project._id).select("+membershipMutationLock"),
    ).resolves.toMatchObject({ membershipMutationLock: null });
  }, 30_000);
});
