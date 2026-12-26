import "dotenv/config";
import mongoose from "mongoose";
import Activity from "../models/Activity.js";
import Comment from "../models/Comment.js";
import Project from "../models/Project.js";
import ProjectMember from "../models/ProjectMember.js";
import Task from "../models/Task.js";
import User from "../models/User.js";
import Workspace from "../models/Workspace.js";
import WorkspaceMember from "../models/WorkspaceMember.js";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
} from "../modules/activities/activity.constants.js";
import {
  PROJECT_MEMBER_ROLES,
  PROJECT_MEMBER_STATUSES,
  PROJECT_STATUSES,
} from "../modules/projects/project.constants.js";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "../modules/tasks/task.constants.js";
import {
  MEMBERSHIP_STATUSES,
  WORKSPACE_ROLES,
} from "../modules/workspaces/workspace.constants.js";
import { hashPassword } from "../utils/password.js";

const DEMO_WORKSPACE_SLUG = "taskflow-product-eng";
const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || "TaskFlowDemo!2026";

function utcOffsetDays(days, hour = 12) {
  const now = new Date();
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + days,
      hour,
      0,
      0,
      0,
    ),
  );
}

async function ensureUser({ name, email, passwordHash }) {
  const existing = await User.findOne({ email });
  if (existing) return existing;
  return User.create({
    name,
    email,
    passwordHash,
    status: "ACTIVE",
  });
}

async function ensureWorkspaceMember({ workspace, user, role, invitedBy }) {
  const existing = await WorkspaceMember.findOne({
    workspace: workspace._id,
    user: user._id,
  });
  if (existing) return existing;
  return WorkspaceMember.create({
    workspace: workspace._id,
    user: user._id,
    role,
    status: MEMBERSHIP_STATUSES.ACTIVE,
    joinedAt: utcOffsetDays(-25),
    invitedBy: invitedBy?._id,
  });
}

async function ensureProjectMember({ project, workspace, user, role, addedBy }) {
  const existing = await ProjectMember.findOne({
    project: project._id,
    user: user._id,
  });
  if (existing) return existing;
  return ProjectMember.create({
    project: project._id,
    workspace: workspace._id,
    user: user._id,
    role,
    status: PROJECT_MEMBER_STATUSES.ACTIVE,
    addedBy: addedBy._id,
    joinedAt: utcOffsetDays(-20),
  });
}

async function seed() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error("MONGODB_URI is required to run the seed script.");
  }

  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 45_000,
    connectTimeoutMS: 30_000,
    family: 4,
  });
  console.log("Connected to MongoDB.");

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const [rahul, arushi, priya, dev] = await Promise.all([
    ensureUser({
      name: "Rahul Ambhore",
      email: "rahul.demo@taskflow.app",
      passwordHash,
    }),
    ensureUser({
      name: "Arushi Sharma",
      email: "arushi.demo@taskflow.app",
      passwordHash,
    }),
    ensureUser({
      name: "Priya Nair",
      email: "priya.demo@taskflow.app",
      passwordHash,
    }),
    ensureUser({
      name: "Dev Kulkarni",
      email: "dev.demo@taskflow.app",
      passwordHash,
    }),
  ]);

  let workspace = await Workspace.findOne({ slug: DEMO_WORKSPACE_SLUG });
  const existingRealUsers = await User.find({
    status: "ACTIVE",
    email: {
      $nin: [
        "rahul.demo@taskflow.app",
        "arushi.demo@taskflow.app",
        "priya.demo@taskflow.app",
        "dev.demo@taskflow.app",
      ],
    },
  });

  if (workspace) {
    // Ensure any newly registered real users also get access to the demo workspace.
    for (const realUser of existingRealUsers) {
      await ensureWorkspaceMember({
        workspace,
        user: realUser,
        role: WORKSPACE_ROLES.ADMIN,
        invitedBy: rahul,
      });
    }
    const existingProjects = await Project.find({ workspace: workspace._id });
    for (const proj of existingProjects) {
      for (const realUser of existingRealUsers) {
        await ensureProjectMember({
          project: proj,
          workspace,
          user: realUser,
          role: PROJECT_MEMBER_ROLES.ADMIN,
          addedBy: rahul,
        });
      }
    }
    console.log(
      `Demo workspace "${workspace.name}" already exists. Synced ${existingRealUsers.length} existing user(s) as ADMIN. Skipping duplicate seed.`,
    );
    return;
  }

  workspace = await Workspace.create({
    name: "TaskFlow Product Engineering",
    slug: DEMO_WORKSPACE_SLUG,
    description:
      "Multi-project demo workspace showcasing TaskFlow planning, sprints, comments, activity history, and analytics.",
    owner: rahul._id,
  });

  await Promise.all([
    ensureWorkspaceMember({ workspace, user: rahul, role: WORKSPACE_ROLES.ADMIN }),
    ensureWorkspaceMember({ workspace, user: arushi, role: WORKSPACE_ROLES.MANAGER, invitedBy: rahul }),
    ensureWorkspaceMember({ workspace, user: priya, role: WORKSPACE_ROLES.MEMBER, invitedBy: rahul }),
    ensureWorkspaceMember({ workspace, user: dev, role: WORKSPACE_ROLES.MEMBER, invitedBy: arushi }),
    ...existingRealUsers.map((realUser) =>
      ensureWorkspaceMember({
        workspace,
        user: realUser,
        role: WORKSPACE_ROLES.ADMIN,
        invitedBy: rahul,
      }),
    ),
  ]);

  const [cloudProject, mobileProject, designProject, perfProject] =
    await Project.create([
      {
        name: "Cloud Migration Portal",
        description:
          "Customer dashboard for migrating legacy workloads to managed cloud clusters with zero downtime.",
        workspace: workspace._id,
        owner: rahul._id,
        createdBy: rahul._id,
        status: PROJECT_STATUSES.ACTIVE,
        startDate: utcOffsetDays(-21),
        dueDate: utcOffsetDays(21),
        createdAt: utcOffsetDays(-21),
      },
      {
        name: "Mobile Companion App",
        description:
          "Cross-platform mobile client for sprint triage, task status updates, and project oversight.",
        workspace: workspace._id,
        owner: arushi._id,
        createdBy: arushi._id,
        status: PROJECT_STATUSES.ACTIVE,
        startDate: utcOffsetDays(-14),
        dueDate: utcOffsetDays(35),
        createdAt: utcOffsetDays(-14),
      },
      {
        name: "Q1 Design System Refresh",
        description:
          "Unified light-theme tokens, accessible form primitives, and responsive card layouts.",
        workspace: workspace._id,
        owner: priya._id,
        createdBy: rahul._id,
        status: PROJECT_STATUSES.COMPLETED,
        startDate: utcOffsetDays(-40),
        dueDate: utcOffsetDays(-5),
        createdAt: utcOffsetDays(-30),
      },
      {
        name: "API Performance Audit",
        description:
          "Database indexing review, aggregation profiling, and latency benchmarking across core endpoints.",
        workspace: workspace._id,
        owner: rahul._id,
        createdBy: rahul._id,
        status: PROJECT_STATUSES.PLANNING,
        startDate: utcOffsetDays(2),
        dueDate: utcOffsetDays(30),
        createdAt: utcOffsetDays(-4),
      },
    ]);

  const projectMembershipTasks = [];
  for (const proj of [cloudProject, mobileProject, designProject, perfProject]) {
    const owner =
      proj === mobileProject ? arushi : proj === designProject ? priya : rahul;
    projectMembershipTasks.push(
      ensureProjectMember({
        project: proj,
        workspace,
        user: owner,
        role: PROJECT_MEMBER_ROLES.ADMIN,
        addedBy: rahul,
      }),
    );
    for (const member of [rahul, arushi, priya, dev]) {
      if (String(member._id) === String(owner._id)) continue;
      projectMembershipTasks.push(
        ensureProjectMember({
          project: proj,
          workspace,
          user: member,
          role:
            member === rahul
              ? PROJECT_MEMBER_ROLES.ADMIN
              : PROJECT_MEMBER_ROLES.MEMBER,
          addedBy: rahul,
        }),
      );
    }
    for (const realUser of existingRealUsers) {
      projectMembershipTasks.push(
        ensureProjectMember({
          project: proj,
          workspace,
          user: realUser,
          role: PROJECT_MEMBER_ROLES.ADMIN,
          addedBy: rahul,
        }),
      );
    }
  }
  await Promise.all(projectMembershipTasks);

  const taskDefinitions = [
    // Cloud Migration Portal (6 tasks)
    {
      title: "Configure MongoDB Atlas backup policy",
      description: "Enable automated daily snapshots and verify point-in-time recovery settings.",
      project: cloudProject,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: rahul,
      createdBy: rahul,
      dueDate: utcOffsetDays(-2), // overdue
    },
    {
      title: "Verify production CSRF cookie path",
      description: "Ensure taskflow_csrf is sent across /api/v1/workspaces, projects, tasks, and comments.",
      project: cloudProject,
      status: TASK_STATUSES.COMPLETED,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: rahul,
      createdBy: rahul,
      dueDate: utcOffsetDays(-1),
      completedAt: utcOffsetDays(0, 8),
    },
    {
      title: "Add health/ready probes to Render Blueprint",
      description: "Configure Render health checks against /api/v1/health and monitor DB readiness.",
      project: cloudProject,
      status: TASK_STATUSES.IN_PROGRESS,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: dev,
      createdBy: arushi,
      dueDate: utcOffsetDays(0, 18), // due today
    },
    {
      title: "Set up Vercel API proxy rewrite rules",
      description: "Route /api/v1/* through Vercel so SameSite=Strict cookies remain first-party.",
      project: cloudProject,
      status: TASK_STATUSES.COMPLETED,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: priya,
      createdBy: rahul,
      dueDate: utcOffsetDays(-3),
      completedAt: utcOffsetDays(-2, 16),
    },
    {
      title: "Write zero-downtime migration runbook",
      description: "Document cutover steps, rollback checklist, and DNS TTL adjustments.",
      project: cloudProject,
      status: TASK_STATUSES.IN_PROGRESS,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: arushi,
      createdBy: rahul,
      dueDate: utcOffsetDays(3), // next 7 days
    },
    {
      title: "Review IAM least-privilege database user",
      description: "Confirm application user cannot drop databases or modify Atlas cluster config.",
      project: cloudProject,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.LOW,
      assignedTo: dev,
      createdBy: rahul,
      dueDate: utcOffsetDays(12),
    },

    // Mobile Companion App (5 tasks)
    {
      title: "Finalize mobile navigation drawer layout",
      description: "Validate touch targets, Escape key dismissal, and screen-reader labels.",
      project: mobileProject,
      status: TASK_STATUSES.IN_PROGRESS,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: priya,
      createdBy: arushi,
      dueDate: utcOffsetDays(0, 20), // due today
    },
    {
      title: "Fix offline retry state for task board",
      description: "Show clear error banner with retry button when network connectivity drops.",
      project: mobileProject,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: dev,
      createdBy: arushi,
      dueDate: utcOffsetDays(-1), // overdue
    },
    {
      title: "Optimize route-level lazy loading chunks",
      description: "Split Recharts analytics bundle so initial entry stays under 300 kB.",
      project: mobileProject,
      status: TASK_STATUSES.COMPLETED,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: rahul,
      createdBy: arushi,
      dueDate: utcOffsetDays(-1),
      completedAt: utcOffsetDays(-1, 15),
    },
    {
      title: "Add keyboard shortcuts for task modal",
      description: "Support Escape to close and clear focus rings across interactive controls.",
      project: mobileProject,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.LOW,
      assignedTo: priya,
      createdBy: arushi,
      dueDate: utcOffsetDays(5), // next 7 days
    },
    {
      title: "Test task comment editing on narrow screens",
      description: "Ensure textarea and action buttons wrap cleanly on 320px viewports.",
      project: mobileProject,
      status: TASK_STATUSES.IN_PROGRESS,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: arushi,
      createdBy: priya,
      dueDate: utcOffsetDays(6), // next 7 days
    },

    // Q1 Design System Refresh (3 completed tasks)
    {
      title: "Define CSS design tokens in tokens.css",
      description: "Standardize color palette, border radii, shadows, and typography scale.",
      project: designProject,
      status: TASK_STATUSES.COMPLETED,
      priority: TASK_PRIORITIES.HIGH,
      assignedTo: priya,
      createdBy: rahul,
      dueDate: utcOffsetDays(-15),
      completedAt: utcOffsetDays(-16),
    },
    {
      title: "Build accessible Button, Input, and Modal components",
      description: "Add focus-visible rings, aria-invalid states, and loading spinners.",
      project: designProject,
      status: TASK_STATUSES.COMPLETED,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: priya,
      createdBy: rahul,
      dueDate: utcOffsetDays(-10),
      completedAt: utcOffsetDays(-11),
    },
    {
      title: "Publish component usage checklist",
      description: "Document empty, loading, error, and confirmation dialog conventions.",
      project: designProject,
      status: TASK_STATUSES.COMPLETED,
      priority: TASK_PRIORITIES.LOW,
      assignedTo: arushi,
      createdBy: priya,
      dueDate: utcOffsetDays(-6),
      completedAt: utcOffsetDays(-7),
    },

    // API Performance Audit (2 planning tasks)
    {
      title: "Benchmark dashboard overview aggregation pipeline",
      description: "Capture explain() plans on Task and Project collections under 10k records.",
      project: perfProject,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.MEDIUM,
      assignedTo: rahul,
      createdBy: rahul,
      dueDate: utcOffsetDays(4), // next 7 days
    },
    {
      title: "Evaluate shared rate-limit store for horizontal scaling",
      description: "Document Redis or Mongo-backed rateLimitStoreFactory trade-offs.",
      project: perfProject,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.LOW,
      assignedTo: null,
      createdBy: rahul,
      dueDate: null,
    },
  ];

  const createdTasks = await Task.create(
    taskDefinitions.map((def, idx) => ({
      title: def.title,
      description: def.description,
      workspace: workspace._id,
      project: def.project._id,
      status: def.status,
      priority: def.priority,
      assignedTo: def.assignedTo?._id ?? null,
      createdBy: def.createdBy._id,
      dueDate: def.dueDate,
      completedAt: def.completedAt ?? null,
      deletedAt: null,
      createdAt: utcOffsetDays(-20 + idx),
      updatedAt: utcOffsetDays(-Math.max(0, 10 - idx)),
    })),
  );

  // Add realistic comments across key tasks
  await Comment.create([
    {
      workspace: workspace._id,
      project: cloudProject._id,
      task: createdTasks[0]._id,
      author: arushi._id,
      content: "Let's prioritize automated daily backups before onboarding external testers.",
      createdAt: utcOffsetDays(-3),
    },
    {
      workspace: workspace._id,
      project: cloudProject._id,
      task: createdTasks[0]._id,
      author: rahul._id,
      content: "Agreed — reviewing the Atlas snapshot retention policy today.",
      createdAt: utcOffsetDays(-2),
    },
    {
      workspace: workspace._id,
      project: cloudProject._id,
      task: createdTasks[1]._id,
      author: rahul._id,
      content: "Updated taskflow_csrf cookie path from /api/v1/auth to /api/v1 and added a regression test.",
      createdAt: utcOffsetDays(0, 7),
    },
    {
      workspace: workspace._id,
      project: cloudProject._id,
      task: createdTasks[2]._id,
      author: dev._id,
      content: "Both /api/v1/health and /api/v1/health/ready are returning HTTP 200 on Render.",
      createdAt: utcOffsetDays(0, 9),
    },
    {
      workspace: workspace._id,
      project: mobileProject._id,
      task: createdTasks[6]._id,
      author: priya._id,
      content: "Escape key dismissal and mobile overlay backdrop verified on narrow viewports.",
      createdAt: utcOffsetDays(-1),
    },
  ]);

  // Add realistic sanitized activity history (strictly allowlisted metadata only)
  await Activity.create([
    {
      workspace: workspace._id,
      actor: rahul._id,
      action: ACTIVITY_ACTIONS.WORKSPACE_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.WORKSPACE,
      entityId: workspace._id,
      createdAt: utcOffsetDays(-21),
    },
    {
      workspace: workspace._id,
      actor: rahul._id,
      action: ACTIVITY_ACTIONS.MEMBER_ADDED,
      entityType: ACTIVITY_ENTITY_TYPES.MEMBERSHIP,
      entityId: arushi._id,
      metadata: { role: WORKSPACE_ROLES.MANAGER },
      createdAt: utcOffsetDays(-20),
    },
    {
      workspace: workspace._id,
      actor: rahul._id,
      action: ACTIVITY_ACTIONS.PROJECT_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
      entityId: cloudProject._id,
      project: cloudProject._id,
      createdAt: utcOffsetDays(-21, 14),
    },
    {
      workspace: workspace._id,
      actor: arushi._id,
      action: ACTIVITY_ACTIONS.PROJECT_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
      entityId: mobileProject._id,
      project: mobileProject._id,
      createdAt: utcOffsetDays(-14),
    },
    {
      workspace: workspace._id,
      actor: rahul._id,
      action: ACTIVITY_ACTIONS.TASK_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      entityId: createdTasks[0]._id,
      project: cloudProject._id,
      task: createdTasks[0]._id,
      createdAt: utcOffsetDays(-10),
    },
    {
      workspace: workspace._id,
      actor: rahul._id,
      action: ACTIVITY_ACTIONS.TASK_ASSIGNED,
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      entityId: createdTasks[2]._id,
      project: cloudProject._id,
      task: createdTasks[2]._id,
      metadata: { oldAssigneeId: null, newAssigneeId: dev._id },
      createdAt: utcOffsetDays(-5),
    },
    {
      workspace: workspace._id,
      actor: priya._id,
      action: ACTIVITY_ACTIONS.TASK_STATUS_CHANGED,
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      entityId: createdTasks[3]._id,
      project: cloudProject._id,
      task: createdTasks[3]._id,
      metadata: { oldStatus: TASK_STATUSES.IN_PROGRESS, newStatus: TASK_STATUSES.COMPLETED },
      createdAt: utcOffsetDays(-2),
    },
    {
      workspace: workspace._id,
      actor: rahul._id,
      action: ACTIVITY_ACTIONS.TASK_STATUS_CHANGED,
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      entityId: createdTasks[1]._id,
      project: cloudProject._id,
      task: createdTasks[1]._id,
      metadata: { oldStatus: TASK_STATUSES.IN_PROGRESS, newStatus: TASK_STATUSES.COMPLETED },
      createdAt: utcOffsetDays(0, 8),
    },
    {
      workspace: workspace._id,
      actor: dev._id,
      action: ACTIVITY_ACTIONS.COMMENT_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.COMMENT,
      entityId: createdTasks[2]._id,
      project: cloudProject._id,
      task: createdTasks[2]._id,
      createdAt: utcOffsetDays(0, 9),
    },
    {
      workspace: workspace._id,
      actor: rahul._id,
      action: ACTIVITY_ACTIONS.PROJECT_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
      entityId: perfProject._id,
      project: perfProject._id,
      createdAt: utcOffsetDays(-4),
    },
  ]);

  console.log(
    `Seeded "${workspace.name}" with 4 demo users (+${existingRealUsers.length} existing user(s) granted ADMIN), 4 projects, ${createdTasks.length} tasks, 5 comments, and 10 activity events.`,
  );
  console.log("Demo login: rahul.demo@taskflow.app / " + (process.env.DEMO_USER_PASSWORD ? "<custom>" : DEMO_PASSWORD));
}

seed()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
