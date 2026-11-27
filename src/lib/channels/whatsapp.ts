import type { ChannelAdapter } from './types';

/**
 * WhatsApp adapter foundation.
 *
 * Existing WhatsApp implementation remains in src/lib/whatsapp/* and existing routes.
 * This adapter provides a channel abstraction entry point so new code can depend on
 * a unified interface while we incrementally migrate WhatsApp-specific flows.
 */
export const whatsappChannelAdapter: ChannelAdapter = {
  channel: 'whatsapp',
  async isConfigured() {
    // Existing WhatsApp config checks are account-specific and live in whatsapp routes/libs.
    // Full migration into channel_connections happens incrementally.
    return false;
  },
};
