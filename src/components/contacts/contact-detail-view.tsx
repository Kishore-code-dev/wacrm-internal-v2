'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { apiClient } from '@/lib/api/client';
import { addContactTag, deleteContactTag } from '@/lib/contacts/tag-api';
import { useAuth } from '@/hooks/use-auth';
import { formatCurrency } from '@/lib/currency';
import { toast } from 'sonner';
import type { Contact, Tag, ContactTag, ContactNote, CustomField, ContactCustomValue, Deal, MessageTemplate, CrmTask, Lead, AccountMember, CustomerRequirement, AfterSalesRecord } from '@/types';
import {
  TemplatePicker,
  type TemplateSendValues,
} from '@/components/inbox/template-picker';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Phone,
  Mail,
  Building2,
  Copy,
  Check,
  Loader2,
  Plus,
  Trash2,
  Save,
  X,
  DollarSign,
  LayoutTemplate,
  MessageSquare,
  Sparkles,
  Target,
  Archive,
  CheckCircle2,
  ExternalLink,
  Clock,
  GitMerge,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { planCustomValueWrites } from '@/lib/contacts/custom-value-writes';
import { contactHandle } from '@/lib/whatsapp/wa-identity';
import { parseInternationalPhone } from '@/lib/whatsapp/phone-utils';

interface ContactDetailViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId: string | null;
  onUpdated: () => void;
}

export function ContactDetailView({
  open,
  onOpenChange,
  contactId,
  onUpdated,
}: ContactDetailViewProps) {
  const t = useTranslations('Contacts.detailView');
  const locale = useLocale();
  const router = useRouter();
  const supabase = createClient();
  const { accountId, defaultCurrency } = useAuth();

  const [contact, setContact] = useState<Contact | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Send template — lets the business initiate (or re-open) a conversation
  // with this contact by sending an approved template. The send route
  // find-or-creates the conversation, so no inbound message is required.
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [sendingTemplate, setSendingTemplate] = useState(false);

  // Details tab
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);

  // Tags tab
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [contactTagIds, setContactTagIds] = useState<string[]>([]);
  const [savingTags, setSavingTags] = useState(false);

  // Notes tab
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [newNote, setNewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [loadingNotes, setLoadingNotes] = useState(false);

  // Custom fields tab
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [savingCustom, setSavingCustom] = useState(false);
  const [loadingCustom, setLoadingCustom] = useState(false);

  // Deals tab
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(false);

  // Tasks & Leads tabs + AI Copilot
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [creatingLead, setCreatingLead] = useState(false);

  const [members, setMembers] = useState<AccountMember[]>([]);
  const [ownerUserId, setOwnerUserId] = useState('');

  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotAction, setCopilotAction] = useState<string | null>(null);
  const [copilotText, setCopilotText] = useState<string | null>(null);
  const [copilotError, setCopilotError] = useState<string | null>(null);

  const [timelineEvents, setTimelineEvents] = useState<
    Array<{ id: string; kind: string; channel: string; title: string; body: string; timestamp: string; href?: string }>
  >([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [allContactsForMerge, setAllContactsForMerge] = useState<Contact[]>([]);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergingManual, setMergingManual] = useState(false);
  const [contactRequirements, setContactRequirements] = useState<CustomerRequirement[]>([]);
  const [contactAfterSales, setContactAfterSales] = useState<AfterSalesRecord[]>([]);

  const fetchContact = useCallback(async () => {
    if (!contactId) return;
    setLoading(true);

    const { data } = await supabase
      .from('contacts')
      .select('*')
      .eq('id', contactId)
      .single();

    if (data) {
      setContact(data);
      setEditName(data.name ?? '');
      setEditPhone(data.phone);
      setEditEmail(data.email ?? '');
      setEditCompany(data.company ?? '');
      setOwnerUserId(data.owner_user_id ?? '');
    }
    setLoading(false);
  }, [contactId, supabase]);

  const fetchTags = useCallback(async () => {
    if (!contactId) return;

    const [tagsRes, contactTagsRes] = await Promise.all([
      supabase.from('tags').select('*').order('name'),
      supabase.from('contact_tags').select('tag_id').eq('contact_id', contactId),
    ]);

    if (tagsRes.data) setAllTags(tagsRes.data);
    if (contactTagsRes.data) {
      setContactTagIds(contactTagsRes.data.map((ct) => ct.tag_id));
    }
  }, [contactId, supabase]);

  const fetchNotes = useCallback(async () => {
    if (!contactId) return;
    setLoadingNotes(true);

    const { data } = await supabase
      .from('contact_notes')
      .select('*')
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false });

    if (data) setNotes(data);
    setLoadingNotes(false);
  }, [contactId, supabase]);

  const fetchCustomFields = useCallback(async () => {
    if (!contactId) return;
    setLoadingCustom(true);

    const [fieldsRes, valuesRes] = await Promise.all([
      supabase.from('custom_fields').select('*').order('field_name'),
      supabase
        .from('contact_custom_values')
        .select('*')
        .eq('contact_id', contactId),
    ]);

    if (fieldsRes.data) setCustomFields(fieldsRes.data);
    if (valuesRes.data) {
      const map: Record<string, string> = {};
      valuesRes.data.forEach((v) => {
        map[v.custom_field_id] = v.value ?? '';
      });
      setCustomValues(map);
    }
    setLoadingCustom(false);
  }, [contactId, supabase]);

  const fetchDeals = useCallback(async () => {
    if (!contactId) return;
    setLoadingDeals(true);
    const { data } = await supabase
      .from('deals')
      .select('*, stage:pipeline_stages(*)')
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false });
    setDeals((data ?? []) as Deal[]);
    setLoadingDeals(false);
  }, [contactId, supabase]);

  const fetchTasks = useCallback(async () => {
    if (!contactId) return;
    setLoadingTasks(true);
    try {
      const res = await fetch(`/api/tasks?contact_id=${encodeURIComponent(contactId)}`);
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        setTasks((json.data as CrmTask[]) ?? []);
      }
    } finally {
      setLoadingTasks(false);
    }
  }, [contactId]);

  const fetchLeads = useCallback(async () => {
    if (!contactId) return;
    setLoadingLeads(true);
    try {
      const res = await fetch(`/api/leads?contact_id=${encodeURIComponent(contactId)}`);
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        setLeads((json.data as Lead[]) ?? []);
      }
    } finally {
      setLoadingLeads(false);
    }
  }, [contactId]);

  const fetchMembers = useCallback(async () => {
    try {
      const res = await fetch('/api/account/members');
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        setMembers((json.members as AccountMember[]) ?? []);
      }
    } catch {
      // Ignore
    }
  }, []);

  const fetchTimeline = useCallback(async () => {
    if (!contactId) return;
    setLoadingTimeline(true);
    try {
      const [tlRes, othersRes] = await Promise.all([
        fetch(`/api/contacts/${encodeURIComponent(contactId)}/timeline`),
        supabase
          .from('contacts')
          .select('id, name, phone, email, primary_channel')
          .is('archived_at', null)
          .neq('id', contactId)
          .limit(30),
      ]);
      if (tlRes.ok) {
        const json = await tlRes.json().catch(() => ({}));
        setTimelineEvents(Array.isArray(json.events) ? json.events : []);
      }
      if (othersRes.data) {
        setAllContactsForMerge(othersRes.data as Contact[]);
      }
    } finally {
      setLoadingTimeline(false);
    }
  }, [contactId, supabase]);

  const fetchIntentAndSupport = useCallback(async () => {
    if (!contactId) return;
    const [reqRes, asRes] = await Promise.all([
      apiClient.get<{ data: CustomerRequirement[] }>(`/api/requirements?contact_id=${encodeURIComponent(contactId)}`).catch(() => ({ data: [] })),
      apiClient.get<{ data: AfterSalesRecord[] }>(`/api/after-sales?contact_id=${encodeURIComponent(contactId)}`).catch(() => ({ data: [] })),
    ]);
    setContactRequirements(reqRes.data ?? []);
    setContactAfterSales(asRes.data ?? []);
  }, [contactId]);

  useEffect(() => {
    if (!open || !contactId) return;
    const id = setTimeout(() => {
      setCopilotText(null);
      setCopilotError(null);
      setMergeTargetId('');
      void fetchContact();
      void fetchTags();
      void fetchNotes();
      void fetchCustomFields();
      void fetchDeals();
      void fetchTasks();
      void fetchLeads();
      void fetchMembers();
      void fetchTimeline();
      void fetchIntentAndSupport();
    }, 0);
    return () => clearTimeout(id);
  }, [open, contactId, fetchContact, fetchTags, fetchNotes, fetchCustomFields, fetchDeals, fetchTasks, fetchLeads, fetchMembers, fetchTimeline, fetchIntentAndSupport]);

  async function copyPhone() {
    if (!contact) return;
    await navigator.clipboard.writeText(contactHandle(contact));
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  }

  async function saveDetails() {
    if (!contactId || !editPhone.trim()) {
      toast.error(t('toastPhoneRequired'));
      return;
    }

    // Same rule as the create form: a changed number must start with `+`
    // and a country code (issue #586). Unchanged numbers — including the
    // digits-only form the inbound webhook stores — are left alone so a
    // name/email edit is never blocked by the phone field.
    const phoneChanged = editPhone.trim() !== (contact?.phone ?? '');
    if (phoneChanged && !parseInternationalPhone(editPhone)) {
      toast.error(t('toastPhoneNeedsCountryCode'));
      return;
    }

    const cleanEmail = editEmail.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }

    setSavingDetails(true);
    const { error } = await supabase
      .from('contacts')
      .update({
        name: editName.trim() || null,
        phone: editPhone.trim(),
        email: editEmail.trim() || null,
        company: editCompany.trim() || null,
        owner_user_id: ownerUserId || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', contactId);

    if (error) {
      toast.error(t('toastUpdateFailed'));
    } else {
      toast.success(t('toastUpdated'));
      fetchContact();
      onUpdated();
    }
    setSavingDetails(false);
  }

  async function toggleArchiveContact() {
    if (!contactId || !contact) return;
    const nextArchived = contact.archived_at ? null : new Date().toISOString();
    const { error } = await supabase
      .from('contacts')
      .update({ archived_at: nextArchived, updated_at: new Date().toISOString() })
      .eq('id', contactId);
    if (error) {
      toast.error('Failed to update archive state');
      return;
    }
    toast.success(nextArchived ? 'Contact archived' : 'Contact restored');
    void fetchContact();
    onUpdated();
  }

  async function handleManualMerge() {
    if (!contactId || !mergeTargetId) return;
    setMergingManual(true);
    try {
      const res = await fetch('/api/contacts/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          primary_contact_id: contactId,
          secondary_contact_id: mergeTargetId,
          confirm_uncertain: false,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Safe merge blocked');
        return;
      }
      toast.success('Merged contact profile and unified timeline');
      setMergeTargetId('');
      await Promise.all([fetchContact(), fetchTimeline(), fetchDeals(), fetchLeads()]);
      onUpdated();
    } finally {
      setMergingManual(false);
    }
  }

  async function handleRunCopilot(action: 'summarize' | 'next_action' | 'draft_followup') {
    if (!contactId) return;
    setCopilotLoading(true);
    setCopilotAction(action);
    setCopilotError(null);
    try {
      const res = await fetch('/api/ai/workforce/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'contact', action, entityId: contactId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCopilotError(json.error || 'AI Copilot unavailable');
        return;
      }
      setCopilotText(json.text || '');
    } finally {
      setCopilotLoading(false);
    }
  }

  async function handleCreateTask() {
    if (!contactId || !newTaskTitle.trim()) return;
    setCreatingTask(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          contact_id: contactId,
          priority: 'medium',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to create task');
        return;
      }
      setNewTaskTitle('');
      toast.success('Follow-up task added');
      void fetchTasks();
    } finally {
      setCreatingTask(false);
    }
  }

  async function handleCompleteTask(taskId: string) {
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'complete' }),
    });
    if (res.ok) {
      toast.success('Task completed');
      void fetchTasks();
    }
  }

  async function handleCreateLinkedLead() {
    if (!contact) return;
    setCreatingLead(true);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contact.name || contact.phone,
          company: contact.company || undefined,
          email: contact.email || undefined,
          phone: contact.phone || undefined,
          contact_id: contact.id,
          source: contact.primary_channel || 'whatsapp',
          stage: 'new',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to create lead');
        return;
      }
      toast.success('Lead created for contact');
      void fetchLeads();
    } finally {
      setCreatingLead(false);
    }
  }

  async function toggleTag(tagId: string) {
    if (!contactId) return;
    setSavingTags(true);

    const isSelected = contactTagIds.includes(tagId);

    try {
      if (isSelected) {
        await deleteContactTag(contactId, tagId);
        setContactTagIds((prev) => prev.filter((id) => id !== tagId));
      } else {
        await addContactTag(contactId, tagId);
        setContactTagIds((prev) => [...prev, tagId]);
      }
      onUpdated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('toastUpdateFailed'));
    }
    setSavingTags(false);
  }

  async function addNote() {
    if (!contactId || !newNote.trim()) return;
    setSavingNote(true);

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user || !accountId) {
      toast.error(t('toastNotAuthenticated'));
      setSavingNote(false);
      return;
    }

    const { error } = await supabase.from('contact_notes').insert({
      contact_id: contactId,
      account_id: accountId,
      user_id: user.id,
      note_text: newNote.trim(),
    });

    if (error) {
      toast.error(t('toastNoteAddFailed'));
    } else {
      setNewNote('');
      fetchNotes();
      toast.success(t('toastNoteAdded'));
    }
    setSavingNote(false);
  }

  async function deleteNote(noteId: string) {
    const { error } = await supabase
      .from('contact_notes')
      .delete()
      .eq('id', noteId);

    if (error) {
      toast.error(t('toastNoteDeleteFailed'));
    } else {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      toast.success(t('toastNoteDeleted'));
    }
  }

  async function saveCustomFields() {
    if (!contactId) return;
    setSavingCustom(true);

    try {
      const { upserts, clearedFieldIds } = planCustomValueWrites(
        contactId,
        customValues
      );

      if (upserts.length > 0) {
        const { error } = await supabase
          .from('contact_custom_values')
          .upsert(upserts, { onConflict: 'contact_id,custom_field_id' });
        if (error) throw error;
      }

      if (clearedFieldIds.length > 0) {
        const { error } = await supabase
          .from('contact_custom_values')
          .delete()
          .eq('contact_id', contactId)
          .in('custom_field_id', clearedFieldIds);
        if (error) throw error;
      }

      toast.success(t('toastCustomFieldsSaved'));
    } catch {
      toast.error(t('toastCustomFieldsFailed'));
    }
    setSavingCustom(false);
  }

  async function handleSendTemplate(
    template: MessageTemplate,
    values: TemplateSendValues,
  ) {
    if (!contactId) return;
    setSendingTemplate(true);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // No conversation_id — the route find-or-creates one for this
          // contact, mirroring the inbox template-send payload otherwise.
          contact_id: contactId,
          message_type: 'template',
          template_name: template.name,
          template_language: template.language,
          template_message_params: {
            body: values.body,
            headerText: values.headerText,
            buttonParams: values.buttonParams,
          },
          template_params: values.body,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const reason = payload?.error || `HTTP ${res.status}`;
        toast.error(t('toastTemplateFailed', { reason }));
        return;
      }

      toast.success(t('toastTemplateSent', { name: template.name }));
    } catch (err) {
      const reason = err instanceof Error ? err.message : t('networkError');
      toast.error(t('toastTemplateFailed', { reason }));
    } finally {
      setSendingTemplate(false);
    }
  }

  function getInitials(name?: string | null) {
    if (!name) return '?';
    return name
      .split(' ')
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }

  return (
    <>
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="bg-popover border-border text-popover-foreground sm:max-w-lg w-full p-0"
      >
        {loading || !contact ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="flex flex-col h-full">
            {/* Header */}
            <SheetHeader className="p-4 border-b border-border/50">
              <div className="flex items-center gap-3">
                <Avatar className="size-12 bg-muted border border-border">
                  <AvatarFallback className="bg-primary/10 text-primary text-sm font-medium">
                    {getInitials(contact.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <SheetTitle className="text-popover-foreground truncate">
                    {contact.name || t('unnamed')}
                  </SheetTitle>
                  <SheetDescription className="text-muted-foreground text-xs mt-0.5">
                    {t('contactDetailsDesc')}
                  </SheetDescription>
                  <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                    <button
                      onClick={copyPhone}
                      className="flex items-center gap-1 hover:text-primary transition-colors cursor-pointer"
                    >
                      <Phone className="size-3" />
                      {contactHandle(contact)}
                      {copiedPhone ? (
                        <Check className="size-3 text-primary" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </button>
                    {contact.email && (
                      <span className="flex items-center gap-1">
                        <Mail className="size-3" />
                        {contact.email}
                      </span>
                    )}
                    {contact.company && (
                      <span className="flex items-center gap-1">
                        <Building2 className="size-3" />
                        {contact.company}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {contact.phone && (
                      <Badge variant="outline" className="text-[10px] border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                        WhatsApp · {contact.phone}
                      </Badge>
                    )}
                    {(contact.ig_username || contact.ig_user_id) && (
                      <Badge variant="outline" className="text-[10px] border-pink-500/30 bg-pink-500/10 text-pink-400">
                        IG · {contact.ig_username ? `@${contact.ig_username.replace(/^@/, '')}` : contact.ig_user_id}
                      </Badge>
                    )}
                    {(contact.fb_profile_name || contact.fb_user_id) && (
                      <Badge variant="outline" className="text-[10px] border-blue-500/30 bg-blue-500/10 text-blue-400">
                        FB · {contact.fb_profile_name || contact.fb_user_id}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => setTemplatePickerOpen(true)}
                  disabled={sendingTemplate}
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {sendingTemplate ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <LayoutTemplate className="size-4" />
                  )}
                  {t('sendTemplateBtn')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    router.push(`/inbox?contactId=${encodeURIComponent(contact.id)}`);
                  }}
                  className="border-border text-foreground hover:bg-muted"
                >
                  <MessageSquare className="size-4" />
                  Open in Inbox
                </Button>
              </div>
            </SheetHeader>

            {/* Tabs */}
            <Tabs defaultValue="details" className="flex-1 flex flex-col min-h-0">
              <TabsList className="bg-muted/50 border-b border-border mx-4 mt-3 flex-wrap h-auto gap-1 p-1">
                <TabsTrigger
                  value="timeline"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  Timeline ({timelineEvents.length})
                </TabsTrigger>
                <TabsTrigger
                  value="details"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  {t('tabs.details')}
                </TabsTrigger>
                <TabsTrigger
                  value="tasks"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  Tasks ({tasks.filter((tk) => tk.status !== 'completed').length})
                </TabsTrigger>
                <TabsTrigger
                  value="leads"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  Leads ({leads.length})
                </TabsTrigger>
                <TabsTrigger
                  value="deals"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  {t('tabs.deals')}
                </TabsTrigger>
                <TabsTrigger
                  value="tags"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  {t('tabs.tags')}
                </TabsTrigger>
                <TabsTrigger
                  value="notes"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  {t('tabs.notes')}
                </TabsTrigger>
                <TabsTrigger
                  value="custom"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  {t('tabs.custom')}
                </TabsTrigger>
                <TabsTrigger
                  value="intent"
                  className="data-active:bg-muted data-active:text-primary text-muted-foreground text-xs"
                >
                  Intent &amp; Support ({contactRequirements.length + contactAfterSales.length})
                </TabsTrigger>
              </TabsList>

              {/* Unified Cross-Channel Timeline Tab */}
              <TabsContent value="timeline" className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                {loadingTimeline ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="size-5 animate-spin text-primary" />
                  </div>
                ) : timelineEvents.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-8">
                    No cross-channel messages, enquiries, comments, or CRM updates recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {timelineEvents.map((ev) => (
                      <div key={ev.id} className="rounded-lg border border-border bg-muted/40 p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Clock className="size-3 text-primary shrink-0" />
                            <span className="text-xs font-semibold text-foreground truncate">{ev.title}</span>
                            <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                              {ev.channel}
                            </Badge>
                          </div>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {new Date(ev.timestamp).toLocaleDateString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words">{ev.body}</p>
                        {ev.href && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenChange(false);
                              router.push(ev.href!);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
                          >
                            View source <ExternalLink className="size-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {allContactsForMerge.length > 0 && (
                  <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <GitMerge className="size-3.5 text-primary" />
                      Merge Duplicate Contact Into This Profile
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Only matching identifiers or verified duplicates are permitted; conflicting phone numbers are safely blocked.
                    </p>
                    <div className="flex gap-2">
                      <Select
                        value={mergeTargetId || '__none__'}
                        onValueChange={(val) =>
                          setMergeTargetId(val && val !== '__none__' ? val : '')
                        }
                      >
                        <SelectTrigger aria-label="Select contact to merge" className="h-8 flex-1 border-border bg-muted text-xs text-foreground">
                          <SelectValue>
                            {mergeTargetId
                              ? (() => {
                                  const target = allContactsForMerge.find((c) => c.id === mergeTargetId);
                                  return target
                                    ? `${target.name || target.phone || target.email} (${target.primary_channel || 'whatsapp'})`
                                    : 'Choose contact...';
                                })()
                              : 'Choose contact...'}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Choose contact...</SelectItem>
                          {allContactsForMerge.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name || c.phone || c.email} ({c.primary_channel || 'whatsapp'})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!mergeTargetId || mergingManual}
                        onClick={() => void handleManualMerge()}
                        className="h-8 text-xs shrink-0"
                      >
                        {mergingManual && <Loader2 className="size-3 animate-spin mr-1" />}
                        Merge
                      </Button>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* Details Tab */}
              <TabsContent value="details" className="flex-1 overflow-y-auto px-4 py-3">
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-xs">{t('name')}</Label>
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="bg-muted border-border text-foreground h-8 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-xs">
                      {t('phone')} <span className="text-red-400">*</span>
                    </Label>
                    <Input
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="bg-muted border-border text-foreground h-8 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-xs">{t('email')}</Label>
                    <Input
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="bg-muted border-border text-foreground h-8 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-xs">{t('company')}</Label>
                    <Input
                      value={editCompany}
                      onChange={(e) => setEditCompany(e.target.value)}
                      className="bg-muted border-border text-foreground h-8 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-xs">Account Owner</Label>
                    <Select
                      value={ownerUserId || '__unassigned__'}
                      onValueChange={(val) =>
                        setOwnerUserId(val && val !== '__unassigned__' ? val : '')
                      }
                    >
                      <SelectTrigger className="h-8 w-full border-border bg-muted text-sm text-foreground">
                        <SelectValue>
                          {ownerUserId
                            ? (() => {
                                const member = members.find((m) => m.user_id === ownerUserId);
                                return member?.full_name || member?.email || member?.role || 'Unassigned';
                              })()
                            : 'Unassigned'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__unassigned__">Unassigned</SelectItem>
                        {members.map((m) => (
                          <SelectItem key={m.user_id} value={m.user_id}>
                            {m.full_name || m.email || m.role}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={saveDetails}
                      disabled={savingDetails}
                      className="bg-primary hover:bg-primary/90 text-primary-foreground flex-1"
                      size="sm"
                    >
                      {savingDetails ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Save className="size-3.5" />
                      )}
                      {t('saveChangesBtn')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void toggleArchiveContact()}
                      className="border-border text-muted-foreground hover:bg-muted"
                    >
                      <Archive className="size-3.5 mr-1" />
                      {contact.archived_at ? 'Restore' : 'Archive'}
                    </Button>
                  </div>

                  {/* AI Customer Copilot */}
                  <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Sparkles className="size-3.5 text-primary" />
                        AI Customer Copilot
                      </div>
                      <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                        AI-Generated
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={copilotLoading}
                        onClick={() => void handleRunCopilot('summarize')}
                        className="h-7 text-xs border-border"
                      >
                        {copilotLoading && copilotAction === 'summarize' && <Loader2 className="size-3 animate-spin mr-1" />}
                        Summarize
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={copilotLoading}
                        onClick={() => void handleRunCopilot('next_action')}
                        className="h-7 text-xs border-border"
                      >
                        {copilotLoading && copilotAction === 'next_action' && <Loader2 className="size-3 animate-spin mr-1" />}
                        Next Action
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={copilotLoading}
                        onClick={() => void handleRunCopilot('draft_followup')}
                        className="h-7 text-xs border-border"
                      >
                        {copilotLoading && copilotAction === 'draft_followup' && <Loader2 className="size-3 animate-spin mr-1" />}
                        Draft Follow-Up
                      </Button>
                    </div>
                    {copilotError && (
                      <p className="text-xs text-amber-400 rounded-md bg-amber-500/10 border border-amber-500/20 px-2.5 py-2">
                        {copilotError}
                      </p>
                    )}
                    {copilotText && (
                      <div className="rounded-md bg-background/60 border border-border p-2.5 text-xs text-foreground whitespace-pre-wrap">
                        {copilotText}
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>

              {/* Tasks Tab */}
              <TabsContent value="tasks" className="flex-1 flex flex-col min-h-0 px-4 py-3 space-y-3">
                <div className="flex gap-2">
                  <Input
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Add follow-up task..."
                    className="bg-muted border-border text-foreground h-8 text-sm"
                  />
                  <Button
                    size="sm"
                    onClick={() => void handleCreateTask()}
                    disabled={creatingTask || !newTaskTitle.trim()}
                    className="h-8"
                  >
                    {creatingTask ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                    Add
                  </Button>
                </div>
                <div className="flex-1 overflow-y-auto space-y-2">
                  {loadingTasks ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="size-5 animate-spin text-primary" />
                    </div>
                  ) : tasks.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-8">
                      No follow-up tasks linked to this contact yet.
                    </p>
                  ) : (
                    tasks.map((tk) => (
                      <div
                        key={tk.id}
                        className="flex items-start justify-between gap-2 rounded-lg border border-border bg-muted/50 p-3"
                      >
                        <div className="min-w-0">
                          <p className={`text-sm font-medium ${tk.status === 'completed' ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                            {tk.title}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-0.5 capitalize">
                            {tk.priority} · {tk.status}
                            {tk.due_at ? ` · Due ${new Date(tk.due_at).toLocaleDateString(locale)}` : ''}
                          </p>
                        </div>
                        {tk.status !== 'completed' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleCompleteTask(tk.id)}
                            className="h-7 text-xs border-border shrink-0"
                          >
                            <CheckCircle2 className="size-3 mr-1 text-primary" />
                            Done
                          </Button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </TabsContent>

              {/* Leads Tab */}
              <TabsContent value="leads" className="flex-1 flex flex-col min-h-0 px-4 py-3 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    Qualification &amp; pipeline conversion records
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCreateLinkedLead()}
                    disabled={creatingLead}
                    className="h-7 text-xs border-border"
                  >
                    {creatingLead ? <Loader2 className="size-3 animate-spin mr-1" /> : <Target className="size-3 mr-1" />}
                    Create Lead
                  </Button>
                </div>
                <div className="flex-1 overflow-y-auto space-y-2">
                  {loadingLeads ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="size-5 animate-spin text-primary" />
                    </div>
                  ) : leads.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-8">
                      No leads linked to this contact yet.
                    </p>
                  ) : (
                    leads.map((ld) => (
                      <div
                        key={ld.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{ld.name}</p>
                          <p className="text-[11px] text-muted-foreground capitalize">
                            Stage: {ld.stage} · Score {ld.score}/100 · {ld.source}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            onOpenChange(false);
                            router.push(`/leads?leadId=${encodeURIComponent(ld.id)}`);
                          }}
                          className="h-7 text-xs text-primary"
                        >
                          Open <ExternalLink className="size-3 ml-1" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </TabsContent>

              {/* Tags Tab */}
              <TabsContent value="tags" className="flex-1 overflow-y-auto px-4 py-3">
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {t('tagsTab.clickTagDesc')}
                  </p>
                  {allTags.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {t('tagsTab.noTagsAvailable')}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {allTags.map((tag) => {
                        const selected = contactTagIds.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            onClick={() => toggleTag(tag.id)}
                            disabled={savingTags}
                            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer ${
                              selected
                                ? 'ring-2 ring-primary ring-offset-1 ring-offset-border'
                                : 'opacity-50 hover:opacity-80'
                            }`}
                            style={{
                              backgroundColor: tag.color + '20',
                              color: tag.color,
                            }}
                          >
                            {selected && <Check className="size-3 mr-1" />}
                            {tag.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </TabsContent>

              {/* Notes Tab */}
              <TabsContent value="notes" className="flex-1 flex flex-col min-h-0 px-4 py-3">
                <div className="space-y-2 mb-3">
                  <Textarea
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder={t('notesTab.placeholder')}
                    className="bg-muted border-border text-foreground placeholder:text-muted-foreground min-h-[60px] text-sm resize-none"
                  />
                  <Button
                    onClick={addNote}
                    disabled={!newNote.trim() || savingNote}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground"
                    size="sm"
                  >
                    {savingNote ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Plus className="size-3.5" />
                    )}
                    {t('notesTab.save')}
                  </Button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2">
                  {loadingNotes ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="size-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : notes.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      {t('notesTab.noNotes')}
                    </p>
                  ) : (
                    notes.map((note) => (
                      <div
                        key={note.id}
                        className="rounded-lg bg-muted/50 border border-border/50 p-3 group"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm text-muted-foreground whitespace-pre-wrap flex-1">
                            {note.note_text}
                          </p>
                          <button
                            onClick={() => deleteNote(note.id)}
                            className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-400 transition-all cursor-pointer shrink-0"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1.5">
                          {new Date(note.created_at).toLocaleDateString(locale, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </TabsContent>

              {/* Custom Fields Tab */}
              <TabsContent value="custom" className="flex-1 overflow-y-auto px-4 py-3">
                {loadingCustom ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="size-5 animate-spin text-muted-foreground" />
                  </div>
                ) : customFields.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    {t('noCustomFields')}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {customFields.map((field) => (
                      <div key={field.id} className="space-y-1.5">
                        <Label className="text-muted-foreground text-xs capitalize">
                          {field.field_name}
                        </Label>
                        <Input
                          value={customValues[field.id] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({
                              ...prev,
                              [field.id]: e.target.value,
                            }))
                          }
                          placeholder={t('enterCustomField', { name: field.field_name })}
                          className="bg-muted border-border text-foreground h-8 text-sm placeholder:text-muted-foreground"
                        />
                      </div>
                    ))}
                    <Button
                      onClick={saveCustomFields}
                      disabled={savingCustom}
                      className="bg-primary hover:bg-primary/90 text-primary-foreground w-full"
                      size="sm"
                    >
                      {savingCustom ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Save className="size-3.5" />
                      )}
                      {t('saveCustomFieldsBtn')}
                    </Button>
                  </div>
                )}
              </TabsContent>

              {/* Deals Tab */}
              <TabsContent value="deals" className="flex-1 overflow-y-auto px-4 py-3">
                {loadingDeals ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="size-5 animate-spin text-primary" />
                  </div>
                ) : deals.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t('dealsTab.noDeals')}</p>
                ) : (
                  <div className="space-y-2">
                    {deals.map((deal) => (
                      <div
                        key={deal.id}
                        className="rounded-lg border border-border bg-muted/50 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-foreground">
                            {deal.title}
                          </p>
                          {deal.stage && (
                            <span
                              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                              style={{
                                backgroundColor: `${deal.stage.color}20`,
                                color: deal.stage.color,
                              }}
                            >
                              {deal.stage.name}
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <DollarSign className="size-3" />
                            {formatCurrency(
                              deal.value ?? 0,
                              deal.currency || defaultCurrency,
                            )}
                          </span>
                          {deal.status && deal.status !== 'open' && (
                            <span
                              className={
                                deal.status === 'won'
                                  ? 'text-primary'
                                  : 'text-red-400'
                              }
                            >
                              {deal.status}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* Intent Memory & After-Sales Tab */}
              <TabsContent value="intent" className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">Customer Intent Memory ({contactRequirements.length})</span>
                    <Link href="/requirements" className="text-xs text-primary hover:underline">
                      Open All →
                    </Link>
                  </div>
                  {contactRequirements.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No saved customer requirements yet.</p>
                  ) : (
                    contactRequirements.map((req) => (
                      <div key={req.id} className="rounded-lg border border-border bg-muted/50 p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-foreground">{req.title}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {req.status.replace(/_/g, ' ')}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {req.source_quote || Object.entries(req.requested_specs ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || req.product_category}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">After-Sales &amp; Warranties ({contactAfterSales.length})</span>
                    <Link href="/after-sales" className="text-xs text-primary hover:underline">
                      Open Support →
                    </Link>
                  </div>
                  {contactAfterSales.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No after-sales records for this contact.</p>
                  ) : (
                    contactAfterSales.map((rec) => (
                      <div key={rec.id} className="rounded-lg border border-border bg-muted/50 p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-foreground">{rec.title}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {rec.status.replace(/_/g, ' ')}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground capitalize">
                          {rec.record_type.replace(/_/g, ' ')} · {rec.product?.name || rec.description || 'General'}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </SheetContent>
    </Sheet>
    <TemplatePicker
      open={templatePickerOpen}
      onOpenChange={setTemplatePickerOpen}
      onSelect={handleSendTemplate}
    />
    </>
  );
}
