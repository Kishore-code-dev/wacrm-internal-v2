import type { ChannelType } from '@/types';
import type { ChannelAdapter } from './types';
import { whatsappChannelAdapter } from './whatsapp';
import { instagramChannelAdapter } from './instagram';
import { facebookChannelAdapter } from './facebook';

const adapters: Record<ChannelType, ChannelAdapter> = {
  whatsapp: whatsappChannelAdapter,
  instagram: instagramChannelAdapter,
  facebook: facebookChannelAdapter,
};

export function getChannelAdapter(channel: ChannelType): ChannelAdapter {
  return adapters[channel];
}

export function listChannelAdapters(): ChannelAdapter[] {
  return Object.values(adapters);
}

export function isSupportedChannel(value: string): value is ChannelType {
  return value === 'whatsapp' || value === 'instagram' || value === 'facebook';
}
