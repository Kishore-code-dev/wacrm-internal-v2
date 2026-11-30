import { AuthProvider } from "@/hooks/use-auth";
import { CRMDashboard } from "@/components/crm-dashboard";
import { createClient } from "@/lib/supabase/server";
import { loadWorkspaceDashboardData } from "@/lib/crm-dashboard/load-workspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const initialData = await loadWorkspaceDashboardData(supabase, 7, "UTC");

  return (
    <AuthProvider>
      <CRMDashboard initialData={initialData} />
    </AuthProvider>
  );
}
