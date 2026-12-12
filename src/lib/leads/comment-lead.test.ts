import { describe, expect, it } from 'vitest';
import { scoreCommentLeadIntent } from './comment-lead';
import {
  extractCandidateNumericIds,
  extractInstagramAccountsFromPages,
  isMismatchedInstagramConnection,
} from '@/lib/channels/meta-discovery';

describe('scoreCommentLeadIntent', () => {
  it('scores high-intent pricing & demo comments and qualifies them', () => {
    const res = scoreCommentLeadIntent('Hi! Please send pricing and book a demo for 5 seats?');
    expect(res.qualifies).toBe(true);
    expect(res.score).toBeGreaterThanOrEqual(75);
    expect(res.intent).toBe('pricing_inquiry');
    expect(res.matchedKeywords).toContain('pricing');
    expect(res.matchedKeywords).toContain('demo');
  });

  it('qualifies direct questions and DM follow-up requests', () => {
    const res = scoreCommentLeadIntent('DM me details please');
    expect(res.qualifies).toBe(true);
    expect(res.matchedKeywords).toContain('dm');
    expect(res.matchedKeywords).toContain('details');
  });

  it('does not auto-qualify bare emojis or single-word reactions', () => {
    const res = scoreCommentLeadIntent('🔥🔥🔥');
    expect(res.qualifies).toBe(false);
    expect(res.score).toBeLessThan(50);
  });
});

describe('meta-discovery helpers', () => {
  it('extracts unique numeric IDs only', () => {
    expect(
      extractCandidateNumericIds([
        'zencyrus_tech',
        '1512381731956291',
        '1512381731956291',
        '  17841400123456789  ',
        null,
        undefined,
      ]),
    ).toEqual(['1512381731956291', '17841400123456789']);
  });

  it('pairs Facebook Pages with linked Instagram Business Account IDs', () => {
    const igs = extractInstagramAccountsFromPages([
      {
        id: '1512381731956291',
        name: 'ZenCyrus Tech',
        instagram_business_account: {
          id: '17841400123456789',
          username: 'zencyrustech',
          name: 'ZenCyrus Technologies',
        },
      },
    ]);
    expect(igs).toEqual([
      {
        id: '17841400123456789',
        username: 'zencyrustech',
        name: 'ZenCyrus Technologies',
        pageId: '1512381731956291',
      },
    ]);
  });

  it('detects when an IG connection mistakenly stores a Facebook Page ID or handle', () => {
    expect(
      isMismatchedInstagramConnection(
        '1512381731956291',
        ['1512381731956291'],
        '17841400123456789',
      ),
    ).toBe(true);
    expect(
      isMismatchedInstagramConnection(
        'zencyrus_tech',
        ['1512381731956291'],
        '17841400123456789',
      ),
    ).toBe(true);
    expect(
      isMismatchedInstagramConnection(
        '17841400123456789',
        ['1512381731956291'],
        '17841400123456789',
      ),
    ).toBe(false);
  });
});
