import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { useSession } from "@/hooks/use-session";

/**
 * Layout for every signed-in page. The session lives in the browser, so the
 * check runs after the first render: redirecting inside `beforeLoad` would
 * swap pages mid-hydration and trigger a React hydration mismatch.
 */
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user, loading } = useSession();
  if (loading) return null;
  if (!user) return <Navigate to="/auth" replace />;
  return <Outlet />;
}
