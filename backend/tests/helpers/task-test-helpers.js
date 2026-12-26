import { jest } from "@jest/globals";
import mongoose from "mongoose";
import { createTaskService } from "../../src/modules/tasks/task.service.js";

export const ownerId = "64b000000000000000000011";
export const managerId = "64b000000000000000000012";
export const memberId = "64b000000000000000000013";
export const secondMemberId = "64b000000000000000000014";
export const inactiveMemberId = "64b000000000000000000015";
export const workspaceId = "64b000000000000000000021";
export const otherWorkspaceId = "64b000000000000000000022";
export const projectId = "64b000000000000000000031";
export const otherProjectId = "64b000000000000000000032";
export const siblingProjectId = "64b000000000000000000033";
export const taskId = "64b000000000000000000041";
export const testTime = new Date("2026-12-26T00:00:00.000Z");

function same(left, right) {
  return String(left) === String(right);
}

function compare(left, right) {
  const leftValue = left instanceof Date ? left.getTime() : left;
  const rightValue = right instanceof Date ? right.getTime() : right;
  return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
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
      if ("$ne" in expected && same(actual, expected.$ne)) return false;
      if ("$gte" in expected && compare(actual, expected.$gte) < 0) return false;
      if ("$lte" in expected && compare(actual, expected.$lte) > 0) return false;
      if ("$regex" in expected) {
        return new RegExp(expected.$regex, expected.$options ?? "").test(
          String(actual ?? ""),
        );
      }
      return true;
    }
    if (expected instanceof Date) return compare(actual, expected) === 0;
    if (expected === null) return actual === null || actual === undefined;
    return same(actual, expected);
  });
}

function query(run) {
  let sortOrder;
  let offset = 0;
  let pageSize = Number.MAX_SAFE_INTEGER;
  return {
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
    async exec() {
      const documents = [...run()];
      if (sortOrder) {
        documents.sort((left, right) => {
          for (const [field, direction] of Object.entries(sortOrder)) {
            const result = compare(left[field], right[field]);
            if (result !== 0) return result * direction;
          }
          return 0;
        });
      }
      return documents.slice(offset, offset + pageSize);
    },
    then(resolve, reject) {
      return this.exec().then(resolve, reject);
    },
  };
}

function makeModel(map, defaults = {}) {
  return class FakeModel {
    static findById = jest.fn(async (id) => map.get(String(id)) ?? null);

    static findOne = jest.fn(async (filter) =>
      [...map.values()].find((document) => matches(document, filter)) ?? null,
    );

    static find = jest.fn((filter = {}) =>
      query(() => [...map.values()].filter((document) => matches(document, filter))),
    );

    static create = jest.fn(async (values) => {
      const createOne = (input) => {
        const document = {
          _id: input._id ?? new mongoose.Types.ObjectId().toString(),
          createdAt: testTime,
          updatedAt: testTime,
          ...defaults,
          ...input,
        };
        map.set(String(document._id), document);
        return document;
      };
      return Array.isArray(values) ? values.map(createOne) : createOne(values);
    });

    static findOneAndUpdate = jest.fn(async (filter, update) => {
      const document = [...map.values()].find((item) => matches(item, filter));
      if (!document) return null;
      Object.assign(document, update.$set ?? {}, { updatedAt: testTime });
      return document;
    });

    static countDocuments = jest.fn(async (filter) =>
      [...map.values()].filter((item) => matches(item, filter)).length,
    );
  };
}

export function makeUser(id, overrides = {}) {
  return {
    _id: id,
    name: id === ownerId ? "Workspace Owner" : "Task User",
    email: `${id.slice(-4)}@example.test`,
    status: "ACTIVE",
    createdAt: testTime,
    updatedAt: testTime,
    ...overrides,
  };
}

export function makeTask(overrides = {}) {
  return {
    _id: taskId,
    title: "Prepare release",
    description: "",
    workspace: workspaceId,
    project: projectId,
    status: "TODO",
    priority: "MEDIUM",
    assignedTo: null,
    createdBy: ownerId,
    startDate: null,
    dueDate: null,
    completedAt: null,
    deletedAt: null,
    createdAt: testTime,
    updatedAt: testTime,
    ...overrides,
  };
}

export function createTaskHarness({
  users = [
    makeUser(ownerId),
    makeUser(managerId),
    makeUser(memberId),
    makeUser(secondMemberId),
    makeUser(inactiveMemberId),
  ],
  workspaces = [
    { _id: workspaceId, archivedAt: null },
    { _id: otherWorkspaceId, archivedAt: null },
  ],
  workspaceMembers = [
    { _id: `${workspaceId}-owner`, workspace: workspaceId, user: ownerId, role: "ADMIN", status: "ACTIVE" },
    { _id: `${workspaceId}-manager`, workspace: workspaceId, user: managerId, role: "MANAGER", status: "ACTIVE" },
    { _id: `${workspaceId}-member`, workspace: workspaceId, user: memberId, role: "MEMBER", status: "ACTIVE" },
    { _id: `${workspaceId}-second`, workspace: workspaceId, user: secondMemberId, role: "MEMBER", status: "ACTIVE" },
    { _id: `${workspaceId}-inactive`, workspace: workspaceId, user: inactiveMemberId, role: "MEMBER", status: "REMOVED" },
    { _id: `${otherWorkspaceId}-owner`, workspace: otherWorkspaceId, user: ownerId, role: "ADMIN", status: "ACTIVE" },
  ],
  projects = [
    { _id: projectId, workspace: workspaceId, owner: ownerId, status: "PLANNING", initializing: false },
    { _id: otherProjectId, workspace: otherWorkspaceId, owner: ownerId, status: "PLANNING", initializing: false },
    { _id: siblingProjectId, workspace: workspaceId, owner: ownerId, status: "PLANNING", initializing: false },
  ],
  projectMembers = [
    { _id: `${projectId}-owner`, project: projectId, workspace: workspaceId, user: ownerId, role: "PROJECT_ADMIN", status: "ACTIVE" },
    { _id: `${projectId}-member`, project: projectId, workspace: workspaceId, user: memberId, role: "PROJECT_MEMBER", status: "ACTIVE" },
    { _id: `${projectId}-second`, project: projectId, workspace: workspaceId, user: secondMemberId, role: "PROJECT_MEMBER", status: "ACTIVE" },
    { _id: `${projectId}-inactive`, project: projectId, workspace: workspaceId, user: inactiveMemberId, role: "PROJECT_MEMBER", status: "REMOVED" },
    { _id: `${otherProjectId}-owner`, project: otherProjectId, workspace: otherWorkspaceId, user: ownerId, role: "PROJECT_ADMIN", status: "ACTIVE" },
    { _id: `${siblingProjectId}-owner`, project: siblingProjectId, workspace: workspaceId, user: ownerId, role: "PROJECT_ADMIN", status: "ACTIVE" },
  ],
  tasks = [],
  now = testTime,
} = {}) {
  const toMap = (documents) =>
    new Map(documents.map((document) => [String(document._id), document]));
  const userMap = toMap(users);
  const workspaceMap = toMap(workspaces);
  const workspaceMemberMap = toMap(workspaceMembers);
  const projectMap = toMap(projects);
  const projectMemberMap = toMap(projectMembers);
  const taskMap = toMap(tasks);
  const UserModel = makeModel(userMap);
  const WorkspaceModel = makeModel(workspaceMap);
  const WorkspaceMemberModel = makeModel(workspaceMemberMap);
  const ProjectModel = makeModel(projectMap);
  const ProjectMemberModel = makeModel(projectMemberMap);
  const TaskModel = makeModel(taskMap, {
    description: "",
    status: "TODO",
    priority: "MEDIUM",
    assignedTo: null,
    startDate: null,
    dueDate: null,
    completedAt: null,
    deletedAt: null,
  });
  const activityRecorder = jest.fn(async () => undefined);
  const service = createTaskService({
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    TaskModel,
    activityRecorder,
    now: () => now,
  });
  return {
    service,
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    TaskModel,
    activityRecorder,
    users: userMap,
    workspaces: workspaceMap,
    workspaceMembers: workspaceMemberMap,
    projects: projectMap,
    projectMembers: projectMemberMap,
    tasks: taskMap,
  };
}
