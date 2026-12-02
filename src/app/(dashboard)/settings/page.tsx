import { getCurrentAccount } from '@/lib/auth/account';
import { canManageMembers, isAccountRole } from '@/lib/auth/roles';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { SettingsClient } from '@/components/settings/settings-client';
import type {
  OverviewCounts,
  WhatsAppStatus,
} from '@/components/settings/settings-overview';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  let initialCounts: OverviewCounts | null = null;
  let initialWhatsapp: WhatsAppStatus | null = null;

  try {
    const { supabase, accountId, role } = await getCurrentAccount();
    const allowInvites = canManageMembers(role);

    const [
      membersRes,
      invitesRes,
      templatesTotal,
      templatesPending,
      tagsRes,
      fieldsRes,
      waRow,
    ] = await Promise.allSettled([
      supabase
        .from('profiles')
        .select('user_id, account_role')
        .eq('account_id', accountId),
      allowInvites
        ? supabase
            .from('account_invitations')
            .select('id', { count: 'exact', head: true })
            .eq('account_id', accountId)
            .is('accepted_at', null)
            .gt('expires_at', new Date().toISOString())
        : Promise.resolve({ count: null, error: null }),
      supabase
        .from('message_templates')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId),
      supabase
        .from('message_templates')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId)
        .eq('status', 'PENDING'),
      supabase
        .from('tags')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId),
      supabase.from('custom_fields').select('id', { count: 'exact', head: true }),
      supabase
        .from('whatsapp_config')
        .select('phone_number_id, status')
        .eq('account_id', accountId)
        .maybeSingle(),
    ]);

    const memberRows =
      membersRes.status === 'fulfilled' && Array.isArray(membersRes.value.data)
        ? membersRes.value.data.filter((r) => isAccountRole(r.account_role))
        : null;

    initialCounts = {
      members: memberRows ? memberRows.length : null,
      pendingInvites:
        invitesRes.status === 'fulfilled' && invitesRes.value
          ? (invitesRes.value.count ?? 0)
          : null,
      templates:
        templatesTotal.status === 'fulfilled'
          ? (templatesTotal.value.count ?? 0)
          : null,
      templatesPending:
        templatesPending.status === 'fulfilled'
          ? (templatesPending.value.count ?? 0)
          : null,
      tags: tagsRes.status === 'fulfilled' ? (tagsRes.value.count ?? 0) : null,
      customFields:
        fieldsRes.status === 'fulfilled' ? (fieldsRes.value.count ?? 0) : null,
    };

    if (waRow.status === 'fulfilled' && waRow.value.data) {
      const configured = Boolean(waRow.value.data.phone_number_id);
      const connected =
        configured &&
        (waRow.value.data.status === 'connected' || isDummySupabaseEnv());
      initialWhatsapp = { configured, connected };
    } else {
      initialWhatsapp = { configured: false, connected: false };
    }
  } catch {
    initialCounts = null;
    initialWhatsapp = null;
  }

  return (
    <SettingsClient
      initialCounts={initialCounts}
      initialWhatsapp={initialWhatsapp}
    />
  );
}
