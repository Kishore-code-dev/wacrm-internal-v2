import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { mergeContactRecords, validateMergeSafety } from '@/lib/contacts/identity';
import { recordAuditLog } from '@/lib/audit';
import type { Contact } from '@/types';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const primaryId = typeof body?.primary_contact_id === 'string' ? body.primary_contact_id.trim() : '';
    const secondaryId = typeof body?.secondary_contact_id === 'string' ? body.secondary_contact_id.trim() : '';
    const confirmUncertain = Boolean(body?.confirm_uncertain);

    if (!primaryId || !secondaryId) {
      return NextResponse.json(
        { error: 'Both primary_contact_id and secondary_contact_id are required' },
        { status: 400 },
      );
    }

    const db = supabaseAdmin();
    const { data: contacts, error } = await db
      .from('contacts')
      .select('*')
      .eq('account_id', ctx.account.id)
      .in('id', [primaryId, secondaryId]);

    if (error) throw error;
    const primary = (contacts ?? []).find((c) => c.id === primaryId) as Contact | undefined;
    const secondary = (contacts ?? []).find((c) => c.id === secondaryId) as Contact | undefined;

    if (!primary || !secondary) {
      return NextResponse.json({ error: 'Contact not found in workspace' }, { status: 404 });
    }

    const safety = validateMergeSafety(primary, secondary, confirmUncertain);
    if (!safety.ok) {
      return NextResponse.json(
        {
          error: safety.reason,
          requiresConfirmation: safety.confidence === 'uncertain_review',
        },
        { status: safety.confidence === 'uncertain_review' ? 409 : 400 },
      );
    }

    const mergedFields = mergeContactRecords(primary, secondary);
    const nowIso = new Date().toISOString();

    const { data: updatedPrimary, error: updErr } = await db
      .from('contacts')
      .update({
        ...mergedFields,
        updated_at: nowIso,
      })
      .eq('id', primary.id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();

    if (updErr) throw updErr;

    // Re-point related records to primary contact while preserving channel conversation history
    await Promise.all([
      db.from('conversations').update({ contact_id: primary.id, updated_at: nowIso }).eq('account_id', ctx.account.id).eq('contact_id', secondary.id),
      db.from('deals').update({ contact_id: primary.id, updated_at: nowIso }).eq('account_id', ctx.account.id).eq('contact_id', secondary.id),
      db.from('leads').update({ contact_id: primary.id, updated_at: nowIso }).eq('account_id', ctx.account.id).eq('contact_id', secondary.id),
      db.from('tasks').update({ contact_id: primary.id, updated_at: nowIso }).eq('account_id', ctx.account.id).eq('contact_id', secondary.id),
      db.from('lead_signals').update({ contact_id: primary.id }).eq('account_id', ctx.account.id).eq('contact_id', secondary.id),
      db.from('contact_notes').update({ contact_id: primary.id }).eq('contact_id', secondary.id),
      db.from('social_comments').update({ contact_id: primary.id }).eq('account_id', ctx.account.id).eq('contact_id', secondary.id),
    ]);

    // Archive secondary contact so unique indices remain clean and audit trails stay intact
    await db
      .from('contacts')
      .update({ archived_at: nowIso, updated_at: nowIso })
      .eq('id', secondary.id)
      .eq('account_id', ctx.account.id);

    const { data: mergeLog } = await db
      .from('contact_merge_history')
      .insert({
        account_id: ctx.account.id,
        primary_contact_id: primary.id,
        merged_contact_id: secondary.id,
        merged_snapshot: {
          name: secondary.name,
          phone: secondary.phone,
          email: secondary.email,
          ig_user_id: secondary.ig_user_id,
          fb_user_id: secondary.fb_user_id,
          ig_username: secondary.ig_username,
        },
        confidence: safety.confidence ?? 'high_confidence',
        reason: safety.reason,
        merged_by: ctx.userId,
        created_at: nowIso,
      })
      .select('*')
      .single();

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'contact.merged',
      entityType: 'contact',
      entityId: primary.id,
      summary: `Merged contact "${secondary.name || secondary.id}" into "${primary.name || primary.id}"`,
      metadata: { secondary_id: secondary.id, reason: safety.reason },
    });

    return NextResponse.json({
      ok: true,
      contact: updatedPrimary,
      mergeLog,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
