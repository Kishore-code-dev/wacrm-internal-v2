import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { formatCurrency } from '@/lib/currency';
import type { GlobalSearchResult } from '@/types';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    if (!q) {
      return NextResponse.json({ results: [] as GlobalSearchResult[] });
    }

    const db = supabaseAdmin();
    const accountId = ctx.account.id;

    const [
      contactsRes,
      leadsRes,
      convsRes,
      dealsRes,
      campaignsRes,
      tasksRes,
      companiesRes,
      productsRes,
      reqsRes,
      oppsRes,
    ] = await Promise.all([
      db.from('contacts').select('id, name, phone, email, company, archived_at').eq('account_id', accountId).limit(100),
      db.from('leads').select('id, name, company, email, phone, stage, score').eq('account_id', accountId).limit(100),
      db.from('conversations').select('id, channel, status, last_message_text, contact:contacts(name, phone)').eq('account_id', accountId).limit(100),
      db.from('deals').select('id, title, value, currency, status').eq('account_id', accountId).limit(100),
      db.from('campaigns').select('id, name, channel, status').eq('account_id', accountId).limit(50),
      db.from('tasks').select('id, title, priority, status').eq('account_id', accountId).limit(100),
      db.from('companies').select('id, name, industry, location, relationship_health').eq('account_id', accountId).limit(80),
      db.from('products').select('id, name, sku, category, price_usd, currency, availability_status').eq('account_id', accountId).limit(80),
      db.from('customer_requirements').select('id, title, product_category, status').eq('account_id', accountId).limit(80),
      db.from('recovery_opportunities').select('id, match_type, match_reason, status, estimated_value_usd').eq('account_id', accountId).limit(80),
    ]);

    const results: GlobalSearchResult[] = [];

    for (const c of contactsRes.data ?? []) {
      if (c.archived_at) continue;
      const hay = `${c.name ?? ''} ${c.phone ?? ''} ${c.email ?? ''} ${c.company ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(c.id),
          type: 'contact',
          title: String(c.name || c.phone || 'Contact'),
          subtitle: [c.company, c.phone, c.email].filter(Boolean).join(' · ') || 'CRM Contact',
          badge: 'Contact',
          href: `/contacts?contactId=${c.id}`,
        });
      }
    }

    for (const co of companiesRes.data ?? []) {
      const hay = `${co.name ?? ''} ${co.industry ?? ''} ${co.location ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(co.id),
          type: 'company',
          title: String(co.name),
          subtitle: [co.industry, co.location].filter(Boolean).join(' · ') || 'Company Account',
          badge: String(co.relationship_health || 'healthy'),
          href: `/companies?companyId=${co.id}`,
        });
      }
    }

    for (const p of productsRes.data ?? []) {
      const hay = `${p.name ?? ''} ${p.sku ?? ''} ${p.category ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(p.id),
          type: 'product',
          title: String(p.name),
          subtitle: `${p.sku} · ${formatCurrency(Number(p.price_usd ?? 0), String((p as { currency?: string | null }).currency || 'INR'))}`,
          badge: String(p.availability_status || 'in_stock'),
          href: `/products?productId=${p.id}`,
        });
      }
    }

    for (const r of reqsRes.data ?? []) {
      const hay = `${r.title ?? ''} ${r.product_category ?? ''} ${r.status ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(r.id),
          type: 'requirement',
          title: String(r.title),
          subtitle: `${r.product_category} · ${String(r.status).replace(/_/g, ' ')}`,
          badge: 'Requirement',
          href: `/requirements?reqId=${r.id}`,
        });
      }
    }

    for (const opp of oppsRes.data ?? []) {
      const hay = `${opp.match_reason ?? ''} ${opp.match_type ?? ''} ${opp.status ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(opp.id),
          type: 'opportunity',
          title: `Recovery: ${String(opp.match_type).replace(/_/g, ' ')}`,
          subtitle: `${opp.match_reason}`,
          badge: formatCurrency(Number(opp.estimated_value_usd ?? 0), 'INR'),
          href: `/recovery?oppId=${opp.id}`,
        });
      }
    }

    for (const l of leadsRes.data ?? []) {
      const hay = `${l.name ?? ''} ${l.company ?? ''} ${l.email ?? ''} ${l.phone ?? ''} ${l.stage ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(l.id),
          type: 'lead',
          title: String(l.name),
          subtitle: `${l.company || 'Lead'} · Score ${l.score ?? 0}`,
          badge: String(l.stage ?? 'new'),
          href: `/leads?leadId=${l.id}`,
        });
      }
    }

    for (const cv of convsRes.data ?? []) {
      const contactObj = Array.isArray(cv.contact) ? cv.contact[0] : (cv.contact as { name?: string; phone?: string } | null);
      const hay = `${contactObj?.name ?? ''} ${contactObj?.phone ?? ''} ${cv.last_message_text ?? ''} ${cv.channel ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(cv.id),
          type: 'conversation',
          title: contactObj?.name || contactObj?.phone || 'Conversation',
          subtitle: String(cv.last_message_text || `${cv.channel || 'whatsapp'} thread`),
          badge: String(cv.channel || 'whatsapp'),
          href: `/inbox?c=${cv.id}`,
        });
      }
    }

    for (const d of dealsRes.data ?? []) {
      const hay = `${d.title ?? ''} ${d.status ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(d.id),
          type: 'deal',
          title: String(d.title),
          subtitle: `${formatCurrency(Number(d.value ?? 0), String((d as { currency?: string | null }).currency || 'INR'))} · ${d.status || 'open'}`,
          badge: 'Deal',
          href: `/pipelines?dealId=${d.id}`,
        });
      }
    }

    for (const camp of campaignsRes.data ?? []) {
      const hay = `${camp.name ?? ''} ${camp.channel ?? ''} ${camp.status ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(camp.id),
          type: 'campaign',
          title: String(camp.name),
          subtitle: `${camp.channel} campaign`,
          badge: String(camp.status),
          href: `/marketing?campaignId=${camp.id}`,
        });
      }
    }

    for (const task of tasksRes.data ?? []) {
      const hay = `${task.title ?? ''} ${task.priority ?? ''} ${task.status ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: String(task.id),
          type: 'task',
          title: String(task.title),
          subtitle: `${task.priority} · ${task.status}`,
          badge: 'Task',
          href: `/tasks?taskId=${task.id}`,
        });
      }
    }

    return NextResponse.json({ results: results.slice(0, 28) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
