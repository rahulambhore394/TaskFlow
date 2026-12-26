import { jest } from "@jest/globals";
import mongoose from "mongoose";
import { createWorkspaceService } from "../../src/modules/workspaces/workspace.service.js";

export const ownerId = "64b000000000000000000011";
export const managerId = "64b000000000000000000012";
export const memberId = "64b000000000000000000013";
export const adminAId = "64b000000000000000000014";
export const adminBId = "64b000000000000000000015";
export const workspaceId = "64b000000000000000000021";
export const ownerMembershipId = "64b000000000000000000031";
export const testTime = new Date("2026-12-26T00:00:00.000Z");
export const invitationToken = "T".repeat(43);
export const workspaceConfig = {
  nodeEnv: "test",
  workspaceInvitationExpiresIn: "7d",
};

function same(left, right) {
  return String(left) === String(right);
}

function matches(document, filter = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") {
      return expected.some((condition) => matches(document, condition));
    }
    const actual = document[key];
    if (expected && typeof expected === "object" && !(expected instanceof Date)) {
      if (expected.$in) {
        return expected.$in.some((value) => same(actual, value));
      }
      if (expected.$gt) return actual > expected.$gt;
      if (expected.$gte) return actual >= expected.$gte;
      if (expected.$lte) return actual <= expected.$lte;
      if (expected.$exists !== undefined) {
        return expected.$exists ? actual !== undefined : actual === undefined;
      }
    }
    if (expected instanceof Date) return actual?.getTime() === expected.getTime();
    if (expected === null) return actual === null || actual === undefined;
    return same(actual, expected);
  });
}

function snapshot(map) {
  return [...map.entries()].map(([id, value]) => [
    id,
    value,
    structuredClone(value),
  ]);
}

function restore(map, values) {
  map.clear();
  for (const [id, value, original] of values) {
    for (const key of Object.keys(value)) delete value[key];
    Object.assign(value, original);
    map.set(id, value);
  }
}

function duplicateKey() {
  const error = new Error("duplicate key");
  error.code = 11000;
  return error;
}

export function makeWorkspace(overrides = {}) {
  return {
    _id: workspaceId,
    name: "Engineering",
    slug: "engineering",
    description: "",
    owner: ownerId,
    archivedAt: null,
    membershipMutationLock: null,
    createdAt: testTime,
    updatedAt: testTime,
    ...overrides,
  };
}

export function makeWorkspaceMember(overrides = {}) {
  return {
    _id: ownerMembershipId,
    workspace: workspaceId,
    user: ownerId,
    role: "ADMIN",
    status: "ACTIVE",
    joinedAt: testTime,
    invitedBy: null,
    createdAt: testTime,
    updatedAt: testTime,
    ...overrides,
  };
}

export function makeWorkspaceUser(id, overrides = {}) {
  return {
    _id: id,
    name: id === ownerId ? "Owner User" : "Workspace User",
    email: `${id.slice(-4)}@example.com`,
    status: "ACTIVE",
    createdAt: testTime,
    updatedAt: testTime,
    ...overrides,
  };
}

export function createWorkspaceHarness({
  users: initialUsers = [makeWorkspaceUser(ownerId)],
  workspaces: initialWorkspaces = [],
  members: initialMembers = [],
  invitations: initialInvitations = [],
  transactionMode = "supported",
  now = testTime,
  config = workspaceConfig,
  invitationTokenFactory = () => invitationToken,
} = {}) {
  const users = new Map(initialUsers.map((item) => [String(item._id), item]));
  const workspaces = new Map(
    initialWorkspaces.map((item) => [String(item._id), item]),
  );
  const members = new Map(
    initialMembers.map((item) => [String(item._id), item]),
  );
  const invitations = new Map(
    initialInvitations.map((item) => [String(item._id), item]),
  );
  let currentTime = now;

  function nextId() {
    return new mongoose.Types.ObjectId().toString();
  }

  function defineModel(map, defaults = {}, unique = () => {}) {
    return class FakeModel {
      static findById = jest.fn(async (id) => map.get(String(id)) ?? null);

      static findOne = jest.fn(async (filter) =>
        [...map.values()].find((document) => matches(document, filter)) ?? null,
      );

      static find = jest.fn(async (filter) =>
        [...map.values()].filter((document) => matches(document, filter)),
      );

      static create = jest.fn(async (values) => {
        const createOne = (input) => {
          const document = {
            _id: input._id ?? nextId(),
            createdAt: currentTime,
            updatedAt: currentTime,
            ...defaults,
            ...input,
          };
          unique(document);
          map.set(String(document._id), document);
          return document;
        };
        return Array.isArray(values)
          ? values.map(createOne)
          : createOne(values);
      });

      static findOneAndUpdate = jest.fn(async (filter, update) => {
        const document = [...map.values()].find((item) =>
          matches(item, filter),
        );
        if (!document) return null;
        Object.assign(document, update.$set ?? {}, { updatedAt: currentTime });
        return document;
      });

      static updateOne = jest.fn(async (filter, update) => {
        const document = [...map.values()].find((item) =>
          matches(item, filter),
        );
        if (!document) return { matchedCount: 0, modifiedCount: 0 };
        Object.assign(document, update.$set ?? {}, { updatedAt: currentTime });
        return { matchedCount: 1, modifiedCount: 1 };
      });

      static updateMany = jest.fn(async (filter, update) => {
        let modifiedCount = 0;
        for (const document of map.values()) {
          if (!matches(document, filter)) continue;
          Object.assign(document, update.$set ?? {}, { updatedAt: currentTime });
          modifiedCount += 1;
        }
        return { matchedCount: modifiedCount, modifiedCount };
      });

      static countDocuments = jest.fn(async (filter) =>
        [...map.values()].filter((item) => matches(item, filter)).length,
      );

      static deleteOne = jest.fn(async (filter) => {
        const entry = [...map.entries()].find(([, item]) =>
          matches(item, filter),
        );
        if (!entry) return { deletedCount: 0 };
        map.delete(entry[0]);
        return { deletedCount: 1 };
      });

      static deleteMany = jest.fn(async (filter) => {
        let deletedCount = 0;
        for (const [id, item] of map.entries()) {
          if (matches(item, filter)) {
            map.delete(id);
            deletedCount += 1;
          }
        }
        return { deletedCount };
      });
    };
  }

  const UserModel = defineModel(users);
  const WorkspaceModel = defineModel(
    workspaces,
    {
      archivedAt: null,
      description: "",
      membershipMutationLock: null,
    },
    (document) => {
      if (
        [...workspaces.values()].some((item) => item.slug === document.slug)
      ) {
        throw duplicateKey();
      }
    },
  );
  const WorkspaceMemberModel = defineModel(
    members,
    { status: "ACTIVE", role: "MEMBER", joinedAt: currentTime },
    (document) => {
      if (
        [...members.values()].some(
          (item) =>
            same(item.workspace, document.workspace) &&
            same(item.user, document.user),
        )
      ) {
        throw duplicateKey();
      }
    },
  );
  const WorkspaceInvitationModel = defineModel(
    invitations,
    { acceptedAt: null, revokedAt: null },
    (document) => {
      if (
        [...invitations.values()].some(
          (item) =>
            item.tokenHash === document.tokenHash ||
            (same(item.workspace, document.workspace) &&
              item.email === document.email &&
              item.acceptedAt == null &&
              item.revokedAt == null),
        )
      ) {
        throw duplicateKey();
      }
    },
  );

  let transactionTail = Promise.resolve();
  const session = {
    withTransaction: jest.fn((callback) => {
      if (transactionMode === "unsupported") {
        const error = new Error(
          "Transaction numbers are only allowed on a replica set member or mongos",
        );
        error.code = 20;
        error.codeName = "IllegalOperation";
        return Promise.reject(error);
      }
      const transaction = transactionTail.then(async () => {
        const snapshots = [
          snapshot(users),
          snapshot(workspaces),
          snapshot(members),
          snapshot(invitations),
        ];
        try {
          return await callback();
        } catch (error) {
          [users, workspaces, members, invitations].forEach((map, index) =>
            restore(map, snapshots[index]),
          );
          throw error;
        }
      });
      transactionTail = transaction.catch(() => undefined);
      return transaction;
    }),
    endSession: jest.fn(async () => {}),
  };
  const mongooseInstance = {
    startSession: jest.fn(async () => session),
  };
  const logger = { error: jest.fn() };
  const activityRecorder = jest.fn(async () => undefined);
  const service = createWorkspaceService({
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    WorkspaceInvitationModel,
    mongooseInstance,
    activityRecorder,
    configProvider: () => config,
    invitationTokenFactory,
    logger,
    now: () => currentTime,
  });

  return {
    service,
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    WorkspaceInvitationModel,
    activityRecorder,
    users,
    workspaces,
    members,
    invitations,
    mongooseInstance,
    session,
    logger,
    setNow(value) {
      currentTime = value;
    },
  };
}
