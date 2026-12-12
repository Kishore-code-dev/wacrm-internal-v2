import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { callGeminiText, hasGeminiEnvKey } from '@/lib/ai/gemini';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const kind = typeof body?.kind === 'string' ? body.kind : 'contact';
    const action = typeof body?.action === 'string' ? body.action : 'summarize';
    const entityId = typeof body?.entityId === 'string' ? body.entityId : '';

    if (!entityId) {
      return NextResponse.json({ error: 'entityId is required' }, { status: 400 });
    }
    if (!hasGeminiEnvKey()) {
      return NextResponse.json(
        {
          error:
            'Gemini API key (GEMINI_API_KEY) is not configured on the server. Add GEMINI_API_KEY to enable AI Copilot suggestions.',
          code: 'ai_not_configured',
        },
        { status: 400 },
      );
    }

    const db = supabaseAdmin();
    let contextBlock = '';

    if (kind === 'contact') {
      const [{ data: contact }, { data: deals }, { data: notes }, { data: tasks }] =
        await Promise.all([
          db.from('contacts').select('*').eq('id', entityId).eq('account_id', ctx.account.id).maybeSingle(),
          db.from('deals').select('title, value, status').eq('contact_id', entityId),
          db.from('contact_notes').select('note_text, created_at').eq('contact_id', entityId).limit(5),
          db.from('tasks').select('title, status, priority').eq('contact_id', entityId).limit(5),
        ]);
      if (!contact) return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
      contextBlock = `Contact: ${contact.name || contact.phone}\nCompany: ${contact.company || 'N/A'}\nChannel: ${contact.primary_channel || 'whatsapp'}\nDeals: ${JSON.stringify(deals ?? [])}\nNotes: ${JSON.stringify(notes ?? [])}\nTasks: ${JSON.stringify(tasks ?? [])}`;
    } else if (kind === 'deal') {
      const { data: deal } = await db
        .from('deals')
        .select('*, contact:contacts(name, company, primary_channel), stage:pipeline_stages(name)')
        .eq('id', entityId)
        .eq('account_id', ctx.account.id)
        .maybeSingle();
      if (!deal) return NextResponse.json({ error: 'Deal not found' }, { status: 404 });
      contextBlock = `Deal: ${deal.title}\nValue: ${deal.value} ${deal.currency || 'INR'}\nStatus: ${deal.status}\nStage: ${(deal.stage as { name?: string } | null)?.name || 'Unknown'}\nNotes: ${deal.notes || 'None'}`;
    } else if (kind === 'lead') {
      const { data: lead } = await db
        .from('leads')
        .select('*')
        .eq('id', entityId)
        .eq('account_id', ctx.account.id)
        .maybeSingle();
      if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
      contextBlock = `Lead: ${lead.name}\nCompany: ${lead.company || 'N/A'}\nIndustry: ${lead.industry || 'N/A'}\nScore: ${lead.score}/100\nStage: ${lead.stage}\nSummary: ${lead.qualification_summary || lead.notes || 'None'}`;
    } else if (kind === 'task') {
      const { data: task } = await db
        .from('tasks')
        .select('*, contact:contacts(name, company, primary_channel), lead:leads(name, company)')
        .eq('id', entityId)
        .eq('account_id', ctx.account.id)
        .maybeSingle();
      if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
      contextBlock = `Task: ${task.title}\nDescription: ${task.description || 'None'}\nPriority: ${task.priority}\nContact: ${(task.contact as { name?: string } | null)?.name || (task.lead as { name?: string } | null)?.name || 'Customer'}`;
    }

    const instructionMap: Record<string, string> = {
      summarize: 'Summarize key facts, current relationship status, and any blockers in 3 bullet points based ONLY on the CRM context provided.',
      next_action: 'Recommend the single highest-leverage next action and why, in 2 concise sentences.',
      draft_followup: 'Write a polite, concise WhatsApp/DM follow-up message ready to send (under 45 words, no placeholders unless needed).',
    };

    const { text } = await callGeminiText({
      systemPrompt:
        'You are a factual CRM Revenue Copilot. Never invent revenue, quotes, or promises absent from the record. Keep responses sharp and actionable.',
      messages: [
        {
          role: 'user',
          content: `${instructionMap[action] || instructionMap.summarize}\n\nCRM Context:\n${contextBlock}`,
        },
      ],
      maxOutputTokens: 350,
    });

    if (kind === 'task' && action === 'draft_followup') {
      await db
        .from('tasks')
        .update({ ai_followup_draft: text })
        .eq('id', entityId)
        .eq('account_id', ctx.account.id);
    }

    return NextResponse.json({
      text,
      ai_generated: true,
      action,
      kind,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
