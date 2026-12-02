import { getCurrentAccount } from "@/lib/auth/account";
import { AutomationsClient } from "@/components/automations/automations-client";
import type { Automation } from "@/types";

export const dynamic = "force-dynamic";

export default async function AutomationsPage() {
  let automations: Automation[] = [];
  try {
    const { supabase, accountId } = await getCurrentAccount();
    const { data } = await supabase
      .from("automations")
      .select("*")
      .eq("account_id", accountId)
      .order("created_at", { ascending: false });
    automations = (data ?? []) as Automation[];
  } catch {
    automations = [];
  }

  return (
    <AutomationsClient
      initialAutomations={automations}
      initialLoaded={true}
    />
  );
}
