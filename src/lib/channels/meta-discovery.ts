export interface GraphPageItem {
  id?: string;
  name?: string;
  access_token?: string;
  instagram_business_account?: {
    id?: string;
    username?: string;
    name?: string;
  };
}

export interface DiscoveredIgAccount {
  id: string;
  username?: string;
  name?: string;
  pageId?: string;
}

export function extractCandidateNumericIds(inputs: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of inputs) {
    const val = typeof raw === 'string' ? raw.trim() : '';
    if (!val || !/^\d+$/.test(val)) continue;
    if (!seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

/**
 * Derive normalized IG Business accounts from discovered Facebook Pages.
 * Each Page that has a linked `instagram_business_account` yields an IG Business ID
 * paired with its parent `pageId` so callers don't mix up the Facebook Page ID and IG ID.
 */
export function extractInstagramAccountsFromPages(pages: GraphPageItem[]): DiscoveredIgAccount[] {
  const out: DiscoveredIgAccount[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    const ig = page.instagram_business_account;
    const igId = ig?.id ? String(ig.id).trim() : '';
    if (!igId || seen.has(igId)) continue;
    seen.add(igId);
    out.push({
      id: igId,
      username: ig?.username,
      name: ig?.name || page.name,
      pageId: page.id ? String(page.id) : undefined,
    });
  }
  return out;
}

/**
 * Returns true when an existing Instagram connection mistakenly stores the Facebook Page ID
 * instead of its linked Instagram Business Account ID (a very common Meta Business Manager mix-up).
 */
export function isMismatchedInstagramConnection(
  existingExternalId: string | null | undefined,
  discoveredPageIds: string[],
  discoveredIgId: string,
): boolean {
  const ext = (existingExternalId ?? '').trim();
  if (!ext) return false;
  if (ext === discoveredIgId) return false;
  if (!/^\d+$/.test(ext)) return true;
  return discoveredPageIds.includes(ext);
}
