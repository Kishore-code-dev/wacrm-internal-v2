export type DataProviderMode = 'local' | 'api';

export const DATA_PROVIDER_PREF_KEY = 'wacrm:data_provider';

export function getDataProviderMode(): DataProviderMode {
  const envMode = process.env.NEXT_PUBLIC_DATA_PROVIDER?.trim().toLowerCase();
  if (envMode === 'api') return 'api';
  if (envMode === 'local') return 'local';
  return 'local';
}

export function isLocalDataProvider(): boolean {
  return getDataProviderMode() === 'local';
}

export const API_ENDPOINTS = {
  contacts: '/api/v1/contacts',
  conversations: '/api/v1/conversations',
  messagesSend: '/api/whatsapp/send',
  whatsappConfig: '/api/whatsapp/config',
  channelConnections: '/api/channels/connections',
  leadSignals: '/api/leads/signals',
  leadAnalyze: '/api/leads/analyze',
  contentAssets: '/api/content/assets',
  aiConfig: '/api/ai/config',
  aiPlayground: '/api/ai/playground',
  flows: '/api/flows',
  automations: '/api/automations',
  members: '/api/account/members',
  apiKeys: '/api/account/api-keys',
  requirements: '/api/v1/requirements',
  tasks: '/api/v1/tasks',
} as const;
