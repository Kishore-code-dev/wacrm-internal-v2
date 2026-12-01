import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { callGeminiText, hasGeminiEnvKey } from '@/lib/ai/gemini';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await requireRole('viewer');
    const { data, error } = await supabaseAdmin()
      .from('marketing_strategies')
      .select('*')
      .eq('account_id', ctx.account.id)
      .order('created_at', { ascending: false });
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
    const objective = typeof body?.objective === 'string' ? body.objective.trim() : '';
    const targetAudience =
      typeof body?.target_audience === 'string' ? body.target_audience.trim() : '';
    const channels = Array.isArray(body?.channels) && body.channels.length > 0
      ? body.channels.map(String)
      : ['whatsapp', 'instagram'];

    if (!objective) {
      return NextResponse.json({ error: 'Marketing objective is required' }, { status: 400 });
    }

    const generateWithAi = body?.generateWithAi !== false;
    let title = typeof body?.title === 'string' && body.title.trim() ? body.title.trim() : `Strategy: ${objective.slice(0, 48)}`;
    let summary = typeof body?.summary === 'string' ? body.summary.trim() : '';
    let actionPlan: string[] = Array.isArray(body?.action_plan) ? body.action_plan.map(String) : [];
    let aiGenerated = false;

    if (generateWithAi && !summary) {
      if (!hasGeminiEnvKey()) {
        return NextResponse.json(
          {
            error:
              'Gemini API key is not configured (GEMINI_API_KEY). Configure GEMINI_API_KEY to generate AI strategies, or enter a manual strategy summary.',
            code: 'ai_not_configured',
          },
          { status: 400 },
        );
      }

      const { text } = await callGeminiText({
        systemPrompt:
          'You are a senior growth marketing strategist. Return a JSON object with keys: title (string), summary (2-3 crisp sentences), action_plan (array of 3-5 concrete executable steps). Keep copy practical for WhatsApp/Instagram/Facebook CRM campaigns.',
        messages: [
          {
            role: 'user',
            content: `Objective: ${objective}\nTarget audience: ${targetAudience || 'Active messaging prospects'}\nChannels: ${channels.join(', ')}`,
          },
        ],
        responseMimeType: 'application/json',
        maxOutputTokens: 700,
      });

      try {
        const parsed = JSON.parse(text) as {
          title?: string;
          summary?: string;
          action_plan?: string[];
        };
        if (parsed.title) title = parsed.title;
        if (parsed.summary) summary = parsed.summary;
        if (Array.isArray(parsed.action_plan)) actionPlan = parsed.action_plan.map(String);
        aiGenerated = true;
      } catch {
        summary = text;
        actionPlan = [
          'Segment target audience in Contacts',
          'Draft approved template & campaign brief',
          'Launch scheduled outreach and track qualified replies',
        ];
        aiGenerated = true;
      }
    }

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('marketing_strategies')
      .insert({
        account_id: ctx.account.id,
        title,
        objective,
        target_audience: targetAudience || 'All active leads & customers',
        channels,
        summary: summary || objective,
        action_plan: actionPlan,
        ai_generated: aiGenerated,
        status: 'draft',
        created_by: ctx.userId,
      })
      .select('*')
      .single();
    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'marketing_strategy.created',
      entityType: 'marketing_strategy',
      entityId: String(data.id),
      summary: `Created marketing strategy "${data.title}"`,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
