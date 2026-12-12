import { describe, it, expect } from 'vitest';
import {
  buildAssetDownloadFilename,
  detectNativeExtension,
  getExportDimensions,
  isSvgMediaUrl,
} from './download-image';

describe('Content Studio local image export helpers', () => {
  it('detects SVG data URIs and raster formats accurately', () => {
    expect(isSvgMediaUrl('data:image/svg+xml;utf8,%3Csvg%3E')).toBe(true);
    expect(isSvgMediaUrl('/api/storage/chat-media/a/img.svg')).toBe(true);
    expect(isSvgMediaUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(false);

    expect(detectNativeExtension('data:image/svg+xml;utf8,abc')).toBe('svg');
    expect(detectNativeExtension('data:image/jpeg;base64,abc')).toBe('jpg');
    expect(detectNativeExtension('data:image/webp;base64,abc')).toBe('webp');
    expect(detectNativeExtension('/api/storage/chat-media/a/123.png')).toBe('png');
  });

  it('builds sanitized local download filenames with requested extension', () => {
    expect(
      buildAssetDownloadFilename(
        {
          id: '12345678-abcd',
          title: 'Diwali 20% Off — WhatsApp Ad!',
          media_url: 'data:image/svg+xml;utf8,abc',
        },
        'png',
      ),
    ).toBe('diwali-20-off-whatsapp-ad.png');

    expect(
      buildAssetDownloadFilename(
        {
          id: 'abcdef12-3456',
          title: null,
          media_url: 'data:image/svg+xml;utf8,abc',
        },
        'svg',
      ),
    ).toBe('wacrm-asset-abcdef12.svg');
  });

  it('maps asset types to crisp export dimensions', () => {
    expect(getExportDimensions('image')).toEqual({ width: 1080, height: 1080 });
    expect(getExportDimensions('thumbnail')).toEqual({ width: 1200, height: 630 });
  });
});
