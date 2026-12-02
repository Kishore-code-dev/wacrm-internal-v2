import { getCurrentAccount } from "@/lib/auth/account";
import { BroadcastsClient } from "@/components/broadcasts/broadcasts-client";
import type { Broadcast } from "@/types";

export const dynamic = "force-dynamic";

export default async function BroadcastsPage() {
  let broadcasts: Broadcast[] = [];
  try {
    const { supabase, accountId } = await getCurrentAccount();
    const { data } = await supabase
      .from("broadcasts")
      .select("*")
      .eq("account_id", accountId)
      .order("created_at", { ascending: false });
    broadcasts = (data ?? []) as Broadcast[];
  } catch {
    broadcasts = [];
  }

  return (
    <BroadcastsClient
      initialBroadcasts={broadcasts}
      initialLoaded={true}
    />
  );
}
