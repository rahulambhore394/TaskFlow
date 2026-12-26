import mongoose from "mongoose";
import { createActivityService } from "../../src/modules/activities/activity.service.js";
import { createAnalyticsService } from "../../src/modules/analytics/analytics.service.js";
import { PROJECT_MEMBER_ROLES, PROJECT_MEMBER_STATUSES, PROJECT_STATUSES } from "../../src/modules/projects/project.constants.js";
import { TASK_PRIORITIES, TASK_STATUSES } from "../../src/modules/tasks/task.constants.js";
import { MEMBERSHIP_STATUSES, WORKSPACE_ROLES } from "../../src/modules/workspaces/workspace.constants.js";

export const ids = {
  admin: "64b000000000000000000011",
  manager: "64b000000000000000000012",
  member: "64b000000000000000000013",
  otherUser: "64b000000000000000000014",
  removedMember: "64b000000000000000000015",
  disabledUser: "64b000000000000000000016",
  workspace: "64b000000000000000000021",
  otherWorkspace: "64b000000000000000000022",
  archivedWorkspace: "64b000000000000000000023",
  emptyWorkspace: "64b000000000000000000024",
  projectAlpha: "64b000000000000000000031",
  projectBeta: "64b000000000000000000032",
  projectCompleted: "64b000000000000000000033",
  projectArchived: "64b000000000000000000034",
  projectInitializing: "64b000000000000000000035",
  projectOtherWs: "64b000000000000000000036",
  projectEmpty: "64b000000000000000000037",
};

export const fixedNow = new Date("2026-12-26T12:00:00.000Z");

function normalizeId(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "object" && typeof value.toHexString === "function") {
    return value.toHexString();
  }
  return String(value?._id ?? value?.id ?? value);
}

function same(left, right) {
  if (left === null || left === undefined) {
    return right === null || right === undefined;
  }
  if (right === null || right === undefined) return false;
  if (left instanceof Date && right instanceof Date) {
    return left.getTime() === right.getTime();
  }
  if (left instanceof Date || right instanceof Date) {
    return new Date(left).getTime() === new Date(right).getTime();
  }
  if (typeof left === "boolean" || typeof right === "boolean") {
    return left === right;
  }
  return normalizeId(left) === normalizeId(right);
}

function compareValues(left, right) {
  if (left instanceof Date || right instanceof Date) {
    const l = left ? new Date(left).getTime() : Number.NEGATIVE_INFINITY;
    const r = right ? new Date(right).getTime() : Number.NEGATIVE_INFINITY;
    return l === r ? 0 : l < r ? -1 : 1;
  }
  if (typeof left === "number" && typeof right === "number") {
    return left === right ? 0 : left < right ? -1 : 1;
  }
  const l = normalizeId(left) ?? "";
  const r = normalizeId(right) ?? "";
  return l === r ? 0 : l < r ? -1 : 1;
}

function getFieldPath(doc, path) {
  const parts = path.split(".");
  let current = doc;
  for (const part of parts) {
    if (current == null) return undefined;
    current = current[part];
  }
  return current;
}

function evalExpr(expr, doc, vars = {}) {
  if (expr === null || expr === undefined) return expr;
  if (typeof expr === "string") {
    if (expr.startsWith("$$")) {
      const name = expr.slice(2);
      return vars[name];
    }
    if (expr.startsWith("$")) {
      return getFieldPath(doc, expr.slice(1));
    }
    return expr;
  }
  if (expr instanceof Date) return expr;
  if (typeof expr !== "object") return expr;
  if (Array.isArray(expr)) return expr.map((item) => evalExpr(item, doc, vars));

  const keys = Object.keys(expr);
  if (keys.length !== 1) return expr;
  const op = keys[0];
  const arg = expr[op];

  switch (op) {
    case "$eq": {
      const [a, b] = arg.map((item) => evalExpr(item, doc, vars));
      return same(a, b);
    }
    case "$ne": {
      const [a, b] = arg.map((item) => evalExpr(item, doc, vars));
      return !same(a, b);
    }
    case "$lt": {
      const [a, b] = arg.map((item) => evalExpr(item, doc, vars));
      if (a == null || b == null) return false;
      return compareValues(a, b) < 0;
    }
    case "$lte": {
      const [a, b] = arg.map((item) => evalExpr(item, doc, vars));
      if (a == null || b == null) return false;
      return compareValues(a, b) <= 0;
    }
    case "$gt": {
      const [a, b] = arg.map((item) => evalExpr(item, doc, vars));
      if (a == null || b == null) return false;
      return compareValues(a, b) > 0;
    }
    case "$gte": {
      const [a, b] = arg.map((item) => evalExpr(item, doc, vars));
      if (a == null || b == null) return false;
      return compareValues(a, b) >= 0;
    }
    case "$and":
      return arg.every((item) => Boolean(evalExpr(item, doc, vars)));
    case "$or":
      return arg.some((item) => Boolean(evalExpr(item, doc, vars)));
    case "$cond": {
      const [condition, thenVal, elseVal] = arg;
      return evalExpr(condition, doc, vars)
        ? evalExpr(thenVal, doc, vars)
        : evalExpr(elseVal, doc, vars);
    }
    case "$ifNull": {
      const [val, fallback] = arg;
      const evaluated = evalExpr(val, doc, vars);
      return evaluated === null || evaluated === undefined
        ? evalExpr(fallback, doc, vars)
        : evaluated;
    }
    case "$arrayElemAt": {
      const [arr, idx] = arg;
      const list = evalExpr(arr, doc, vars);
      return Array.isArray(list) ? list[idx] : undefined;
    }
    case "$divide": {
      const [num, den] = arg.map((item) => evalExpr(item, doc, vars));
      return den === 0 ? 0 : num / den;
    }
    case "$dateToString": {
      const dateVal = evalExpr(arg.date, doc, vars);
      if (!dateVal) return null;
      const iso = new Date(dateVal).toISOString();
      return iso.slice(0, 10);
    }
    default:
      throw new Error(`Unsupported fake expression operator: ${op}`);
  }
}

function matchesFilter(doc, filter = {}, vars = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$and") {
      return expected.every((cond) => matchesFilter(doc, cond, vars));
    }
    if (key === "$or") {
      return expected.some((cond) => matchesFilter(doc, cond, vars));
    }
    if (key === "$expr") {
      return Boolean(evalExpr(expected, doc, vars));
    }
    const actual = getFieldPath(doc, key);
    if (
      expected &&
      typeof expected === "object" &&
      !(expected instanceof Date) &&
      typeof expected.toHexString !== "function"
    ) {
      if ("$in" in expected) {
        return expected.$in.some((item) => same(actual, item));
      }
      if ("$ne" in expected) {
        if (expected.$ne === null) {
          if (actual === null || actual === undefined) return false;
        } else if (same(actual, expected.$ne)) {
          return false;
        }
      }
      if ("$lt" in expected) {
        if (actual == null || compareValues(actual, expected.$lt) >= 0) {
          return false;
        }
      }
      if ("$lte" in expected) {
        if (actual == null || compareValues(actual, expected.$lte) > 0) {
          return false;
        }
      }
      if ("$gt" in expected) {
        if (actual == null || compareValues(actual, expected.$gt) <= 0) {
          return false;
        }
      }
      if ("$gte" in expected) {
        if (actual == null || compareValues(actual, expected.$gte) < 0) {
          return false;
        }
      }
      return true;
    }
    if (expected === null) return actual === null || actual === undefined;
    return same(actual, expected);
  });
}

function sortDocs(docs, sortSpec) {
  return [...docs].sort((left, right) => {
    for (const [field, direction] of Object.entries(sortSpec)) {
      const cmp = compareValues(getFieldPath(left, field), getFieldPath(right, field));
      if (cmp !== 0) return cmp * direction;
    }
    return 0;
  });
}

function runPipeline(initialDocs, pipeline, collections, initialVars = {}) {
  let docs = initialDocs.map((d) => ({ ...d }));

  for (const stage of pipeline) {
    if ("$match" in stage) {
      docs = docs.filter((doc) => matchesFilter(doc, stage.$match, initialVars));
    } else if ("$sort" in stage) {
      docs = sortDocs(docs, stage.$sort);
    } else if ("$skip" in stage) {
      docs = docs.slice(stage.$skip);
    } else if ("$limit" in stage) {
      docs = docs.slice(0, stage.$limit);
    } else if ("$group" in stage) {
      const { _id: idExpr, ...accumulators } = stage.$group;
      const groups = new Map();
      for (const doc of docs) {
        const groupKeyRaw = idExpr === null ? null : evalExpr(idExpr, doc, initialVars);
        const groupKey = groupKeyRaw === null ? "__NULL__" : normalizeId(groupKeyRaw);
        if (!groups.has(groupKey)) {
          const initial = { _id: groupKeyRaw };
          for (const field of Object.keys(accumulators)) {
            initial[field] = 0;
          }
          groups.set(groupKey, initial);
        }
        const accDoc = groups.get(groupKey);
        for (const [field, accSpec] of Object.entries(accumulators)) {
          if ("$sum" in accSpec) {
            const val = evalExpr(accSpec.$sum, doc, initialVars);
            accDoc[field] += Number(val ?? 0);
          }
        }
      }
      docs = [...groups.values()];
    } else if ("$facet" in stage) {
      const result = {};
      for (const [facetName, subPipeline] of Object.entries(stage.$facet)) {
        result[facetName] = runPipeline(docs, subPipeline, collections, initialVars);
      }
      docs = [result];
    } else if ("$lookup" in stage) {
      const { from, let: letSpec = {}, pipeline: subPipeline, as } = stage.$lookup;
      const foreignDocs = collections[from] ? [...collections[from].values()] : [];
      docs = docs.map((doc) => {
        const lookupVars = { ...initialVars };
        for (const [varName, varExpr] of Object.entries(letSpec)) {
          lookupVars[varName] = evalExpr(varExpr, doc, initialVars);
        }
        const matched = runPipeline(foreignDocs, subPipeline, collections, lookupVars);
        return { ...doc, [as]: matched };
      });
    } else if ("$project" in stage) {
      docs = docs.map((doc) => {
        const projected = {};
        for (const [field, spec] of Object.entries(stage.$project)) {
          if (spec === 1) {
            projected[field] = doc[field];
          } else if (spec !== 0) {
            projected[field] = evalExpr(spec, doc, initialVars);
          }
        }
        return projected;
      });
    } else if ("$addFields" in stage) {
      docs = docs.map((doc) => {
        const next = { ...doc };
        for (const [field, spec] of Object.entries(stage.$addFields)) {
          next[field] = evalExpr(spec, next, initialVars);
        }
        return next;
      });
    } else {
      throw new Error(`Unsupported fake pipeline stage: ${Object.keys(stage).join(",")}`);
    }
  }

  return docs;
}

function makeQuery(run) {
  let sortSpec = null;
  let offset = 0;
  let limitVal = Number.MAX_SAFE_INTEGER;
  const query = {
    populate() {
      return this;
    },
    sort(spec) {
      sortSpec = spec;
      return this;
    },
    skip(value) {
      offset = value;
      return this;
    },
    limit(value) {
      limitVal = value;
      return this;
    },
    async exec() {
      let result = [...run()];
      if (sortSpec) result = sortDocs(result, sortSpec);
      return result.slice(offset, offset + limitVal);
    },
    then(resolve, reject) {
      return this.exec().then(resolve, reject);
    },
  };
  return query;
}

function makeModel(map, collectionName, collections) {
  return class FakeModel {
    static collection = { name: collectionName };
    static findById = async (id) => map.get(normalizeId(id)) ?? null;
    static findOne = async (filter = {}) =>
      [...map.values()].find((doc) => matchesFilter(doc, filter)) ?? null;
    static find = (filter = {}) =>
      makeQuery(() => [...map.values()].filter((doc) => matchesFilter(doc, filter)));
    static countDocuments = async (filter = {}) =>
      [...map.values()].filter((doc) => matchesFilter(doc, filter)).length;
    static aggregate = async (pipeline) =>
      runPipeline([...map.values()], pipeline, collections);
  };
}

export function createAnalyticsHarness({ referenceNow = fixedNow } = {}) {
  const users = new Map([
    [ids.admin, { _id: ids.admin, name: "Admin User", email: "admin@example.com", status: "ACTIVE" }],
    [ids.manager, { _id: ids.manager, name: "Manager User", email: "manager@example.com", status: "ACTIVE" }],
    [ids.member, { _id: ids.member, name: "Member User", email: "member@example.com", status: "ACTIVE" }],
    [ids.otherUser, { _id: ids.otherUser, name: "Other User", email: "other@example.com", status: "ACTIVE" }],
    [ids.removedMember, { _id: ids.removedMember, name: "Removed User", email: "removed@example.com", status: "ACTIVE" }],
    [ids.disabledUser, { _id: ids.disabledUser, name: "Disabled User", email: "disabled@example.com", status: "DISABLED" }],
  ]);

  const workspaces = new Map([
    [ids.workspace, { _id: ids.workspace, name: "Main Workspace", owner: ids.admin, archivedAt: null }],
    [ids.otherWorkspace, { _id: ids.otherWorkspace, name: "Other Workspace", owner: ids.otherUser, archivedAt: null }],
    [ids.archivedWorkspace, { _id: ids.archivedWorkspace, name: "Archived Workspace", owner: ids.admin, archivedAt: new Date("2026-12-01T00:00:00.000Z") }],
    [ids.emptyWorkspace, { _id: ids.emptyWorkspace, name: "Empty Workspace", owner: ids.admin, archivedAt: null }],
  ]);

  const workspaceMembers = new Map([
    ["wm1", { _id: "wm1", workspace: ids.workspace, user: ids.admin, role: WORKSPACE_ROLES.ADMIN, status: MEMBERSHIP_STATUSES.ACTIVE }],
    ["wm2", { _id: "wm2", workspace: ids.workspace, user: ids.manager, role: WORKSPACE_ROLES.MANAGER, status: MEMBERSHIP_STATUSES.ACTIVE }],
    ["wm3", { _id: "wm3", workspace: ids.workspace, user: ids.member, role: WORKSPACE_ROLES.MEMBER, status: MEMBERSHIP_STATUSES.ACTIVE }],
    ["wm4", { _id: "wm4", workspace: ids.workspace, user: ids.removedMember, role: WORKSPACE_ROLES.MEMBER, status: MEMBERSHIP_STATUSES.REMOVED }],
    ["wm5", { _id: "wm5", workspace: ids.otherWorkspace, user: ids.otherUser, role: WORKSPACE_ROLES.ADMIN, status: MEMBERSHIP_STATUSES.ACTIVE }],
    ["wm6", { _id: "wm6", workspace: ids.archivedWorkspace, user: ids.admin, role: WORKSPACE_ROLES.ADMIN, status: MEMBERSHIP_STATUSES.ACTIVE }],
    ["wm7", { _id: "wm7", workspace: ids.emptyWorkspace, user: ids.admin, role: WORKSPACE_ROLES.ADMIN, status: MEMBERSHIP_STATUSES.ACTIVE }],
  ]);

  const projects = new Map([
    [ids.projectAlpha, {
      _id: ids.projectAlpha,
      name: "Alpha Launch",
      workspace: ids.workspace,
      owner: ids.admin,
      status: PROJECT_STATUSES.ACTIVE,
      startDate: new Date("2026-12-01T00:00:00.000Z"),
      dueDate: new Date("2027-01-15T00:00:00.000Z"),
      initializing: false,
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
      updatedAt: new Date("2026-12-20T10:00:00.000Z"),
    }],
    [ids.projectBeta, {
      _id: ids.projectBeta,
      name: "Beta Planning",
      workspace: ids.workspace,
      owner: ids.manager,
      status: PROJECT_STATUSES.PLANNING,
      startDate: null,
      dueDate: null,
      initializing: false,
      createdAt: new Date("2026-12-10T10:00:00.000Z"),
      updatedAt: new Date("2026-12-10T10:00:00.000Z"),
    }],
    [ids.projectCompleted, {
      _id: ids.projectCompleted,
      name: "Gamma Done",
      workspace: ids.workspace,
      owner: ids.admin,
      status: PROJECT_STATUSES.COMPLETED,
      startDate: new Date("2026-11-01T00:00:00.000Z"),
      dueDate: new Date("2026-12-15T00:00:00.000Z"),
      initializing: false,
      createdAt: new Date("2026-12-01T15:00:00.000Z"),
      updatedAt: new Date("2026-12-15T10:00:00.000Z"),
    }],
    [ids.projectEmpty, {
      _id: ids.projectEmpty,
      name: "Delta Empty",
      workspace: ids.workspace,
      owner: ids.admin,
      status: PROJECT_STATUSES.ACTIVE,
      startDate: null,
      dueDate: null,
      initializing: false,
      createdAt: new Date("2026-12-20T10:00:00.000Z"),
      updatedAt: new Date("2026-12-20T10:00:00.000Z"),
    }],
    [ids.projectArchived, {
      _id: ids.projectArchived,
      name: "Archived Project",
      workspace: ids.workspace,
      owner: ids.admin,
      status: PROJECT_STATUSES.ARCHIVED,
      startDate: null,
      dueDate: null,
      initializing: false,
      createdAt: new Date("2026-11-05T10:00:00.000Z"),
      updatedAt: new Date("2026-12-02T10:00:00.000Z"),
    }],
    [ids.projectInitializing, {
      _id: ids.projectInitializing,
      name: "Initializing Project",
      workspace: ids.workspace,
      owner: ids.admin,
      status: PROJECT_STATUSES.PLANNING,
      startDate: null,
      dueDate: null,
      initializing: true,
      createdAt: new Date("2026-12-25T10:00:00.000Z"),
      updatedAt: new Date("2026-12-25T10:00:00.000Z"),
    }],
    [ids.projectOtherWs, {
      _id: ids.projectOtherWs,
      name: "Foreign Project",
      workspace: ids.otherWorkspace,
      owner: ids.otherUser,
      status: PROJECT_STATUSES.ACTIVE,
      startDate: null,
      dueDate: null,
      initializing: false,
      createdAt: new Date("2026-12-12T10:00:00.000Z"),
      updatedAt: new Date("2026-12-12T10:00:00.000Z"),
    }],
  ]);

  // Member only belongs to Alpha (not Beta, Completed, or Empty)
  const projectMembers = new Map([
    ["pm1", { _id: "pm1", workspace: ids.workspace, project: ids.projectAlpha, user: ids.member, role: PROJECT_MEMBER_ROLES.MEMBER, status: PROJECT_MEMBER_STATUSES.ACTIVE }],
    ["pm2", { _id: "pm2", workspace: ids.workspace, project: ids.projectAlpha, user: ids.admin, role: PROJECT_MEMBER_ROLES.ADMIN, status: PROJECT_MEMBER_STATUSES.ACTIVE }],
    ["pm3", { _id: "pm3", workspace: ids.workspace, project: ids.projectBeta, user: ids.manager, role: PROJECT_MEMBER_ROLES.ADMIN, status: PROJECT_MEMBER_STATUSES.ACTIVE }],
    ["pm4", { _id: "pm4", workspace: ids.workspace, project: ids.projectArchived, user: ids.member, role: PROJECT_MEMBER_ROLES.MEMBER, status: PROJECT_MEMBER_STATUSES.ACTIVE }],
  ]);

  const tasks = new Map([
    // Alpha - overdue (yesterday 23:59:59.999Z), TODO, HIGH, assigned to member
    ["64b000000000000000000101", {
      _id: "64b000000000000000000101",
      title: "Overdue task",
      description: "",
      workspace: ids.workspace,
      project: ids.projectAlpha,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: ids.member,
      createdBy: ids.admin,
      dueDate: new Date("2026-12-25T23:59:59.999Z"),
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-15T10:00:00.000Z"),
      updatedAt: new Date("2026-12-24T10:00:00.000Z"),
    }],
    // Alpha - due today start (00:00:00.000Z), IN_PROGRESS, MEDIUM, assigned to member
    ["64b000000000000000000102", {
      _id: "64b000000000000000000102",
      title: "Due today start",
      description: "",
      workspace: ids.workspace,
      project: ids.projectAlpha,
      status: TASK_STATUSES.IN_PROGRESS,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: ids.member,
      createdBy: ids.admin,
      dueDate: new Date("2026-12-26T00:00:00.000Z"),
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-18T10:00:00.000Z"),
      updatedAt: new Date("2026-12-26T08:00:00.000Z"),
    }],
    // Alpha - due today end (23:59:59.999Z), TODO, LOW, unassigned
    ["64b000000000000000000103", {
      _id: "64b000000000000000000103",
      title: "Due today end",
      description: "",
      workspace: ids.workspace,
      project: ids.projectAlpha,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.LOW,
      assignedTo: null,
      createdBy: ids.admin,
      dueDate: new Date("2026-12-26T23:59:59.999Z"),
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-20T10:00:00.000Z"),
      updatedAt: new Date("2026-12-25T10:00:00.000Z"),
    }],
    // Alpha - due tomorrow start (next 7 days), IN_PROGRESS, HIGH, assigned to member
    ["64b000000000000000000104", {
      _id: "64b000000000000000000104",
      title: "Due tomorrow",
      description: "",
      workspace: ids.workspace,
      project: ids.projectAlpha,
      status: TASK_STATUSES.IN_PROGRESS,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: ids.member,
      createdBy: ids.admin,
      dueDate: new Date("2026-12-27T00:00:00.000Z"),
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-21T10:00:00.000Z"),
      updatedAt: new Date("2026-12-26T09:00:00.000Z"),
    }],
    // Alpha - due day +7 end (in next 7 days), TODO, MEDIUM, assigned to admin
    ["64b000000000000000000105", {
      _id: "64b000000000000000000105",
      title: "Due day 7 end",
      description: "",
      workspace: ids.workspace,
      project: ids.projectAlpha,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: ids.admin,
      createdBy: ids.admin,
      dueDate: new Date("2027-01-02T23:59:59.999Z"),
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-22T10:00:00.000Z"),
      updatedAt: new Date("2026-12-22T10:00:00.000Z"),
    }],
    // Alpha - due day +8 (outside 7 days), TODO, LOW, assigned to admin
    ["64b000000000000000000106", {
      _id: "64b000000000000000000106",
      title: "Due day 8",
      description: "",
      workspace: ids.workspace,
      project: ids.projectAlpha,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.LOW,
      assignedTo: ids.admin,
      createdBy: ids.admin,
      dueDate: new Date("2027-01-03T00:00:00.000Z"),
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-22T12:00:00.000Z"),
      updatedAt: new Date("2026-12-22T12:00:00.000Z"),
    }],
    // Alpha - completed task with PAST due date (must NOT be overdue)
    ["64b000000000000000000107", {
      _id: "64b000000000000000000107",
      title: "Completed past due",
      description: "",
      workspace: ids.workspace,
      project: ids.projectAlpha,
      status: TASK_STATUSES.COMPLETED,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: ids.member,
      createdBy: ids.admin,
      dueDate: new Date("2026-12-10T00:00:00.000Z"),
      completedAt: new Date("2026-12-20T15:00:00.000Z"),
      deletedAt: null,
      createdAt: new Date("2026-12-05T10:00:00.000Z"),
      updatedAt: new Date("2026-12-20T15:00:00.000Z"),
    }],
    // Alpha - soft-deleted task (must NEVER be counted)
    ["64b000000000000000000108", {
      _id: "64b000000000000000000108",
      title: "Deleted task",
      description: "",
      workspace: ids.workspace,
      project: ids.projectAlpha,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: ids.member,
      createdBy: ids.admin,
      dueDate: new Date("2026-12-01T00:00:00.000Z"),
      completedAt: null,
      deletedAt: new Date("2026-12-19T10:00:00.000Z"),
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
      updatedAt: new Date("2026-12-19T10:00:00.000Z"),
    }],
    // Beta (member CANNOT see Beta) - no due date, TODO
    ["64b000000000000000000109", {
      _id: "64b000000000000000000109",
      title: "Beta secret task",
      description: "",
      workspace: ids.workspace,
      project: ids.projectBeta,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: ids.manager,
      createdBy: ids.manager,
      dueDate: null,
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-12T10:00:00.000Z"),
      updatedAt: new Date("2026-12-12T10:00:00.000Z"),
    }],
    // Completed project - completed task
    ["64b000000000000000000110", {
      _id: "64b000000000000000000110",
      title: "Gamma done task",
      description: "",
      workspace: ids.workspace,
      project: ids.projectCompleted,
      status: TASK_STATUSES.COMPLETED,
      priority: TASK_PRIORITIES.LOW,
      assignedTo: ids.admin,
      createdBy: ids.admin,
      dueDate: null,
      completedAt: new Date("2026-12-14T10:00:00.000Z"),
      deletedAt: null,
      createdAt: new Date("2026-12-01T16:00:00.000Z"),
      updatedAt: new Date("2026-12-14T10:00:00.000Z"),
    }],
    // Archived project task (must NEVER be counted)
    ["64b000000000000000000111", {
      _id: "64b000000000000000000111",
      title: "Archived project task",
      description: "",
      workspace: ids.workspace,
      project: ids.projectArchived,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: ids.member,
      createdBy: ids.admin,
      dueDate: new Date("2026-12-20T00:00:00.000Z"),
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-11-10T10:00:00.000Z"),
      updatedAt: new Date("2026-11-10T10:00:00.000Z"),
    }],
    // Foreign workspace task (must NEVER leak)
    ["64b000000000000000000112", {
      _id: "64b000000000000000000112",
      title: "Foreign task",
      description: "",
      workspace: ids.otherWorkspace,
      project: ids.projectOtherWs,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: ids.otherUser,
      createdBy: ids.otherUser,
      dueDate: new Date("2026-12-26T10:00:00.000Z"),
      completedAt: null,
      deletedAt: null,
      createdAt: new Date("2026-12-12T10:00:00.000Z"),
      updatedAt: new Date("2026-12-12T10:00:00.000Z"),
    }],
  ]);

  const activities = new Map([
    ["64b000000000000000000201", {
      _id: "64b000000000000000000201",
      workspace: ids.workspace,
      actor: ids.admin,
      action: "WORKSPACE_CREATED",
      entityType: "WORKSPACE",
      entityId: ids.workspace,
      project: null,
      task: null,
      metadata: { passwordHash: "should-never-leak" },
      createdAt: new Date("2026-12-01T09:00:00.000Z"),
    }],
    ["64b000000000000000000202", {
      _id: "64b000000000000000000202",
      workspace: ids.workspace,
      actor: ids.admin,
      action: "TASK_CREATED",
      entityType: "TASK",
      entityId: "64b000000000000000000101",
      project: ids.projectAlpha,
      task: "64b000000000000000000101",
      metadata: {},
      createdAt: new Date("2026-12-15T10:00:00.000Z"),
    }],
    ["64b000000000000000000203", {
      _id: "64b000000000000000000203",
      workspace: ids.workspace,
      actor: ids.manager,
      action: "TASK_CREATED",
      entityType: "TASK",
      entityId: "64b000000000000000000109",
      project: ids.projectBeta,
      task: "64b000000000000000000109",
      metadata: {},
      createdAt: new Date("2026-12-12T10:00:00.000Z"),
    }],
    ["64b000000000000000000204", {
      _id: "64b000000000000000000204",
      workspace: ids.workspace,
      actor: ids.member,
      action: "TASK_STATUS_CHANGED",
      entityType: "TASK",
      entityId: "64b000000000000000000107",
      project: ids.projectAlpha,
      task: "64b000000000000000000107",
      metadata: { oldStatus: "IN_PROGRESS", newStatus: "COMPLETED", secret: "nope" },
      createdAt: new Date("2026-12-20T15:00:00.000Z"),
    }],
    ["64b000000000000000000205", {
      _id: "64b000000000000000000205",
      workspace: ids.otherWorkspace,
      actor: ids.otherUser,
      action: "TASK_CREATED",
      entityType: "TASK",
      entityId: "64b000000000000000000112",
      project: ids.projectOtherWs,
      task: "64b000000000000000000112",
      metadata: {},
      createdAt: new Date("2026-12-25T10:00:00.000Z"),
    }],
  ]);

  const collections = {
    users,
    workspaces,
    workspacemembers: workspaceMembers,
    projects,
    projectmembers: projectMembers,
    tasks,
    activities,
  };

  const UserModel = makeModel(users, "users", collections);
  const WorkspaceModel = makeModel(workspaces, "workspaces", collections);
  const WorkspaceMemberModel = makeModel(workspaceMembers, "workspacemembers", collections);
  const ProjectModel = makeModel(projects, "projects", collections);
  const ProjectMemberModel = makeModel(projectMembers, "projectmembers", collections);
  const TaskModel = makeModel(tasks, "tasks", collections);
  const ActivityModel = makeModel(activities, "activities", collections);

  const activityService = createActivityService({
    ActivityModel,
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    TaskModel,
  });

  const service = createAnalyticsService({
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    TaskModel,
    activityListFn: activityService.listActivities,
    now: () => new Date(referenceNow),
  });

  return {
    users,
    workspaces,
    workspaceMembers,
    projects,
    projectMembers,
    tasks,
    activities,
    UserModel,
    WorkspaceModel,
    WorkspaceMemberModel,
    ProjectModel,
    ProjectMemberModel,
    TaskModel,
    ActivityModel,
    activityService,
    service,
  };
}
