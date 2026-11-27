import type { ChannelAdapter, ChannelInboundMessage, ChannelSendResult } from './types';

/**
 * Instagram Messaging adapter (foundation stub).
 *
 * TODO (Phase 1 completion): implement Meta webhook verification/parsing and send API.
 * Requires Meta app permissions, Instagram professional account connection, and webhook subscription.
 */
export const instagramChannelAdapter: ChannelAdapter = {
  channel: 'instagram',
  async parseInbound(_payload: unknown): Promise<ChannelInboundMessage[]> {
    return [];
  },
  async send(): Promise<ChannelSendResult> {
    throw new Error('Instagram adapter not implemented yet. Configure Meta app and implement send adapter.');
  },
  async isConfigured() {
    return false;
  },
};
