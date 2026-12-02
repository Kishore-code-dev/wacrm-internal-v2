import { createClient } from "@/lib/supabase/server";
import { NotificationsClient } from "@/components/notifications/notifications-client";
import type { Notification } from "@/types";
import { DUMMY_ACCOUNT_ID } from "@/lib/supabase/dummy-store";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let accountId: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("account_id")
      .eq("user_id", user.id)
      .maybeSingle();
    accountId = (profile?.account_id as string | null) ?? null;
  }
  const targetAccountId = accountId ?? DUMMY_ACCOUNT_ID;

  const { data: notifRows } = await supabase
    .from("notifications")
    .select("*")
    .eq("account_id", targetAccountId)
    .order("created_at", { ascending: false })
    .limit(100);

  const rows = (notifRows ?? []) as Notification[];
  const actorIds = [
    ...new Set(rows.flatMap((row) => (row.actor_user_id ? [row.actor_user_id] : []))),
  ];
  const contactIds = [
    ...new Set(rows.flatMap((row) => (row.contact_id ? [row.contact_id] : []))),
  ];

  const [actorsRes, contactsRes] = await Promise.all([
    actorIds.length
      ? supabase
          .from("profiles")
          .select("user_id, full_name")
          .eq("account_id", targetAccountId)
          .in("user_id", actorIds)
      : Promise.resolve({ data: [] }),
    contactIds.length
      ? supabase
          .from("contacts")
          .select("id, name, phone")
          .eq("account_id", targetAccountId)
          .in("id", contactIds)
      : Promise.resolve({ data: [] }),
  ]);

  const initialActorNames = Object.fromEntries(
    (actorsRes.data ?? []).map((row) => [row.user_id, row.full_name?.trim() || ""]),
  );
  const initialContactNames = Object.fromEntries(
    (contactsRes.data ?? []).map((row) => [
      row.id,
      row.name?.trim() || row.phone || "",
    ]),
  );

  return (
    <NotificationsClient
      initialNotifications={rows}
      initialActorNames={initialActorNames}
      initialContactNames={initialContactNames}
      initialLoaded={true}
    />
  );
}
