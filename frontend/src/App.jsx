import { AuthProvider } from "./context/AuthContext.jsx";
import AppRoutes from "./routes/AppRoutes.jsx";

export default function App({ authService } = {}) {
  return (
    <AuthProvider service={authService}>
      <AppRoutes />
    </AuthProvider>
  );
}
