import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountRole } from '@/lib/auth/roles';

export async function recordAuditLog(
  supabase: SupabaseClient,
  args: {
    accountId: string;
    actorUserId: string;
    actorRole: AccountRole;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await supabase.from('audit_logs').insert({
      account_id: args.accountId,
      actor_user_id: args.actorUserId,
      actor_role: args.actorRole,
      action: args.action,
      entity_type: args.entityType,
      entity_id: args.entityId ?? null,
      summary: args.summary,
      metadata: args.metadata ?? {},
    });
  } catch (err) {
    console.error('[audit] failed to record audit log:', err);
  }
}
