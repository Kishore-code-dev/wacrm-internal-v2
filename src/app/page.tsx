import { redirect } from "next/navigation";
import { AuthProvider } from "@/hooks/use-auth";
import { CRMDashboard } from "@/components/crm-dashboard";
import { createClient } from "@/lib/supabase/server";
import { loadWorkspaceDashboardData } from "@/lib/crm-dashboard/load-workspace";
import { isSqlEnabled } from "@/lib/sql/config";
import { getMysqlSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const sqlEnabled = isSqlEnabled();
  if (sqlEnabled) {
    const session = await getMysqlSession();
    if (!session) {
      redirect("/login");
    }
  }

  const supabase = await createClient();
  const initialData = await loadWorkspaceDashboardData(supabase, 7, "UTC");

  return (
    <AuthProvider initialSqlMode={sqlEnabled}>
      <CRMDashboard initialData={initialData} />
    </AuthProvider>
  );
}
