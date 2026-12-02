import type { SupabaseClient } from '@supabase/supabase-js';
import { canManageMembers, type AccountRole } from '@/lib/auth/roles';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';

export interface OverviewCounts {
  members: number | null;
  pendingInvites: number | null;
  templates: number | null;
  templatesPending: number | null;
  tags: number | null;
  customFields: number | null;
}

export interface WhatsAppStatus {
  configured: boolean;
  connected: boolean;
}

export async function loadSettingsOverview(args: {
  supabase: SupabaseClient;
  accountId: string;
  role: AccountRole;
}): Promise<{ counts: OverviewCounts; whatsapp: WhatsAppStatus }> {
  const { supabase, accountId, role } = args;
  const nowIso = new Date().toISOString();

  const [
    membersRes,
    invitesRes,
    templatesTotalRes,
    templatesPendingRes,
    tagsRes,
    fieldsRes,
    waRes,
  ] = await Promise.allSettled([
    supabase
      .from('profiles')
      .select('user_id', { count: 'exact', head: true })
      .eq('account_id', accountId),
    canManageMembers(role)
      ? supabase
          .from('account_invitations')
          .select('id', { count: 'exact', head: true })
          .eq('account_id', accountId)
          .is('accepted_at', null)
          .gt('expires_at', nowIso)
      : Promise.resolve({ count: null }),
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
    supabase
      .from('custom_fields')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId),
    supabase
      .from('whatsapp_config')
      .select('phone_number_id, status')
      .eq('account_id', accountId)
      .maybeSingle(),
  ]);

  const counts: OverviewCounts = {
    members:
      membersRes.status === 'fulfilled' ? (membersRes.value.count ?? null) : null,
    pendingInvites:
      invitesRes.status === 'fulfilled' ? (invitesRes.value.count ?? null) : null,
    templates:
      templatesTotalRes.status === 'fulfilled'
        ? (templatesTotalRes.value.count ?? null)
        : null,
    templatesPending:
      templatesPendingRes.status === 'fulfilled'
        ? (templatesPendingRes.value.count ?? null)
        : null,
    tags: tagsRes.status === 'fulfilled' ? (tagsRes.value.count ?? null) : null,
    customFields:
      fieldsRes.status === 'fulfilled' ? (fieldsRes.value.count ?? null) : null,
  };

  const waData = waRes.status === 'fulfilled' ? waRes.value.data : null;
  const configured = Boolean(waData?.phone_number_id);
  const connected = configured && (isDummySupabaseEnv() || waData?.status === 'connected');

  return {
    counts,
    whatsapp: { configured, connected },
  };
}
