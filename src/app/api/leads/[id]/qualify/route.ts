import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { evaluateLeadScore } from '@/lib/workforce/scoring';
import { callGeminiText, hasGeminiEnvKey } from '@/lib/ai/gemini';
import { recordAuditLog } from '@/lib/audit';
import type { Lead, LeadScoringRule } from '@/types';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const useAi = Boolean(body?.useAi);
    const db = supabaseAdmin();

    const [{ data: lead, error: leadErr }, { data: rules }] = await Promise.all([
      db.from('leads').select('*').eq('id', id).eq('account_id', ctx.account.id).maybeSingle(),
      db.from('lead_scoring_rules').select('*').eq('account_id', ctx.account.id),
    ]);
    if (leadErr) throw leadErr;
    if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });

    const ruleResult = evaluateLeadScore(
      lead as unknown as Lead,
      (rules ?? []) as LeadScoringRule[],
    );

    let qualificationSummary = lead.qualification_summary as string | null;
    let aiGenerated = false;
    let aiNotice: string | null = null;

    if (useAi) {
      if (!hasGeminiEnvKey()) {
        aiNotice = 'Gemini API key is not configured on the server; applied deterministic rule-based scoring only.';
      } else {
        try {
          const { text } = await callGeminiText({
            systemPrompt:
              'You are a B2B sales qualification analyst. Summarize lead qualification in 2 concise factual sentences based strictly on the provided lead record. Never invent company revenue or headcount.',
            messages: [
              {
                role: 'user',
                content: `Name: ${lead.name}\nCompany: ${lead.company || 'Unknown'}\nRole: ${lead.role_title || 'Unknown'}\nIndustry: ${lead.industry || 'Unknown'}\nSource: ${lead.source}\nNotes: ${lead.notes || 'None'}\nRule Score: ${ruleResult.score}/100 (${ruleResult.reasons.join(', ')})`,
              },
            ],
            maxOutputTokens: 250,
          });
          qualificationSummary = text;
          aiGenerated = true;
        } catch (err) {
          aiNotice = err instanceof Error ? err.message : 'AI summary unavailable; deterministic score applied.';
        }
      }
    }

    const nextStage =
      ruleResult.qualified && (lead.stage === 'new' || lead.stage === 'discovered' || lead.stage === 'validated')
        ? 'qualified'
        : lead.stage;

    const { data: updated, error: updErr } = await db
      .from('leads')
      .update({
        score: ruleResult.score,
        score_reasons: ruleResult.reasons,
        stage: nextStage,
        qualification_summary: qualificationSummary,
        ai_generated: aiGenerated,
      })
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();
    if (updErr) throw updErr;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'lead.qualified',
      entityType: 'lead',
      entityId: id,
      summary: `Evaluated lead "${updated.name}" -> score ${updated.score}/100 (${updated.stage})`,
    });

    return NextResponse.json({ data: updated, aiNotice });
  } catch (err) {
    return toErrorResponse(err);
  }
}
