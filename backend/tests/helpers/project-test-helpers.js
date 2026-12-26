import { jest } from "@jest/globals";
import mongoose from "mongoose";
import { createProjectService } from "../../src/modules/projects/project.service.js";

export const ownerId = "64b000000000000000000011";
export const managerId = "64b000000000000000000012";
export const memberId = "64b000000000000000000013";
export const secondMemberId = "64b000000000000000000014";
export const workspaceId = "64b000000000000000000021";
export const otherWorkspaceId = "64b000000000000000000022";
export const testTime = new Date("2026-12-26T00:00:00.000Z");

function same(left, right) {
  return String(left) === String(right);
}

function matches(document, filter = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = document[key];
    if (expected && typeof expected === "object" && !(expected instanceof Date)) {
      if (expected.$in) {
        return expected.$in.some((value) => same(actual, value));
      }
      if ("$ne" in expected && same(actual, expected.$ne)) return false;
      if ("$regex" in expected) {
        return new RegExp(expected.$regex, expected.$options ?? "").test(
          String(actual ?? ""),
        );
      }
      if ("$gt" in expected && !(actual > expected.$gt)) return false;
      if ("$exists" in expected) {
        return expected.$exists ? actual !== undefined : actual === undefined;
      }
      return true;
    }
    if (expected instanceof Date) {
      return actual instanceof Date && actual.getTime() === expected.getTime();
    }
    if (expected === null) return actual === null || actual === undefined;
    return same(actual, expected);
  });
}

function query(run) {
  let sortOrder;
  let offset = 0;
  let pageSize = Number.MAX_SAFE_INTEGER;
  const result = {
    sort(value) {
      sortOrder = value;
      return this;
    },
    skip(value) {
      offset = value;
      return this;
    },
    limit(value) {
      pageSize = value;
      return this;
    },
    session() {
      return this;
    },
    async exec() {
      let values = [...run()];
      if (sortOrder) {
        const fields = Object.entries(sortOrder);
        values.sort((left, right) => {
          for (const [field, direction] of fields) {
            const leftValue = left[field];
            const rightValue = right[field];
            if (leftValue === rightValue) continue;
            if (leftValue === null || leftValue === undefined) return -direction;
            if (rightValue === null || rightValue === undefined) return direction;
            const comparison =
              leftValue instanceof Date && rightValue instanceof Date
                ? leftValue.getTime() - rightValue.getTime()
                : String(leftValue).localeCompare(String(rightValue), undefined, {
                    numeric: true,
                  });
            if (comparison !== 0) return comparison * direction;
          }
          return 0;
        });
      }
      return values.slice(offset, offset + pageSize);
    },
    then(resolve, reject) {
      return this.exec().then(resolve, reject);
    },
  };
  return result;
}

export function makeUser(id, overrides = {}) {
  return {
    _id: id,
    name: id === ownerId ? "Project Owner" : "Project User",
    email: `${id.slice(-4)}@example.test`,
    status: "ACTIVE",
    createdAt: testTime,
    updatedAt: testTime,
    ...overrides,
  };
}

export function makeWorkspace(overrides = {}) {
  return {
    _id: workspaceId,
    name: "Projects",
    slug: "projects",
    owner: ownerId,
    archivedAt: null,
    membershipMutationLock: null,
    ...overrides,
  };
}

export function makeWorkspaceMembership(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId().toString(),
    workspace: workspaceId,
    user: ownerId,
    role: "ADMIN",
    status: "ACTIVE",
    ...overrides,
  };
}

export function createProjectHarness({
  users: initialUsers = [makeUser(ownerId)],
  workspaces: initialWorkspaces = [makeWorkspace()],
  workspaceMembers: initialWorkspaceMembers = [
    makeWorkspaceMembership(),
  ],
  projects: initialProjects = [],
  projectMembers: initialProjectMembers = [],
  transactionMode = "unsupported",
} = {}) {
  const users = new Map(initialUsers.map((item) => [String(item._id), item]));
  const workspaces = new Map(
    initialWorkspaces.map((item) => [String(item._id), item]),
  );
  const workspaceMembers = new Map(
    initialWorkspaceMembers.map((item) => [String(item._id), item]),
  );
  const projects = new Map(
    initialProjects.map((item) => [String(item._id), item]),
  );
  const projectMembers = new Map(
    initialProjectMembers.map((item) => [String(item._id), item]),
  );

  function nextId() {
    return new mongoose.Types.ObjectId().toString();
  }

  function model(map, defaults = {}, unique = () => {}) {
    return class FakeModel {
      static findById = jest.fn(async (id) => map.get(String(id)) ?? null);

      static findOne = jest.fn(async (filter) =>
        [...map.values()].find((document) => matches(document, filter)) ?? null,
      );

      static find = jest.fn((filter = {}) =>
        query(() => [...map.values()].filter((item) => matches(item, filter))),
      );

      static create = jest.fn(async (values) => {
        const createOne = (input) => {
          const document = {
            _id: input._id ?? nextId(),
            createdAt: testTime,
            updatedAt: testTime,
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
        Object.assign(document, update.$set ?? {}, { updatedAt: testTime });
        return document;
      });

      static updateOne = jest.fn(async (filter, update) => {
        const document = [...map.values()].find((item) =>
          matches(item, filter),
        );
        if (!document) return { matchedCount: 0, modifiedCount: 0 };
        Object.assign(document, update.$set ?? {});
        return { matchedCount: 1, modifiedCount: 1 };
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

  const UserModel = model(users);
  const WorkspaceModel = model(workspaces);
  const WorkspaceMemberModel = model(workspaceMembers);
  const ProjectModel = model(projects, {
    description: "",
    status: "PLANNING",
    startDate: null,
    dueDate: null,
    initializing: false,
    membershipMutationLock: null,
  });
  const ProjectMemberModel = model(
    projectMembers,
    {
      role: "PROJECT_MEMBER",
      status: "ACTIVE",
      joinedAt: testTime,
    },
    (document) => {
      if (
        [...projectMembers.values()].some(
          (item) =>
            same(item.project, document.project) &&
            same(item.user, document.user),
        )
      ) {
        const error = new Error("duplicate project membership");
        error.code = 11000;
        throw error;
      }
    },
  );
  const collections = [
    users,
    workspaces,
    workspaceMembers,
    projects,
    projectMembers,
  ];
  const sessions = [];
  const snapshotCollections = () =>
    collections.map(
      (collection) =>
        new Map(
          [...collection.entries()].map(([id, document]) => [
            id,
            structuredClone(document),
          ]),
        ),
    );
  const restoreCollections = (snapshots) => {
    collections.forEach((collection, index) => {
      collection.clear();
      for (const [id, document] of snapshots[index]) {
        collection.set(id, document);
      }
    });
  };
  const createSession = () => {
    const session = {
      commitCount: 0,
      abortCount: 0,
      callbackSessions: [],
      withTransaction: jest.fn(async (callback) => {
        if (transactionMode === "unsupported") {
          const error = new Error(
            "Transaction numbers are only allowed on a replica set member or mongos",
          );
          error.code = 20;
          error.codeName = "IllegalOperation";
          throw error;
        }
        const snapshots = snapshotCollections();
        try {
          session.callbackSessions.push(session);
          const result = await callback(session);
          if (transactionMode === "commit-failure") {
            throw new Error("Simulated transaction commit failure.");
          }
          session.commitCount += 1;
          return result;
        } catch (error) {
          restoreCollections(snapshots);
          session.abortCount += 1;
          throw error;
        }
      }),
      endSession: jest.fn(async () => {}),
    };
    sessions.push(session);
    return session;
  };
  const mongooseInstance = {
    startSession: jest.fn(async () => createSession()),
  };
  const logger = { error: jest.fn() };
  const activityRecorder = jest.fn(async () => undefined);
  const service = createProjectService({
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    mongooseInstance,
    activityRecorder,
    logger,
    now: () => testTime,
  });

  return {
    service,
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    activityRecorder,
    users,
    workspaces,
    workspaceMembers,
    projects,
    projectMembers,
    mongooseInstance,
    sessions,
    logger,
  };
}
