import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';

// Hides private screens. The real protection is the server's own check.
export default function ProtectedRoute() {
  const { user } = useAuth();
  if (user === undefined) return <p className="p-6 text-muted">Loading...</p>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}