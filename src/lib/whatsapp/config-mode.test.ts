import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { encrypt } from '@/lib/whatsapp/encryption';
import * as metaApi from '@/lib/whatsapp/meta-api';
import {
  deliverWhatsAppTemplateOrFallback,
  isDummyTokenValue,
  isLocalTemplateRow,
  isMetaTemplateUnavailableError,
  resolveWhatsAppCredentials,
} from './config-mode';
import type { MessageTemplate } from '@/types';

describe('whatsapp config-mode & no-Meta-template fallback', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects dummy vs real encrypted access tokens', () => {
    expect(isDummyTokenValue(null)).toBe(true);
    expect(isDummyTokenValue('')).toBe(true);
    expect(isDummyTokenValue('dummy-encrypted-token')).toBe(true);
    expect(isDummyTokenValue('dummy_token_123')).toBe(true);
    expect(isDummyTokenValue('EAAG_REAL_TOKEN')).toBe(false);

    expect(resolveWhatsAppCredentials(null)).toEqual({
      simulated: true,
      accessToken: '',
      corrupted: false,
    });
    expect(resolveWhatsAppCredentials({ access_token: 'dummy-encrypted-token' })).toEqual({
      simulated: true,
      accessToken: '',
      corrupted: false,
    });

    const encReal = encrypt('EAAG_LIVE_META_TOKEN_123');
    expect(resolveWhatsAppCredentials({ access_token: encReal })).toEqual({
      simulated: false,
      accessToken: 'EAAG_LIVE_META_TOKEN_123',
      corrupted: false,
    });

    expect(
      resolveWhatsAppCredentials({ access_token: encReal }, { isSimulatedThread: true }),
    ).toEqual({
      simulated: true,
      accessToken: '',
      corrupted: false,
    });

    expect(resolveWhatsAppCredentials({ access_token: 'not-valid-cipher' })).toEqual({
      simulated: false,
      accessToken: '',
      corrupted: true,
    });
  });

  it('identifies local templates and Meta template unavailable errors', () => {
    expect(
      isLocalTemplateRow({
        id: 't1',
        user_id: 'u1',
        name: 'welcome',
        category: 'Utility',
        language: 'en_US',
        body_text: 'Hi',
        status: 'APPROVED',
        meta_template_id: 'local-123',
        created_at: '',
        updated_at: '',
      }),
    ).toBe(true);

    expect(
      isLocalTemplateRow({
        id: 't2',
        user_id: 'u1',
        name: 'welcome',
        category: 'Utility',
        language: 'en_US',
        body_text: 'Hi',
        status: 'APPROVED',
        meta_template_id: '9988776655',
        created_at: '',
        updated_at: '',
      }),
    ).toBe(false);

    expect(isMetaTemplateUnavailableError({ code: 132001 })).toBe(true);
    expect(isMetaTemplateUnavailableError(new Error('Template name does not exist in the translation'))).toBe(true);
    expect(isMetaTemplateUnavailableError(new Error('Rate limit hit'))).toBe(false);
  });

  it('delivers local templates directly as freeform Cloud API messages without calling Meta templates', async () => {
    const sendTemplateSpy = vi.spyOn(metaApi, 'sendTemplateMessage');
    const sendTextSpy = vi
      .spyOn(metaApi, 'sendTextMessage')
      .mockResolvedValue({ messageId: 'wamid.text.1' });

    const localTpl: MessageTemplate = {
      id: 't-local',
      user_id: 'u1',
      name: 'order_follow_up',
      category: 'Utility',
      language: 'en_US',
      header_type: 'text',
      header_content: 'Order Update',
      body_text: 'Hi {{1}}, your order {{2}} is packed!',
      footer_text: 'Reply anytime',
      status: 'APPROVED',
      meta_template_id: 'local-abc-123',
      created_at: '',
      updated_at: '',
    };

    const res = await deliverWhatsAppTemplateOrFallback({
      phoneNumberId: '12345',
      accessToken: 'EAAG_LIVE',
      to: '919876543210',
      templateName: 'order_follow_up',
      template: localTpl,
      params: ['Abinaya', '#ORD-9'],
    });

    expect(res).toEqual({ messageId: 'wamid.text.1', sentAsFreeform: true });
    expect(sendTemplateSpy).not.toHaveBeenCalled();
    expect(sendTextSpy).toHaveBeenCalledTimes(1);
    expect(sendTextSpy.mock.calls[0]?.[0]?.text).toContain('*Order Update*');
    expect(sendTextSpy.mock.calls[0]?.[0]?.text).toContain('Hi Abinaya, your order #ORD-9 is packed!');
    expect(sendTextSpy.mock.calls[0]?.[0]?.text).toContain('Reply anytime');
  });

  it('automatically falls back to freeform text when Meta rejects template (#132001)', async () => {
    const metaErr = Object.assign(new Error('(#132001) Template name does not exist in the translation'), {
      code: 132001,
    });
    const sendTemplateSpy = vi.spyOn(metaApi, 'sendTemplateMessage').mockRejectedValue(metaErr);
    const sendTextSpy = vi
      .spyOn(metaApi, 'sendTextMessage')
      .mockResolvedValue({ messageId: 'wamid.fallback.1' });

    const tpl: MessageTemplate = {
      id: 't-meta',
      user_id: 'u1',
      name: 'unapproved_promo',
      category: 'Marketing',
      language: 'en_US',
      body_text: 'Special offer for {{1}}!',
      status: 'PENDING',
      meta_template_id: '1234567890',
      created_at: '',
      updated_at: '',
    };

    const res = await deliverWhatsAppTemplateOrFallback({
      phoneNumberId: '12345',
      accessToken: 'EAAG_LIVE',
      to: '919876543210',
      templateName: 'unapproved_promo',
      template: tpl,
      params: ['Rahul'],
    });

    expect(sendTemplateSpy).toHaveBeenCalledTimes(1);
    expect(sendTextSpy).toHaveBeenCalledTimes(1);
    expect(sendTextSpy.mock.calls[0]?.[0]?.text).toBe('Special offer for Rahul!');
    expect(res).toEqual({ messageId: 'wamid.fallback.1', sentAsFreeform: true });
  });
});
