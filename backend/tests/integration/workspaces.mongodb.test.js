import "dotenv/config";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import Activity from "../../src/models/Activity.js";
import User from "../../src/models/User.js";
import Workspace from "../../src/models/Workspace.js";
import WorkspaceInvitation from "../../src/models/WorkspaceInvitation.js";
import WorkspaceMember from "../../src/models/WorkspaceMember.js";
import { createWorkspaceService } from "../../src/modules/workspaces/workspace.service.js";
import { hashPassword } from "../../src/utils/password.js";

const mongoTestUri = process.env.MONGODB_TEST_URI;
const testSuite = mongoTestUri ? describe : describe.skip;
let supportsTransactions = false;
const config = {
  nodeEnv: "test",
  workspaceInvitationExpiresIn: "7d",
};

if (!mongoTestUri) {
  console.warn(
    "Workspace MongoDB integration tests skipped: MONGODB_TEST_URI is not configured.",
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

testSuite("MongoDB workspace integration", () => {
  const userIds = new Set();
  const workspaceIds = new Set();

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
    supportsTransactions = Boolean(topology.setName || topology.msg === "isdbgrid");
    await Promise.all([
      User.createIndexes(),
      Workspace.createIndexes(),
      WorkspaceMember.createIndexes(),
      WorkspaceInvitation.createIndexes(),
      Activity.createIndexes(),
    ]);
  }, 60_000);

  afterAll(async () => {
    try {
      const ids = [...workspaceIds];
      if (mongoose.connection.readyState === 1 && ids.length > 0) {
        await Activity.deleteMany({ workspace: { $in: ids } });
        await WorkspaceInvitation.deleteMany({ workspace: { $in: ids } });
        await WorkspaceMember.deleteMany({ workspace: { $in: ids } });
        await Workspace.deleteMany({ _id: { $in: ids } });
      }
      if (mongoose.connection.readyState === 1 && userIds.size > 0) {
        await User.deleteMany({ _id: { $in: [...userIds] } });
      }
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    }
  }, 60_000);

  async function createTestUser(prefix) {
    const user = await User.create({
      name: "Workspace Integration",
      email: `${prefix}-${randomUUID()}@example.test`,
      passwordHash: await hashPassword("integration workspace password"),
    });
    userIds.add(String(user._id));
    return user;
  }

  test("enforces unique slug, workspace membership, invitation, and TTL indexes", async () => {
    const owner = await createTestUser("workspace-owner");
    const workspace = await Workspace.create({
      name: "Index Test",
      slug: `index-${randomUUID()}`,
      owner: owner._id,
    });
    workspaceIds.add(String(workspace._id));
    await WorkspaceMember.create({
      workspace: workspace._id,
      user: owner._id,
      role: "ADMIN",
      status: "ACTIVE",
    });

    await expect(
      Workspace.create({
        name: "Duplicate Slug",
        slug: workspace.slug,
        owner: owner._id,
      }),
    ).rejects.toMatchObject({ code: 11000 });
    await expect(
      WorkspaceMember.create({
        workspace: workspace._id,
        user: owner._id,
        role: "MEMBER",
        status: "ACTIVE",
      }),
    ).rejects.toMatchObject({ code: 11000 });

    const invitationValues = {
      workspace: workspace._id,
      email: `invitee-${randomUUID()}@example.test`,
      role: "MEMBER",
      invitedBy: owner._id,
      tokenHash: randomUUID().replaceAll("-", "").padEnd(64, "a").slice(0, 64),
      expiresAt: new Date(Date.now() + 60_000),
    };
    await WorkspaceInvitation.create(invitationValues);
    await expect(
      WorkspaceInvitation.create({
        ...invitationValues,
        tokenHash: randomUUID().replaceAll("-", "").padEnd(64, "b").slice(0, 64),
      }),
    ).rejects.toMatchObject({ code: 11000 });
    await expect(
      WorkspaceInvitation.create({
        ...invitationValues,
        email: `different-${randomUUID()}@example.test`,
      }),
    ).rejects.toMatchObject({ code: 11000 });

    const [workspaceIndexes, memberIndexes, invitationIndexes] =
      await Promise.all([
        Workspace.collection.indexes(),
        WorkspaceMember.collection.indexes(),
        WorkspaceInvitation.collection.indexes(),
      ]);
    expect(workspaceIndexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "workspace_slug_unique",
          unique: true,
        }),
      ]),
    );
    expect(memberIndexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "workspace_member_unique",
          unique: true,
        }),
      ]),
    );
    expect(invitationIndexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "workspace_invitation_token_unique",
          unique: true,
        }),
        expect.objectContaining({
          name: "workspace_invitation_expiration_ttl",
          expireAfterSeconds: 0,
        }),
        expect.objectContaining({
          name: "workspace_invitation_active_email_unique",
          unique: true,
          partialFilterExpression: {
            acceptedAt: null,
            revokedAt: null,
          },
        }),
      ]),
    );
  });

  test("allows only one concurrent creation for a duplicate workspace slug", async () => {
    const owner = await createTestUser("slug-race-owner");
    const service = createWorkspaceService({
      configProvider: () => config,
    });
    const name = `Slug Race ${randomUUID()}`;

    const outcomes = await Promise.allSettled([
      service.createWorkspace(String(owner._id), {
        name,
      }),
      service.createWorkspace(String(owner._id), {
        name,
      }),
    ]);
    const fulfilled = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.statusCode).toBe(409);
    workspaceIds.add(fulfilled[0].value.workspace.id);
  }, 30_000);

  test("conditionally accepts a valid invitation once under concurrent requests", async () => {
    const owner = await createTestUser("accept-owner");
    const invitee = await createTestUser("accept-invitee");
    const service = createWorkspaceService({
      configProvider: () => config,
    });
    const created = await service.createWorkspace(String(owner._id), {
      name: `Concurrent ${randomUUID()}`,
    });
    workspaceIds.add(created.workspace.id);
    const invite = await service.createInvitation(
      String(owner._id),
      created.workspace.id,
      { email: invitee.email, role: "MEMBER" },
    );

    const outcomes = await Promise.allSettled([
      service.acceptInvitation(String(invitee._id), invite.invitationToken),
      service.acceptInvitation(String(invitee._id), invite.invitationToken),
    ]);
    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => outcome.status === "rejected"),
    ).toHaveLength(1);
    expect(
      await WorkspaceMember.countDocuments({
        workspace: created.workspace.id,
        user: invitee._id,
        status: "ACTIVE",
      }),
    ).toBe(1);

    await service.removeMember(
      String(owner._id),
      created.workspace.id,
      (
        await WorkspaceMember.findOne({
          workspace: created.workspace.id,
          user: invitee._id,
        })
      )._id.toString(),
    );
    const repeatedInvite = await service.createInvitation(
      String(owner._id),
      created.workspace.id,
      { email: invitee.email, role: "MEMBER" },
    );
    await WorkspaceMember.updateOne(
      { workspace: created.workspace.id, user: invitee._id },
      { $set: { status: "ACTIVE" } },
    );
    await expect(
      service.acceptInvitation(
        String(invitee._id),
        repeatedInvite.invitationToken,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(
      await WorkspaceMember.countDocuments({
        workspace: created.workspace.id,
        user: invitee._id,
        status: "ACTIVE",
      }),
    ).toBe(1);
    await expect(
      WorkspaceInvitation.findById(repeatedInvite.invitation.id),
    ).resolves.toMatchObject({ acceptedAt: null });
  }, 30_000);

  test("conditionally revokes only the selected invitation under concurrent requests", async () => {
    const owner = await createTestUser("revoke-owner");
    const service = createWorkspaceService({
      configProvider: () => config,
    });
    const created = await service.createWorkspace(String(owner._id), {
      name: `Revoke Race ${randomUUID()}`,
    });
    workspaceIds.add(created.workspace.id);
    const first = await service.createInvitation(
      String(owner._id),
      created.workspace.id,
      { email: `keep-${randomUUID()}@example.test`, role: "MEMBER" },
    );
    const second = await service.createInvitation(
      String(owner._id),
      created.workspace.id,
      { email: `revoke-${randomUUID()}@example.test`, role: "MEMBER" },
    );

    const outcomes = await Promise.allSettled([
      service.revokeInvitation(
        String(owner._id),
        created.workspace.id,
        second.invitation.id,
      ),
      service.revokeInvitation(
        String(owner._id),
        created.workspace.id,
        second.invitation.id,
      ),
    ]);
    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => outcome.status === "rejected"),
    ).toHaveLength(1);
    const [firstDocument, secondDocument] = await Promise.all([
      WorkspaceInvitation.findById(first.invitation.id),
      WorkspaceInvitation.findById(second.invitation.id),
    ]);
    expect(firstDocument.revokedAt).toBeNull();
    expect(secondDocument.revokedAt).toBeInstanceOf(Date);
  }, 30_000);

  test.each(["demotion", "removal", "self-leave"])(
    "preserves an ADMIN during concurrent last-ADMIN %s operations on MongoDB",
    async (operation) => {
      const owner = await createTestUser(`admin-race-owner-${operation}`);
      const firstAdmin = await createTestUser(`admin-race-first-${operation}`);
      const secondAdmin = await createTestUser(`admin-race-second-${operation}`);
      const service = createWorkspaceService({
        configProvider: () => config,
      });
      const created = await service.createWorkspace(String(owner._id), {
        name: `Admin Race ${operation} ${randomUUID()}`,
      });
      workspaceIds.add(created.workspace.id);

      await WorkspaceMember.updateOne(
        { workspace: created.workspace.id, user: owner._id },
        { $set: { role: "MEMBER" } },
      );
      const [firstMembership, secondMembership] =
        await WorkspaceMember.create([
          {
            workspace: created.workspace.id,
            user: firstAdmin._id,
            role: "ADMIN",
            status: "ACTIVE",
          },
          {
            workspace: created.workspace.id,
            user: secondAdmin._id,
            role: "ADMIN",
            status: "ACTIVE",
          },
        ]);

      const firstOperation =
        operation === "demotion"
          ? service.updateMemberRole(
              String(firstAdmin._id),
              created.workspace.id,
              String(secondMembership._id),
              { role: "MEMBER" },
            )
          : service.removeMember(
              String(firstAdmin._id),
              created.workspace.id,
              operation === "self-leave"
                ? String(firstMembership._id)
                : String(secondMembership._id),
            );
      const secondOperation =
        operation === "demotion"
          ? service.updateMemberRole(
              String(secondAdmin._id),
              created.workspace.id,
              String(firstMembership._id),
              { role: "MEMBER" },
            )
          : service.removeMember(
              String(secondAdmin._id),
              created.workspace.id,
              operation === "self-leave"
                ? String(secondMembership._id)
                : String(firstMembership._id),
            );
      const outcomes = await Promise.allSettled([
        firstOperation,
        secondOperation,
      ]);
      expect(
        outcomes.filter((outcome) => outcome.status === "fulfilled"),
      ).toHaveLength(1);
      expect(
        await WorkspaceMember.countDocuments({
          workspace: created.workspace.id,
          role: "ADMIN",
          status: "ACTIVE",
        }),
      ).toBeGreaterThanOrEqual(1);
    },
    30_000,
  );

  test("uses a real transaction for last-ADMIN rejection when supported", async () => {
    if (!supportsTransactions) {
      console.warn(
        "MongoDB transaction integration test not applicable: configured server is standalone.",
      );
      return;
    }

    const owner = await createTestUser("transaction-owner");
    const admin = await createTestUser("transaction-admin");
    const service = createWorkspaceService({
      configProvider: () => config,
    });
    const created = await service.createWorkspace(String(owner._id), {
      name: `Transaction ${randomUUID()}`,
    });
    workspaceIds.add(created.workspace.id);
    await WorkspaceMember.updateOne(
      { workspace: created.workspace.id, user: owner._id },
      { $set: { role: "MEMBER" } },
    );
    const membership = await WorkspaceMember.create({
      workspace: created.workspace.id,
      user: admin._id,
      role: "ADMIN",
      status: "ACTIVE",
    });

    await expect(
      service.updateMemberRole(
        String(admin._id),
        created.workspace.id,
        String(membership._id),
        { role: "MEMBER" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      WorkspaceMember.findById(membership._id),
    ).resolves.toMatchObject({ role: "ADMIN", status: "ACTIVE" });
    await expect(
      Workspace.findById(created.workspace.id).select(
        "+membershipMutationLock",
      ),
    ).resolves.toMatchObject({ membershipMutationLock: null });
  }, 30_000);
});
