'use client';

import { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import type { Contact, Tag, ContactTag, CustomerSegment, AccountMember } from '@/types';
import { addContactTag } from '@/lib/contacts/tag-api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Search,
  Plus,
  Upload,
  MoreHorizontal,
  Pencil,
  Trash2,
  Loader2,
  Users,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Filter,
  X,
  MessageSquare,
  Download,
  Archive,
  BookmarkPlus,
  UserCheck,
  Tag as TagIcon,
  AlertTriangle,
  GitMerge,
  RefreshCw,
  ArrowLeftRight,
  CheckCircle2,
} from 'lucide-react';
import { ContactForm } from '@/components/contacts/contact-form';
import { ContactDetailView } from '@/components/contacts/contact-detail-view';
import { ImportModal } from '@/components/contacts/import-modal';
import { CustomFieldsManager } from '@/components/contacts/custom-fields-manager';
import { useCan } from '@/hooks/use-can';
import { GatedButton } from '@/components/ui/gated-button';
import { useLocale, useTranslations } from 'next-intl';
import {
  contactSearchFilter,
  contactSearchPattern,
} from '@/lib/contacts/search-filter';
import { pageAfterRangeError, pageAfterShrink } from '@/lib/contacts/page-bounds';
import type { ContactWithTags, InitialContactsData } from '@/lib/contacts/load-contacts';
import type { DuplicateCandidatePair } from '@/lib/contacts/identity';
import type { ContactMergeHistory } from '@/types';

const PAGE_SIZE = 25;

interface ContactsClientProps {
  initialData?: InitialContactsData;
}

function buildTagMap(tags: Tag[]): Record<string, Tag> {
  const map: Record<string, Tag> = {};
  for (const tag of tags) {
    map[tag.id] = tag;
  }
  return map;
}

export function ContactsClient({ initialData }: ContactsClientProps) {
  return (
    <Suspense fallback={null}>
      <ContactsClientInner initialData={initialData} />
    </Suspense>
  );
}

function ContactsClientInner({ initialData }: ContactsClientProps) {
  const t = useTranslations('Contacts.page');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const deepLinkContactId = searchParams.get('contactId');
  const tGate = useTranslations('GatedButton');
  const supabase = createClient();
  const canEdit = useCan('send-messages');
  const canEditSettings = useCan('edit-settings');

  const initialTagMap = initialData ? buildTagMap(initialData.tags) : {};

  const [contacts, setContacts] = useState<ContactWithTags[]>(
    initialData?.contacts ?? []
  );
  const [loading, setLoading] = useState(!initialData);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(initialData?.totalCount ?? 0);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editContact, setEditContact] = useState<Contact | null>(null);
  const [editContactTags, setEditContactTags] = useState<ContactTag[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailContactId, setDetailContactId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [customFieldsOpen, setCustomFieldsOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Contact | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk selection
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkWorking, setBulkWorking] = useState(false);

  // Business Operating Platform extensions: segments, archived toggle, owners
  const [showArchived, setShowArchived] = useState(false);
  const [segments, setSegments] = useState<CustomerSegment[]>([]);
  const [activeSegmentId, setActiveSegmentId] = useState<string>('');
  const [saveSegmentOpen, setSaveSegmentOpen] = useState(false);
  const [segmentName, setSegmentName] = useState('');
  const [savingSegment, setSavingSegment] = useState(false);
  const [members, setMembers] = useState<AccountMember[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidatePair[]>([]);
  const [mergeHistory, setMergeHistory] = useState<ContactMergeHistory[]>([]);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [swappedPairs, setSwappedPairs] = useState<Record<string, boolean>>({});
  const [confirmUncertainPair, setConfirmUncertainPair] = useState<Record<string, boolean>>({});
  const [mergingKey, setMergingKey] = useState<string | null>(null);

  // All tags for display
  const [tagsMap, setTagsMap] = useState<Record<string, Tag>>(initialTagMap);
  const tagsMapRef = useRef<Record<string, Tag>>(initialTagMap);

  const fetchSeq = useRef(0);
  const skipInitialTagsRef = useRef(Boolean(initialData));
  const skipInitialContactsRef = useRef(Boolean(initialData));

  useEffect(() => {
    if (!deepLinkContactId) return;
    const id = setTimeout(() => {
      setDetailContactId(deepLinkContactId);
      setDetailOpen(true);
    }, 0);
    return () => clearTimeout(id);
  }, [deepLinkContactId]);

  const fetchPlatformMeta = useCallback(async () => {
    try {
      const [segRes, memRes, dupRes] = await Promise.all([
        fetch('/api/segments'),
        fetch('/api/account/members'),
        fetch('/api/contacts/duplicates'),
      ]);
      if (segRes.ok) {
        const json = await segRes.json().catch(() => ({}));
        setSegments((json.data as CustomerSegment[]) ?? []);
      }
      if (memRes.ok) {
        const json = await memRes.json().catch(() => ({}));
        setMembers((json.members as AccountMember[]) ?? []);
      }
      if (dupRes.ok) {
        const json = await dupRes.json().catch(() => ({}));
        setDuplicates((json.duplicates as DuplicateCandidatePair[]) ?? []);
        setMergeHistory((json.history as ContactMergeHistory[]) ?? []);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchPlatformMeta();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchPlatformMeta]);

  const fetchTags = useCallback(async () => {
    try {
      const { data } = await supabase.from('tags').select('*');
      if (data) {
        const map: Record<string, Tag> = {};
        data.forEach((tg) => (map[tg.id] = tg));
        tagsMapRef.current = map;
        setTagsMap(map);
        setContacts((prev) =>
          prev.map((c) =>
            c.tags && c.tags.length > 0
              ? { ...c, tags: c.tags.map((tg) => map[tg.id] ?? tg) }
              : c
          )
        );
        setSelectedTagIds((prev) => {
          const pruned = prev.filter((id) => map[id]);
          return pruned.length === prev.length ? prev : pruned;
        });
      }
    } catch (err) {
      console.error('Failed to fetch tags:', err);
    }
  }, [supabase]);

  const fetchContacts = useCallback(async () => {
    const seq = ++fetchSeq.current;
    setLoading(true);
    setLoadError(null);
    setSelected(new Set());

    try {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const term = search.trim();

      let contactRows: Contact[];
      let count: number;
      let countIsExact = true;

      if (selectedTagIds.length > 0) {
        const { data, error } = await supabase.rpc('filter_contacts_by_tags', {
          p_tag_ids: selectedTagIds,
          p_search: contactSearchPattern(term),
          p_limit: PAGE_SIZE,
          p_offset: from,
        });
        if (seq !== fetchSeq.current) return;
        if (error) {
          setLoadError(t('toastFailedLoad'));
          toast.error(t('toastFailedLoad'));
          return;
        }
        const rows = (data ?? []) as { contact: Contact; total_count: number }[];
        contactRows = rows.map((r) => r.contact);
        count = rows.length > 0 ? Number(rows[0].total_count) : 0;
        countIsExact = rows.length > 0;
      } else {
        let query = supabase
          .from('contacts')
          .select('*', { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(from, to);

        const searchFilter = contactSearchFilter(term, { includeEmail: true });
        if (searchFilter) query = query.or(searchFilter);

        const { data, count: exactCount, error } = await query;
        if (seq !== fetchSeq.current) return;
        const pageInRange = error
          ? pageAfterRangeError(page, PAGE_SIZE, error)
          : null;
        if (pageInRange !== null && pageInRange !== page) {
          setPage(pageInRange);
          return;
        }
        if (error) {
          setLoadError(t('toastFailedLoad'));
          toast.error(t('toastFailedLoad'));
          return;
        }
        contactRows = data ?? [];
        count = exactCount ?? 0;
      }

      setTotalCount(count);

      const boundedPage = pageAfterShrink(page, count, PAGE_SIZE, countIsExact);
      if (contactRows.length === 0 && boundedPage !== page) {
        setPage(boundedPage);
        return;
      }

      if (contactRows.length === 0) {
        setContacts([]);
        return;
      }

      const contactIds = contactRows.map((c) => c.id);
      const [contactTagsRes, tagsLookupRes] = await Promise.all([
        supabase
          .from('contact_tags')
          .select('contact_id, tag_id, tags(*)')
          .in('contact_id', contactIds),
        Object.keys(tagsMapRef.current).length === 0
          ? supabase.from('tags').select('*')
          : Promise.resolve({ data: null }),
      ]);
      if (seq !== fetchSeq.current) return;

      const activeMap: Record<string, Tag> = { ...tagsMapRef.current };
      if (tagsLookupRes.data) {
        for (const tg of tagsLookupRes.data as Tag[]) {
          activeMap[tg.id] = tg;
        }
        tagsMapRef.current = activeMap;
        setTagsMap(activeMap);
      }

      const tagsByContact: Record<string, Tag[]> = {};
      for (const ct of (contactTagsRes.data ?? []) as unknown as Array<{
        contact_id: string;
        tag_id: string;
        tags?: Tag | Tag[] | null;
      }>) {
        if (!tagsByContact[ct.contact_id]) tagsByContact[ct.contact_id] = [];
        const joined = Array.isArray(ct.tags) ? ct.tags[0] : ct.tags;
        const resolved = joined ?? activeMap[ct.tag_id];
        if (resolved) tagsByContact[ct.contact_id].push(resolved);
      }

      const visibleRows = contactRows.filter((c) =>
        showArchived ? Boolean(c.archived_at) : !c.archived_at
      );

      const enriched: ContactWithTags[] = visibleRows.map((c) => ({
        ...c,
        tags: tagsByContact[c.id] ?? [],
      }));

      setContacts(enriched);
    } catch (err) {
      console.error('Failed to load contacts:', err);
      if (seq === fetchSeq.current) {
        setLoadError(t('toastFailedLoad'));
        toast.error(t('toastFailedLoad'));
      }
    } finally {
      if (seq === fetchSeq.current) {
        setLoading(false);
      }
    }
  }, [supabase, page, search, selectedTagIds, showArchived, t]);

  useEffect(() => {
    if (skipInitialTagsRef.current) {
      skipInitialTagsRef.current = false;
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchTags();
  }, [fetchTags]);

  useEffect(() => {
    if (
      skipInitialContactsRef.current &&
      page === 0 &&
      search === '' &&
      selectedTagIds.length === 0 &&
      !showArchived
    ) {
      skipInitialContactsRef.current = false;
      return;
    }
    skipInitialContactsRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchContacts();
  }, [fetchContacts, page, search, selectedTagIds.length, showArchived]);

  function openAddForm() {
    setEditContact(null);
    setEditContactTags([]);
    setFormOpen(true);
  }

  async function openEditForm(contact: Contact) {
    const { data } = await supabase
      .from('contact_tags')
      .select('*')
      .eq('contact_id', contact.id);
    setEditContact(contact);
    setEditContactTags(data ?? []);
    setFormOpen(true);
  }

  function openDetail(contactId: string) {
    setDetailContactId(contactId);
    setDetailOpen(true);
  }

  function confirmDelete(contact: Contact) {
    setDeleteTarget(contact);
    setDeleteConfirmOpen(true);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);

    const { error } = await supabase
      .from('contacts')
      .delete()
      .eq('id', deleteTarget.id);

    if (error) {
      toast.error(t('toastFailedDelete'));
    } else {
      toast.success(t('toastDeleted'));
      void fetchContacts();
    }

    setDeleting(false);
    setDeleteConfirmOpen(false);
    setDeleteTarget(null);
  }

  const allOnPageSelected =
    contacts.length > 0 && contacts.every((c) => selected.has(c.id));
  const someOnPageSelected = contacts.some((c) => selected.has(c.id));

  function toggleSelectAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        contacts.forEach((c) => next.delete(c.id));
      } else {
        contacts.forEach((c) => next.add(c.id));
      }
      return next;
    });
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = [...selected];
    if (ids.length === 0) return;
    setDeleting(true);

    const { error } = await supabase.from('contacts').delete().in('id', ids);

    if (error) {
      toast.error(t('toastBulkFailedDelete'));
    } else {
      toast.success(t('toastBulkDeleted', { count: ids.length }));
      setSelected(new Set());
      void fetchContacts();
    }

    setDeleting(false);
    setBulkDeleteOpen(false);
  }

  async function handleBulkArchive(archive: boolean) {
    const ids = [...selected];
    if (ids.length === 0) return;
    setBulkWorking(true);
    const { error } = await supabase
      .from('contacts')
      .update({ archived_at: archive ? new Date().toISOString() : null })
      .in('id', ids);
    setBulkWorking(false);
    if (error) {
      toast.error('Failed to update archive status');
      return;
    }
    toast.success(archive ? `Archived ${ids.length} contact(s)` : `Restored ${ids.length} contact(s)`);
    setSelected(new Set());
    void fetchContacts();
  }

  async function handleBulkAssignOwner(userId: string) {
    const ids = [...selected];
    if (ids.length === 0) return;
    setBulkWorking(true);
    const { error } = await supabase
      .from('contacts')
      .update({ owner_user_id: userId || null })
      .in('id', ids);
    setBulkWorking(false);
    if (error) {
      toast.error('Failed to assign owner');
      return;
    }
    toast.success(`Updated owner on ${ids.length} contact(s)`);
    setSelected(new Set());
    void fetchContacts();
  }

  async function handleBulkAddTag(tagId: string) {
    const ids = [...selected];
    if (ids.length === 0) return;
    setBulkWorking(true);
    try {
      await Promise.all(ids.map((cid) => addContactTag(cid, tagId).catch(() => null)));
      toast.success(`Added tag to ${ids.length} contact(s)`);
      setSelected(new Set());
      void fetchContacts();
    } finally {
      setBulkWorking(false);
    }
  }

  function handleExportCsv() {
    const header = ['Name', 'Phone', 'Email', 'Company', 'Channel', 'Tags', 'Created At'];
    const rows = contacts.map((c) => [
      c.name ?? '',
      c.phone ?? '',
      c.email ?? '',
      c.company ?? '',
      c.primary_channel ?? 'whatsapp',
      (c.tags ?? []).map((tg) => tg.name).join('; '),
      c.created_at,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `contacts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${contacts.length} contact(s) to CSV`);
  }

  function applySegment(segmentId: string) {
    setActiveSegmentId(segmentId);
    if (!segmentId) {
      setSelectedTagIds([]);
      setSearch('');
      setPage(0);
      return;
    }
    const seg = segments.find((s) => s.id === segmentId);
    if (!seg) return;
    setSelectedTagIds(Array.isArray(seg.criteria?.tagIds) ? seg.criteria.tagIds : []);
    setSearch(typeof seg.criteria?.search === 'string' ? seg.criteria.search : '');
    setPage(0);
  }

  async function handleSaveSegment() {
    if (!segmentName.trim()) return;
    setSavingSegment(true);
    try {
      const res = await fetch('/api/segments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: segmentName.trim(),
          criteria: {
            tagIds: selectedTagIds,
            search: search.trim() || undefined,
          },
          contact_count: contacts.length,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to save segment');
        return;
      }
      toast.success(`Saved segment "${segmentName.trim()}"`);
      setSegmentName('');
      setSaveSegmentOpen(false);
      await fetchPlatformMeta();
    } finally {
      setSavingSegment(false);
    }
  }

  async function handleMergePair(pair: DuplicateCandidatePair) {
    const pairKey = `${pair.primary.id}:${pair.duplicate.id}`;
    const swapped = Boolean(swappedPairs[pairKey]);
    const primary = swapped ? pair.duplicate : pair.primary;
    const secondary = swapped ? pair.primary : pair.duplicate;
    const needsConfirm = pair.confidence === 'uncertain_review';

    if (needsConfirm && !confirmUncertainPair[pairKey]) {
      toast.error('Confirm uncertain match before merging');
      return;
    }

    setMergingKey(pairKey);
    try {
      const res = await fetch('/api/contacts/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          primary_contact_id: primary.id,
          secondary_contact_id: secondary.id,
          confirm_uncertain: Boolean(confirmUncertainPair[pairKey]),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Merge failed');
        return;
      }
      toast.success(`Merged "${secondary.name || secondary.phone || secondary.email}" into "${primary.name || primary.phone || primary.email}"`);
      await Promise.all([fetchContacts(), fetchPlatformMeta()]);
    } finally {
      setMergingKey(null);
    }
  }

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const hasNext = page < totalPages - 1;
  const hasPrev = page > 0;

  const allTags = Object.values(tagsMap).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const hasActiveFilters = search.trim().length > 0 || selectedTagIds.length > 0;

  function toggleTagFilter(tagId: string) {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId]
    );
    setPage(0);
  }

  function clearTagFilters() {
    setSelectedTagIds([]);
    setPage(0);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('title')}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {totalCount > 0 ? t('subtitle', { count: totalCount }) : t('subtitleZero')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setDuplicatesOpen(true)}
            className="border-border text-foreground hover:bg-muted whitespace-nowrap shrink-0"
          >
            <GitMerge className="size-4 text-primary" />
            Duplicates
            {duplicates.length > 0 && (
              <span className="ml-1 inline-flex items-center justify-center rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 tabular-nums">
                {duplicates.length}
              </span>
            )}
          </Button>
          <Button
            variant="outline"
            onClick={handleExportCsv}
            disabled={contacts.length === 0}
            className="border-border text-muted-foreground hover:bg-muted whitespace-nowrap shrink-0"
          >
            <Download className="size-4" />
            Export CSV
          </Button>
          {canEditSettings && (
            <Button
              variant="outline"
              onClick={() => setCustomFieldsOpen(true)}
              className="border-border text-muted-foreground hover:bg-muted whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="size-4" />
              {t('customFieldsBtn')}
            </Button>
          )}
          <GatedButton
            variant="outline"
            canAct={canEdit}
            gateReason={tGate('reasons.addOrImportContacts')}
            onClick={() => setImportOpen(true)}
            className="border-border text-muted-foreground hover:bg-muted whitespace-nowrap shrink-0"
          >
            <Upload className="size-4" />
            {t('importBtn')}
          </GatedButton>
          <GatedButton
            canAct={canEdit}
            gateReason={tGate('reasons.addOrImportContacts')}
            onClick={openAddForm}
            className="bg-primary hover:bg-primary/90 text-primary-foreground whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            {t('addContactBtn')}
          </GatedButton>
        </div>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => void fetchContacts()} className="h-7 text-xs border-destructive/40">
            <RefreshCw className="size-3 mr-1" /> Retry
          </Button>
        </div>
      )}

      {duplicates.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-amber-400 shrink-0" />
            <span>
              Detected <strong>{duplicates.length}</strong> potential duplicate contact pair{duplicates.length === 1 ? '' : 's'} across channels. Review before merging to keep history intact.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDuplicatesOpen(true)}
            className="h-7 text-xs border-amber-500/40 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20 whitespace-nowrap shrink-0"
          >
            <GitMerge className="size-3.5 mr-1" /> Review Duplicates
          </Button>
        </div>
      )}

      {/* Search + tag filter */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder={t('searchPlaceholder')}
              className="pl-8 bg-muted/50 border-border text-foreground placeholder:text-muted-foreground"
            />
          </div>

          <Popover>
            <PopoverTrigger
              render={
                <Button
                  variant="outline"
                  className="border-border text-muted-foreground hover:bg-muted shrink-0"
                />
              }
            >
              <Filter className="size-4" />
              {t('filterByTags')}
              {selectedTagIds.length > 0 && (
                <span className="ml-1 inline-flex items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                  {selectedTagIds.length}
                </span>
              )}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-0">
              <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                <span className="text-sm font-medium text-popover-foreground">
                  {t('filterByTags')}
                </span>
                {selectedTagIds.length > 0 && (
                  <button
                    onClick={clearTagFilters}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    {t('clearAll')}
                  </button>
                )}
              </div>
              {allTags.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted-foreground text-center">
                  {t('noTagsYet')}
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto py-1">
                  {allTags.map((tag) => (
                    <label
                      key={tag.id}
                      className="flex items-center gap-2.5 px-3 py-1.5 cursor-pointer hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={selectedTagIds.includes(tag.id)}
                        onCheckedChange={() => toggleTagFilter(tag.id)}
                        aria-label={t('filterByTag', { name: tag.name })}
                      />
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: tag.color }}
                      />
                      <span className="text-sm text-popover-foreground truncate">
                        {tag.name}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </PopoverContent>
          </Popover>

          <Select
            value={activeSegmentId || '__all__'}
            onValueChange={(val) =>
              applySegment(val && val !== '__all__' ? val : '')
            }
          >
            <SelectTrigger aria-label="Filter by segment" className="h-9 rounded-lg border-border bg-card text-sm text-foreground">
              <SelectValue>
                {activeSegmentId
                  ? (() => {
                      const seg = segments.find((s) => s.id === activeSegmentId);
                      return seg ? `${seg.name} (${seg.contact_count ?? 0})` : `All Segments (${segments.length})`;
                    })()
                  : `All Segments (${segments.length})`}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All Segments ({segments.length})</SelectItem>
              {segments.map((seg) => (
                <SelectItem key={seg.id} value={seg.id}>
                  {seg.name} ({seg.contact_count ?? 0})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSaveSegmentOpen(true)}
              className="h-9 border-border text-muted-foreground hover:bg-muted shrink-0"
            >
              <BookmarkPlus className="size-4 mr-1.5" />
              Save Segment
            </Button>
          )}

          <Button
            variant={showArchived ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setShowArchived((prev) => !prev);
              setPage(0);
            }}
            className={showArchived ? 'h-9 shrink-0' : 'h-9 border-border text-muted-foreground hover:bg-muted shrink-0'}
          >
            <Archive className="size-4 mr-1.5" />
            {showArchived ? 'Showing Archived' : 'Show Archived'}
          </Button>
        </div>

        {/* Active tag-filter chips */}
        {selectedTagIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedTagIds.map((id) => {
              const tag = tagsMap[id];
              if (!tag) return null;
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: tag.color + '20',
                    color: tag.color,
                  }}
                >
                  {tag.name}
                  <button
                    onClick={() => toggleTagFilter(id)}
                    aria-label={t('removeTagFilter', { name: tag.name })}
                    className="hover:opacity-70"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              );
            })}
            <button
              onClick={clearTagFilters}
              className="text-xs text-muted-foreground hover:text-foreground px-1"
            >
              {t('clearAll')}
            </button>
          </div>
        )}
      </div>

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-2">
          <p className="text-sm text-foreground">
            {t('selectedCount', { count: selected.size })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && allTags.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" size="sm" disabled={bulkWorking} className="border-border">
                      <TagIcon className="size-3.5 mr-1" />
                      Add Tag
                    </Button>
                  }
                />
                <DropdownMenuContent align="end" className="bg-popover border-border">
                  {allTags.map((tg) => (
                    <DropdownMenuItem
                      key={tg.id}
                      onClick={() => void handleBulkAddTag(tg.id)}
                    >
                      <span className="size-2 rounded-full mr-2" style={{ backgroundColor: tg.color }} />
                      {tg.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {canEdit && members.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" size="sm" disabled={bulkWorking} className="border-border">
                      <UserCheck className="size-3.5 mr-1" />
                      Assign Owner
                    </Button>
                  }
                />
                <DropdownMenuContent align="end" className="bg-popover border-border">
                  {members.map((m) => (
                    <DropdownMenuItem
                      key={m.user_id}
                      onClick={() => void handleBulkAssignOwner(m.user_id)}
                    >
                      {m.full_name || m.email || m.role}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <GatedButton
              variant="outline"
              size="sm"
              canAct={canEdit}
              gateReason={tGate('reasons.addOrImportContacts')}
              disabled={bulkWorking}
              onClick={() => void handleBulkArchive(!showArchived)}
              className="border-border"
            >
              <Archive className="size-3.5 mr-1" />
              {showArchived ? 'Restore' : 'Archive'}
            </GatedButton>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelected(new Set())}
              className="text-muted-foreground hover:text-foreground"
            >
              {t('clearSelection')}
            </Button>
            <GatedButton
              variant="destructive"
              size="sm"
              canAct={canEdit}
              gateReason={tGate('reasons.deleteContacts')}
              onClick={() => setBulkDeleteOpen(true)}
            >
              <Trash2 className="size-4" />
              {t('deleteSelected')}
            </GatedButton>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-border bg-card backdrop-blur-sm overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="w-11 pl-4">
                <Checkbox
                  checked={allOnPageSelected}
                  indeterminate={!allOnPageSelected && someOnPageSelected}
                  onCheckedChange={toggleSelectAll}
                  disabled={contacts.length === 0}
                  aria-label={t('selectAllOnPage')}
                />
              </TableHead>
              <TableHead className="text-muted-foreground">{t('tableColumns.name')}</TableHead>
              <TableHead className="text-muted-foreground">{t('tableColumns.phone')}</TableHead>
              <TableHead className="text-muted-foreground hidden md:table-cell">{t('tableColumns.email')}</TableHead>
              <TableHead className="text-muted-foreground hidden lg:table-cell">{t('tableColumns.company')}</TableHead>
              <TableHead className="text-muted-foreground hidden md:table-cell">{t('tableColumns.tags')}</TableHead>
              <TableHead className="text-muted-foreground hidden lg:table-cell">{t('tableColumns.createdAt')}</TableHead>
              <TableHead className="text-muted-foreground w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <TableRow key={`skeleton-${idx}`} className="border-border">
                  <TableCell className="pl-4"><div className="h-4 w-4 animate-pulse rounded bg-muted" /></TableCell>
                  <TableCell><div className="h-4 w-32 animate-pulse rounded bg-muted" /></TableCell>
                  <TableCell><div className="h-4 w-28 animate-pulse rounded bg-muted" /></TableCell>
                  <TableCell className="hidden md:table-cell"><div className="h-4 w-40 animate-pulse rounded bg-muted" /></TableCell>
                  <TableCell className="hidden lg:table-cell"><div className="h-4 w-24 animate-pulse rounded bg-muted" /></TableCell>
                  <TableCell className="hidden md:table-cell"><div className="h-5 w-16 animate-pulse rounded-full bg-muted" /></TableCell>
                  <TableCell className="hidden lg:table-cell"><div className="h-4 w-20 animate-pulse rounded bg-muted" /></TableCell>
                  <TableCell />
                </TableRow>
              ))
            ) : contacts.length === 0 ? (
              <TableRow className="border-border">
                <TableCell colSpan={8} className="text-center py-12">
                  <div className="flex flex-col items-center gap-2">
                    <Users className="size-8 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      {hasActiveFilters
                        ? t('noContactsMatch')
                        : t('noContactsYet')}
                    </p>
                    {!hasActiveFilters && (
                      <GatedButton
                        canAct={canEdit}
                        gateReason={tGate('reasons.addOrImportContacts')}
                        variant="outline"
                        size="sm"
                        onClick={openAddForm}
                        className="mt-2 border-border text-muted-foreground hover:bg-muted"
                      >
                        <Plus className="size-3.5" />
                        {t('addFirstContact')}
                      </GatedButton>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              contacts.map((contact) => (
                <TableRow
                  key={contact.id}
                  className="border-border hover:bg-muted/50 cursor-pointer"
                  onClick={() => openDetail(contact.id)}
                >
                  <TableCell className="pl-4" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selected.has(contact.id)}
                      onCheckedChange={() => toggleSelect(contact.id)}
                      aria-label={t('selectContact', { name: contact.name || contact.phone })}
                    />
                  </TableCell>
                  <TableCell className="text-foreground font-medium">
                    <div className="flex flex-col gap-1">
                      <span>{contact.name || <span className="text-muted-foreground italic">{t('unnamed')}</span>}</span>
                      <div className="flex flex-wrap items-center gap-1">
                        {contact.phone && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400 whitespace-nowrap shrink-0">
                            WA
                          </span>
                        )}
                        {(contact.ig_user_id || contact.ig_username) && (
                          <span className="rounded bg-pink-500/15 px-1.5 py-0.5 text-[10px] font-medium text-pink-400 whitespace-nowrap shrink-0">
                            IG{contact.ig_username ? ` @${contact.ig_username.replace(/^@/, '')}` : ''}
                          </span>
                        )}
                        {(contact.fb_user_id || contact.fb_profile_name) && (
                          <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-medium text-blue-400 whitespace-nowrap shrink-0">
                            FB
                          </span>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    {contact.phone || (contact.ig_username ? `@${contact.ig_username.replace(/^@/, '')}` : '-')}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell text-sm">
                    {contact.email || <span className="text-muted-foreground">-</span>}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden lg:table-cell text-sm">
                    {contact.company || <span className="text-muted-foreground">-</span>}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {contact.tags && contact.tags.length > 0 ? (
                        contact.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag.id}
                            className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium"
                            style={{
                              backgroundColor: tag.color + '20',
                              color: tag.color,
                            }}
                          >
                            {tag.name}
                          </span>
                        ))
                      ) : (
                        <span className="text-muted-foreground text-xs">-</span>
                      )}
                      {contact.tags && contact.tags.length > 3 && (
                        <span className="text-[10px] text-muted-foreground">
                          +{contact.tags.length - 3}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs hidden lg:table-cell">
                    {new Date(contact.created_at).toLocaleDateString(locale, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground hover:text-foreground"
                            onClick={(e) => e.stopPropagation()}
                          />
                        }
                      >
                        <MoreHorizontal className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="bg-popover border-border"
                      >
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/inbox?contactId=${encodeURIComponent(contact.id)}`);
                          }}
                          className="text-popover-foreground focus:bg-muted focus:text-foreground"
                        >
                          <MessageSquare className="size-4" />
                          Open in Inbox
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditForm(contact);
                          }}
                          className="text-popover-foreground focus:bg-muted focus:text-foreground"
                        >
                          <Pencil className="size-4" />
                          {t('editAction')}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator className="bg-border" />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            confirmDelete(contact);
                          }}
                        >
                          <Trash2 className="size-4" />
                          {t('deleteAction')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            {t('showingPagination', {
              start: page * PAGE_SIZE + 1,
              end: Math.min((page + 1) * PAGE_SIZE, totalCount),
              total: totalCount
            })}
          </p>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              disabled={!hasPrev}
              onClick={() => setPage((p) => p - 1)}
              className="border-border text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="text-xs text-muted-foreground px-2">
              {t('pageCount', { page: page + 1, total: totalPages })}
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={!hasNext}
              onClick={() => setPage((p) => p + 1)}
              className="border-border text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Contact Form Dialog */}
      <ContactForm
        open={formOpen}
        onOpenChange={setFormOpen}
        contact={editContact}
        contactTags={editContactTags}
        onSaved={() => {
          void fetchContacts();
          void fetchTags();
        }}
        onViewExisting={(id) => {
          setFormOpen(false);
          openDetail(id);
        }}
      />

      {/* Contact Detail Sheet */}
      <ContactDetailView
        open={detailOpen}
        onOpenChange={setDetailOpen}
        contactId={detailContactId}
        onUpdated={() => {
          void fetchContacts();
        }}
      />

      {/* Import Modal */}
      <ImportModal
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => {
          void fetchContacts();
        }}
      />

      {/* Custom Fields Manager (admin+) */}
      {canEditSettings && (
        <CustomFieldsManager
          open={customFieldsOpen}
          onOpenChange={setCustomFieldsOpen}
        />
      )}

      {/* Delete Confirmation */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-popover-foreground">{t('deleteContactTitle')}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {t('deleteContactDesc', { name: deleteTarget?.name || deleteTarget?.phone || '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-popover border-border">
            <Button
              variant="outline"
              onClick={() => setDeleteConfirmOpen(false)}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting && <Loader2 className="size-4 animate-spin" />}
              {t('deleteBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Delete Confirmation */}
      <Dialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-popover-foreground">
              {t('deleteBulkTitle')}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {t('deleteBulkDesc', { count: selected.size })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-popover border-border">
            <Button
              variant="outline"
              onClick={() => setBulkDeleteOpen(false)}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleBulkDelete}
              disabled={deleting}
            >
              {deleting && <Loader2 className="size-4 animate-spin" />}
              {t('deleteBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Save Segment Dialog */}
      <Dialog open={saveSegmentOpen} onOpenChange={setSaveSegmentOpen}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-popover-foreground">Save Customer Segment</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Save the current search and tag filter criteria as a reusable marketing &amp; CRM segment.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Input
              value={segmentName}
              onChange={(e) => setSegmentName(e.target.value)}
              placeholder="e.g. High-Intent WhatsApp VIPs"
              className="bg-muted border-border text-foreground"
            />
          </div>
          <DialogFooter className="bg-popover border-border">
            <Button
              variant="outline"
              onClick={() => setSaveSegmentOpen(false)}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleSaveSegment()}
              disabled={savingSegment || !segmentName.trim()}
            >
              {savingSegment && <Loader2 className="size-4 animate-spin mr-1" />}
              Save Segment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Duplicate Detection & Safe Merge Modal */}
      <Dialog open={duplicatesOpen} onOpenChange={setDuplicatesOpen}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-popover-foreground">
              <GitMerge className="size-4 text-primary" />
              Duplicate Contact Review &amp; Safe Merge
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Unifies profiles across WhatsApp, Instagram, Facebook, and Website enquiries while preserving all conversation threads, deals, and audit history.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            {duplicates.length === 0 ? (
              <div className="rounded-xl border border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
                <CheckCircle2 className="size-6 text-emerald-400 mx-auto mb-2" />
                No unresolved duplicate contact profiles detected.
              </div>
            ) : (
              <div className="space-y-3">
                {duplicates.map((pair) => {
                  const pairKey = `${pair.primary.id}:${pair.duplicate.id}`;
                  const swapped = Boolean(swappedPairs[pairKey]);
                  const primary = swapped ? pair.duplicate : pair.primary;
                  const secondary = swapped ? pair.primary : pair.duplicate;
                  const isUncertain = pair.confidence === 'uncertain_review';
                  const confirmed = Boolean(confirmUncertainPair[pairKey]);

                  return (
                    <div key={pairKey} className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase whitespace-nowrap shrink-0 ${
                              isUncertain
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            }`}
                          >
                            {isUncertain ? 'Needs Confirmation' : 'High Confidence'}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {pair.reasons.join(' · ')}
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setSwappedPairs((prev) => ({ ...prev, [pairKey]: !prev[pairKey] }))
                          }
                          className="h-7 text-xs"
                        >
                          <ArrowLeftRight className="size-3 mr-1" /> Swap Primary
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5 space-y-1">
                          <p className="text-[10px] font-semibold uppercase text-primary">Keep Primary</p>
                          <p className="font-semibold text-foreground">{primary.name || 'Unnamed'}</p>
                          <p className="text-muted-foreground font-mono">{primary.phone || '-'}</p>
                          <p className="text-muted-foreground">{primary.email || '-'}</p>
                          <p className="text-[11px] text-muted-foreground capitalize">
                            Channel: {primary.primary_channel || 'whatsapp'}
                            {primary.ig_username ? ` (@${primary.ig_username.replace(/^@/, '')})` : ''}
                          </p>
                        </div>
                        <div className="rounded-lg border border-border bg-background/40 p-2.5 space-y-1">
                          <p className="text-[10px] font-semibold uppercase text-muted-foreground">Merge &amp; Archive</p>
                          <p className="font-semibold text-foreground">{secondary.name || 'Unnamed'}</p>
                          <p className="text-muted-foreground font-mono">{secondary.phone || '-'}</p>
                          <p className="text-muted-foreground">{secondary.email || '-'}</p>
                          <p className="text-[11px] text-muted-foreground capitalize">
                            Channel: {secondary.primary_channel || 'whatsapp'}
                            {secondary.ig_username ? ` (@${secondary.ig_username.replace(/^@/, '')})` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {isUncertain ? (
                          <label className="flex items-center gap-2 text-xs text-amber-200 cursor-pointer">
                            <Checkbox
                              checked={confirmed}
                              onCheckedChange={(v) =>
                                setConfirmUncertainPair((prev) => ({ ...prev, [pairKey]: Boolean(v) }))
                              }
                            />
                            Confirm these profiles belong to the same customer
                          </label>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            Identifiers align safely for automatic merge
                          </span>
                        )}

                        <Button
                          size="sm"
                          disabled={!canEdit || mergingKey === pairKey || (isUncertain && !confirmed)}
                          onClick={() => void handleMergePair(pair)}
                          className="h-8 text-xs whitespace-nowrap shrink-0"
                        >
                          {mergingKey === pairKey ? (
                            <Loader2 className="size-3.5 animate-spin mr-1" />
                          ) : (
                            <GitMerge className="size-3.5 mr-1" />
                          )}
                          Merge Profiles
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {mergeHistory.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border">
                <p className="text-xs font-semibold text-foreground">Recent Merge Audit History</p>
                <div className="space-y-1.5">
                  {mergeHistory.slice(0, 6).map((h) => {
                    const snap = (h.merged_snapshot ?? {}) as Record<string, unknown>;
                    return (
                      <div key={h.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-medium text-foreground">
                            Merged {String(snap.name || h.merged_contact_id)}
                          </span>
                          <span className="text-muted-foreground"> · {h.reason}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          {new Date(h.created_at).toLocaleDateString(locale)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="bg-popover border-border">
            <Button variant="outline" onClick={() => setDuplicatesOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
