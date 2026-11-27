import type { ChannelAdapter, ChannelInboundMessage, ChannelSendResult } from './types';

/**
 * Facebook Messenger adapter (foundation stub).
 *
 * TODO (Phase 1 completion): implement Meta webhook verification/parsing and send API.
 * Requires Meta app permissions, Facebook Page connection, and webhook subscription.
 */
export const facebookChannelAdapter: ChannelAdapter = {
  channel: 'facebook',
  async parseInbound(_payload: unknown): Promise<ChannelInboundMessage[]> {
    return [];
  },
  async send(): Promise<ChannelSendResult> {
    throw new Error('Facebook Messenger adapter not implemented yet. Configure Meta app and implement send adapter.');
  },
  async isConfigured() {
    return false;
  },
};
