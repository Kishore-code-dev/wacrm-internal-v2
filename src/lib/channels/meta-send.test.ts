import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { encrypt } from '@/lib/whatsapp/encryption';
import {
  buildMetaSendEndpointCandidates,
  isInstagramLoginAccessToken,
  sendMetaChannelMessage,
} from './meta-send';

const mockConnRows: Array<Record<string, unknown>> = [];

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: async () => ({ data: mockConnRows, error: null }),
      };
      return chain;
    },
  }),
}));

describe('meta-send Instagram & Facebook delivery', () => {
  beforeEach(() => {
    mockConnRows.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects IGAA and IGQV Instagram Login access tokens', () => {
    expect(isInstagramLoginAccessToken('IGAA123456')).toBe(true);
    expect(isInstagramLoginAccessToken('IGQVJabc123')).toBe(true);
    expect(isInstagramLoginAccessToken('EAAGxyz999')).toBe(false);
  });

  it('orders graph.facebook.com endpoint candidates with IG ID, Page ID fallback, and me/messages', () => {
    expect(
      buildMetaSendEndpointCandidates({
        channel: 'instagram',
        accessToken: 'EAAG_PAGE_OR_SYS_TOKEN',
        externalId: '17841400999',
        externalAccountId: '1512381731956291',
        version: 'v21.0',
      }),
    ).toEqual([
      'https://graph.facebook.com/v21.0/17841400999/messages',
      'https://graph.facebook.com/v21.0/1512381731956291/messages',
      'https://graph.facebook.com/v21.0/me/messages',
    ]);

    expect(
      buildMetaSendEndpointCandidates({
        channel: 'instagram',
        accessToken: 'IGAA_INSTAGRAM_TOKEN',
        externalId: '17841400999',
        externalAccountId: '1512381731956291',
        version: 'v21.0',
      }),
    ).toEqual([
      'https://graph.instagram.com/v21.0/me/messages',
      'https://graph.instagram.com/v21.0/17841400999/messages',
    ]);
  });

  it('blocks Instagram outbound delivery because the channel is disabled', async () => {
    mockConnRows.push({
      id: 'conn-ig-live',
      external_id: '17841400999',
      external_account_id: '1512381731956291',
      status: 'connected',
      access_token_encrypted: encrypt('EAAG_LIVE_PAGE_TOKEN'),
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await expect(
      sendMetaChannelMessage({
        accountId: 'acct-1',
        channel: 'instagram',
        recipientId: '26390011223344',
        type: 'text',
        text: 'Hello!',
      }),
    ).rejects.toThrow(/disabled/i);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('blocks Facebook Messenger outbound delivery because the channel is disabled', async () => {
    mockConnRows.push({
      id: 'conn-fb-1',
      external_id: 'page_123',
      status: 'connected',
      access_token_encrypted: encrypt('EAAG_FB_TOKEN'),
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await expect(
      sendMetaChannelMessage({
        accountId: 'acct-1',
        channel: 'facebook',
        recipientId: 'psid_999',
        type: 'text',
        text: 'Hello!',
      }),
    ).rejects.toThrow(/disabled/i);

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
