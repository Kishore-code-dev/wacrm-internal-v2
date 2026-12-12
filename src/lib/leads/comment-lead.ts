import { supabaseAdmin } from '@/lib/flows/admin-client';
import { evaluateLeadScore } from '@/lib/workforce/scoring';
import type { LeadScoringRule } from '@/types';

export interface CommentIntentAssessment {
  score: number;
  qualifies: boolean;
  intent: string;
  matchedKeywords: string[];
  reasons: string[];
}

const HIGH_INTENT_KEYWORDS: Array<{ term: string; weight: number; label: string }> = [
  { term: 'price', weight: 22, label: 'Asked about pricing' },
  { term: 'pricing', weight: 22, label: 'Asked about pricing' },
  { term: 'cost', weight: 18, label: 'Asked about cost' },
  { term: 'quote', weight: 24, label: 'Requested quote' },
  { term: 'demo', weight: 24, label: 'Requested product demo' },
  { term: 'trial', weight: 18, label: 'Interested in trial' },
  { term: 'buy', weight: 22, label: 'Expressed purchase intent' },
  { term: 'order', weight: 20, label: 'Order / purchasing inquiry' },
  { term: 'book', weight: 18, label: 'Booking inquiry' },
  { term: 'interested', weight: 20, label: 'Expressed explicit interest' },
  { term: 'details', weight: 16, label: 'Requested product details' },
  { term: 'info', weight: 14, label: 'Requested more information' },
  { term: 'dm', weight: 16, label: 'Requested direct message follow-up' },
  { term: 'inbox', weight: 16, label: 'Requested inbox follow-up' },
  { term: 'whatsapp', weight: 18, label: 'Requested WhatsApp contact' },
  { term: 'contact', weight: 16, label: 'Requested sales contact' },
  { term: 'call', weight: 16, label: 'Requested callback' },
  { term: 'available', weight: 14, label: 'Checking availability' },
  { term: 'stock', weight: 14, label: 'Checking stock' },
  { term: 'link', weight: 14, label: 'Asked for link' },
  { term: 'plan', weight: 14, label: 'Asked about plans' },
  { term: 'package', weight: 14, label: 'Asked about packages' },
  { term: 'discount', weight: 14, label: 'Asked about discount' },
  { term: 'how much', weight: 22, label: 'Asked "how much"' },
  { term: 'send me', weight: 16, label: 'Asked for follow-up' },
];

export function scoreCommentLeadIntent(commentText: string): CommentIntentAssessment {
  const cleaned = commentText.replace(/\s+/g, ' ').trim();
  const lower = cleaned.toLowerCase();
  const matchedKeywords: string[] = [];
  const reasons: string[] = [];
  let score = 38;

  for (const kw of HIGH_INTENT_KEYWORDS) {
    const escaped = kw.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(lower)) {
      matchedKeywords.push(kw.term);
      score += kw.weight;
      if (!reasons.includes(kw.label)) reasons.push(kw.label);
    }
  }

  if (cleaned.includes('?')) {
    score += 12;
    reasons.push('Question asked on social post');
  }

  if (/\b(how|where|when|can i|do you|please send)\b/i.test(lower)) {
    score += 10;
    if (!reasons.includes('Direct engagement inquiry')) {
      reasons.push('Direct engagement inquiry');
    }
  }

  const wordCount = cleaned ? cleaned.split(' ').filter(Boolean).length : 0;
  const hasLetters = /[a-zA-Z]{2,}/.test(cleaned);
  if (wordCount >= 4 && hasLetters) {
    score += 8;
  }

  const clamped = Math.max(25, Math.min(95, score));
  const qualifies =
    matchedKeywords.length > 0 ||
    cleaned.includes('?') ||
    (hasLetters && cleaned.length >= 12);

  if (reasons.length === 0) {
    reasons.push('Captured from social post comment');
  }

  const intent =
    matchedKeywords.some((k) => ['price', 'pricing', 'cost', 'quote', 'how much'].includes(k))
      ? 'pricing_inquiry'
      : matchedKeywords.some((k) => ['demo', 'trial', 'book'].includes(k))
        ? 'demo_request'
        : matchedKeywords.some((k) => ['buy', 'order', 'stock', 'available'].includes(k))
          ? 'purchase_intent'
          : 'post_engagement';

  return {
    score: clamped,
    qualifies,
    intent,
    matchedKeywords,
    reasons,
  };
}

export async function captureLeadFromSocialComment(args: {
  accountId: string;
  userId?: string | null;
  channel: 'instagram' | 'facebook';
  socialCommentId?: string | null;
  externalCommentId?: string | null;
  externalPostId?: string | null;
  authorExternalId?: string | null;
  authorName?: string | null;
  commentText: string;
  contactId?: string | null;
  force?: boolean;
}): Promise<{
  captured: boolean;
  deduped: boolean;
  lead: Record<string, unknown> | null;
  contactId: string | null;
  assessment: CommentIntentAssessment;
}> {
  const assessment = scoreCommentLeadIntent(args.commentText);
  if (!args.force && !assessment.qualifies) {
    return {
      captured: false,
      deduped: false,
      lead: null,
      contactId: args.contactId ?? null,
      assessment,
    };
  }

  const db = supabaseAdmin();
  const externalEventId = `comment:${args.externalCommentId || args.socialCommentId || `${args.channel}_${Date.now()}`}`;

  const { data: existingLead } = await db
    .from('leads')
    .select('*')
    .eq('account_id', args.accountId)
    .eq('external_event_id', externalEventId)
    .limit(1)
    .maybeSingle();

  if (existingLead) {
    return {
      captured: true,
      deduped: true,
      lead: existingLead as Record<string, unknown>,
      contactId: (existingLead.contact_id as string | null) ?? args.contactId ?? null,
      assessment,
    };
  }

  const displayName =
    args.authorName?.trim() ||
    (args.channel === 'instagram' ? '@instagram.commenter' : 'Facebook Commenter');

  let contactId = args.contactId ?? null;
  if (!contactId && args.authorExternalId) {
    const idField = args.channel === 'instagram' ? 'ig_user_id' : 'fb_user_id';
    const { data: existingContact } = await db
      .from('contacts')
      .select('id')
      .eq('account_id', args.accountId)
      .eq(idField, args.authorExternalId)
      .limit(1)
      .maybeSingle();
    if (existingContact?.id) contactId = String(existingContact.id);
  }

  if (!contactId) {
    const cleanHandle = displayName.replace(/^@/, '');
    const idField = args.channel === 'instagram' ? 'ig_user_id' : 'fb_user_id';
    const { data: createdContact } = await db
      .from('contacts')
      .insert({
        account_id: args.accountId,
        user_id: args.userId ?? null,
        name: displayName,
        phone: '',
        phone_normalized: `${args.channel}-cmt-${args.authorExternalId || Date.now()}`,
        primary_channel: args.channel,
        [idField]: args.authorExternalId || `cmt_${Date.now()}`,
        ...(args.channel === 'instagram' ? { ig_username: cleanHandle } : { fb_profile_name: displayName }),
        lifecycle_stage: 'lead',
      })
      .select('id')
      .maybeSingle();
    if (createdContact?.id) contactId = String(createdContact.id);
  }

  if (args.socialCommentId && contactId) {
    await db
      .from('social_comments')
      .update({ contact_id: contactId, updated_at: new Date().toISOString() })
      .eq('id', args.socialCommentId)
      .eq('account_id', args.accountId);
  }

  const { data: rules } = await db
    .from('lead_scoring_rules')
    .select('*')
    .eq('account_id', args.accountId);

  const source = args.channel === 'instagram' ? 'instagram_comment' : 'facebook_comment';
  const candidate = {
    name: displayName,
    source,
    stage: 'new' as const,
    notes: args.commentText,
  };
  const evalResult = evaluateLeadScore(candidate, (rules ?? []) as LeadScoringRule[]);
  const finalScore = Math.max(assessment.score, evalResult.score);
  const combinedReasons = Array.from(
    new Set([...assessment.reasons, ...evalResult.reasons]),
  );

  const tags = [
    'Social Comment',
    args.channel === 'instagram' ? 'Instagram Comment' : 'Facebook Comment',
    ...(finalScore >= 70 ? ['High Intent'] : []),
  ];

  const { data: createdLead, error } = await db
    .from('leads')
    .insert({
      account_id: args.accountId,
      user_id: args.userId ?? null,
      contact_id: contactId,
      name: displayName,
      source,
      source_platform: args.channel,
      external_event_id: externalEventId,
      channel: args.channel,
      enquiry_details: {
        social_comment_id: args.socialCommentId ?? null,
        external_post_id: args.externalPostId ?? null,
        external_comment_id: args.externalCommentId ?? null,
        comment_text: args.commentText,
        intent: assessment.intent,
      },
      stage: 'new',
      score: finalScore,
      score_reasons: combinedReasons,
      qualification_summary: `${args.channel === 'instagram' ? 'Instagram' : 'Facebook'} post comment: "${args.commentText.slice(0, 140)}"`,
      tags,
      ai_generated: false,
      notes: args.commentText,
    })
    .select('*')
    .single();

  if (error) throw error;

  try {
    await db.from('notifications').insert({
      account_id: args.accountId,
      user_id: args.userId ?? null,
      contact_id: contactId,
      type: 'conversation_assigned',
      title: `New ${args.channel === 'instagram' ? 'Instagram' : 'Facebook'} post comment lead`,
      body: `${displayName}: "${args.commentText.slice(0, 85)}" (Score ${finalScore})`,
      read: false,
    });
  } catch {
    // Non-blocking notification insert.
  }

  return {
    captured: true,
    deduped: false,
    lead: (createdLead as Record<string, unknown>) ?? null,
    contactId,
    assessment: { ...assessment, score: finalScore },
  };
}
