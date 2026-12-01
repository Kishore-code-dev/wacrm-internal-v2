import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { callGeminiText, hasGeminiEnvKey } from '@/lib/ai/gemini';
import { computePlatformReports } from '@/lib/workforce/analytics';
import { recordAuditLog } from '@/lib/audit';

export async function POST() {
  try {
    const ctx = await requireRole('agent');
    if (!hasGeminiEnvKey()) {
      return NextResponse.json(
        {
          error:
            'Gemini API key (GEMINI_API_KEY) is not configured on the server. Configure GEMINI_API_KEY to generate AI business insights.',
          code: 'ai_not_configured',
        },
        { status: 400 },
      );
    }

    const db = supabaseAdmin();
    const accountId = ctx.account.id;
    const [contactsRes, leadsRes, dealsRes, campaignsRes, tasksRes, autosRes, convsRes, membersRes] =
      await Promise.all([
        db.from('contacts').select('*').eq('account_id', accountId),
        db.from('leads').select('*').eq('account_id', accountId),
        db.from('deals').select('*').eq('account_id', accountId),
        db.from('campaigns').select('*').eq('account_id', accountId),
        db.from('tasks').select('*').eq('account_id', accountId),
        db.from('automations').select('*').eq('account_id', accountId),
        db.from('conversations').select('id, status, unread_count, assigned_agent_id, created_at').eq('account_id', accountId),
        db.from('account_members').select('user_id, full_name, role').eq('account_id', accountId),
      ]);

    const report = computePlatformReports({
      contacts: (contactsRes.data ?? []) as never[],
      leads: (leadsRes.data ?? []) as never[],
      deals: (dealsRes.data ?? []) as never[],
      campaigns: (campaignsRes.data ?? []) as never[],
      tasks: (tasksRes.data ?? []) as never[],
      automations: (autosRes.data ?? []) as never[],
      conversations: (convsRes.data ?? []) as never[],
      members: (membersRes.data ?? []) as never[],
      days: 30,
    });

    const { text } = await callGeminiText({
      systemPrompt:
        'You are an executive business intelligence AI. Output JSON array of 2-3 recommendations with keys: title, category (leads|sales|marketing|tasks|operations), summary, rationale, impact_label. Only cite exact figures from the provided metrics.',
      messages: [
        {
          role: 'user',
          content: `Generate actionable operational recommendations from these verified 30-day workspace metrics:\n${JSON.stringify(report)}`,
        },
      ],
      responseMimeType: 'application/json',
      maxOutputTokens: 700,
    });

    let items: Array<{
      title: string;
      category: string;
      summary: string;
      rationale: string;
      impact_label?: string;
    }> = [];
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [
        {
          title: 'Executive AI Business Summary',
          category: 'operations',
          summary: text.slice(0, 220),
          rationale: 'Generated from current 30-day CRM, lead, task, and pipeline telemetry.',
          impact_label: 'Operational focus',
        },
      ];
    }

    const inserted: unknown[] = [];
    for (const item of items.slice(0, 3)) {
      const cat =
        item.category === 'leads' ||
        item.category === 'sales' ||
        item.category === 'marketing' ||
        item.category === 'tasks'
          ? item.category
          : 'operations';
      const { data: rec } = await db
        .from('ai_recommendations')
        .insert({
          account_id: accountId,
          title: String(item.title || 'AI Insight').slice(0, 120),
          category: cat,
          summary: String(item.summary || ''),
          rationale: String(item.rationale || ''),
          suggested_action_type: 'review_insight',
          suggested_payload: {},
          impact_label: item.impact_label ? String(item.impact_label) : null,
          status: 'pending',
          ai_generated: true,
        })
        .select('*')
        .single();
      if (rec) inserted.push(rec);
    }

    await recordAuditLog(db, {
      accountId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'ai_insights.generated',
      entityType: 'ai_recommendation',
      summary: `Generated ${inserted.length} AI business insight recommendations`,
    });

    return NextResponse.json({ data: inserted, ai_generated: true }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
