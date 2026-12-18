import { describe, it, expect } from 'vitest';
import {
  parseGraphConversationMessages,
  selectCustomerParticipant,
  type GraphConversationItem,
} from './meta-sync';

describe('selectCustomerParticipant', () => {
  it('picks the customer participant instead of the connected Business IG / FB Page ID or username', () => {
    const customer = selectCustomerParticipant(
      [
        { id: '17841456655445987', username: 'zencyrustech', name: 'ZenCyrus Tech' },
        { id: '9988776655443322', username: 'kiso0re_', name: 'Kishore' },
      ],
      ['17841456655445987', '1512381731956291'],
      ['@zencyrustech'],
    );

    expect(customer).toEqual({
      id: '9988776655443322',
      name: 'Kishore',
      username: 'kiso0re_',
    });
  });

  it('skips business participants matched only by @username when Graph ID differs', () => {
    const customer = selectCustomerParticipant(
      [
        { id: '111111111111111', username: 'zencyrustech' },
        { id: '222222222222222', username: 'kiso0re_' },
      ],
      ['17841456655445987'],
      ['zencyrustech'],
    );

    expect(customer?.id).toBe('222222222222222');
    expect(customer?.username).toBe('kiso0re_');
    expect(customer?.name).toBe('@kiso0re_');
  });

  it('returns null when only business participants exist', () => {
    const customer = selectCustomerParticipant(
      [{ id: '1512381731956291', name: 'ZenCyrus Tech' }],
      ['1512381731956291'],
    );
    expect(customer).toBeNull();
  });
});

describe('parseGraphConversationMessages', () => {
  it('separates inbound customer DMs and outbound business echoes sorted chronologically with attachments', () => {
    const conv: GraphConversationItem = {
      id: 'conv_1',
      messages: {
        data: [
          {
            id: 'm_agent_echo',
            message: 'Sure, sending our pricing deck now!',
            created_time: '2026-12-14T08:05:00+0000',
            from: { id: '17841456655445987', username: 'zencyrustech', name: 'ZenCyrus' },
          },
          {
            id: 'm_customer_first',
            message: 'Hi! Saw your reel, what is the pricing?',
            created_time: '2026-12-14T08:01:00+0000',
            from: { id: '9988776655443322', username: 'kiso0re_', name: 'Kishore' },
          },
          {
            id: 'm_customer_img',
            created_time: '2026-12-14T08:02:00+0000',
            from: { id: '9988776655443322', username: 'kiso0re_' },
            attachments: {
              data: [
                {
                  mime_type: 'image/jpeg',
                  image_data: { url: 'https://cdn.example.com/photo.jpg' },
                },
              ],
            },
          },
          {
            id: 'm_empty',
            created_time: '2026-12-14T08:03:00+0000',
            from: { id: '9988776655443322' },
          },
        ],
      },
    };

    const parsed = parseGraphConversationMessages(
      conv,
      ['17841456655445987', '1512381731956291'],
      ['zencyrustech'],
    );

    expect(parsed).toHaveLength(3);
    expect(parsed[0].externalMessageId).toBe('m_customer_first');
    expect(parsed[0].senderType).toBe('customer');
    expect(parsed[0].contentType).toBe('text');
    expect(parsed[0].text).toBe('Hi! Saw your reel, what is the pricing?');

    expect(parsed[1].externalMessageId).toBe('m_customer_img');
    expect(parsed[1].senderType).toBe('customer');
    expect(parsed[1].contentType).toBe('image');
    expect(parsed[1].mediaUrl).toBe('https://cdn.example.com/photo.jpg');
    expect(parsed[1].senderName).toBe('@kiso0re_');

    expect(parsed[2].externalMessageId).toBe('m_agent_echo');
    expect(parsed[2].senderType).toBe('agent');
    expect(parsed[2].text).toBe('Sure, sending our pricing deck now!');
  });
});
