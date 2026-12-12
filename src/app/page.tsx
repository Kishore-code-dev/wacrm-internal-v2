import { redirect } from "next/navigation";
import { AuthProvider } from "@/hooks/use-auth";
import { CRMDashboard } from "@/components/crm-dashboard";
import { createClient } from "@/lib/supabase/server";
import { loadWorkspaceDashboardData } from "@/lib/crm-dashboard/load-workspace";
import { isSqlEnabled } from "@/lib/sql/config";
import { getMysqlSession, serializeSessionForClient } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const sqlEnabled = isSqlEnabled();
  const session = sqlEnabled ? await getMysqlSession() : null;
  if (sqlEnabled && !session) {
    redirect("/login");
  }

  const supabase = await createClient(sqlEnabled ? session : undefined);
  const initialData = await loadWorkspaceDashboardData(supabase, 7, "UTC");
  const initialSession = sqlEnabled ? serializeSessionForClient(session) : undefined;

  return (
    <AuthProvider initialSqlMode={sqlEnabled} initialSession={initialSession}>
      <CRMDashboard initialData={initialData} />
    </AuthProvider>
  );
}
