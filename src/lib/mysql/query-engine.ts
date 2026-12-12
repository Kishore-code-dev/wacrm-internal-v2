import crypto from 'node:crypto';
import {
  ensureSqlSchema,
  getSqlDialect,
  getSqlPool,
  sqlBool,
  sqlDatetime,
  type SqlRow,
} from '@/lib/sql/driver';
import { MYSQL_TABLE_SCHEMAS, type TableSchemaMeta } from './schema';
import { executeMysqlRpc, MysqlRpcError, type MysqlAuthScope } from './rpcs';

export interface MysqlRequestPayload {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface MysqlResponsePayload {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

const NUMERIC_COLUMNS = new Set([
  'value',
  'price_usd',
  'unit_price_usd',
  'cost_price_usd',
  'budget_usd',
  'spent_usd',
  'attributed_revenue',
  'estimated_value',
  'estimated_value_usd',
  'annual_revenue_usd',
  'max_budget_usd',
  'purchase_value_usd',
  'estimated_cost_usd',
  'temperature',
  'confidence',
  'confidence_score',
  'position_x',
  'position_y',
]);

function quoteId(id: string): string {
  return `\`${id.replace(/`/g, '')}\``;
}

function isIsoLike(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(val);
}

function toMysqlDatetime(raw: unknown): Date | string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return sqlDatetime(raw);
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return getSqlDialect() === 'postgres' ? `${s}T00:00:00.000Z` : `${s} 00:00:00.000`;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return sqlDatetime(d);
}

function fromMysqlDate(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) {
    return `${s.replace(' ', 'T')}Z`;
  }
  return s;
}

function serializeWriteValue(
  table: string,
  col: string,
  val: unknown,
  meta: TableSchemaMeta,
): unknown {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (meta.boolColumns.has(col)) {
    if (typeof val === 'boolean') return sqlBool(val);
    if (val === 'true' || val === '1' || val === 1) return sqlBool(true);
    if (val === 'false' || val === '0' || val === 0) return sqlBool(false);
    return sqlBool(Boolean(val));
  }
  if (meta.jsonColumns.has(col)) {
    if (typeof val === 'string') return val;
    return JSON.stringify(val);
  }
  if (meta.dateColumns.has(col)) {
    return toMysqlDatetime(val);
  }
  if (typeof val === 'object' && !(val instanceof Date)) {
    return JSON.stringify(val);
  }
  void table;
  return val;
}

const CLIENT_REDACTED_FIELDS: Record<string, Record<string, 'mask' | 'null'>> = {
  whatsapp_config: {
    access_token: 'mask',
    verify_token: 'mask',
  },
  channel_connections: {
    access_token: 'mask',
    access_token_encrypted: 'null',
    verify_token_encrypted: 'null',
    app_secret_encrypted: 'null',
  },
  ai_configs: {
    api_key: 'null',
    embeddings_api_key: 'null',
    cheap_api_key: 'null',
    fallback_api_key: 'null',
  },
  webhook_endpoints: {
    secret: 'null',
    secret_encrypted: 'null',
  },
  api_keys: {
    key_hash: 'null',
  },
};

const CLIENT_FORBIDDEN_WRITE_FIELDS: Record<string, ReadonlySet<string>> = {
  whatsapp_config: new Set(['access_token', 'verify_token']),
  channel_connections: new Set([
    'access_token',
    'access_token_encrypted',
    'verify_token_encrypted',
    'app_secret_encrypted',
  ]),
  ai_configs: new Set([
    'api_key',
    'embeddings_api_key',
    'cheap_api_key',
    'fallback_api_key',
  ]),
  webhook_endpoints: new Set(['secret', 'secret_encrypted']),
  api_keys: new Set(['key_hash']),
};

function sanitizeReadRowForScope(
  table: string,
  row: Record<string, unknown>,
  scope?: MysqlAuthScope,
): Record<string, unknown> {
  if (!scope || scope.kind !== 'user' || !scope.clientApi) {
    return row;
  }
  const rules = CLIENT_REDACTED_FIELDS[table];
  if (!rules) return row;
  const out = { ...row };
  for (const [col, mode] of Object.entries(rules)) {
    if (!(col in out)) continue;
    if (mode === 'mask') {
      out[col] = out[col] ? '__configured__' : null;
    } else {
      out[col] = null;
    }
  }
  return out;
}

function stripForbiddenClientWriteFields(
  table: string,
  obj: Record<string, unknown>,
  scope: MysqlAuthScope,
): void {
  if (scope.kind !== 'user' || !scope.clientApi) return;
  const blocked = CLIENT_FORBIDDEN_WRITE_FIELDS[table];
  if (!blocked) return;
  for (const col of blocked) {
    delete obj[col];
  }
}

function normalizeReadRow(
  table: string,
  raw: Record<string, unknown>,
  scope?: MysqlAuthScope,
): Record<string, unknown> {
  const meta = MYSQL_TABLE_SCHEMAS[table];
  if (!meta) return sanitizeReadRowForScope(table, { ...raw }, scope);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || v === undefined) {
      out[k] = v;
    } else if (meta.boolColumns.has(k)) {
      out[k] = Boolean(typeof v === 'number' ? v !== 0 : v === true || v === '1' || v === 'true');
    } else if (meta.dateColumns.has(k)) {
      out[k] = fromMysqlDate(v);
    } else if (meta.jsonColumns.has(k)) {
      if (typeof v === 'string') {
        try {
          out[k] = JSON.parse(v);
        } catch {
          out[k] = v;
        }
      } else {
        out[k] = v;
      }
    } else if (NUMERIC_COLUMNS.has(k) && typeof v === 'string' && v !== '' && !Number.isNaN(Number(v))) {
      out[k] = Number(v);
    } else {
      out[k] = v;
    }
  }
  return sanitizeReadRowForScope(table, out, scope);
}

function normalizeWriteItem(table: string, item: Record<string, unknown>, nowIso: string): Record<string, unknown> {
  const normalized = { ...item };
  if (table === 'contact_notes') {
    if (normalized.note_text !== undefined && normalized.content === undefined) {
      normalized.content = normalized.note_text;
    } else if (normalized.content !== undefined && normalized.note_text === undefined) {
      normalized.note_text = normalized.content;
    }
  }
  if (table === 'contact_custom_values') {
    if (normalized.custom_field_id !== undefined && normalized.field_id === undefined) {
      normalized.field_id = normalized.custom_field_id;
    } else if (normalized.field_id !== undefined && normalized.custom_field_id === undefined) {
      normalized.custom_field_id = normalized.field_id;
    }
  }
  if (table === 'custom_fields') {
    if (normalized.field_name !== undefined && normalized.name === undefined) {
      normalized.name = normalized.field_name;
    } else if (normalized.name !== undefined && normalized.field_name === undefined) {
      normalized.field_name = normalized.name;
    }
    if (normalized.field_options !== undefined && normalized.options === undefined) {
      normalized.options = normalized.field_options;
    }
    if (!normalized.field_key && typeof (normalized.field_name || normalized.name) === 'string') {
      normalized.field_key = String(normalized.field_name || normalized.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    }
  }
  if (table === 'notifications') {
    if (normalized.read_at !== undefined && normalized.read === undefined) {
      normalized.read = Boolean(normalized.read_at);
    } else if (normalized.read !== undefined && normalized.read_at === undefined) {
      normalized.read_at = normalized.read ? nowIso : null;
    }
  }
  if (table === 'quick_replies') {
    if (normalized.content_text !== undefined && normalized.content === undefined) {
      normalized.content = normalized.content_text;
    } else if (normalized.content !== undefined && normalized.content_text === undefined) {
      normalized.content_text = normalized.content;
    }
  }
  if (table === 'products') {
    if (normalized.price_usd !== undefined && normalized.unit_price_usd === undefined) {
      normalized.unit_price_usd = normalized.price_usd;
    } else if (normalized.unit_price_usd !== undefined && normalized.price_usd === undefined) {
      normalized.price_usd = normalized.unit_price_usd;
    }
  }
  if (table === 'automation_steps') {
    if (normalized.step_type !== undefined && normalized.action_type === undefined) {
      normalized.action_type = normalized.step_type;
    } else if (normalized.action_type !== undefined && normalized.step_type === undefined) {
      normalized.step_type = normalized.action_type;
    }
    if (normalized.step_config !== undefined && normalized.config === undefined) {
      normalized.config = normalized.step_config;
    } else if (normalized.config !== undefined && normalized.step_config === undefined) {
      normalized.step_config = normalized.config;
    }
    if (normalized.position !== undefined && normalized.step_order === undefined) {
      normalized.step_order = normalized.position;
    }
  }
  if (table === 'customer_requirements') {
    if (normalized.quantity !== undefined && normalized.desired_qty === undefined) {
      normalized.desired_qty = normalized.quantity;
    }
    if (normalized.confidence !== undefined && normalized.confidence_score === undefined) {
      normalized.confidence_score = normalized.confidence;
    }
    if (normalized.desired_by !== undefined && normalized.needed_by === undefined) {
      normalized.needed_by = normalized.desired_by;
    }
  }
  if (table === 'webhook_endpoints') {
    if (normalized.secret !== undefined && normalized.secret_encrypted === undefined) {
      normalized.secret_encrypted = normalized.secret;
    }
  }
  return normalized;
}

function buildTenantClause(
  table: string,
  meta: TableSchemaMeta,
  scope: MysqlAuthScope,
  params: unknown[],
  aliasPrefix = '',
): string | null {
  if (scope.kind === 'admin') return null;
  if (scope.kind !== 'user') return '1 = 0';

  const colRef = (col: string) => `${aliasPrefix}${quoteId(col)}`;
  switch (meta.tenantScope.kind) {
    case 'account':
      params.push(scope.accountId);
      return `${colRef(meta.tenantScope.column)} = ?`;
    case 'id':
      params.push(scope.accountId);
      return `${colRef('id')} = ?`;
    case 'user':
      params.push(scope.userId);
      return `${colRef(meta.tenantScope.column)} = ?`;
    case 'via_contact':
      params.push(scope.accountId);
      return `EXISTS (SELECT 1 FROM \`contacts\` _tc WHERE _tc.\`id\` = ${colRef('contact_id')} AND _tc.\`account_id\` = ?)`;
    case 'via_flow':
      params.push(scope.accountId);
      return `EXISTS (SELECT 1 FROM \`flows\` _tf WHERE _tf.\`id\` = ${colRef('flow_id')} AND _tf.\`account_id\` = ?)`;
    case 'via_broadcast':
      params.push(scope.accountId);
      return `EXISTS (SELECT 1 FROM \`broadcasts\` _tb WHERE _tb.\`id\` = ${colRef('broadcast_id')} AND _tb.\`account_id\` = ?)`;
    case 'via_automation':
      params.push(scope.accountId);
      return `EXISTS (SELECT 1 FROM \`automations\` _ta WHERE _ta.\`id\` = ${colRef('automation_id')} AND _ta.\`account_id\` = ?)`;
    case 'via_pipeline':
      params.push(scope.accountId);
      return `EXISTS (SELECT 1 FROM \`pipelines\` _tp WHERE _tp.\`id\` = ${colRef('pipeline_id')} AND _tp.\`account_id\` = ?)`;
    case 'via_message':
      params.push(scope.accountId);
      return `EXISTS (SELECT 1 FROM \`conversations\` _tm WHERE _tm.\`id\` = ${colRef('conversation_id')} AND _tm.\`account_id\` = ?)`;
    case 'via_flow_run':
      params.push(scope.accountId);
      return `EXISTS (SELECT 1 FROM \`flow_runs\` _tfr WHERE _tfr.\`id\` = ${colRef('flow_run_id')} AND _tfr.\`account_id\` = ?)`;
    case 'none':
      return '1 = 0';
    default:
      void table;
      return '1 = 0';
  }
}

function splitTopLevelClauses(inner: string): string[] {
  const clauses: string[] = [];
  let depth = 0;
  let inQuotes = false;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '"' && inner[i - 1] !== '\\') {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const part = inner.slice(start, i).trim();
      if (part) clauses.push(part);
      start = i + 1;
    }
  }
  const tail = inner.slice(start).trim();
  if (tail) clauses.push(tail);
  return clauses;
}

function parseFilterVal(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function coerceConditionScalar(col: string, rawVal: string, meta: TableSchemaMeta): unknown {
  if (meta.boolColumns.has(col)) {
    return sqlBool(rawVal === 'true' || rawVal === '1');
  }
  if (meta.dateColumns.has(col) || isIsoLike(rawVal)) {
    return toMysqlDatetime(rawVal) ?? rawVal;
  }
  return rawVal;
}

function buildConditionSql(
  col: string,
  expr: string,
  meta: TableSchemaMeta,
  params: unknown[],
): string {
  if (!meta.columns.includes(col)) {
    return '1 = 1';
  }
  const qCol = quoteId(col);
  const isPg = getSqlDialect() === 'postgres';
  const trueLit = isPg ? 'TRUE' : '1';
  const falseLit = isPg ? 'FALSE' : '0';

  if (expr.startsWith('not.')) {
    const inner = expr.slice(4);
    if (inner === 'is.null') return `${qCol} IS NOT NULL`;
    if (inner === 'is.true') return `(${qCol} IS NULL OR ${qCol} <> ${trueLit})`;
    if (inner === 'is.false') return `(${qCol} IS NULL OR ${qCol} <> ${falseLit})`;
    const innerSql = buildConditionSql(col, inner, meta, params);
    return `NOT (${innerSql})`;
  }

  if (expr === 'is.null') return `${qCol} IS NULL`;
  if (expr === 'is.true') return `${qCol} = ${trueLit}`;
  if (expr === 'is.false') return `${qCol} = ${falseLit}`;

  if (expr.startsWith('eq.')) {
    const val = parseFilterVal(expr.slice(3));
    params.push(coerceConditionScalar(col, val, meta));
    return `${qCol} = ?`;
  }
  if (expr.startsWith('neq.')) {
    const val = parseFilterVal(expr.slice(4));
    params.push(coerceConditionScalar(col, val, meta));
    return `(${qCol} IS NULL OR ${qCol} <> ?)`;
  }
  if (expr.startsWith('gt.') || expr.startsWith('gte.') || expr.startsWith('lt.') || expr.startsWith('lte.')) {
    const dotIdx = expr.indexOf('.');
    const op = expr.slice(0, dotIdx);
    const val = parseFilterVal(expr.slice(dotIdx + 1));
    const sqlOp = op === 'gt' ? '>' : op === 'gte' ? '>=' : op === 'lt' ? '<' : '<=';
    params.push(coerceConditionScalar(col, val, meta));
    return `${qCol} ${sqlOp} ?`;
  }
  if (expr.startsWith('in.(') && expr.endsWith(')')) {
    const inner = expr.slice(4, -1).trim();
    if (!inner) return '1 = 0';
    const items = splitTopLevelClauses(inner).map((s) =>
      coerceConditionScalar(col, parseFilterVal(s.replace(/^"|"$/g, '')), meta),
    );
    if (items.length === 0) return '1 = 0';
    params.push(...items);
    return `${qCol} IN (${items.map(() => '?').join(', ')})`;
  }
  if (expr.startsWith('ilike.') || expr.startsWith('like.')) {
    const prefixLen = expr.startsWith('ilike.') ? 6 : 5;
    const raw = parseFilterVal(expr.slice(prefixLen)).replace(/\*/g, '%');
    if (expr.startsWith('ilike.')) {
      if (isPg) {
        params.push(raw);
        return `CAST(${qCol} AS TEXT) ILIKE ?`;
      }
      params.push(raw.toLowerCase());
      return `LOWER(${qCol}) LIKE ?`;
    }
    params.push(raw);
    return isPg ? `CAST(${qCol} AS TEXT) LIKE ?` : `${qCol} LIKE ?`;
  }

  return '1 = 1';
}

function buildFilterExprSql(
  expr: string,
  meta: TableSchemaMeta,
  params: unknown[],
): string {
  const trimmed = expr.trim();
  if (!trimmed) return '1 = 1';
  if (trimmed.startsWith('and(') && trimmed.endsWith(')')) {
    const parts = splitTopLevelClauses(trimmed.slice(4, -1)).map((c) => buildFilterExprSql(c, meta, params));
    return parts.length > 0 ? `(${parts.join(' AND ')})` : '1 = 1';
  }
  if (trimmed.startsWith('or(') && trimmed.endsWith(')')) {
    const parts = splitTopLevelClauses(trimmed.slice(3, -1)).map((c) => buildFilterExprSql(c, meta, params));
    return parts.length > 0 ? `(${parts.join(' OR ')})` : '1 = 1';
  }
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx === -1) return '1 = 1';
  const col = trimmed.slice(0, dotIdx);
  const cond = trimmed.slice(dotIdx + 1);
  return buildConditionSql(col, cond, meta, params);
}

function buildWhereFromSearchParams(
  table: string,
  meta: TableSchemaMeta,
  searchParams: URLSearchParams,
  scope: MysqlAuthScope,
): { whereSql: string; params: unknown[] } {
  const ignored = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);
  const parts: string[] = [];
  const params: unknown[] = [];

  const tenantSql = buildTenantClause(table, meta, scope, params);
  if (tenantSql) parts.push(tenantSql);

  for (const [key, val] of searchParams.entries()) {
    if (ignored.has(key)) continue;
    if ((key === 'or' || key === 'and') && val.startsWith('(') && val.endsWith(')')) {
      const subClauses = splitTopLevelClauses(val.slice(1, -1)).map((c) =>
        buildFilterExprSql(c, meta, params),
      );
      if (subClauses.length > 0) {
        parts.push(`(${subClauses.join(key === 'or' ? ' OR ' : ' AND ')})`);
      }
      continue;
    }
    parts.push(buildConditionSql(key, val, meta, params));
  }

  return {
    whereSql: parts.length > 0 ? parts.join(' AND ') : '1 = 1',
    params,
  };
}

function resolveSelectColumns(selectExpr: string, meta: TableSchemaMeta): string {
  const trimmed = selectExpr.trim();
  if (!trimmed || trimmed === '*') {
    return '*';
  }
  const clauses = splitTopLevelClauses(trimmed);
  const colSet = new Set<string>();
  const ensureCol = (col: string) => {
    if (meta.columns.includes(col)) colSet.add(col);
  };

  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause) continue;
    if (clause === '*') {
      return '*';
    }
    if (clause.includes('(')) {
      ensureCol('id');
      const lower = clause.toLowerCase();
      if (lower.startsWith('contact')) ensureCol('contact_id');
      if (lower.startsWith('conversation')) ensureCol('conversation_id');
      if (lower.startsWith('stage')) ensureCol('stage_id');
      if (lower.startsWith('assignee')) ensureCol('assigned_to');
      if (lower.startsWith('lead')) ensureCol('lead_id');
      if (lower.startsWith('automation')) ensureCol('automation_id');
      if (lower.startsWith('tag')) ensureCol('tag_id');
      if (lower.startsWith('company')) ensureCol('company_id');
      if (lower.startsWith('product')) ensureCol('product_id');
      if (lower.startsWith('requirement')) ensureCol('requirement_id');
      continue;
    }
    if (meta.columns.includes(clause)) {
      colSet.add(clause);
    }
  }

  if (colSet.size === 0) return '*';
  return [...colSet].map(quoteId).join(', ');
}

async function fetchByIdsMap(
  table: string,
  ids: string[],
  idColumn = 'id',
  scope?: MysqlAuthScope,
): Promise<Map<string, Record<string, unknown>>> {
  const map = new Map<string, Record<string, unknown>>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return map;
  const pool = getSqlPool();
  const placeholders = unique.map(() => '?').join(', ');
  const whereParts = [`${quoteId(idColumn)} IN (${placeholders})`];
  const params: unknown[] = [...unique];

  const meta = MYSQL_TABLE_SCHEMAS[table];
  if (scope && meta && scope.kind === 'user') {
    const tenantSql = buildTenantClause(table, meta, scope, params);
    if (tenantSql) whereParts.push(tenantSql);
  }

  const [rows] = await pool.query<SqlRow>(
    `SELECT * FROM ${quoteId(table)} WHERE ${whereParts.join(' AND ')}`,
    params,
  );
  for (const r of rows) {
    const norm = normalizeReadRow(table, r as Record<string, unknown>, scope);
    const k = norm[idColumn];
    if (k !== null && k !== undefined) map.set(String(k), norm);
  }
  return map;
}

async function enrichMysqlRows(
  table: string,
  rows: Record<string, unknown>[],
  selectExpr: string,
  scope?: MysqlAuthScope,
): Promise<Record<string, unknown>[]> {
  if (rows.length === 0) return rows;
  const pool = getSqlPool();
  const trimmedSelect = selectExpr.trim();
  const wantsWildcard = !trimmedSelect || trimmedSelect === '*';
  const hasParen = trimmedSelect.includes('(');
  const needsRelationHints =
    hasParen ||
    (wantsWildcard &&
      (table === 'conversations' ||
        table === 'lead_signals' ||
        table === 'deals' ||
        table === 'customer_requirements' ||
        table === 'recovery_opportunities' ||
        table === 'after_sales_records'));

  if (!needsRelationHints) return rows;

  const cloned = rows.map((r) => ({ ...r }));
  const tasks: Array<Promise<void>> = [];

  // Contact hydration
  if (
    selectExpr.includes('contact') ||
    (wantsWildcard &&
      (table === 'conversations' ||
        table === 'lead_signals' ||
        table === 'deals' ||
        table === 'customer_requirements' ||
        table === 'recovery_opportunities' ||
        table === 'after_sales_records'))
  ) {
    const contactIds = cloned.map((r) => String(r.contact_id ?? '')).filter(Boolean);
    if (contactIds.length > 0) {
      tasks.push(
        (async () => {
          const contactMap = await fetchByIdsMap('contacts', contactIds, 'id', scope);
          const ownedContactIds = [...contactMap.keys()];
          const contactTagsByContact = new Map<
            string,
            { tags: Record<string, unknown>[]; links: Record<string, unknown>[] }
          >();
          if (
            (selectExpr.includes('contact_tags') || selectExpr.includes('tags')) &&
            ownedContactIds.length > 0
          ) {
            const placeholders = ownedContactIds.map(() => '?').join(', ');
            const tagWhere = scope?.kind === 'user' ? ' AND c.account_id = ?' : '';
            const tagParams: unknown[] = [...ownedContactIds];
            if (scope?.kind === 'user') tagParams.push(scope.accountId);
            const [ctRows] = await pool.query<SqlRow>(
              `SELECT ct.*, t.id AS _tag_id, t.name AS _tag_name, t.color AS _tag_color, t.account_id AS _tag_account_id
               FROM contact_tags ct
               JOIN contacts c ON c.id = ct.contact_id
               LEFT JOIN tags t ON t.id = ct.tag_id
               WHERE ct.contact_id IN (${placeholders})${tagWhere}`,
              tagParams,
            );
            for (const r of ctRows) {
              const cid = String(r.contact_id);
              if (!contactTagsByContact.has(cid)) {
                contactTagsByContact.set(cid, { tags: [], links: [] });
              }
              const entry = contactTagsByContact.get(cid)!;
              const tagObj = r._tag_id
                ? {
                    id: r._tag_id,
                    name: r._tag_name,
                    color: r._tag_color,
                    account_id: r._tag_account_id,
                  }
                : null;
              if (tagObj) entry.tags.push(tagObj);
              entry.links.push({
                id: r.id,
                contact_id: r.contact_id,
                tag_id: r.tag_id,
                tag: tagObj,
                tags: tagObj,
              });
            }
          }
          for (const r of cloned) {
            if (r.contact_id && !r.contact) {
              const c = contactMap.get(String(r.contact_id));
              if (c) {
                const ctInfo = contactTagsByContact.get(String(r.contact_id));
                r.contact = ctInfo
                  ? { ...c, tags: ctInfo.tags, contact_tags: ctInfo.links }
                  : { ...c };
              }
            }
          }
        })(),
      );
    }
  }

  // Contacts table itself asking for tags / contact_tags
  if (table === 'contacts' && (selectExpr.includes('tags') || selectExpr.includes('contact_tags'))) {
    const contactIds = cloned.map((r) => String(r.id ?? '')).filter(Boolean);
    if (contactIds.length > 0) {
      tasks.push(
        (async () => {
          const placeholders = contactIds.map(() => '?').join(', ');
          const acctFilter = scope?.kind === 'user' ? ' AND c.account_id = ?' : '';
          const params: unknown[] = [...contactIds];
          if (scope?.kind === 'user') params.push(scope.accountId);
          const [ctRows] = await pool.query<SqlRow>(
            `SELECT ct.*, t.id AS _tag_id, t.name AS _tag_name, t.color AS _tag_color, t.account_id AS _tag_account_id
             FROM contact_tags ct
             JOIN contacts c ON c.id = ct.contact_id
             LEFT JOIN tags t ON t.id = ct.tag_id
             WHERE ct.contact_id IN (${placeholders})${acctFilter}`,
            params,
          );
          const map = new Map<
            string,
            { tags: Record<string, unknown>[]; links: Record<string, unknown>[] }
          >();
          for (const r of ctRows) {
            const cid = String(r.contact_id);
            if (!map.has(cid)) map.set(cid, { tags: [], links: [] });
            const entry = map.get(cid)!;
            const tagObj = r._tag_id
              ? {
                  id: r._tag_id,
                  name: r._tag_name,
                  color: r._tag_color,
                  account_id: r._tag_account_id,
                }
              : null;
            if (tagObj) entry.tags.push(tagObj);
            entry.links.push({
              id: r.id,
              contact_id: r.contact_id,
              tag_id: r.tag_id,
              tag: tagObj,
              tags: tagObj,
            });
          }
          for (const r of cloned) {
            const info = map.get(String(r.id)) ?? { tags: [], links: [] };
            r.tags = info.tags;
            r.contact_tags = info.links;
          }
        })(),
      );
    }
  }

  // Conversation hydration
  if (selectExpr.includes('conversation') || (wantsWildcard && table === 'lead_signals')) {
    const convIds = cloned.map((r) => String(r.conversation_id ?? '')).filter(Boolean);
    if (convIds.length > 0) {
      tasks.push(
        (async () => {
          const convMap = await fetchByIdsMap('conversations', convIds, 'id', scope);
          const nestedContactIds = [...convMap.values()]
            .map((c) => String(c.contact_id ?? ''))
            .filter(Boolean);
          const nestedContacts =
            nestedContactIds.length > 0 && selectExpr.includes('contacts')
              ? await fetchByIdsMap('contacts', nestedContactIds, 'id', scope)
              : new Map();
          for (const r of cloned) {
            if (r.conversation_id) {
              const conv = convMap.get(String(r.conversation_id));
              if (conv) {
                const cObj = conv.contact_id
                  ? nestedContacts.get(String(conv.contact_id)) ?? null
                  : null;
                if (!r.conversation) r.conversation = { ...conv };
                if (selectExpr.includes('conversations') && !r.conversations) {
                  r.conversations = { ...conv, contacts: cObj ? { ...cObj } : null };
                }
              }
            }
          }
        })(),
      );
    }
  }

  if (table === 'automation_logs' && selectExpr.includes('automation')) {
    const autoIds = cloned.map((r) => String(r.automation_id ?? '')).filter(Boolean);
    if (autoIds.length > 0) {
      tasks.push(
        (async () => {
          const autoMap = await fetchByIdsMap('automations', autoIds, 'id', scope);
          for (const r of cloned) {
            if (r.automation_id && !r.automation) {
              const a = autoMap.get(String(r.automation_id));
              if (a) r.automation = a;
            }
          }
        })(),
      );
    }
  }

  if (table === 'deals') {
    if (selectExpr.includes('stage') || wantsWildcard) {
      const stageIds = cloned.map((r) => String(r.stage_id ?? '')).filter(Boolean);
      if (stageIds.length > 0) {
        tasks.push(
          (async () => {
            const stageMap = await fetchByIdsMap('pipeline_stages', stageIds, 'id', scope);
            for (const r of cloned) {
              if (r.stage_id && !r.stage) {
                const st = stageMap.get(String(r.stage_id));
                if (st) r.stage = st;
              }
            }
          })(),
        );
      }
    }
    if (selectExpr.includes('assignee') || wantsWildcard) {
      const userIds = cloned.map((r) => String(r.assigned_to ?? '')).filter(Boolean);
      if (userIds.length > 0) {
        tasks.push(
          (async () => {
            const profMap = await fetchByIdsMap('profiles', userIds, 'user_id', scope);
            for (const r of cloned) {
              if (r.assigned_to && !r.assignee) {
                const p = profMap.get(String(r.assigned_to));
                if (p) r.assignee = p;
              }
            }
          })(),
        );
      }
    }
  }

  if (table === 'leads' && selectExpr.includes('assignee')) {
    const userIds = cloned.map((r) => String(r.assigned_to ?? '')).filter(Boolean);
    if (userIds.length > 0) {
      tasks.push(
        (async () => {
          const profMap = await fetchByIdsMap('profiles', userIds, 'user_id', scope);
          for (const r of cloned) {
            if (r.assigned_to && !r.assignee) {
              const p = profMap.get(String(r.assigned_to));
              if (p) r.assignee = p;
            }
          }
        })(),
      );
    }
  }

  if (table === 'tasks' && selectExpr.includes('lead')) {
    const leadIds = cloned.map((r) => String(r.lead_id ?? '')).filter(Boolean);
    if (leadIds.length > 0) {
      tasks.push(
        (async () => {
          const leadMap = await fetchByIdsMap('leads', leadIds, 'id', scope);
          for (const r of cloned) {
            if (r.lead_id && !r.lead) {
              const l = leadMap.get(String(r.lead_id));
              if (l) r.lead = l;
            }
          }
        })(),
      );
    }
  }

  if (table === 'contact_tags' && selectExpr.includes('tags')) {
    const tagIds = cloned.map((r) => String(r.tag_id ?? '')).filter(Boolean);
    if (tagIds.length > 0) {
      tasks.push(
        (async () => {
          const tagMap = await fetchByIdsMap('tags', tagIds, 'id', scope);
          for (const r of cloned) {
            const t = r.tag_id ? tagMap.get(String(r.tag_id)) ?? null : null;
            r.tags = t;
            r.tag = t;
          }
        })(),
      );
    }
  }

  if (table === 'pipelines' && selectExpr.includes('pipeline_stages')) {
    const pIds = cloned.map((r) => String(r.id ?? '')).filter(Boolean);
    if (pIds.length > 0) {
      tasks.push(
        (async () => {
          const placeholders = pIds.map(() => '?').join(', ');
          const acctFilter =
            scope?.kind === 'user'
              ? ' AND EXISTS (SELECT 1 FROM pipelines _p WHERE _p.id = pipeline_stages.pipeline_id AND _p.account_id = ?)'
              : '';
          const params: unknown[] = [...pIds];
          if (scope?.kind === 'user') params.push(scope.accountId);
          const [stageRows] = await pool.query<SqlRow>(
            `SELECT * FROM pipeline_stages WHERE pipeline_id IN (${placeholders})${acctFilter} ORDER BY position ASC`,
            params,
          );
          const byPipe = new Map<string, Record<string, unknown>[]>();
          for (const s of stageRows) {
            const pid = String(s.pipeline_id);
            if (!byPipe.has(pid)) byPipe.set(pid, []);
            byPipe
              .get(pid)!
              .push(normalizeReadRow('pipeline_stages', s as Record<string, unknown>, scope));
          }
          for (const r of cloned) {
            r.pipeline_stages = byPipe.get(String(r.id)) ?? [];
          }
        })(),
      );
    }
  }

  if (
    table === 'customer_requirements' ||
    table === 'recovery_opportunities' ||
    table === 'after_sales_records'
  ) {
    const wantsCompany = wantsWildcard || selectExpr.includes('company');
    const wantsProduct = wantsWildcard || selectExpr.includes('product');
    const wantsReq =
      table === 'recovery_opportunities' && (wantsWildcard || selectExpr.includes('requirement'));

    if (wantsCompany) {
      const compIds = cloned.map((r) => String(r.company_id ?? '')).filter(Boolean);
      if (compIds.length > 0) {
        tasks.push(
          (async () => {
            const compMap = await fetchByIdsMap('companies', compIds, 'id', scope);
            for (const r of cloned) {
              if (r.company_id && !r.company) {
                const comp = compMap.get(String(r.company_id));
                if (comp) r.company = comp;
              }
            }
          })(),
        );
      }
    }

    if (wantsProduct) {
      const prodIds = cloned.map((r) => String(r.product_id ?? '')).filter(Boolean);
      if (prodIds.length > 0) {
        tasks.push(
          (async () => {
            const prodMap = await fetchByIdsMap('products', prodIds, 'id', scope);
            for (const r of cloned) {
              if (r.product_id && !r.product) {
                const prod = prodMap.get(String(r.product_id));
                if (prod) r.product = prod;
              }
            }
          })(),
        );
      }
    }

    if (wantsReq) {
      const reqIds = cloned.map((r) => String(r.requirement_id ?? '')).filter(Boolean);
      if (reqIds.length > 0) {
        tasks.push(
          (async () => {
            const reqMap = await fetchByIdsMap('customer_requirements', reqIds, 'id', scope);
            for (const r of cloned) {
              if (r.requirement_id && !r.requirement) {
                const req = reqMap.get(String(r.requirement_id));
                if (req) r.requirement = req;
              }
            }
          })(),
        );
      }
    }
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }

  return cloned;
}

async function syncMysqlBroadcastCounts(broadcastIds: Iterable<string>): Promise<void> {
  const unique = [...new Set([...broadcastIds].filter(Boolean))];
  if (unique.length === 0) return;
  const pool = getSqlPool();
  for (const bid of unique) {
    const [rows] = await pool.query<SqlRow>(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status IN ('sent','delivered','read') THEN 1 ELSE 0 END) AS sent_cnt,
         SUM(CASE WHEN status IN ('delivered','read') THEN 1 ELSE 0 END) AS deliv_cnt,
         SUM(CASE WHEN status = 'read' THEN 1 ELSE 0 END) AS read_cnt,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_cnt,
         SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) AS replied_cnt
       FROM broadcast_recipients WHERE broadcast_id = ?`,
      [bid],
    );
    const stats = rows[0];
    if (!stats) continue;
    await pool.query(
      `UPDATE broadcasts
       SET total_recipients = CASE WHEN ? > 0 THEN ? ELSE total_recipients END,
           sent_count = ?,
           delivered_count = ?,
           read_count = ?,
           failed_count = ?,
           replied_count = ?
       WHERE id = ?`,
      [
        Number(stats.total ?? 0),
        Number(stats.total ?? 0),
        Number(stats.sent_cnt ?? 0),
        Number(stats.deliv_cnt ?? 0),
        Number(stats.read_cnt ?? 0),
        Number(stats.failed_cnt ?? 0),
        Number(stats.replied_cnt ?? 0),
        bid,
      ],
    );
  }
}

export async function handleMysqlSupabaseRequest(
  req: MysqlRequestPayload,
  scope: MysqlAuthScope,
): Promise<MysqlResponsePayload> {
  try {
    const parsedUrl = new URL(req.url, 'https://mysql.local');
    const pathname = parsedUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();
    const headersLower: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers ?? {})) {
      headersLower[k.toLowerCase()] = String(v);
    }
    const accept = headersLower['accept'] || '';
    const prefer = headersLower['prefer'] || '';
    const wantsObject = accept.includes('vnd.pgrst.object+json');
    const wantsCount = prefer.includes('count=exact');

    let parsedBody: unknown = req.body;
    if (typeof parsedBody === 'string' && parsedBody.trim()) {
      try {
        parsedBody = JSON.parse(parsedBody) as unknown;
      } catch {
        // leave raw
      }
    }

    // RPC routes
    if (pathname.includes('/rest/v1/rpc/')) {
      const rpcName = pathname.split('/rest/v1/rpc/')[1]?.split('?')[0] ?? '';
      const rpcObj =
        parsedBody && typeof parsedBody === 'object'
          ? (parsedBody as Record<string, unknown>)
          : {};
      const rpcResult = await executeMysqlRpc(rpcName, rpcObj, scope);
      return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: rpcResult,
      };
    }

    const restIdx = pathname.indexOf('/rest/v1/');
    const tableName = restIdx !== -1 ? pathname.slice(restIdx + '/rest/v1/'.length).split('/')[0] : '';
    if (!tableName) {
      return { status: 200, headers: { 'content-type': 'application/json' }, body: [] };
    }

    const meta = MYSQL_TABLE_SCHEMAS[tableName];
    if (!meta) {
      return {
        status: 404,
        headers: { 'content-type': 'application/json' },
        body: { message: `Unknown table: ${tableName}`, code: '42P01' },
      };
    }

    if (scope.kind === 'public') {
      return {
        status: 401,
        headers: { 'content-type': 'application/json' },
        body: { message: 'Authentication required', code: '42501' },
      };
    }

    if (scope.kind === 'user' && meta.blockedForClient) {
      return {
        status: 403,
        headers: { 'content-type': 'application/json' },
        body: { message: 'Access to internal table is forbidden', code: '42501' },
      };
    }

    if (method !== 'GET' && method !== 'HEAD' && scope.kind === 'user') {
      if (!meta.clientWritable) {
        return {
          status: 403,
          headers: { 'content-type': 'application/json' },
          body: { message: 'Table is read-only for clients', code: '42501' },
        };
      }
      if (meta.adminOnlyWrite && scope.role !== 'owner' && scope.role !== 'admin') {
        return {
          status: 403,
          headers: { 'content-type': 'application/json' },
          body: { message: 'Admin privileges required', code: '42501' },
        };
      }
      const viewerAllowedSelfTables = new Set(['profiles', 'notifications', 'member_presence']);
      if (scope.role === 'viewer' && !viewerAllowedSelfTables.has(tableName)) {
        return {
          status: 403,
          headers: { 'content-type': 'application/json' },
          body: { message: 'Viewers cannot modify workspace data', code: '42501' },
        };
      }
    }

    await ensureSqlSchema();
    const selectExpr = parsedUrl.searchParams.get('select') ?? '*';
    const pool = getSqlPool();

    if (method === 'GET' || method === 'HEAD') {
      const { whereSql, params } = buildWhereFromSearchParams(
        tableName,
        meta,
        parsedUrl.searchParams,
        scope,
      );

      let orderSql = '';
      const orderParam = parsedUrl.searchParams.get('order');
      if (orderParam) {
        const orderClauses: string[] = [];
        for (const part of orderParam.split(',')) {
          const [colRaw, dirRaw] = part.trim().split('.');
          const col = colRaw?.trim();
          if (col && meta.columns.includes(col)) {
            const desc = dirRaw?.startsWith('desc') ?? false;
            orderClauses.push(`${quoteId(col)} ${desc ? 'DESC' : 'ASC'}`);
          }
        }
        if (orderClauses.length > 0) {
          orderSql = ` ORDER BY ${orderClauses.join(', ')}`;
        }
      }

      let limitNum: number | null = null;
      let offsetNum = 0;
      const offsetParam = Number(parsedUrl.searchParams.get('offset') ?? '0');
      const limitParam = parsedUrl.searchParams.get('limit');
      const rangeHeader = headersLower['range'];
      if (limitParam !== null && Number.isFinite(Number(limitParam))) {
        limitNum = Math.max(0, Number(limitParam));
        offsetNum = Number.isFinite(offsetParam) ? Math.max(0, offsetParam) : 0;
      } else if (offsetParam > 0) {
        offsetNum = Math.max(0, offsetParam);
        limitNum = 1000;
      } else if (rangeHeader) {
        const m = rangeHeader.match(/^(\d+)-(\d+)$/);
        if (m) {
          const start = Number(m[1]);
          const end = Number(m[2]);
          if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
            offsetNum = start;
            limitNum = end - start + 1;
          }
        }
      }

      let totalCount: number | null = null;
      if (wantsCount || rangeHeader || method === 'HEAD') {
        const [cntRows] = await pool.query<SqlRow>(
          `SELECT COUNT(*) AS cnt FROM ${quoteId(tableName)} WHERE ${whereSql}`,
          params,
        );
        totalCount = Number(cntRows[0]?.cnt ?? 0);
      }

      const responseHeaders: Record<string, string> = { 'content-type': 'application/json' };
      if (method === 'HEAD') {
        responseHeaders['content-range'] =
          totalCount === 0 ? '*/0' : `0-0/${totalCount ?? 0}`;
        return { status: 200, headers: responseHeaders, body: null };
      }

      const selectColsSql = resolveSelectColumns(selectExpr, meta);
      const limitSql =
        limitNum !== null ? ` LIMIT ${limitNum} OFFSET ${offsetNum}` : ' LIMIT 1000';
      const [rawRows] = await pool.query<SqlRow>(
        `SELECT ${selectColsSql} FROM ${quoteId(tableName)} WHERE ${whereSql}${orderSql}${limitSql}`,
        params,
      );

      const normalized = rawRows.map((r) =>
        normalizeReadRow(tableName, r as Record<string, unknown>, scope),
      );
      const enriched = await enrichMysqlRows(tableName, normalized, selectExpr, scope);

      if (wantsCount || rangeHeader) {
        const countVal = totalCount ?? enriched.length;
        responseHeaders['content-range'] =
          countVal === 0 ? '*/0' : `0-${Math.max(0, enriched.length - 1)}/${countVal}`;
      }

      return {
        status: 200,
        headers: responseHeaders,
        body: wantsObject ? (enriched[0] ?? null) : enriched,
      };
    }

    // Write operations proceed below with guards already verified.

    if (method === 'POST') {
      const incomingRaw = Array.isArray(parsedBody) ? parsedBody : parsedBody ? [parsedBody] : [];
      const incoming = incomingRaw.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
      const onConflict = parsedUrl.searchParams.get('on_conflict');
      const isUpsert = prefer.includes('resolution=merge-duplicates') || Boolean(onConflict);
      const conflictCols = onConflict
        ? onConflict.split(',').map((c) => c.trim()).filter((c) => meta.columns.includes(c))
        : ['id'];

      const savedRows: Record<string, unknown>[] = [];
      const affectedBroadcastIds = new Set<string>();
      const nowIso = new Date().toISOString();

      for (const rawItem of incoming) {
        const item = normalizeWriteItem(tableName, rawItem, nowIso);
        stripForbiddenClientWriteFields(tableName, item, scope);
        if (scope.kind === 'user') {
          if (meta.tenantScope.kind === 'account') {
            item[meta.tenantScope.column] = scope.accountId;
          }
          if (meta.tenantScope.kind === 'via_message') {
            const convId = typeof item.conversation_id === 'string' ? item.conversation_id.trim() : '';
            if (!convId) {
              throw new MysqlRpcError('conversation_id is required', '23502', 400);
            }
            const [ownedConv] = await pool.query<SqlRow>(
              `SELECT \`id\` FROM \`conversations\` WHERE \`id\` = ? AND \`account_id\` = ? LIMIT 1`,
              [convId, scope.accountId],
            );
            if (ownedConv.length === 0) {
              throw new MysqlRpcError('Conversation not found in workspace', '42501', 403);
            }
            if (meta.columns.includes('account_id')) {
              item.account_id = scope.accountId;
            }
          }
          if (tableName === 'profiles') {
            item.user_id = scope.userId;
            delete item.account_id;
            delete item.account_role;
            delete item.role;
          }
          if (tableName === 'member_presence') {
            item.user_id = scope.userId;
          }
        }

        if (isUpsert && conflictCols.length > 0 && conflictCols.every((c) => item[c] !== undefined)) {
          const checkParts: string[] = [];
          const checkParams: unknown[] = [];
          const tenantCond = buildTenantClause(tableName, meta, scope, checkParams);
          if (tenantCond) checkParts.push(tenantCond);
          for (const cc of conflictCols) {
            checkParts.push(`${quoteId(cc)} = ?`);
            checkParams.push(serializeWriteValue(tableName, cc, item[cc], meta));
          }
          const [existing] = await pool.query<SqlRow>(
            `SELECT * FROM ${quoteId(tableName)} WHERE ${checkParts.join(' AND ')} LIMIT 1`,
            checkParams,
          );
          if (existing.length > 0) {
            const targetId = String(existing[0].id);
            const setCols: string[] = [];
            const setVals: unknown[] = [];
            const patchItem = { ...item, updated_at: nowIso };
            for (const [k, v] of Object.entries(patchItem)) {
              if (!meta.columns.includes(k) || k === 'id' || k === 'created_at') continue;
              const ser = serializeWriteValue(tableName, k, v, meta);
              if (ser !== undefined) {
                setCols.push(`${quoteId(k)} = ?`);
                setVals.push(ser);
              }
            }
            if (setCols.length > 0) {
              await pool.query(
                `UPDATE ${quoteId(tableName)} SET ${setCols.join(', ')} WHERE \`id\` = ?`,
                [...setVals, targetId],
              );
            }
            const [reloaded] = await pool.query<SqlRow>(
              `SELECT * FROM ${quoteId(tableName)} WHERE \`id\` = ? LIMIT 1`,
              [targetId],
            );
            if (reloaded[0]) {
              const norm = normalizeReadRow(tableName, reloaded[0] as Record<string, unknown>, scope);
              if (tableName === 'broadcast_recipients' && norm.broadcast_id) {
                affectedBroadcastIds.add(String(norm.broadcast_id));
              }
              savedRows.push(norm);
            }
            continue;
          }
        }

        const insertObj: Record<string, unknown> = { ...item };
        if (meta.columns.includes('id') && (!insertObj.id || typeof insertObj.id !== 'string')) {
          insertObj.id = crypto.randomUUID();
        }
        if (meta.columns.includes('created_at') && !insertObj.created_at) {
          insertObj.created_at = nowIso;
        }
        if (meta.columns.includes('updated_at') && !insertObj.updated_at) {
          insertObj.updated_at = nowIso;
        }

        const colsToInsert: string[] = [];
        const valsToInsert: unknown[] = [];
        for (const [k, v] of Object.entries(insertObj)) {
          if (!meta.columns.includes(k)) continue;
          const ser = serializeWriteValue(tableName, k, v, meta);
          if (ser !== undefined) {
            colsToInsert.push(k);
            valsToInsert.push(ser);
          }
        }

        if (colsToInsert.length > 0) {
          await pool.query(
            `INSERT INTO ${quoteId(tableName)} (${colsToInsert.map(quoteId).join(', ')}) VALUES (${colsToInsert.map(() => '?').join(', ')})`,
            valsToInsert,
          );
          if (insertObj.id) {
            const [reloaded] = await pool.query<SqlRow>(
              `SELECT * FROM ${quoteId(tableName)} WHERE \`id\` = ? LIMIT 1`,
              [insertObj.id],
            );
            if (reloaded[0]) {
              const norm = normalizeReadRow(tableName, reloaded[0] as Record<string, unknown>, scope);
              if (tableName === 'broadcast_recipients' && norm.broadcast_id) {
                affectedBroadcastIds.add(String(norm.broadcast_id));
              }
              savedRows.push(norm);
            }
          }
        }
      }

      if (tableName === 'broadcast_recipients' && affectedBroadcastIds.size > 0) {
        await syncMysqlBroadcastCounts(affectedBroadcastIds);
      }

      const enriched = await enrichMysqlRows(tableName, savedRows, selectExpr, scope);
      return {
        status: 201,
        headers: { 'content-type': 'application/json' },
        body: wantsObject ? (enriched[0] ?? null) : enriched,
      };
    }

    if (method === 'PATCH') {
      const nowIso = new Date().toISOString();
      const rawPatch =
        parsedBody && typeof parsedBody === 'object' ? (parsedBody as Record<string, unknown>) : {};
      const patchObj = normalizeWriteItem(tableName, rawPatch, nowIso);
      stripForbiddenClientWriteFields(tableName, patchObj, scope);
      if (scope.kind === 'user' && tableName === 'profiles') {
        delete patchObj.account_id;
        delete patchObj.account_role;
        delete patchObj.role;
        delete patchObj.user_id;
        // Users can only update their own profile via client
        parsedUrl.searchParams.set('user_id', `eq.${scope.userId}`);
      }
      if (scope.kind === 'user' && tableName === 'member_presence') {
        delete patchObj.user_id;
        parsedUrl.searchParams.set('user_id', `eq.${scope.userId}`);
      }
      if (meta.columns.includes('updated_at')) {
        patchObj.updated_at = nowIso;
      }

      const { whereSql, params: whereParams } = buildWhereFromSearchParams(
        tableName,
        meta,
        parsedUrl.searchParams,
        scope,
      );

      const [matchedBefore] = await pool.query<SqlRow>(
        `SELECT \`id\`${tableName === 'broadcast_recipients' ? ', `broadcast_id`' : ''} FROM ${quoteId(tableName)} WHERE ${whereSql} LIMIT 1000`,
        whereParams,
      );
      if (matchedBefore.length === 0) {
        return {
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: wantsObject ? null : [],
        };
      }

      const setCols: string[] = [];
      const setVals: unknown[] = [];
      for (const [k, v] of Object.entries(patchObj)) {
        if (!meta.columns.includes(k) || k === 'id' || k === 'account_id') continue;
        const ser = serializeWriteValue(tableName, k, v, meta);
        if (ser !== undefined) {
          setCols.push(`${quoteId(k)} = ?`);
          setVals.push(ser);
        }
      }

      const matchedIds = matchedBefore.map((r) => String(r.id)).filter(Boolean);
      if (setCols.length > 0 && matchedIds.length > 0) {
        const idPlaceholders = matchedIds.map(() => '?').join(', ');
        await pool.query(
          `UPDATE ${quoteId(tableName)} SET ${setCols.join(', ')} WHERE \`id\` IN (${idPlaceholders})`,
          [...setVals, ...matchedIds],
        );
      }

      if (tableName === 'broadcast_recipients') {
        await syncMysqlBroadcastCounts(
          matchedBefore.map((r) => String(r.broadcast_id ?? '')).filter(Boolean),
        );
      }

      let updatedRows: Record<string, unknown>[] = [];
      if (matchedIds.length > 0) {
        const idPlaceholders = matchedIds.map(() => '?').join(', ');
        const [reloaded] = await pool.query<SqlRow>(
          `SELECT * FROM ${quoteId(tableName)} WHERE \`id\` IN (${idPlaceholders})`,
          matchedIds,
        );
        updatedRows = await enrichMysqlRows(
          tableName,
          reloaded.map((r) => normalizeReadRow(tableName, r as Record<string, unknown>, scope)),
          selectExpr,
          scope,
        );
      }

      return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: wantsObject ? (updatedRows[0] ?? null) : updatedRows,
      };
    }

    if (method === 'DELETE') {
      if (scope.kind === 'user' && (tableName === 'profiles' || tableName === 'member_presence')) {
        parsedUrl.searchParams.set('user_id', `eq.${scope.userId}`);
      }
      const { whereSql, params: whereParams } = buildWhereFromSearchParams(
        tableName,
        meta,
        parsedUrl.searchParams,
        scope,
      );
      const [toDelete] = await pool.query<SqlRow>(
        `SELECT * FROM ${quoteId(tableName)} WHERE ${whereSql} LIMIT 1000`,
        whereParams,
      );
      if (toDelete.length > 0) {
        const ids = toDelete.map((r) => String(r.id)).filter(Boolean);
        if (ids.length > 0) {
          const placeholders = ids.map(() => '?').join(', ');
          await pool.query(
            `DELETE FROM ${quoteId(tableName)} WHERE \`id\` IN (${placeholders})`,
            ids,
          );
        } else {
          await pool.query(`DELETE FROM ${quoteId(tableName)} WHERE ${whereSql}`, whereParams);
        }
      }

      if (tableName === 'broadcast_recipients') {
        await syncMysqlBroadcastCounts(
          toDelete.map((r) => String(r.broadcast_id ?? '')).filter(Boolean),
        );
      }

      const norm = toDelete.map((r) =>
        normalizeReadRow(tableName, r as Record<string, unknown>, scope),
      );
      return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: wantsObject ? (norm[0] ?? null) : norm,
      };
    }

    return { status: 200, headers: { 'content-type': 'application/json' }, body: [] };
  } catch (err) {
    if (err instanceof MysqlRpcError) {
      return {
        status: err.status,
        headers: { 'content-type': 'application/json' },
        body: { message: err.message, code: err.code },
      };
    }
    const msg = err instanceof Error ? err.message : 'Database query failed';
    const sqlCode = (err as { code?: string })?.code;
    const isConflict = sqlCode === 'ER_DUP_ENTRY' || sqlCode === '23505';
    return {
      status: isConflict ? 409 : 500,
      headers: { 'content-type': 'application/json' },
      body: {
        message: msg,
        code: isConflict ? '23505' : sqlCode || '50000',
      },
    };
  }
}
