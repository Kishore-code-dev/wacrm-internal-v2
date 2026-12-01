import type { Contact } from '@/types';
import { normalizePhone } from '@/lib/whatsapp/phone-utils';

export type DuplicateConfidence = 'high_confidence' | 'uncertain_review';

export interface DuplicateCandidatePair {
  id: string;
  primary: Contact;
  duplicate: Contact;
  confidence: DuplicateConfidence;
  reasons: string[];
}

export interface MergeSafetyResult {
  ok: boolean;
  confidence?: DuplicateConfidence;
  reason: string;
}

function normEmail(email?: string | null): string {
  return (email ?? '').trim().toLowerCase();
}

function normStr(value?: string | null): string {
  return (value ?? '').trim().toLowerCase();
}

export function evaluateDuplicatePair(a: Contact, b: Contact): {
  isDuplicate: boolean;
  confidence: DuplicateConfidence;
  reasons: string[];
} {
  const exactReasons: string[] = [];
  const softReasons: string[] = [];

  const phoneA = normalizePhone(a.phone ?? '');
  const phoneB = normalizePhone(b.phone ?? '');
  if (phoneA && phoneB && phoneA === phoneB) {
    exactReasons.push('Same phone number');
  }

  const emailA = normEmail(a.email);
  const emailB = normEmail(b.email);
  if (emailA && emailB && emailA === emailB) {
    exactReasons.push('Same email address');
  }

  if (a.wa_user_id && b.wa_user_id && a.wa_user_id === b.wa_user_id) {
    exactReasons.push('Same WhatsApp user ID');
  }
  if (a.ig_user_id && b.ig_user_id && a.ig_user_id === b.ig_user_id) {
    exactReasons.push('Same Instagram user ID');
  }
  if (a.fb_user_id && b.fb_user_id && a.fb_user_id === b.fb_user_id) {
    exactReasons.push('Same Facebook user ID');
  }

  if (exactReasons.length > 0) {
    return { isDuplicate: true, confidence: 'high_confidence', reasons: exactReasons };
  }

  const nameA = normStr(a.name).replace(/\s*\([^)]*\)\s*/g, '').trim();
  const nameB = normStr(b.name).replace(/\s*\([^)]*\)\s*/g, '').trim();
  const compA = normStr(a.company);
  const compB = normStr(b.company);

  if (nameA && nameB && nameA === nameB && compA && compB && compA === compB) {
    softReasons.push('Same full name and company');
    return { isDuplicate: true, confidence: 'uncertain_review', reasons: softReasons };
  }

  return { isDuplicate: false, confidence: 'uncertain_review', reasons: [] };
}

export function findDuplicatePairs(contacts: Contact[]): DuplicateCandidatePair[] {
  const active = contacts.filter((c) => !c.archived_at);
  const pairs: DuplicateCandidatePair[] = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const evalRes = evaluateDuplicatePair(a, b);
      if (!evalRes.isDuplicate) continue;

      // Prefer keeping the contact with a phone number or earlier creation date as primary
      const aScore = (a.phone ? 2 : 0) + (a.email ? 1 : 0);
      const bScore = (b.phone ? 2 : 0) + (b.email ? 1 : 0);
      const [primary, duplicate] = aScore >= bScore ? [a, b] : [b, a];

      pairs.push({
        id: `${primary.id}__${duplicate.id}`,
        primary,
        duplicate,
        confidence: evalRes.confidence,
        reasons: evalRes.reasons,
      });
    }
  }

  return pairs.sort((x, y) => {
    if (x.confidence === y.confidence) return 0;
    return x.confidence === 'high_confidence' ? -1 : 1;
  });
}

export function validateMergeSafety(
  primary: Contact,
  secondary: Contact,
  confirmUncertain = false,
): MergeSafetyResult {
  if (primary.id === secondary.id) {
    return { ok: false, reason: 'Cannot merge a contact with itself.' };
  }

  // Explicitly block merging two contacts with conflicting non-empty phones or emails
  const phoneA = normalizePhone(primary.phone ?? '');
  const phoneB = normalizePhone(secondary.phone ?? '');
  const emailA = normEmail(primary.email);
  const emailB = normEmail(secondary.email);

  const pair = evaluateDuplicatePair(primary, secondary);
  if (!pair.isDuplicate) {
    return {
      ok: false,
      reason: 'Merge blocked: contacts do not share a verified identifier (phone, email, channel ID, or matching name + company).',
    };
  }

  if (phoneA && phoneB && phoneA !== phoneB && (!emailA || !emailB || emailA !== emailB)) {
    return {
      ok: false,
      reason: 'Merge blocked: contacts have different phone numbers without a verified shared email.',
    };
  }

  if (pair.confidence === 'uncertain_review' && !confirmUncertain) {
    return {
      ok: false,
      confidence: 'uncertain_review',
      reason: 'Uncertain match requires explicit confirmation before merging.',
    };
  }

  return {
    ok: true,
    confidence: pair.confidence,
    reason: pair.reasons.join(', '),
  };
}

export function mergeContactRecords(primary: Contact, secondary: Contact): Partial<Contact> {
  const existingLinked = Array.isArray(primary.linked_contact_ids) ? primary.linked_contact_ids : [];
  const nextLinked = Array.from(new Set([...existingLinked, secondary.id]));
  return {
    name: primary.name || secondary.name,
    phone: primary.phone || secondary.phone || '',
    email: primary.email || secondary.email || undefined,
    company: primary.company || secondary.company || undefined,
    wa_user_id: primary.wa_user_id || secondary.wa_user_id || null,
    ig_user_id: primary.ig_user_id || secondary.ig_user_id || null,
    fb_user_id: primary.fb_user_id || secondary.fb_user_id || null,
    ig_username: primary.ig_username || secondary.ig_username || null,
    fb_profile_name: primary.fb_profile_name || secondary.fb_profile_name || null,
    linked_contact_ids: nextLinked,
  };
}
