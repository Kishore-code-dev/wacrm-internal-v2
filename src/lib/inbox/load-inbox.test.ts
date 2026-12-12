import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadInitialInboxData } from './load-inbox';

describe('loadInitialInboxData', () => {
  it('avoids duplicate messages query when default conversation matches preloadConvId', async () => {
    const messageQueries: Array<{ table: string; convId?: unknown }> = [];

    const mockChain = (table: string) => {
      const filters: Record<string, unknown> = {};
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (col: string, val: unknown) => {
          filters[col] = val;
          return chain;
        },
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (table === 'whatsapp_config') return { data: { status: 'connected' }, error: null };
          return { data: null, error: null };
        },
        then: (resolve: (val: unknown) => void) => {
          if (table === 'conversations') {
            return Promise.resolve({
              data: [
                {
                  id: 'conv-1',
                  contact_id: 'c1',
                  last_message_at: '2026-12-01T10:00:00Z',
                  contact: { id: 'c1', name: 'Priya' },
                },
              ],
              error: null,
            }).then(resolve);
          }
          if (table === 'tags') {
            return Promise.resolve({ data: [{ id: 't1', name: 'VIP' }], error: null }).then(resolve);
          }
          if (table === 'messages') {
            messageQueries.push({ table, convId: filters.conversation_id });
            return Promise.resolve({
              data: [{ id: 'm1', conversation_id: 'conv-1', content_text: 'Hi' }],
              error: null,
            }).then(resolve);
          }
          if (table === 'message_reactions') {
            return Promise.resolve({
              data: [{ id: 'r1', message_id: 'm1', emoji: '👍' }],
              error: null,
            }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
      return chain;
    };

    const fakeSupabase = {
      from: (table: string) => mockChain(table),
    } as unknown as SupabaseClient;

    const data = await loadInitialInboxData(fakeSupabase, null, null);
    assert.equal(messageQueries.length, 1);
    assert.equal(data.initialPreloadConvId, 'conv-1');
    assert.equal(data.defaultConvId, 'conv-1');
    assert.equal(data.initialMessages.length, 1);
    assert.equal(data.defaultMessages.length, 1);
    assert.equal(data.initialReactions?.length, 1);
  });
});
