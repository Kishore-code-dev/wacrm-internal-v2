export type DownloadFormat = 'png' | 'svg';

export interface DownloadableAssetLike {
  id: string;
  type?: string | null;
  title?: string | null;
  media_url: string;
}

export function isSvgMediaUrl(mediaUrl: string): boolean {
  const lower = mediaUrl.trim().toLowerCase();
  return (
    lower.startsWith('data:image/svg+xml') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  );
}

export function detectNativeExtension(mediaUrl: string): 'png' | 'jpg' | 'webp' | 'svg' {
  const lower = mediaUrl.trim().toLowerCase();
  if (lower.startsWith('data:image/svg+xml') || lower.endsWith('.svg') || lower.includes('.svg?')) {
    return 'svg';
  }
  if (
    lower.startsWith('data:image/jpeg') ||
    lower.startsWith('data:image/jpg') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg')
  ) {
    return 'jpg';
  }
  if (lower.startsWith('data:image/webp') || lower.endsWith('.webp')) {
    return 'webp';
  }
  return 'png';
}

export function buildAssetDownloadFilename(
  asset: Pick<DownloadableAssetLike, 'id' | 'title' | 'media_url'>,
  format?: DownloadFormat,
): string {
  const slug = (asset.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const ext = format ?? detectNativeExtension(asset.media_url);
  const base = slug || `wacrm-asset-${asset.id.slice(0, 8)}`;
  return `${base}.${ext}`;
}

export function getExportDimensions(assetType?: string | null): { width: number; height: number } {
  if (assetType === 'thumbnail') {
    return { width: 1200, height: 630 };
  }
  return { width: 1080, height: 1080 };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}

async function rasterizeSvgUrlToPngBlob(
  mediaUrl: string,
  width: number,
  height: number,
): Promise<Blob> {
  const img = new Image();
  img.crossOrigin = 'anonymous';

  const loaded = new Promise<HTMLImageElement>((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for PNG export'));
  });
  img.src = mediaUrl;

  const decoded = await loaded;
  const canvas = document.createElement('canvas');
  canvas.width = decoded.naturalWidth || width;
  canvas.height = decoded.naturalHeight || height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.drawImage(decoded, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((out) => resolve(out), 'image/png'),
  );
  if (!blob) {
    throw new Error('Failed to encode PNG image');
  }
  return blob;
}

export async function downloadAssetToLocal(
  asset: DownloadableAssetLike,
  format: DownloadFormat = 'png',
): Promise<string> {
  const filename = buildAssetDownloadFilename(asset, format);
  const isSvg = isSvgMediaUrl(asset.media_url);

  if (format === 'png' && isSvg) {
    const { width, height } = getExportDimensions(asset.type);
    const pngBlob = await rasterizeSvgUrlToPngBlob(asset.media_url, width, height);
    triggerBlobDownload(pngBlob, filename);
    return filename;
  }

  const res = await fetch(asset.media_url);
  if (!res.ok) {
    throw new Error(`Failed to fetch asset image (${res.status})`);
  }
  const blob = await res.blob();
  triggerBlobDownload(blob, filename);
  return filename;
}
