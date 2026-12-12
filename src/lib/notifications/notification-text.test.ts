import { describe, expect, it } from 'vitest';
import { notificationText } from './notification-text';
import type { Translate } from '@/lib/i18n/translate';

const enT: Translate = (key, values) => {
  if (key === 'assignedTitle') return 'New conversation assigned';
  if (key === 'assignedBody') {
    return `${values?.actor} assigned you a conversation with ${values?.contact}`;
  }
  if (key === 'unknownActor') return 'Someone';
  if (key === 'unknownContact') return 'a contact';
  return key;
};

describe('notificationText', () => {
  it('preserves real inbound DM, WhatsApp, comment, and lead notification titles & bodies', () => {
    expect(
      notificationText(
        {
          type: 'conversation_assigned',
          title: 'New Instagram DM message',
          body: 'Kishore: Hi! Looking for pricing',
        },
        {},
        enT,
      ),
    ).toEqual({
      title: 'New Instagram DM message',
      body: 'Kishore: Hi! Looking for pricing',
    });

    expect(
      notificationText(
        {
          type: 'conversation_assigned',
          title: 'New Facebook post comment lead',
          body: 'Sofia Chen: "Interested in demo" (Score 84)',
        },
        {},
        enT,
      ),
    ).toEqual({
      title: 'New Facebook post comment lead',
      body: 'Sofia Chen: "Interested in demo" (Score 84)',
    });
  });

  it('still localizes genuine conversation assignment notifications', () => {
    expect(
      notificationText(
        {
          type: 'conversation_assigned',
          title: 'New conversation assigned',
          body: 'Old text',
        },
        { actor: 'Priya', contact: 'Acme Corp' },
        enT,
      ),
    ).toEqual({
      title: 'New conversation assigned',
      body: 'Priya assigned you a conversation with Acme Corp',
    });
  });
});
