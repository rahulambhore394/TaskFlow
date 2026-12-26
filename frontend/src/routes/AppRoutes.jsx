import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { PageLoader } from "../components/common/index.js";
import AppLayout from "../layouts/AppLayout.jsx";
import LoginPage from "../pages/auth/LoginPage.jsx";
import RegisterPage from "../pages/auth/RegisterPage.jsx";
import NotFoundPage from "../pages/errors/NotFoundPage.jsx";
import UnauthorizedPage from "../pages/errors/UnauthorizedPage.jsx";
import ProtectedRoute from "./ProtectedRoute.jsx";
import PublicRoute from "./PublicRoute.jsx";

const DashboardPage = lazy(() => import("../pages/DashboardPage.jsx"));
const WorkspacesPage = lazy(() => import("../pages/workspaces/WorkspacesPage.jsx"));
const WorkspaceDetailPage = lazy(() =>
  import("../pages/workspaces/WorkspaceDetailPage.jsx"),
);
const WorkspaceMembersPage = lazy(() =>
  import("../pages/workspaces/WorkspaceMembersPage.jsx"),
);
const ProjectsPage = lazy(() => import("../pages/projects/ProjectsPage.jsx"));
const CreateProjectPage = lazy(() =>
  import("../pages/projects/CreateProjectPage.jsx"),
);
const ProjectDetailPage = lazy(() =>
  import("../pages/projects/ProjectDetailPage.jsx"),
);
const ProjectTasksPage = lazy(() =>
  import("../pages/tasks/ProjectTasksPage.jsx"),
);
const MyTasksPage = lazy(() => import("../pages/tasks/MyTasksPage.jsx"));
const WorkspaceActivityPage = lazy(() =>
  import("../pages/activity/WorkspaceActivityPage.jsx"),
);
const WorkspaceAnalyticsPage = lazy(() =>
  import("../pages/analytics/WorkspaceAnalyticsPage.jsx"),
);
const InvitationAcceptPage = lazy(() =>
  import("../pages/invitations/InvitationAcceptPage.jsx"),
);

export default function AppRoutes() {
  return (
    <Suspense fallback={<PageLoader message="Loading page..." />}>
      <Routes>
        <Route element={<PublicRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        <Route path="/invitations/:token" element={<InvitationAcceptPage />} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
        <Route path="/not-found" element={<NotFoundPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="/workspaces" element={<WorkspacesPage />} />
            <Route
              path="/workspaces/:workspaceId"
              element={<WorkspaceDetailPage />}
            />
            <Route
              path="/workspaces/:workspaceId/members"
              element={<WorkspaceMembersPage />}
            />
            <Route
              path="/workspaces/:workspaceId/projects"
              element={<ProjectsPage />}
            />
            <Route
              path="/workspaces/:workspaceId/projects/new"
              element={<CreateProjectPage />}
            />
            <Route
              path="/workspaces/:workspaceId/projects/:projectId"
              element={<ProjectDetailPage />}
            />
            <Route
              path="/workspaces/:workspaceId/projects/:projectId/tasks"
              element={<ProjectTasksPage />}
            />
            <Route
              path="/workspaces/:workspaceId/my-tasks"
              element={<MyTasksPage />}
            />
            <Route
              path="/workspaces/:workspaceId/activity"
              element={<WorkspaceActivityPage />}
            />
            <Route
              path="/workspaces/:workspaceId/analytics"
              element={<WorkspaceAnalyticsPage />}
            />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/not-found" replace />} />
      </Routes>
    </Suspense>
  );
}
