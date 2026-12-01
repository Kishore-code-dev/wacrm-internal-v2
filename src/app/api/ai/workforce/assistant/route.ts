import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { callGeminiText, hasGeminiEnvKey } from '@/lib/ai/gemini';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await requireRole('viewer');
    const { data, error } = await supabaseAdmin()
      .from('ai_workforce_tasks')
      .select('*')
      .eq('account_id', ctx.account.id)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const presetAction = typeof body?.presetAction === 'string' ? body.presetAction : null;

    if (!prompt && !presetAction) {
      return NextResponse.json({ error: 'Instruction prompt is required' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const accountId = ctx.account.id;
    const effectivePrompt = prompt || presetAction || '';
    const lower = effectivePrompt.toLowerCase();

    const executedTools: Array<{ tool: string; summary: string; ok: boolean }> = [];
    const actionPlan: string[] = [];
    let intent = 'operational_query';
    let resultSummary = '';
    let aiGenerated = false;

    const [{ data: leads }, { data: tasks }, { data: deals }, { data: campaigns }, { data: reqs }, { data: opps }] =
      await Promise.all([
        db.from('leads').select('*').eq('account_id', accountId),
        db.from('tasks').select('*').eq('account_id', accountId),
        db.from('deals').select('*').eq('account_id', accountId),
        db.from('campaigns').select('*').eq('account_id', accountId),
        db.from('customer_requirements').select('*').eq('account_id', accountId),
        db.from('recovery_opportunities').select('*').eq('account_id', accountId),
      ]);

    let confidence = 0.88;

    if (
      presetAction === 'create_followups_hot_leads' ||
      (lower.includes('follow') && lower.includes('lead'))
    ) {
      intent = 'create_hot_lead_followups';
      actionPlan.push('Find active leads with score >= 75 and no open task');
      actionPlan.push('Create high-priority follow-up tasks assigned to owner');
      const hotLeads = (leads ?? []).filter(
        (l) => Number(l.score ?? 0) >= 75 && l.stage !== 'won' && l.stage !== 'lost',
      );
      const existingTaskLeadIds = new Set(
        (tasks ?? [])
          .filter((t) => t.status !== 'completed' && t.status !== 'cancelled' && t.lead_id)
          .map((t) => String(t.lead_id)),
      );
      let createdCount = 0;
      for (const lead of hotLeads) {
        if (existingTaskLeadIds.has(String(lead.id))) continue;
        const { error: tErr } = await db.from('tasks').insert({
          account_id: accountId,
          title: `Follow up hot lead: ${lead.name}`,
          description: `Score ${lead.score}/100 · ${lead.qualification_summary || lead.source}`,
          status: 'open',
          priority: 'high',
          due_at: new Date(Date.now() + 4 * 3600_000).toISOString(),
          assigned_to: lead.assigned_to || ctx.userId,
          created_by: ctx.userId,
          lead_id: lead.id,
          contact_id: lead.contact_id ?? null,
        });
        if (!tErr) createdCount += 1;
      }
      executedTools.push({
        tool: 'create_hot_lead_followups',
        summary: `Evaluated ${hotLeads.length} hot leads; created ${createdCount} new follow-up tasks.`,
        ok: true,
      });
      resultSummary = `Found ${hotLeads.length} high-scoring leads (>=75). Created ${createdCount} new follow-up task(s) in Tasks.`;
      confidence = 0.94;
    } else if (
      presetAction === 'assign_unassigned_leads' ||
      (lower.includes('assign') && lower.includes('lead'))
    ) {
      intent = 'assign_unassigned_leads';
      actionPlan.push('Query unassigned leads in Lead Database');
      actionPlan.push('Assign unassigned leads to active workspace member');
      const unassigned = (leads ?? []).filter((l) => !l.assigned_to && l.stage !== 'won' && l.stage !== 'lost');
      for (const lead of unassigned) {
        await db
          .from('leads')
          .update({
            assigned_to: ctx.userId,
            stage: lead.stage === 'new' ? 'assigned' : lead.stage,
          })
          .eq('id', lead.id)
          .eq('account_id', accountId);
      }
      executedTools.push({
        tool: 'assign_unassigned_leads',
        summary: `Assigned ${unassigned.length} previously unassigned lead(s).`,
        ok: true,
      });
      resultSummary =
        unassigned.length > 0
          ? `Assigned ${unassigned.length} unassigned lead(s) so they enter active follow-up.`
          : 'All active leads already have assigned owners.';
      confidence = 0.95;
    } else if (presetAction === 'surface_recovery_matches' || lower.includes('recovery') || lower.includes('unfulfilled')) {
      intent = 'summarize_recovery_pipeline';
      actionPlan.push('Audit Customer Intent Memory & open Recovery Opportunities');
      actionPlan.push('Create follow-up task for verified high-value recovery matches');
      const waitingReqs = (reqs ?? []).filter((r) => String(r.status).startsWith('waiting_'));
      const readyOpps = (opps ?? []).filter((o) => ['ready_to_contact', 'pending_verification', 'approved'].includes(String(o.status)));
      executedTools.push({
        tool: 'audit_recovery_pipeline',
        summary: `Found ${waitingReqs.length} waiting requirements and ${readyOpps.length} ready recovery opportunities.`,
        ok: true,
      });
      resultSummary = `${waitingReqs.length} customer requirement(s) are waiting for inventory/price triggers, and ${readyOpps.length} matched opportunity(ies) are queued in Opportunity Recovery.`;
      confidence = 0.92;
    } else if (presetAction === 'draft_campaign' || lower.includes('draft campaign')) {
      intent = 'draft_marketing_campaign';
      actionPlan.push('Create draft omnichannel campaign in Marketing Planner');
      const campName = `AI Draft: ${effectivePrompt.slice(0, 42)}`;
      const { data: camp } = await db
        .from('campaigns')
        .insert({
          account_id: accountId,
          name: campName,
          channel: 'whatsapp',
          status: 'draft',
          objective: effectivePrompt,
          approval_status: 'pending',
          budget_usd: 300,
          spent_usd: 0,
          leads_count: 0,
        })
        .select('id, name')
        .single();
      executedTools.push({
        tool: 'create_campaign_draft',
        summary: `Created campaign draft "${camp?.name || campName}"`,
        ok: Boolean(camp),
      });
      resultSummary = `Created draft campaign "${camp?.name || campName}" (pending approval in Marketing Hub).`;
      confidence = 0.89;
    } else {
      // Free-form assistant query: requires Gemini API key for real LLM reasoning
      if (!hasGeminiEnvKey()) {
        return NextResponse.json(
          {
            error:
              'Gemini API key (GEMINI_API_KEY) is not configured for free-form AI prompts. Configure GEMINI_API_KEY or use one of the deterministic operational actions.',
            code: 'ai_not_configured',
          },
          { status: 400 },
        );
      }
      actionPlan.push('Read real-time leads, open deals, tasks, requirements, recovery, and campaign metrics');
      actionPlan.push('Synthesize grounded executive plan via Gemini');
      const snapshot = {
        leadsCount: (leads ?? []).length,
        hotLeads: (leads ?? []).filter((l) => Number(l.score ?? 0) >= 75).map((l) => ({ name: l.name, score: l.score, stage: l.stage })),
        openTasks: (tasks ?? []).filter((t) => t.status !== 'completed' && t.status !== 'cancelled').map((t) => ({ title: t.title, priority: t.priority })),
        openDeals: (deals ?? []).filter((d) => d.status !== 'won' && d.status !== 'lost').map((d) => ({ title: d.title, value: d.value })),
        campaigns: (campaigns ?? []).map((c) => ({ name: c.name, status: c.status, leads: c.leads_count })),
        openRequirements: (reqs ?? []).length,
        recoveryOpportunities: (opps ?? []).length,
      };
      const { text } = await callGeminiText({
        systemPrompt:
          'You are the WACRM AI Business Assistant. Answer concisely using ONLY the live CRM telemetry JSON provided. State concrete next steps clearly.',
        messages: [
          {
            role: 'user',
            content: `User Request: ${effectivePrompt}\n\nLive CRM State:\n${JSON.stringify(snapshot)}`,
          },
        ],
        maxOutputTokens: 500,
      });
      executedTools.push({
        tool: 'query_live_workspace_telemetry',
        summary: `Inspected ${snapshot.leadsCount} leads, ${snapshot.openTasks.length} open tasks, ${snapshot.openDeals.length} open deals, ${snapshot.recoveryOpportunities} recovery opportunities.`,
        ok: true,
      });
      resultSummary = text;
      aiGenerated = true;
      confidence = 0.84;
    }

    const { data: savedTask, error: saveErr } = await db
      .from('ai_workforce_tasks')
      .insert({
        account_id: accountId,
        user_id: ctx.userId,
        prompt: effectivePrompt,
        intent,
        action_plan: actionPlan,
        executed_tools: executedTools,
        result_summary: resultSummary,
        status: 'completed',
        ai_generated: aiGenerated,
        confidence,
        reported_incorrect: false,
        feedback_note: null,
      })
      .select('*')
      .single();
    if (saveErr) throw saveErr;

    await recordAuditLog(db, {
      accountId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: `ai_workforce.${intent}`,
      entityType: 'ai_workforce_task',
      entityId: String(savedTask.id),
      summary: `AI Workforce ran "${intent}": ${resultSummary.slice(0, 110)}`,
    });

    return NextResponse.json({ data: savedTask }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
