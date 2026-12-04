import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { DUMMY_ACCOUNT_ID, getDummyState } from '@/lib/supabase/dummy-store';
import {
  DEFAULT_WIDGET_CONFIG,
  normalizeWidgetConfig,
  buildWhatsAppHandoffUrl,
  generateContextualMarketingReply,
  type WidgetConfig,
} from './shared';

export {
  DEFAULT_WIDGET_CONFIG,
  normalizeWidgetConfig,
  buildWhatsAppHandoffUrl,
  generateContextualMarketingReply,
  type WidgetConfig,
};

export function deriveDefaultWidgetKey(accountId: string): string {
  const hash = crypto.createHash('sha256').update(`wacrm-widget:${accountId}`).digest('hex').slice(0, 16);
  return `wk_${hash}`;
}

/**
 * Resolve the SaaS tenant account_id for a public Website Widget request.
 * Looks up `widgetKey` in `channel_connections.config->widget->widgetKey`
 * in real DB mode, falling back to authenticated user / dummy account only
 * in local offline mode.
 */
export async function resolveWidgetTenant(args: {
  widgetKey?: string | null;
  accountId?: string | null;
  sessionAccountId?: string | null;
  sessionUserId?: string | null;
}): Promise<{ accountId: string; userId: string } | null> {
  if (isDummySupabaseEnv()) {
    const state = getDummyState();
    if (args.widgetKey) {
      for (const [accId, rawCfg] of Object.entries(state.widgetConfigs)) {
        const cfg = rawCfg as Partial<WidgetConfig> | undefined;
        if (cfg?.widgetKey === args.widgetKey || deriveDefaultWidgetKey(accId) === args.widgetKey) {
          return { accountId: accId, userId: args.sessionUserId || 'dummy-user' };
        }
      }
      if (args.widgetKey === deriveDefaultWidgetKey(DUMMY_ACCOUNT_ID)) {
        return { accountId: DUMMY_ACCOUNT_ID, userId: args.sessionUserId || 'dummy-user' };
      }
    }
    return {
      accountId: args.sessionAccountId || args.accountId || DUMMY_ACCOUNT_ID,
      userId: args.sessionUserId || 'dummy-user',
    };
  }

  const db = supabaseAdmin();
  if (args.widgetKey) {
    const { data: connRows } = await db
      .from('channel_connections')
      .select('account_id, user_id, config')
      .eq('channel', 'whatsapp')
      .limit(500);

    const match = (connRows ?? []).find((row) => {
      const w = (row.config as Record<string, unknown> | null)?.widget as
        | Partial<WidgetConfig>
        | undefined;
      return (
        w?.widgetKey === args.widgetKey ||
        deriveDefaultWidgetKey(String(row.account_id)) === args.widgetKey
      );
    });

    if (match) {
      return {
        accountId: String(match.account_id),
        userId: String(match.user_id),
      };
    }

    const { data: acctByWidgetKey } = await db
      .from('accounts')
      .select('id, owner_user_id')
      .eq('widget_key', args.widgetKey)
      .maybeSingle();

    if (acctByWidgetKey) {
      return {
        accountId: String(acctByWidgetKey.id),
        userId: String(acctByWidgetKey.owner_user_id),
      };
    }
    return null;
  }

  if (args.sessionAccountId && args.sessionUserId) {
    return { accountId: args.sessionAccountId, userId: args.sessionUserId };
  }

  return null;
}

export async function loadWidgetConfig(accountId: string = DUMMY_ACCOUNT_ID): Promise<WidgetConfig> {
  const defaultBase: WidgetConfig = {
    ...DEFAULT_WIDGET_CONFIG,
    widgetKey: deriveDefaultWidgetKey(accountId),
  };

  if (isDummySupabaseEnv()) {
    const state = getDummyState();
    const stored = state.widgetConfigs[accountId] as Partial<WidgetConfig> | undefined;
    return normalizeWidgetConfig(stored, defaultBase);
  }

  try {
    const db = supabaseAdmin();
    const { data } = await db
      .from('channel_connections')
      .select('config')
      .eq('account_id', accountId)
      .eq('channel', 'whatsapp')
      .limit(1)
      .maybeSingle();
    const stored =
      data?.config && typeof data.config === 'object' && 'widget' in data.config
        ? ((data.config as Record<string, unknown>).widget as Partial<WidgetConfig>)
        : undefined;
    return normalizeWidgetConfig(stored, defaultBase);
  } catch {
    return defaultBase;
  }
}

export async function saveWidgetConfig(
  accountId: string,
  patch: Partial<WidgetConfig>,
): Promise<WidgetConfig> {
  const current = await loadWidgetConfig(accountId);
  const next = normalizeWidgetConfig(
    { ...patch, widgetKey: patch.widgetKey || current.widgetKey || deriveDefaultWidgetKey(accountId) },
    current,
  );

  if (isDummySupabaseEnv()) {
    const state = getDummyState();
    state.widgetConfigs[accountId] = { ...next };
    return next;
  }

  const db = supabaseAdmin();
  const { data: existing } = await db
    .from('channel_connections')
    .select('id, user_id, config')
    .eq('account_id', accountId)
    .eq('channel', 'whatsapp')
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    const mergedConfig = {
      ...(existing.config && typeof existing.config === 'object' ? existing.config : {}),
      widget: next,
    };
    await db
      .from('channel_connections')
      .update({ config: mergedConfig, updated_at: new Date().toISOString() })
      .eq('id', existing.id);
  } else {
    const { data: acct } = await db
      .from('accounts')
      .select('owner_user_id')
      .eq('id', accountId)
      .maybeSingle();
    if (acct?.owner_user_id) {
      await db.from('channel_connections').insert({
        account_id: accountId,
        user_id: acct.owner_user_id,
        channel: 'whatsapp',
        status: 'disconnected',
        display_name: next.brandName,
        config: { widget: next },
      });
    }
  }

  return next;
}
