import { createClient } from "@/lib/supabase/server";
import { loadInitialInboxData } from "@/lib/inbox/load-inbox";
import { InboxClient } from "@/components/inbox/inbox-client";

export const dynamic = "force-dynamic";

interface InboxPageProps {
  searchParams: Promise<{ c?: string; conversationId?: string }>;
}

export default async function InboxPage({ searchParams }: InboxPageProps) {
  const params = await searchParams;
  const initialConvId = params.c || params.conversationId || null;

  const supabase = await createClient();
  const initialData = await loadInitialInboxData(supabase, initialConvId);

  return <InboxClient initialData={initialData} />;
}
