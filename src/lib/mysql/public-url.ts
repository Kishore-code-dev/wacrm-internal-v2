export function buildMysqlPublicUrl(bucket: string, path: string): string {
  const cleanBucket = encodeURIComponent(bucket);
  const cleanPath = path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const rel = `/api/storage/${cleanBucket}/${cleanPath}`;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${rel}`;
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
  return siteUrl ? `${siteUrl}${rel}` : rel;
}
