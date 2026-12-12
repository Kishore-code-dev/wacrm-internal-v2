import crypto from 'node:crypto';
import type { AccountRole } from '@/lib/auth/roles';
import {
  ensureSqlSchema,
  getSqlDialect,
  getSqlPool,
  sqlBool,
  sqlDatetime,
  type SqlPoolLike,
  type SqlRow,
} from '@/lib/sql/driver';
import { invalidateMysqlSessionCache, provisionMysqlWorkspaceForUser } from '@/lib/auth/session';

export type MysqlAuthScope =
  | { kind: 'admin' }
  | { kind: 'user'; userId: string; accountId: string; role: AccountRole; clientApi?: boolean }
  | { kind: 'public' };

export class MysqlRpcError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, code = '40000', status = 400) {
    super(message);
    this.name = 'MysqlRpcError';
    this.code = code;
    this.status = status;
  }
}

function toMysqlDt(value: Date | string | number = new Date()): Date | string {
  return sqlDatetime(value);
}

function toIso(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) {
    return `${s.replace(' ', 'T')}Z`;
  }
  return s;
}

function parseJsonVal<T = unknown>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function requireUserScope(scope: MysqlAuthScope): { userId: string; accountId: string; role: AccountRole } {
  if (scope.kind !== 'user') {
    throw new MysqlRpcError('Authentication required', '42501', 401);
  }
  return { userId: scope.userId, accountId: scope.accountId, role: scope.role };
}

function resolveAccountForRpc(
  scope: MysqlAuthScope,
  explicitAccountId?: unknown,
): string | null {
  if (scope.kind === 'user') return scope.accountId;
  if (scope.kind === 'admin' && typeof explicitAccountId === 'string' && explicitAccountId.trim()) {
    return explicitAccountId.trim();
  }
  return null;
}

export const PUBLIC_RPCS = new Set(['peek_invitation']);

export async function executeMysqlRpc(
  rpcName: string,
  params: Record<string, unknown>,
  scope: MysqlAuthScope,
): Promise<unknown> {
  if (scope.kind === 'public' && !PUBLIC_RPCS.has(rpcName)) {
    throw new MysqlRpcError('Authentication required', '42501', 401);
  }

  await ensureSqlSchema();
  const pool = getSqlPool();
  const dialect = getSqlDialect();

  switch (rpcName) {
    case 'touch_presence': {
      if (scope.kind !== 'user') return null;
      const status = typeof params.p_status === 'string' && params.p_status ? params.p_status : 'online';
      const nowDt = toMysqlDt();
      if (dialect === 'postgres') {
        await pool.query(
          `INSERT INTO member_presence (id, account_id, user_id, status, last_seen_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (account_id, user_id) DO UPDATE SET
             status = EXCLUDED.status,
             last_seen_at = EXCLUDED.last_seen_at,
             updated_at = EXCLUDED.updated_at`,
          [crypto.randomUUID(), scope.accountId, scope.userId, status, nowDt, nowDt, nowDt],
        );
      } else {
        await pool.query(
          `INSERT INTO member_presence (id, account_id, user_id, status, last_seen_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE status = VALUES(status), last_seen_at = VALUES(last_seen_at), updated_at = VALUES(updated_at)`,
          [crypto.randomUUID(), scope.accountId, scope.userId, status, nowDt, nowDt, nowDt],
        );
      }
      return null;
    }

    case 'claim_ai_reply_slot': {
      if (scope.kind === 'user' && scope.role === 'viewer') {
        throw new MysqlRpcError('Viewers cannot claim AI reply slots', '42501', 403);
      }
      const conversationId = String(params.conversation_id ?? '');
      const maxReplies = Math.max(0, Number(params.max_replies ?? 5));
      if (!conversationId) return false;
      const acctFilter = scope.kind === 'user' ? ' AND account_id = ?' : '';
      const queryArgs: unknown[] = [maxReplies, toMysqlDt(), conversationId];
      if (scope.kind === 'user') queryArgs.push(scope.accountId);
      const [result] = await pool.query(
        `UPDATE conversations
         SET ai_reply_count = ai_reply_count + 1, updated_at = ?
         WHERE id = ?${acctFilter} AND ai_reply_count < ?`,
        [queryArgs[1], queryArgs[2], ...(scope.kind === 'user' ? [scope.accountId] : []), queryArgs[0]],
      );
      const affected = (result as { affectedRows?: number }).affectedRows ?? 0;
      return affected > 0;
    }

    case 'bump_conversation_on_inbound': {
      if (scope.kind === 'user' && scope.role === 'viewer') {
        throw new MysqlRpcError('Viewers cannot modify conversations', '42501', 403);
      }
      const conversationId = String(params.p_conversation_id ?? '');
      const lastText = String(params.p_last_message_text ?? '');
      if (!conversationId) return null;
      const nowDt = toMysqlDt();
      const acctFilter = scope.kind === 'user' ? ' AND account_id = ?' : '';
      const args: unknown[] = [lastText, nowDt, nowDt, nowDt, nowDt, conversationId];
      if (scope.kind === 'user') args.push(scope.accountId);
      await pool.query(
        `UPDATE conversations
         SET unread_count = unread_count + 1,
             last_message_text = ?,
             last_message_at = ?,
             last_inbound_at = ?,
             first_inbound_at = COALESCE(first_inbound_at, ?),
             updated_at = ?
         WHERE id = ?${acctFilter}`,
        args,
      );
      return null;
    }

    case 'increment_automation_execution_count': {
      if (scope.kind === 'user' && scope.role === 'viewer') {
        throw new MysqlRpcError('Viewers cannot execute automations', '42501', 403);
      }
      const automationId = String(params.p_automation_id ?? '');
      if (!automationId) return null;
      const nowDt = toMysqlDt();
      const acctFilter = scope.kind === 'user' ? ' AND account_id = ?' : '';
      const args: unknown[] = [nowDt, nowDt, nowDt, automationId];
      if (scope.kind === 'user') args.push(scope.accountId);
      await pool.query(
        `UPDATE automations
         SET run_count = run_count + 1,
             execution_count = execution_count + 1,
             last_run_at = ?,
             last_executed_at = ?,
             updated_at = ?
         WHERE id = ?${acctFilter}`,
        args,
      );
      return null;
    }

    case 'increment_flow_execution_count': {
      if (scope.kind === 'user' && scope.role === 'viewer') {
        throw new MysqlRpcError('Viewers cannot execute flows', '42501', 403);
      }
      const flowId = String(params.p_flow_id ?? '');
      if (!flowId) return null;
      const nowDt = toMysqlDt();
      const acctFilter = scope.kind === 'user' ? ' AND account_id = ?' : '';
      const args: unknown[] = [nowDt, nowDt, flowId];
      if (scope.kind === 'user') args.push(scope.accountId);
      await pool.query(
        `UPDATE flows
         SET execution_count = execution_count + 1,
             last_executed_at = ?,
             updated_at = ?
         WHERE id = ?${acctFilter}`,
        args,
      );
      return null;
    }

    case 'acquire_broadcast_delivery_lease': {
      if (scope.kind === 'user' && scope.role === 'viewer') {
        throw new MysqlRpcError('Viewers cannot deliver broadcasts', '42501', 403);
      }
      const broadcastId = String(params.p_broadcast_id ?? '');
      if (!broadcastId) return null;
      const now = new Date();
      const nowDt = toMysqlDt(now);
      const leaseDate = new Date(now.getTime() + 60_000);
      const leaseDt = toMysqlDt(leaseDate);
      const acctFilter = scope.kind === 'user' ? ' AND account_id = ?' : '';
      const args: unknown[] = [leaseDt, nowDt, broadcastId, nowDt];
      if (scope.kind === 'user') args.push(scope.accountId);
      const [result] = await pool.query(
        `UPDATE broadcasts
         SET delivery_lease_until = ?, updated_at = ?
         WHERE id = ? AND (delivery_lease_until IS NULL OR delivery_lease_until <= ?)${acctFilter}`,
        args,
      );
      const affected = (result as { affectedRows?: number }).affectedRows ?? 0;
      return affected > 0 ? leaseDate.toISOString() : null;
    }

    case 'renew_broadcast_delivery_lease': {
      if (scope.kind === 'user' && scope.role === 'viewer') {
        throw new MysqlRpcError('Viewers cannot deliver broadcasts', '42501', 403);
      }
      const broadcastId = String(params.p_broadcast_id ?? '');
      const heldRaw = typeof params.p_held === 'string' ? params.p_held : '';
      if (!broadcastId) return null;
      const now = new Date();
      const nowDt = toMysqlDt(now);
      const nextLease = new Date(now.getTime() + 60_000);
      const nextLeaseDt = toMysqlDt(nextLease);
      const heldDt = heldRaw ? toMysqlDt(heldRaw) : null;
      const acctFilter = scope.kind === 'user' ? ' AND account_id = ?' : '';
      const args: unknown[] = [nextLeaseDt, nowDt, broadcastId];
      let heldSql = '';
      if (heldDt) {
        heldSql = ' AND (delivery_lease_until IS NULL OR delivery_lease_until = ?)';
        args.push(heldDt);
      }
      if (scope.kind === 'user') args.push(scope.accountId);
      const [result] = await pool.query(
        `UPDATE broadcasts
         SET delivery_lease_until = ?, updated_at = ?
         WHERE id = ?${heldSql}${acctFilter}`,
        args,
      );
      const affected = (result as { affectedRows?: number }).affectedRows ?? 0;
      return affected > 0 ? nextLease.toISOString() : null;
    }

    case 'broadcast_delivery_in_flight': {
      const broadcastId = String(params.p_broadcast_id ?? '');
      if (!broadcastId) return false;
      const acctFilter = scope.kind === 'user' ? ' AND account_id = ?' : '';
      const args: unknown[] = [broadcastId, toMysqlDt()];
      if (scope.kind === 'user') args.push(scope.accountId);
      const [rows] = await pool.query<SqlRow>(
        `SELECT id FROM broadcasts WHERE id = ? AND delivery_lease_until > ?${acctFilter} LIMIT 1`,
        args,
      );
      return rows.length > 0;
    }

    case 'create_broadcast_with_recipients': {
      if (scope.kind === 'user' && scope.role === 'viewer') {
        throw new MysqlRpcError('Viewers cannot create broadcasts', '42501', 403);
      }
      const accountId = resolveAccountForRpc(scope, params.p_account_id);
      if (!accountId) throw new MysqlRpcError('Account context required', '42501', 401);
      const userId =
        scope.kind === 'user'
          ? scope.userId
          : String(params.p_user_id ?? '');
      const name = String(params.p_name ?? 'Broadcast');
      const templateName = String(params.p_template_name ?? '');
      const templateLanguage = String(params.p_template_language ?? 'en_US');
      const contactIds = Array.isArray(params.p_contact_ids)
        ? params.p_contact_ids.map((id) => String(id))
        : [];
      const templateParams = Array.isArray(params.p_template_params)
        ? params.p_template_params
        : [];
      const totalRecipients = Number(params.p_total_recipients ?? contactIds.length);
      const nowDt = toMysqlDt();
      const broadcastId = crypto.randomUUID();

      if (contactIds.length > 0) {
        const placeholders = contactIds.map(() => '?').join(', ');
        const [ownedContacts] = await pool.query<SqlRow>(
          `SELECT id FROM contacts WHERE account_id = ? AND id IN (${placeholders})`,
          [accountId, ...contactIds],
        );
        const ownedSet = new Set(ownedContacts.map((r) => String(r.id)));
        if (contactIds.some((cid) => !ownedSet.has(cid))) {
          throw new MysqlRpcError('Broadcast includes contacts outside your workspace', '42501', 403);
        }
      }

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query(
          `INSERT INTO broadcasts
           (id, account_id, user_id, name, template_name, template_language, total_recipients, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'sending', ?, ?)`,
          [broadcastId, accountId, userId || null, name, templateName, templateLanguage, totalRecipients, nowDt, nowDt],
        );

        const out: Array<{ broadcast_id: string; recipient_id: string; contact_id: string }> = [];
        for (let i = 0; i < contactIds.length; i++) {
          const contactId = contactIds[i];
          const recipientId = crypto.randomUUID();
          await conn.query(
            `INSERT INTO broadcast_recipients
             (id, account_id, broadcast_id, contact_id, status, template_params, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`,
            [
              recipientId,
              accountId,
              broadcastId,
              contactId,
              JSON.stringify(templateParams[i] ?? []),
              nowDt,
              nowDt,
            ],
          );
          out.push({ broadcast_id: broadcastId, recipient_id: recipientId, contact_id: contactId });
        }
        await conn.commit();
        return out;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }

    case 'replace_flow_graph': {
      if (scope.kind === 'user' && scope.role === 'viewer') {
        throw new MysqlRpcError('Viewers cannot edit flows', '42501', 403);
      }
      const flowId = String(params.p_flow_id ?? '');
      if (!flowId) throw new MysqlRpcError('p_flow_id required', '22023', 400);
      const flowPatch =
        params.p_flow && typeof params.p_flow === 'object'
          ? (params.p_flow as Record<string, unknown>)
          : {};
      const nodesInput = Array.isArray(params.p_nodes) ? params.p_nodes : [];
      const nowDt = toMysqlDt();

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const acctWhere = scope.kind === 'user' ? ' AND account_id = ?' : '';
        const flowSelectArgs: unknown[] = [flowId];
        if (scope.kind === 'user') flowSelectArgs.push(scope.accountId);
        const [flowRows] = await conn.query<SqlRow>(
          `SELECT id, account_id FROM flows WHERE id = ?${acctWhere} LIMIT 1`,
          flowSelectArgs,
        );
        if (flowRows.length === 0) {
          throw new MysqlRpcError('Flow not found', '42501', 404);
        }
        const flowAccountId = String(flowRows[0].account_id);

        const allowedFlowFields = ['name', 'description', 'trigger_type', 'trigger_config', 'entry_node_id', 'fallback_policy', 'status', 'is_active'];
        const setParts: string[] = ['updated_at = ?'];
        const setVals: unknown[] = [nowDt];
        for (const key of allowedFlowFields) {
          if (key in flowPatch) {
            setParts.push(`\`${key}\` = ?`);
            const v = flowPatch[key];
            if (key === 'trigger_config' || key === 'fallback_policy') {
              setVals.push(v === null ? null : JSON.stringify(v));
            } else if (key === 'is_active') {
              setVals.push(sqlBool(Boolean(v)));
            } else {
              setVals.push(v ?? null);
            }
          }
        }
        await conn.query(`UPDATE flows SET ${setParts.join(', ')} WHERE id = ? AND account_id = ?`, [...setVals, flowId, flowAccountId]);
        await conn.query(`DELETE FROM flow_nodes WHERE flow_id = ? AND account_id = ?`, [flowId, flowAccountId]);

        for (const rawNode of nodesInput) {
          if (!rawNode || typeof rawNode !== 'object') continue;
          const n = rawNode as Record<string, unknown>;
          await conn.query(
            `INSERT INTO flow_nodes
             (id, account_id, flow_id, node_key, node_type, config, position_x, position_y, edges, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              flowAccountId,
              flowId,
              String(n.node_key ?? ''),
              String(n.node_type ?? ''),
              JSON.stringify(n.config ?? {}),
              Number(n.position_x ?? 0),
              Number(n.position_y ?? 0),
              n.edges !== undefined ? JSON.stringify(n.edges) : null,
              nowDt,
              nowDt,
            ],
          );
        }
        await conn.commit();
        return null;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }

    case 'list_timed_out_flow_runs': {
      const pLimit = Math.min(500, Math.max(1, Number(params.p_limit ?? 100)));
      const acctFilter = scope.kind === 'user' ? ' AND fr.account_id = ?' : '';
      const args: unknown[] = [];
      if (scope.kind === 'user') args.push(scope.accountId);
      args.push(pLimit);
      const [rows] = await pool.query<SqlRow>(
        `SELECT fr.id, fr.last_advanced_at, fr.updated_at, fr.created_at, f.fallback_policy
         FROM flow_runs fr
         LEFT JOIN flows f ON f.id = fr.flow_id
         WHERE fr.status IN ('waiting_input', 'waiting_reply', 'active')${acctFilter}
         ORDER BY COALESCE(fr.last_advanced_at, fr.updated_at, fr.created_at) ASC
         LIMIT ?`,
        args,
      );
      return rows.map((r) => ({
        id: r.id,
        last_advanced_at: toIso(r.last_advanced_at ?? r.updated_at ?? r.created_at),
        fallback_policy: parseJsonVal(r.fallback_policy, null),
      }));
    }

    case 'match_ai_knowledge_fts':
    case 'match_ai_knowledge_semantic': {
      const accountId = resolveAccountForRpc(scope, params.p_account_id);
      if (!accountId) return [];
      const matchCount = Math.min(25, Math.max(1, Number(params.p_match_count ?? 5)));
      const q = String(params.p_query ?? '').trim();
      const likeOp = dialect === 'postgres' ? 'ILIKE' : 'LIKE';
      const [rows] = q
        ? await pool.query<SqlRow>(
            `SELECT id, content FROM ai_knowledge_chunks WHERE account_id = ? AND content ${likeOp} ? ORDER BY created_at DESC LIMIT ?`,
            [accountId, `%${q}%`, matchCount],
          )
        : await pool.query<SqlRow>(
            `SELECT id, content FROM ai_knowledge_chunks WHERE account_id = ? ORDER BY created_at DESC LIMIT ?`,
            [accountId, matchCount],
          );
      return rows.map((r) => ({ id: String(r.id), content: String(r.content ?? '') }));
    }

    case 'record_webhook_failure': {
      if (scope.kind !== 'admin') {
        throw new MysqlRpcError('Webhook failure recording is restricted to internal workers', '42501', 403);
      }
      const endpointId = String(params.endpoint_id ?? '');
      const maxFailures = Math.max(1, Number(params.max_failures ?? 10));
      if (!endpointId) return null;
      const nowDt = toMysqlDt();
      await pool.query(
        `UPDATE webhook_endpoints
         SET consecutive_failures = consecutive_failures + 1,
             failure_count = failure_count + 1,
             is_active = CASE WHEN consecutive_failures + 1 >= ? THEN ? ELSE is_active END,
             disabled_at = CASE WHEN consecutive_failures + 1 >= ? AND disabled_at IS NULL THEN ? ELSE disabled_at END,
             updated_at = ?
         WHERE id = ?`,
        [maxFailures, sqlBool(false), maxFailures, nowDt, nowDt, endpointId],
      );
      return null;
    }

    case 'filter_contacts_by_tags': {
      const accountId = resolveAccountForRpc(scope, params.p_account_id);
      if (!accountId) return [];
      const tagIds = Array.isArray(params.p_tag_ids)
        ? params.p_tag_ids.map((id) => String(id)).filter(Boolean)
        : [];
      const rawSearch = typeof params.p_search === 'string' ? params.p_search : '';
      const cleanSearch = rawSearch.replace(/[%*]/g, '').trim();
      const limit = Math.min(200, Math.max(1, Number(params.p_limit ?? 25)));
      const offset = Math.max(0, Number(params.p_offset ?? 0));

      const whereParts: string[] = ['c.account_id = ?'];
      const args: unknown[] = [accountId];
      if (tagIds.length > 0) {
        const placeholders = tagIds.map(() => '?').join(', ');
        whereParts.push(
          `EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id = c.id AND ct.tag_id IN (${placeholders}))`,
        );
        args.push(...tagIds);
      }
      if (cleanSearch) {
        const pat = `%${cleanSearch}%`;
        const likeOp = dialect === 'postgres' ? 'ILIKE' : 'LIKE';
        whereParts.push(`(c.name ${likeOp} ? OR c.phone ${likeOp} ? OR c.email ${likeOp} ?)`);
        args.push(pat, pat, pat);
      }
      const whereSql = whereParts.join(' AND ');
      const [countRows] = await pool.query<SqlRow>(
        `SELECT COUNT(*) AS cnt FROM contacts c WHERE ${whereSql}`,
        args,
      );
      const totalCount = Number(countRows[0]?.cnt ?? 0);
      const [rows] = await pool.query<SqlRow>(
        `SELECT c.* FROM contacts c WHERE ${whereSql} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`,
        [...args, limit, offset],
      );
      return rows.map((c) => ({
        contact: {
          ...c,
          linked_contact_ids: parseJsonVal(c.linked_contact_ids, []),
          custom_fields: parseJsonVal(c.custom_fields, {}),
          archived_at: toIso(c.archived_at),
          last_contacted_at: toIso(c.last_contacted_at),
          created_at: toIso(c.created_at),
          updated_at: toIso(c.updated_at),
        },
        total_count: totalCount,
      }));
    }

    case 'get_account_members': {
      const accountId = resolveAccountForRpc(scope, params.p_account_id);
      if (!accountId) return [];
      const canSeeEmails =
        scope.kind === 'admin' ||
        (scope.kind === 'user' && (scope.role === 'owner' || scope.role === 'admin'));
      const [rows] = await pool.query<SqlRow>(
        `SELECT am.user_id,
                COALESCE(p.full_name, am.full_name, '') AS full_name,
                COALESCE(p.email, am.email) AS email,
                p.avatar_url,
                am.role,
                am.created_at AS joined_at
         FROM account_members am
         LEFT JOIN profiles p ON p.user_id = am.user_id AND p.account_id = am.account_id
         WHERE am.account_id = ?
         ORDER BY CASE am.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'agent' THEN 2 ELSE 3 END, am.created_at ASC`,
        [accountId],
      );
      return rows.map((r) => ({
        user_id: String(r.user_id),
        full_name: String(r.full_name ?? ''),
        email: canSeeEmails ? (r.email ? String(r.email) : null) : null,
        avatar_url: r.avatar_url ? String(r.avatar_url) : null,
        role: String(r.role) as AccountRole,
        joined_at: toIso(r.joined_at) ?? new Date().toISOString(),
      }));
    }

    case 'set_member_role': {
      const caller = requireUserScope(scope);
      if (caller.role !== 'owner' && caller.role !== 'admin') {
        throw new MysqlRpcError('Only admins or owners can change member roles', '42501', 403);
      }
      const targetUserId = String(params.p_user_id ?? '');
      const newRole = String(params.p_new_role ?? '');
      if (!targetUserId || !['admin', 'agent', 'viewer'].includes(newRole)) {
        throw new MysqlRpcError('Invalid target role', '22023', 400);
      }
      if (targetUserId === caller.userId) {
        throw new MysqlRpcError('Cannot change your own role', '22023', 400);
      }
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [rows] = await conn.query<SqlRow>(
          `SELECT id, role FROM account_members WHERE account_id = ? AND user_id = ? LIMIT 1`,
          [caller.accountId, targetUserId],
        );
        if (rows.length === 0) {
          throw new MysqlRpcError('Member not found in this workspace', '22023', 400);
        }
        if (rows[0].role === 'owner') {
          throw new MysqlRpcError('Cannot change owner role; transfer ownership instead', '42501', 403);
        }
        const nowDt = toMysqlDt();
        await conn.query(
          `UPDATE account_members SET role = ?, updated_at = ? WHERE account_id = ? AND user_id = ?`,
          [newRole, nowDt, caller.accountId, targetUserId],
        );
        await conn.query(
          `UPDATE profiles SET account_role = ?, role = ?, updated_at = ? WHERE account_id = ? AND user_id = ?`,
          [newRole, newRole, nowDt, caller.accountId, targetUserId],
        );
        await conn.commit();
        invalidateMysqlSessionCache(targetUserId);
        return null;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }

    case 'remove_account_member': {
      const caller = requireUserScope(scope);
      if (caller.role !== 'owner' && caller.role !== 'admin') {
        throw new MysqlRpcError('Only admins or owners can remove members', '42501', 403);
      }
      const targetUserId = String(params.p_user_id ?? '');
      if (!targetUserId || targetUserId === caller.userId) {
        throw new MysqlRpcError('Cannot remove yourself from the workspace', '22023', 400);
      }
      const [memberRows] = await pool.query<SqlRow>(
        `SELECT role FROM account_members WHERE account_id = ? AND user_id = ? LIMIT 1`,
        [caller.accountId, targetUserId],
      );
      if (memberRows.length === 0) {
        throw new MysqlRpcError('Member not found in this workspace', '22023', 400);
      }
      if (memberRows[0].role === 'owner') {
        throw new MysqlRpcError('Cannot remove the workspace owner', '42501', 403);
      }
      const userSelectSql =
        dialect === 'postgres'
          ? `SELECT email, full_name FROM users WHERE uid = ? LIMIT 1`
          : `SELECT email, full_name FROM auth_users WHERE id = ? LIMIT 1`;
      const [userRows] = await pool.query<SqlRow>(userSelectSql, [targetUserId]);
      const email = String(userRows[0]?.email ?? `${targetUserId}@removed.local`);
      const fullName = String(userRows[0]?.full_name ?? 'Workspace Owner');

      await pool.query(
        `DELETE FROM account_members WHERE account_id = ? AND user_id = ?`,
        [caller.accountId, targetUserId],
      );
      const personal = await provisionMysqlWorkspaceForUser({
        userId: targetUserId,
        email,
        fullName,
        workspaceName: `${fullName}'s Workspace`,
      });
      invalidateMysqlSessionCache(targetUserId);
      return personal.accountId;
    }

    case 'transfer_account_ownership': {
      const caller = requireUserScope(scope);
      if (caller.role !== 'owner') {
        throw new MysqlRpcError('Only the workspace owner can transfer ownership', '42501', 403);
      }
      const newOwnerId = String(params.p_new_owner_user_id ?? '');
      if (!newOwnerId || newOwnerId === caller.userId) {
        throw new MysqlRpcError('Select a different workspace member as the new owner', '22023', 400);
      }
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [targetRows] = await conn.query<SqlRow>(
          `SELECT id FROM account_members WHERE account_id = ? AND user_id = ? LIMIT 1`,
          [caller.accountId, newOwnerId],
        );
        if (targetRows.length === 0) {
          throw new MysqlRpcError('Target user is not a member of this workspace', '22023', 400);
        }
        const nowDt = toMysqlDt();
        await conn.query(
          `UPDATE account_members SET role = 'admin', updated_at = ? WHERE account_id = ? AND user_id = ?`,
          [nowDt, caller.accountId, caller.userId],
        );
        await conn.query(
          `UPDATE profiles SET account_role = 'admin', role = 'admin', updated_at = ? WHERE account_id = ? AND user_id = ?`,
          [nowDt, caller.accountId, caller.userId],
        );
        await conn.query(
          `UPDATE account_members SET role = 'owner', updated_at = ? WHERE account_id = ? AND user_id = ?`,
          [nowDt, caller.accountId, newOwnerId],
        );
        await conn.query(
          `UPDATE profiles SET account_role = 'owner', role = 'owner', updated_at = ? WHERE account_id = ? AND user_id = ?`,
          [nowDt, caller.accountId, newOwnerId],
        );
        await conn.query(
          `UPDATE accounts SET owner_user_id = ?, updated_at = ? WHERE id = ?`,
          [newOwnerId, nowDt, caller.accountId],
        );
        await conn.commit();
        invalidateMysqlSessionCache(caller.userId);
        invalidateMysqlSessionCache(newOwnerId);
        return null;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }

    case 'peek_invitation': {
      const tokenHash = String(params.p_token_hash ?? '');
      if (!tokenHash) return { ok: false, reason: 'not_found' };
      const [rows] = await pool.query<SqlRow>(
        `SELECT i.id, i.account_id, i.role, i.label, i.expires_at, i.accepted_at, a.name AS account_name
         FROM account_invitations i
         JOIN accounts a ON a.id = i.account_id
         WHERE i.token_hash = ?
         LIMIT 1`,
        [tokenHash],
      );
      if (rows.length === 0) return { ok: false, reason: 'not_found' };
      const inv = rows[0];
      if (inv.accepted_at) return { ok: false, reason: 'used' };
      const exp = new Date(inv.expires_at instanceof Date ? inv.expires_at : String(inv.expires_at));
      if (Number.isFinite(exp.getTime()) && exp.getTime() <= Date.now()) {
        return { ok: false, reason: 'expired' };
      }
      return {
        ok: true,
        accountName: String(inv.account_name ?? 'Workspace'),
        role: String(inv.role ?? 'agent'),
        label: inv.label ? String(inv.label) : null,
        expiresAt: toIso(inv.expires_at),
      };
    }

    case 'redeem_invitation': {
      const caller = requireUserScope(scope);
      const tokenHash = String(params.p_token_hash ?? '');
      if (!tokenHash) throw new MysqlRpcError('Invitation token is required', '22023', 400);

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [invRows] = await conn.query<SqlRow>(
          `SELECT id, account_id, role, expires_at, accepted_at
           FROM account_invitations WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
          [tokenHash],
        );
        if (invRows.length === 0) {
          throw new MysqlRpcError('Invitation not found', '22023', 400);
        }
        const inv = invRows[0];
        if (inv.accepted_at) {
          throw new MysqlRpcError('Invitation has already been used', '22023', 400);
        }
        const exp = new Date(inv.expires_at instanceof Date ? inv.expires_at : String(inv.expires_at));
        if (Number.isFinite(exp.getTime()) && exp.getTime() <= Date.now()) {
          throw new MysqlRpcError('Invitation has expired', '22023', 400);
        }

        const targetAccountId = String(inv.account_id);
        if (targetAccountId === caller.accountId) {
          throw new MysqlRpcError('You are already a member of this workspace', '23505', 409);
        }

        // Guard against stranding an existing workspace with contacts/messages/other members
        const [[otherMembers]] = await conn.query<SqlRow>(
          `SELECT COUNT(*) AS cnt FROM account_members WHERE account_id = ? AND user_id <> ?`,
          [caller.accountId, caller.userId],
        );
        const [[existingContacts]] = await conn.query<SqlRow>(
          `SELECT COUNT(*) AS cnt FROM contacts WHERE account_id = ?`,
          [caller.accountId],
        );
        if (Number(otherMembers?.cnt ?? 0) > 0 || Number(existingContacts?.cnt ?? 0) > 0) {
          throw new MysqlRpcError('Your current workspace already contains data or members', '23505', 409);
        }

        const nowDt = toMysqlDt();
        const userSelectSql =
          dialect === 'postgres'
            ? `SELECT email, full_name FROM users WHERE uid = ? LIMIT 1`
            : `SELECT email, full_name FROM auth_users WHERE id = ? LIMIT 1`;
        const [userRows] = await conn.query<SqlRow>(userSelectSql, [caller.userId]);
        const userEmail = String(userRows[0]?.email ?? '');
        const userFullName = String(userRows[0]?.full_name ?? '');

        await conn.query(`DELETE FROM account_members WHERE user_id = ?`, [caller.userId]);
        await conn.query(
          `INSERT INTO account_members (id, account_id, user_id, role, full_name, email, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), targetAccountId, caller.userId, String(inv.role), userFullName, userEmail, nowDt, nowDt],
        );
        await conn.query(
          `UPDATE profiles SET account_id = ?, account_role = ?, role = ?, updated_at = ? WHERE user_id = ?`,
          [targetAccountId, String(inv.role), String(inv.role), nowDt, caller.userId],
        );
        await conn.query(
          `UPDATE account_invitations
           SET accepted_at = ?, accepted_by = ?, accepted_by_user_id = ?, updated_at = ?
           WHERE id = ?`,
          [nowDt, caller.userId, caller.userId, nowDt, inv.id],
        );

        await conn.commit();
        invalidateMysqlSessionCache(caller.userId);
        return targetAccountId;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }

    case 'dashboard_overview': {
      const accountId = resolveAccountForRpc(scope, params.p_account_id);
      const rawDays = Number(params.p_days ?? 7);
      const days = rawDays === 1 || rawDays === 7 || rawDays === 15 || rawDays === 30 ? rawDays : 7;
      const tz = typeof params.p_tz === 'string' && params.p_tz ? params.p_tz : 'UTC';
      return computeMysqlDashboardOverview(pool, accountId, days, tz);
    }

    default:
      throw new MysqlRpcError(`Unsupported RPC: ${rpcName}`, '42883', 400);
  }
}

async function computeMysqlDashboardOverview(
  pool: SqlPoolLike,
  accountId: string | null,
  days: number,
  timeZone: string,
) {
  const nowMs = Date.now();
  const nowIsoStr = new Date(nowMs).toISOString();
  const cutoffMs = nowMs - days * 86_400_000;
  const prevStartMs = nowMs - days * 2 * 86_400_000;
  const prevStartDt = toMysqlDt(prevStartMs);
  const cutoffIso = new Date(cutoffMs).toISOString();
  const prevStartIso = new Date(prevStartMs).toISOString();

  if (!accountId) {
    return emptyOverview(days, timeZone, nowIsoStr, cutoffIso, prevStartIso);
  }

  const [
    [acctRows],
    [convRows],
    [msgRows],
    [dealRows],
    [pipelineRows],
    [stageRows],
    [bcastRows],
    [tplRows],
    [autoLogRows],
    [flowRunRows],
    [memberRows],
    [presenceRows],
    [waRows],
    [contactCountRows],
  ] = await Promise.all([
    pool.query<SqlRow>(`SELECT reply_target_minutes FROM accounts WHERE id = ? LIMIT 1`, [accountId]),
    pool.query<SqlRow>(
      `SELECT c.id, c.contact_id, c.channel, c.status, c.unread_count, c.assigned_agent_id,
              c.ai_handoff_summary, c.last_message_text, c.last_message_at, c.last_inbound_at,
              c.last_reply_at, c.window_expires_at, c.created_at, c.updated_at,
              ct.name AS contact_name, ct.phone AS contact_phone, ct.avatar_url AS contact_avatar_url
       FROM conversations c
       LEFT JOIN contacts ct ON ct.id = c.contact_id
       WHERE c.account_id = ?
       ORDER BY COALESCE(c.last_message_at, c.updated_at, c.created_at) DESC
       LIMIT 1000`,
      [accountId],
    ),
    pool.query<SqlRow>(
      `SELECT m.id, m.conversation_id, m.sender_type, m.sender_id, m.ai_generated, m.status,
              m.error_code, m.error_title, m.created_at
       FROM messages m
       INNER JOIN conversations c ON c.id = m.conversation_id
       WHERE c.account_id = ? AND m.created_at >= ?
       ORDER BY m.created_at DESC
       LIMIT 4000`,
      [accountId, prevStartDt],
    ),
    pool.query<SqlRow>(
      `SELECT id, pipeline_id, stage_id, status, value, won_at, closed_at, updated_at, created_at
       FROM deals WHERE account_id = ? LIMIT 2000`,
      [accountId],
    ),
    pool.query<SqlRow>(`SELECT id, name FROM pipelines WHERE account_id = ?`, [accountId]),
    pool.query<SqlRow>(
      `SELECT id, pipeline_id, name, color, position FROM pipeline_stages WHERE account_id = ? ORDER BY position ASC`,
      [accountId],
    ),
    pool.query<SqlRow>(
      `SELECT id, name, status, total_recipients, delivered_count, read_count, replied_count, failed_count, sent_at, created_at
       FROM broadcasts WHERE account_id = ? ORDER BY COALESCE(sent_at, created_at) DESC LIMIT 200`,
      [accountId],
    ),
    pool.query<SqlRow>(`SELECT id, status FROM message_templates WHERE account_id = ?`, [accountId]),
    pool.query<SqlRow>(
      `SELECT id, status, created_at FROM automation_logs WHERE account_id = ? AND created_at >= ?`,
      [accountId, prevStartDt],
    ),
    pool.query<SqlRow>(
      `SELECT fr.id, fr.flow_id, fr.status, f.name AS flow_name
       FROM flow_runs fr LEFT JOIN flows f ON f.id = fr.flow_id
       WHERE fr.account_id = ? AND fr.created_at >= ?`,
      [accountId, prevStartDt],
    ),
    pool.query<SqlRow>(
      `SELECT am.user_id, COALESCE(p.full_name, am.full_name, 'Agent') AS name, p.avatar_url, am.role
       FROM account_members am LEFT JOIN profiles p ON p.user_id = am.user_id AND p.account_id = am.account_id
       WHERE am.account_id = ?`,
      [accountId],
    ),
    pool.query<SqlRow>(
      `SELECT user_id, status, last_seen_at FROM member_presence WHERE account_id = ?`,
      [accountId],
    ),
    pool.query<SqlRow>(
      `SELECT id, status FROM whatsapp_config WHERE account_id = ? LIMIT 1`,
      [accountId],
    ),
    pool.query<SqlRow>(
      `SELECT COUNT(*) AS cnt FROM contacts WHERE account_id = ?`,
      [accountId],
    ),
  ]);

  const replyTargetMinutes = Number(acctRows[0]?.reply_target_minutes ?? 15);
  const toMs = (v: unknown) => {
    if (!v) return NaN;
    if (v instanceof Date) return v.getTime();
    return Date.parse(String(v));
  };
  const inCur = (v: unknown) => {
    const ms = toMs(v);
    return Number.isFinite(ms) && ms >= cutoffMs;
  };
  const inPrev = (v: unknown) => {
    const ms = toMs(v);
    return Number.isFinite(ms) && ms >= prevStartMs && ms < cutoffMs;
  };

  const curConvs = convRows.filter((c) => inCur(c.last_message_at || c.updated_at || c.created_at));
  const prevConvs = convRows.filter((c) => inPrev(c.last_message_at || c.updated_at || c.created_at));
  const curMsgs = msgRows.filter((m) => inCur(m.created_at));
  const curDeals = dealRows.filter((d) => inCur(d.updated_at || d.created_at));
  const prevDeals = dealRows.filter((d) => inPrev(d.updated_at || d.created_at));
  const curBcasts = bcastRows.filter((b) => inCur(b.sent_at || b.created_at));
  const prevBcasts = bcastRows.filter((b) => inPrev(b.sent_at || b.created_at));
  const curAutoLogs = autoLogRows.filter((l) => inCur(l.created_at));

  const waitingConvs = convRows.filter(
    (c) => (c.status === 'open' || c.status === 'pending') && Number(c.unread_count ?? 0) > 0,
  );
  const openConvs = convRows.filter((c) => c.status === 'open');
  const unassignedCount = openConvs.filter((c) => !c.assigned_agent_id).length;

  let oldestWaitingSince: string | null = null;
  let waitingOverTarget = 0;
  let windowsClosing = 0;
  for (const c of waitingConvs) {
    const waitStr = toIso(c.last_inbound_at || c.last_message_at);
    if (waitStr) {
      if (!oldestWaitingSince || waitStr < oldestWaitingSince) oldestWaitingSince = waitStr;
      const waitMins = (nowMs - Date.parse(waitStr)) / 60_000;
      if (waitMins > replyTargetMinutes) waitingOverTarget += 1;
      const windowEndMs = c.window_expires_at ? toMs(c.window_expires_at) : Date.parse(waitStr) + 24 * 3600_000;
      if (windowEndMs > nowMs && windowEndMs - nowMs <= 2 * 3600_000) windowsClosing += 1;
    }
  }

  const failedMessages = curMsgs.filter((m) => m.status === 'failed');
  const convContactMap = new Map(convRows.map((c) => [String(c.id), c]));

  const bucketCount = days === 1 ? 24 : days;
  const bucketMs = days === 1 ? 3600_000 : 86_400_000;
  const wonDeals = curDeals.filter((d) => d.status === 'won');

  const series = Array.from({ length: bucketCount }).map((_, i) => {
    const start = cutoffMs + i * bucketMs;
    const end = start + bucketMs;
    const d = new Date(start);
    const label = days === 1 ? d.toISOString().slice(0, 13) + ':00:00Z' : d.toISOString().slice(0, 10);
    const inB = (v: unknown) => {
      const ms = toMs(v);
      return Number.isFinite(ms) && ms >= start && ms < end;
    };
    const bMsgs = curMsgs.filter((m) => inB(m.created_at));
    const bConvs = curConvs.filter((c) => inB(c.last_message_at || c.updated_at || c.created_at));
    const bWon = wonDeals.filter((dl) => inB(dl.won_at || dl.updated_at || dl.created_at));
    return {
      t: label,
      incoming: bMsgs.filter((m) => m.sender_type === 'customer').length,
      outgoing: bMsgs.filter((m) => m.sender_type !== 'customer').length,
      newConversations: bConvs.length,
      resolved: bConvs.filter((c) => c.status === 'closed').length,
      dealsWon: bWon.length,
    };
  });

  const hourly = Array(24).fill(0);
  for (const m of curMsgs) {
    const ms = toMs(m.created_at);
    if (Number.isFinite(ms)) hourly[new Date(ms).getUTCHours()] += 1;
  }

  const presenceMap = new Map(presenceRows.map((p) => [String(p.user_id), p]));
  const team = memberRows.map((m) => {
    const uid = String(m.user_id);
    const pres = presenceMap.get(uid);
    const lastSeenMs = pres?.last_seen_at ? toMs(pres.last_seen_at) : 0;
    const online = Number.isFinite(lastSeenMs) && nowMs - lastSeenMs < 5 * 60_000;
    return {
      userId: uid,
      name: String(m.name || 'Team Member'),
      avatarUrl: m.avatar_url ? String(m.avatar_url) : null,
      role: String(m.role || 'agent'),
      presence: online ? String(pres?.status || 'online') : 'offline',
      lastSeenAt: toIso(pres?.last_seen_at),
      open: openConvs.filter((c) => c.assigned_agent_id === uid).length,
      replies: curMsgs.filter((msg) => msg.sender_type === 'agent' && msg.sender_id === uid).length,
      medianMinutes: null,
    };
  });

  const flowFailedRuns = flowRunRows.filter((r) => r.status === 'failed');

  return {
    generatedAt: nowIsoStr,
    timeZone,
    days,
    unit: days === 1 ? 'hour' : 'day',
    periodStart: cutoffIso,
    previousStart: prevStartIso,
    previousEnd: cutoffIso,
    replyTargetMinutes,
    attention: {
      waiting: waitingConvs.length,
      oldestWaitingSince,
      waitingOverTarget,
      unassigned: unassignedCount,
      windowsClosing,
      failed: failedMessages.length,
      failedMessages: failedMessages.slice(0, 5).map((m) => {
        const c = convContactMap.get(String(m.conversation_id));
        return {
          messageId: String(m.id),
          conversationId: String(m.conversation_id),
          contactName: c?.contact_name ? String(c.contact_name) : 'Contact',
          contactPhone: c?.contact_phone ? String(c.contact_phone) : '',
          errorCode: m.error_code !== null && m.error_code !== undefined ? Number(m.error_code) : null,
          errorTitle: m.error_title ? String(m.error_title) : null,
          at: toIso(m.created_at) ?? nowIsoStr,
        };
      }),
      queue: waitingConvs.slice(0, 5).map((c) => {
        const waitingSince = toIso(c.last_inbound_at || c.last_message_at) ?? nowIsoStr;
        const windowClosesAt = toIso(c.window_expires_at) ?? new Date(Date.parse(waitingSince) + 24 * 3600_000).toISOString();
        return {
          conversationId: String(c.id),
          contactId: String(c.contact_id ?? ''),
          contactName: c.contact_name ? String(c.contact_name) : 'Contact',
          contactPhone: c.contact_phone ? String(c.contact_phone) : '',
          avatarUrl: c.contact_avatar_url ? String(c.contact_avatar_url) : null,
          preview: c.last_message_text ? String(c.last_message_text) : null,
          waitingSince,
          windowClosesAt,
          assignedAgentId: c.assigned_agent_id ? String(c.assigned_agent_id) : null,
          handedOff: Boolean(c.ai_handoff_summary),
          channel: c.channel ? String(c.channel) : 'whatsapp',
        };
      }),
    },
    replies: {
      medianHuman: null,
      medianHumanPrevious: null,
      team,
      ai: {
        replies: curMsgs.filter((m) => Boolean(m.ai_generated)).length,
        medianMinutes: null,
      },
    },
    volume: { series, hourly },
    kpis: {
      newConversations: curConvs.length,
      newConversationsPrevious: prevConvs.length,
      resolved: curConvs.filter((c) => c.status === 'closed').length,
      resolvedPrevious: prevConvs.filter((c) => c.status === 'closed').length,
      dealsWon: wonDeals.length,
      dealsWonPrevious: prevDeals.filter((d) => d.status === 'won').length,
      dealsWonValue: wonDeals.reduce((sum, d) => sum + Number(d.value ?? 0), 0),
      broadcastDelivered: curBcasts.reduce((sum, b) => sum + Number(b.delivered_count ?? 0), 0),
      broadcastRead: curBcasts.reduce((sum, b) => sum + Number(b.read_count ?? 0), 0),
      broadcastDeliveredPrevious: prevBcasts.reduce((sum, b) => sum + Number(b.delivered_count ?? 0), 0),
      broadcastReadPrevious: prevBcasts.reduce((sum, b) => sum + Number(b.read_count ?? 0), 0),
    },
    pipeline: {
      pipelines: pipelineRows.map((p) => ({ id: String(p.id), name: String(p.name) })),
      stages: stageRows.map((s) => {
        const sDeals = dealRows.filter((d) => d.stage_id === s.id);
        return {
          id: String(s.id),
          pipelineId: String(s.pipeline_id),
          name: String(s.name),
          color: s.color ? String(s.color) : '#10b981',
          dealCount: sDeals.length,
          totalValue: sDeals.reduce((sum, d) => sum + Number(d.value ?? 0), 0),
        };
      }),
      stats: pipelineRows.map((p) => ({
        pipelineId: String(p.id),
        won: curDeals.filter((d) => d.pipeline_id === p.id && d.status === 'won').length,
        lost: curDeals.filter((d) => d.pipeline_id === p.id && d.status === 'lost').length,
        avgDaysToWin: null,
        idleDeals: 0,
      })),
    },
    campaigns: {
      latestBroadcast: bcastRows[0]
        ? {
            id: String(bcastRows[0].id),
            name: String(bcastRows[0].name),
            status: String(bcastRows[0].status),
            at: toIso(bcastRows[0].sent_at || bcastRows[0].created_at) ?? nowIsoStr,
            recipients: Number(bcastRows[0].total_recipients ?? 0),
            delivered: Number(bcastRows[0].delivered_count ?? 0),
            read: Number(bcastRows[0].read_count ?? 0),
            replied: Number(bcastRows[0].replied_count ?? 0),
            failed: Number(bcastRows[0].failed_count ?? 0),
          }
        : null,
      automationRuns: curAutoLogs.length,
      automationFailed: curAutoLogs.filter((l) => l.status === 'failed').length,
      flowFailed: flowFailedRuns.length,
      topFailingFlow: flowFailedRuns[0]
        ? {
            id: String(flowFailedRuns[0].flow_id),
            name: String(flowFailedRuns[0].flow_name || 'Flow'),
            failedCount: flowFailedRuns.length,
          }
        : null,
      templatesApproved: tplRows.filter((t) => t.status === 'APPROVED').length,
      templatesRejected: tplRows.filter((t) => t.status === 'REJECTED').length,
    },
    setup: {
      whatsappConnected: waRows.some((w) => w.status === 'connected'),
      hasContacts: Number(contactCountRows[0]?.cnt ?? 0) > 0,
      hasApprovedTemplate: tplRows.some((t) => t.status === 'APPROVED'),
      memberCount: Math.max(1, memberRows.length),
      hasConversations: convRows.length > 0,
    },
  };
}

function emptyOverview(
  days: number,
  timeZone: string,
  nowIsoStr: string,
  cutoffIso: string,
  prevStartIso: string,
) {
  return {
    generatedAt: nowIsoStr,
    timeZone,
    days,
    unit: days === 1 ? 'hour' : 'day',
    periodStart: cutoffIso,
    previousStart: prevStartIso,
    previousEnd: cutoffIso,
    replyTargetMinutes: 15,
    attention: {
      waiting: 0,
      oldestWaitingSince: null,
      waitingOverTarget: 0,
      unassigned: 0,
      windowsClosing: 0,
      failed: 0,
      failedMessages: [],
      queue: [],
    },
    replies: {
      medianHuman: null,
      medianHumanPrevious: null,
      team: [],
      ai: { replies: 0, medianMinutes: null },
    },
    volume: { series: [], hourly: Array(24).fill(0) },
    kpis: {
      newConversations: 0,
      newConversationsPrevious: 0,
      resolved: 0,
      resolvedPrevious: 0,
      dealsWon: 0,
      dealsWonPrevious: 0,
      dealsWonValue: 0,
      broadcastDelivered: 0,
      broadcastRead: 0,
      broadcastDeliveredPrevious: 0,
      broadcastReadPrevious: 0,
    },
    pipeline: { pipelines: [], stages: [], stats: [] },
    campaigns: {
      latestBroadcast: null,
      automationRuns: 0,
      automationFailed: 0,
      flowFailed: 0,
      topFailingFlow: null,
      templatesApproved: 0,
      templatesRejected: 0,
    },
    setup: {
      whatsappConnected: false,
      hasContacts: false,
      hasApprovedTemplate: false,
      memberCount: 1,
      hasConversations: false,
    },
  };
}
