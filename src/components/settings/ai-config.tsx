'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Sparkles, CheckCircle2, Trash2, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { canEditSettings } from '@/lib/auth/roles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SettingsPanelHead } from './settings-panel-head';
import { AiKnowledgeCard } from './ai-knowledge';
import { AI_PROVIDER_DEFAULT_MODEL } from '@/lib/ai/defaults';
import type { AiProvider } from '@/lib/ai/types';
import type { AccountMember } from '@/types';
import { fetchAccountMembers, memberLabel } from '@/lib/account/members';
import { useTranslations } from 'next-intl';
import { invalidateAiAccountStatus } from '@/lib/ai/account-status-cache';
import { isLocalDataProvider } from '@/lib/data-provider';
import {
  deleteLocalTableRows,
  listLocalTableRows,
  upsertLocalTableRow,
} from '@/lib/supabase/client';
import { DUMMY_ACCOUNT_ID } from '@/lib/supabase/dummy-store';

const MASKED_KEY = '••••••••••••••••';

// Radix Select can't use an empty-string item value, so the "leave
// unassigned" choice gets a sentinel that maps to null in the payload.
const HANDOFF_QUEUE = '__queue__';
const BACKUP_NONE = '__none__';

export interface InitialAiConfigData {
  configured: boolean;
  has_key?: boolean;
  has_embeddings_key?: boolean;
  has_fallback_key?: boolean;
  local_mode?: boolean;
  server_gemini_available?: boolean;
  provider?: AiProvider;
  model?: string;
  base_url?: string | null;
  system_prompt?: string | null;
  is_active?: boolean;
  auto_reply_enabled?: boolean;
  auto_reply_max_per_conversation?: number;
  handoff_agent_id?: string | null;
  fallback_provider?: AiProvider | null;
  fallback_model?: string | null;
  fallback_base_url?: string | null;
  blocked_terms?: string[];
  company_profile?: string | null;
}

const PROVIDER_LABEL: Record<Exclude<AiProvider, 'openai_compatible'>, string> = {
  gemini: 'Gemini (Free Tier · Current Account)',
  openai: 'OpenAI',
  anthropic: 'Anthropic (Claude)',
};

const KEY_PLACEHOLDER: Record<AiProvider, string> = {
  openai: 'sk-...',
  anthropic: 'sk-ant-...',
  openai_compatible: 'your-api-key',
  gemini: 'Optional — uses server GEMINI_API_KEY (or paste your free AI Studio key)',
};

export function AiConfig({
  initialData,
  onSaved,
}: {
  initialData?: InitialAiConfigData | null;
  onSaved?: (next: InitialAiConfigData) => void;
}) {
  const { accountId, accountRole, profileLoading } = useAuth();
  const canEdit = accountRole ? canEditSettings(accountRole) : false;
  const t = useTranslations('Settings.aiConfig');

  const hasInitial = Boolean(initialData);
  const [loading, setLoading] = useState(!hasInitial);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [removing, setRemoving] = useState(false);

  const [localMode, setLocalMode] = useState(Boolean(initialData?.local_mode));
  const [serverGeminiAvailable, setServerGeminiAvailable] = useState(
    Boolean(initialData?.server_gemini_available),
  );
  const [configured, setConfigured] = useState(Boolean(initialData?.configured));
  const [provider, setProvider] = useState<AiProvider>(initialData?.provider ?? 'gemini');
  const [model, setModel] = useState(initialData?.model ?? AI_PROVIDER_DEFAULT_MODEL.gemini);
  const [baseUrl, setBaseUrl] = useState(initialData?.base_url ?? '');
  const [apiKey, setApiKey] = useState(initialData?.has_key ? MASKED_KEY : '');
  const [keyEdited, setKeyEdited] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [hasStoredKey, setHasStoredKey] = useState(Boolean(initialData?.has_key));
  const [embeddingsKey, setEmbeddingsKey] = useState(
    initialData?.has_embeddings_key ? MASKED_KEY : '',
  );
  const [embeddingsKeyEdited, setEmbeddingsKeyEdited] = useState(false);
  const [hasStoredEmbeddingsKey, setHasStoredEmbeddingsKey] = useState(
    Boolean(initialData?.has_embeddings_key),
  );
  const [systemPrompt, setSystemPrompt] = useState(initialData?.system_prompt ?? '');
  const [isActive, setIsActive] = useState(Boolean(initialData?.is_active));
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(
    Boolean(initialData?.auto_reply_enabled),
  );
  const [maxPerConversation, setMaxPerConversation] = useState(
    initialData?.auto_reply_max_per_conversation ?? 3,
  );
  // Empty string = leave unassigned (shared queue).
  const [handoffAgentId, setHandoffAgentId] = useState(initialData?.handoff_agent_id ?? '');
  const [members, setMembers] = useState<AccountMember[]>([]);

  // Backup / Failover agent + SaaS Brand Guardrails
  const [fallbackProvider, setFallbackProvider] = useState<string>(
    initialData?.fallback_provider ?? BACKUP_NONE,
  );
  const [fallbackModel, setFallbackModel] = useState(
    initialData?.fallback_model ?? '',
  );
  const [fallbackBaseUrl, setFallbackBaseUrl] = useState(
    initialData?.fallback_base_url ?? '',
  );
  const [fallbackApiKey, setFallbackApiKey] = useState(
    initialData?.has_fallback_key ? MASKED_KEY : '',
  );
  const [fallbackKeyEdited, setFallbackKeyEdited] = useState(false);
  const [hasStoredFallbackKey, setHasStoredFallbackKey] = useState(
    Boolean(initialData?.has_fallback_key),
  );
  const [testingBackup, setTestingBackup] = useState(false);
  const [companyProfile, setCompanyProfile] = useState(
    initialData?.company_profile ?? '',
  );
  const [blockedTermsInput, setBlockedTermsInput] = useState(
    (initialData?.blocked_terms ?? []).join(', '),
  );

  // Guard keyed on the account (not a bare boolean) so an in-place
  // account switch — ownership transfer, multi-account membership —
  // refetches instead of showing the previous account's config. Mirrors
  // the loadedAccountIdRef pattern in whatsapp-config.tsx.
  const loadedAccountIdRef = useRef<string | null>(null);
  const skipInitialFetchRef = useRef(hasInitial && !isLocalDataProvider());

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    try {
      if (isLocalDataProvider()) {
        const localRows = await listLocalTableRows<Record<string, unknown>>('ai_configs');
        const cfg = localRows[0];
        setLocalMode(true);
        if (cfg) {
          const p = (cfg.provider as AiProvider) || 'openai_compatible';
          const m = String(cfg.model || AI_PROVIDER_DEFAULT_MODEL[p]);
          const fp = (cfg.fallback_provider as AiProvider | null) ?? null;
          const fm = cfg.fallback_model ? String(cfg.fallback_model) : '';
          const fbu = cfg.fallback_base_url ? String(cfg.fallback_base_url) : '';
          const blocked = Array.isArray(cfg.blocked_terms)
            ? (cfg.blocked_terms as string[])
            : [];
          const hasStored = Boolean(cfg.api_key && String(cfg.api_key).trim().length > 0);
          const hasStoredFb = Boolean(
            cfg.fallback_api_key && String(cfg.fallback_api_key).trim().length > 0,
          );
          const hasStoredEmb = Boolean(
            cfg.embeddings_api_key && String(cfg.embeddings_api_key).trim().length > 0,
          );

          setConfigured(true);
          setProvider(p);
          setModel(m);
          setBaseUrl(cfg.base_url ? String(cfg.base_url) : '');
          setSystemPrompt(cfg.system_prompt ? String(cfg.system_prompt) : '');
          setIsActive(Boolean(cfg.is_active));
          setAutoReplyEnabled(Boolean(cfg.auto_reply_enabled));
          setMaxPerConversation(Number(cfg.auto_reply_max_per_conversation ?? 3));
          setHandoffAgentId(cfg.handoff_agent_id ? String(cfg.handoff_agent_id) : '');
          setHasStoredKey(hasStored);
          setApiKey(hasStored ? MASKED_KEY : '');
          setKeyEdited(false);
          setHasStoredEmbeddingsKey(hasStoredEmb);
          setEmbeddingsKey(hasStoredEmb ? MASKED_KEY : '');
          setEmbeddingsKeyEdited(false);
          setFallbackProvider(fp ?? BACKUP_NONE);
          setFallbackModel(fm);
          setFallbackBaseUrl(fbu);
          setHasStoredFallbackKey(hasStoredFb);
          setFallbackApiKey(hasStoredFb ? MASKED_KEY : '');
          setFallbackKeyEdited(false);
          setCompanyProfile(cfg.company_profile ? String(cfg.company_profile) : '');
          setBlockedTermsInput(blocked.join(', '));
          onSaved?.({
            configured: true,
            has_key: hasStored,
            has_embeddings_key: hasStoredEmb,
            has_fallback_key: hasStoredFb,
            local_mode: true,
            provider: p,
            model: m,
            base_url: cfg.base_url ? String(cfg.base_url) : null,
            system_prompt: cfg.system_prompt ? String(cfg.system_prompt) : null,
            is_active: Boolean(cfg.is_active),
            auto_reply_enabled: Boolean(cfg.auto_reply_enabled),
            auto_reply_max_per_conversation: Number(cfg.auto_reply_max_per_conversation ?? 3),
            handoff_agent_id: cfg.handoff_agent_id ? String(cfg.handoff_agent_id) : null,
            fallback_provider: fp,
            fallback_model: fm || null,
            fallback_base_url: fbu || null,
            blocked_terms: blocked,
            company_profile: cfg.company_profile ? String(cfg.company_profile) : null,
          });
        } else {
          setConfigured(false);
          onSaved?.({ configured: false, local_mode: true });
        }
        return;
      }

      const res = await fetch('/api/ai/config');
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? t('loadFailed'));
        return;
      }
      setLocalMode(Boolean(data.local_mode));
      setServerGeminiAvailable(Boolean(data.server_gemini_available));
      if (data.configured) {
        setConfigured(true);
        setProvider(data.provider);
        setModel(data.model);
        setBaseUrl(data.base_url ?? '');
        setSystemPrompt(data.system_prompt ?? '');
        setIsActive(data.is_active);
        setAutoReplyEnabled(data.auto_reply_enabled);
        setMaxPerConversation(data.auto_reply_max_per_conversation ?? 3);
        setHandoffAgentId(data.handoff_agent_id ?? '');
        setHasStoredKey(Boolean(data.has_key));
        setApiKey(data.has_key ? MASKED_KEY : '');
        setKeyEdited(false);
        setHasStoredEmbeddingsKey(Boolean(data.has_embeddings_key));
        setEmbeddingsKey(data.has_embeddings_key ? MASKED_KEY : '');
        setEmbeddingsKeyEdited(false);
        setFallbackProvider(data.fallback_provider ?? BACKUP_NONE);
        setFallbackModel(data.fallback_model ?? '');
        setFallbackBaseUrl(data.fallback_base_url ?? '');
        setHasStoredFallbackKey(Boolean(data.has_fallback_key));
        setFallbackApiKey(data.has_fallback_key ? MASKED_KEY : '');
        setFallbackKeyEdited(false);
        setCompanyProfile(data.company_profile ?? '');
        setBlockedTermsInput(
          Array.isArray(data.blocked_terms) ? data.blocked_terms.join(', ') : '',
        );
      } else {
        setConfigured(false);
        setProvider('gemini');
        setModel(AI_PROVIDER_DEFAULT_MODEL.gemini);
      }
      onSaved?.(data as InitialAiConfigData);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [onSaved, t]);

  useEffect(() => {
    if (!accountId || loadedAccountIdRef.current === accountId) return;
    loadedAccountIdRef.current = accountId;
    if (skipInitialFetchRef.current) {
      skipInitialFetchRef.current = false;
    } else {
      void fetchConfig();
    }
    // Members populate the handoff-target picker. Best-effort — on an
    // older deployment without the endpoint the picker just shows the
    // queue option.
    void fetchAccountMembers().then(setMembers);
  }, [accountId, fetchConfig]);

  // Swap the model default when the provider changes, unless the user
  // typed a custom model.
  const handleProviderChange = (next: AiProvider) => {
    setProvider(next);
    const isDefaultModel =
      model === AI_PROVIDER_DEFAULT_MODEL.openai ||
      model === AI_PROVIDER_DEFAULT_MODEL.anthropic ||
      model === AI_PROVIDER_DEFAULT_MODEL.openai_compatible ||
      model === AI_PROVIDER_DEFAULT_MODEL.gemini ||
      model.trim() === '';
    if (isDefaultModel) {
      setModel(next === 'openai_compatible' ? '' : AI_PROVIDER_DEFAULT_MODEL[next]);
    }
  };

  const handleFallbackProviderChange = (next: string) => {
    setFallbackProvider(next);
    if (next === BACKUP_NONE) {
      setFallbackModel('');
      setFallbackBaseUrl('');
      return;
    }
    const p = next as AiProvider;
    setFallbackModel(
      p === 'openai_compatible' ? 'nvidia/nemotron-3-ultra' : AI_PROVIDER_DEFAULT_MODEL[p],
    );
    if (p === 'openai_compatible' && !fallbackBaseUrl.trim()) {
      setFallbackBaseUrl('https://integrate.api.nvidia.com/v1');
    }
  };

  const keyPayload = () => (keyEdited ? apiKey.trim() : undefined);

  // undefined = leave unchanged; '' typed = null (clear); text = set.
  const embeddingsKeyPayload = () =>
    embeddingsKeyEdited ? embeddingsKey.trim() || null : undefined;

  const fallbackKeyPayload = () =>
    fallbackKeyEdited ? fallbackApiKey.trim() || null : undefined;

  const buildBody = () => ({
    provider,
    model: model.trim(),
    base_url: provider === 'openai_compatible' ? baseUrl.trim() : null,
    api_key: keyPayload(),
    embeddings_api_key: embeddingsKeyPayload(),
    system_prompt: systemPrompt.trim() || null,
    is_active: isActive,
    auto_reply_enabled: autoReplyEnabled,
    auto_reply_max_per_conversation: maxPerConversation,
    handoff_agent_id: handoffAgentId || null,
    fallback_provider: fallbackProvider === BACKUP_NONE ? null : fallbackProvider,
    fallback_model: fallbackProvider === BACKUP_NONE ? null : fallbackModel.trim() || null,
    fallback_base_url:
      fallbackProvider === 'openai_compatible' ? fallbackBaseUrl.trim() || null : null,
    fallback_api_key: fallbackKeyPayload(),
    company_profile: companyProfile.trim() || null,
    blocked_terms: blockedTermsInput,
  });

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          model: model.trim(),
          base_url: provider === 'openai_compatible' ? baseUrl.trim() : null,
          api_key: keyPayload(),
        }),
      });
      const data = await res.json();
      if (res.ok) toast.success(t('testSuccess'));
      else toast.error(data.error ?? t('testRejected'));
    } catch {
      toast.error(t('testNetworkError'));
    } finally {
      setTesting(false);
    }
  };

  const handleTestBackup = async () => {
    if (fallbackProvider === BACKUP_NONE) return;
    setTestingBackup(true);
    try {
      const res = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: 'backup',
          provider: fallbackProvider,
          model: fallbackModel.trim() || AI_PROVIDER_DEFAULT_MODEL[fallbackProvider as AiProvider],
          base_url: fallbackProvider === 'openai_compatible' ? fallbackBaseUrl.trim() : null,
          api_key: fallbackKeyEdited ? fallbackApiKey.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) toast.success('Backup failover agent key verified');
      else toast.error(data.error ?? t('testRejected'));
    } catch {
      toast.error(t('testNetworkError'));
    } finally {
      setTestingBackup(false);
    }
  };

  const handleSave = async () => {
    if (!model.trim()) {
      toast.error(t('missingModel'));
      return;
    }
    if (provider === 'openai_compatible' && !baseUrl.trim()) {
      toast.error(t('missingBaseUrl'));
      return;
    }
    if (!configured && !keyEdited && provider !== 'gemini' && !localMode) {
      toast.error(t('missingApiKey'));
      return;
    }
    setSaving(true);
    try {
      if (isLocalDataProvider()) {
        const existingRows = await listLocalTableRows<Record<string, unknown>>('ai_configs');
        const prev = existingRows[0] ?? {};
        const blockedList = blockedTermsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const nextRow = {
          ...prev,
          id: String(prev.id || 'ai-cfg-1'),
          account_id: DUMMY_ACCOUNT_ID,
          provider,
          model: model.trim(),
          base_url: provider === 'openai_compatible' ? baseUrl.trim() : null,
          api_key: keyEdited ? apiKey.trim() : (prev.api_key ?? ''),
          embeddings_api_key: embeddingsKeyEdited
            ? embeddingsKey.trim() || null
            : (prev.embeddings_api_key ?? null),
          system_prompt: systemPrompt.trim() || null,
          is_active: isActive,
          auto_reply_enabled: autoReplyEnabled,
          auto_reply_max_per_conversation: maxPerConversation,
          handoff_agent_id: handoffAgentId || null,
          fallback_provider: fallbackProvider === BACKUP_NONE ? null : fallbackProvider,
          fallback_model: fallbackProvider === BACKUP_NONE ? null : fallbackModel.trim() || null,
          fallback_base_url:
            fallbackProvider === 'openai_compatible' ? fallbackBaseUrl.trim() || null : null,
          fallback_api_key: fallbackKeyEdited
            ? fallbackApiKey.trim() || null
            : (prev.fallback_api_key ?? null),
          company_profile: companyProfile.trim() || null,
          blocked_terms: blockedList,
          updated_at: new Date().toISOString(),
        };
        await upsertLocalTableRow('ai_configs', nextRow);
        void fetch('/api/ai/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildBody()),
        }).catch(() => {});
        invalidateAiAccountStatus();
        toast.success(t('saveSuccess'));
        await fetchConfig();
        return;
      }

      const res = await fetch('/api/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildBody()),
      });
      const data = await res.json();
      if (res.ok) {
        invalidateAiAccountStatus();
        toast.success(t('saveSuccess'));
        await fetchConfig();
      } else {
        toast.error(data.error ?? t('saveFailed'));
      }
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      if (isLocalDataProvider()) {
        await deleteLocalTableRows('ai_configs', () => true);
        void fetch('/api/ai/config', { method: 'DELETE' }).catch(() => {});
        invalidateAiAccountStatus();
        toast.success(t('removeSuccess'));
        setConfigured(false);
        setBaseUrl('');
        setHasStoredKey(false);
        setApiKey('');
        setKeyEdited(false);
        setHasStoredEmbeddingsKey(false);
        setEmbeddingsKey('');
        setEmbeddingsKeyEdited(false);
        setIsActive(false);
        setAutoReplyEnabled(false);
        setSystemPrompt('');
        setHandoffAgentId('');
        onSaved?.({ configured: false, local_mode: true });
        return;
      }

      const res = await fetch('/api/ai/config', { method: 'DELETE' });
      if (res.ok) {
        invalidateAiAccountStatus();
        toast.success(t('removeSuccess'));
        setConfigured(false);
        setBaseUrl('');
        setHasStoredKey(false);
        setApiKey('');
        setKeyEdited(false);
        setHasStoredEmbeddingsKey(false);
        setEmbeddingsKey('');
        setEmbeddingsKeyEdited(false);
        setIsActive(false);
        setAutoReplyEnabled(false);
        setSystemPrompt('');
        setHandoffAgentId('');
      } else {
        const data = await res.json();
        toast.error(data.error ?? t('removeFailed'));
      }
    } catch {
      toast.error(t('removeFailed'));
    } finally {
      setRemoving(false);
    }
  };

  if (loading || profileLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  const disabled = !canEdit || saving;

  return (
    <div>
      <SettingsPanelHead
        title={t('title')}
        description={t('description')}
      />

      {!canEdit && (
        <p className="mb-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {t('adminOnlyConfig')}
        </p>
      )}

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-primary" /> {t('providerAndKey')}
              </CardTitle>
              {configured && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-500">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  {isActive
                    ? !hasStoredKey && (localMode || serverGeminiAvailable || provider === 'gemini')
                      ? serverGeminiAvailable
                        ? `Active · Gemini (${model})`
                        : localMode
                          ? 'Active · Local mode ready'
                          : 'Saved · Gemini free tier ready (attach GEMINI_API_KEY)'
                      : `Active · ${model}`
                    : 'Saved · Assistant paused'}
                </span>
              )}
            </div>
            <CardDescription>
              {t('encryptionNotice')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>{t('provider')}</Label>
                <Select
                  value={provider}
                  onValueChange={(v) => handleProviderChange(v as AiProvider)}
                  disabled={disabled}
                >
                  <SelectTrigger>
                    <SelectValue>
                      {provider === 'openai_compatible'
                        ? t('providerOpenAiCompatible')
                        : PROVIDER_LABEL[provider]}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gemini">{PROVIDER_LABEL.gemini}</SelectItem>
                    <SelectItem value="openai">{PROVIDER_LABEL.openai}</SelectItem>
                    <SelectItem value="anthropic">
                      {PROVIDER_LABEL.anthropic}
                    </SelectItem>
                    <SelectItem value="openai_compatible">
                      {t('providerOpenAiCompatible')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ai-model">{t('model')}</Label>
                <Input
                  id="ai-model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={AI_PROVIDER_DEFAULT_MODEL[provider]}
                  disabled={disabled}
                />
              </div>

              {provider === 'openai_compatible' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="ai-base-url">{t('baseUrl')}</Label>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setBaseUrl('https://integrate.api.nvidia.com/v1');
                        setModel('nvidia/nemotron-3-ultra');
                      }}
                      className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                    >
                      Use NVIDIA Nemotron-3-Ultra preset
                    </button>
                  </div>
                  <Input
                    id="ai-base-url"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://integrate.api.nvidia.com/v1"
                    disabled={disabled}
                    autoComplete="off"
                  />
                  <p className="text-xs text-muted-foreground">{t('baseUrlHint')}</p>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="ai-key">{t('apiKey')}</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    id="ai-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value);
                      setKeyEdited(true);
                    }}
                    onFocus={() => {
                      if (!keyEdited && hasStoredKey) {
                        setApiKey('');
                        setKeyEdited(true);
                      }
                    }}
                    placeholder={KEY_PLACEHOLDER[provider]}
                    disabled={disabled}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    tabIndex={-1}
                  >
                    {showKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <Button
                  variant="outline"
                  onClick={handleTest}
                  disabled={disabled || testing}
                >
                  {testing ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                  )}
                  {t('testKey')}
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ai-embeddings-key">
                {t('embeddingsKey')}{' '}
                <span className="font-normal text-muted-foreground">
                  {t('optionalSemanticSearch')}
                </span>
              </Label>
              <Input
                id="ai-embeddings-key"
                type="password"
                value={embeddingsKey}
                onChange={(e) => {
                  setEmbeddingsKey(e.target.value);
                  setEmbeddingsKeyEdited(true);
                }}
                onFocus={() => {
                  if (!embeddingsKeyEdited && hasStoredEmbeddingsKey) {
                    setEmbeddingsKey('');
                    setEmbeddingsKeyEdited(true);
                  }
                }}
                placeholder="sk-... (OpenAI)"
                disabled={disabled}
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                {t('embeddingsHint', {
                  sameKeyText: provider === 'openai' ? t('sameKeyText') : '',
                })}
              </p>
            </div>

            <div className="space-y-3 rounded-lg border border-border/70 bg-muted/20 p-4">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Backup Failover Agent (Auto-Switch on Limit Reached)
                </p>
                <p className="text-xs text-muted-foreground">
                  If your primary agent hits rate limits, quota caps, or downtime, WACRM automatically switches to this secondary agent for replies, copy, images, and lead analysis.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ai-backup-provider">Backup provider</Label>
                  <Select
                    value={fallbackProvider}
                    onValueChange={(v) => handleFallbackProviderChange(v ?? BACKUP_NONE)}
                    disabled={disabled}
                  >
                    <SelectTrigger id="ai-backup-provider">
                      <SelectValue>
                        {fallbackProvider === BACKUP_NONE
                          ? 'Built-in Gemini fallback only'
                          : fallbackProvider === 'openai_compatible'
                            ? 'OpenAI-compatible'
                            : PROVIDER_LABEL[fallbackProvider as Exclude<AiProvider, 'openai_compatible'>] ?? fallbackProvider}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={BACKUP_NONE}>Built-in Gemini fallback only</SelectItem>
                      <SelectItem value="gemini">{PROVIDER_LABEL.gemini}</SelectItem>
                      <SelectItem value="openai">{PROVIDER_LABEL.openai}</SelectItem>
                      <SelectItem value="anthropic">{PROVIDER_LABEL.anthropic}</SelectItem>
                      <SelectItem value="openai_compatible">OpenAI-compatible</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {fallbackProvider !== BACKUP_NONE && (
                  <div className="space-y-1.5">
                    <Label htmlFor="ai-backup-model">Backup model</Label>
                    <Input
                      id="ai-backup-model"
                      value={fallbackModel}
                      onChange={(e) => setFallbackModel(e.target.value)}
                      placeholder={AI_PROVIDER_DEFAULT_MODEL[fallbackProvider as AiProvider]}
                      disabled={disabled}
                    />
                  </div>
                )}
              </div>

              {fallbackProvider === 'openai_compatible' && (
                <div className="space-y-1.5">
                  <Label htmlFor="ai-backup-base-url">Backup base URL</Label>
                  <Input
                    id="ai-backup-base-url"
                    value={fallbackBaseUrl}
                    onChange={(e) => setFallbackBaseUrl(e.target.value)}
                    placeholder="https://integrate.api.nvidia.com/v1"
                    disabled={disabled}
                    autoComplete="off"
                  />
                </div>
              )}

              {fallbackProvider !== BACKUP_NONE && (
                <div className="space-y-1.5">
                  <Label htmlFor="ai-backup-key">Backup API key</Label>
                  <div className="flex gap-2">
                    <Input
                      id="ai-backup-key"
                      type="password"
                      value={fallbackApiKey}
                      onChange={(e) => {
                        setFallbackApiKey(e.target.value);
                        setFallbackKeyEdited(true);
                      }}
                      onFocus={() => {
                        if (!fallbackKeyEdited && hasStoredFallbackKey) {
                          setFallbackApiKey('');
                          setFallbackKeyEdited(true);
                        }
                      }}
                      placeholder={KEY_PLACEHOLDER[fallbackProvider as AiProvider]}
                      disabled={disabled}
                      autoComplete="off"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleTestBackup}
                      disabled={disabled || testingBackup}
                    >
                      {testingBackup ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="mr-2 h-4 w-4" />
                      )}
                      Test Backup
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('behaviour')}</CardTitle>
            <CardDescription>
              {t('behaviourDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ai-company-profile">SaaS Company Identity (Anti-Mismatch)</Label>
                <Input
                  id="ai-company-profile"
                  value={companyProfile}
                  onChange={(e) => setCompanyProfile(e.target.value)}
                  placeholder="Example: Acme SaaS — WhatsApp & Meta Growth Platform"
                  disabled={disabled}
                />
                <p className="text-xs text-muted-foreground">
                  Locked to this workspace so replies always match your company &amp; client lifecycle.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ai-blocked-terms">Blocked / Vulnerable Words</Label>
                <Input
                  id="ai-blocked-terms"
                  value={blockedTermsInput}
                  onChange={(e) => setBlockedTermsInput(e.target.value)}
                  placeholder="scam, guaranteed roi, send your otp, competitorx"
                  disabled={disabled}
                />
                <p className="text-xs text-muted-foreground">
                  Comma-separated terms blocked from AI replies, marketing posts, and auto-replies.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ai-prompt">{t('businessContext')}</Label>
              <Textarea
                id="ai-prompt"
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder={t('promptPlaceholder')}
                rows={5}
                disabled={disabled}
              />
            </div>

            <div className="flex items-center justify-between gap-4 rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  {t('enableAssistant')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t('enableAssistantDesc')}
                </p>
              </div>
              <Switch
                checked={isActive}
                onCheckedChange={setIsActive}
                disabled={disabled}
              />
            </div>

            <div className="flex items-center justify-between gap-4 rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  {t('autoReply')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t('autoReplyDesc')}
                </p>
              </div>
              <Switch
                checked={autoReplyEnabled}
                onCheckedChange={setAutoReplyEnabled}
                disabled={disabled || !isActive}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="ai-max">{t('maxAutoReplies')}</Label>
                <p className="text-xs text-muted-foreground">
                  {t('maxAutoRepliesDesc')}
                </p>
              </div>
              <Input
                id="ai-max"
                type="number"
                min={1}
                max={20}
                value={maxPerConversation}
                onChange={(e) =>
                  setMaxPerConversation(
                    Math.min(20, Math.max(1, Number(e.target.value) || 1)),
                  )
                }
                disabled={disabled || !autoReplyEnabled}
                className="w-20"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="ai-handoff">{t('handoffTo')}</Label>
              <p className="text-xs text-muted-foreground">
                {t('handoffToDesc')}
              </p>
              <Select
                value={handoffAgentId || HANDOFF_QUEUE}
                onValueChange={(v) =>
                  setHandoffAgentId(!v || v === HANDOFF_QUEUE ? '' : v)
                }
                disabled={disabled || !autoReplyEnabled}
              >
                <SelectTrigger id="ai-handoff">
                  <SelectValue>
                    {handoffAgentId
                      ? (() => {
                          const found = members.find((m) => m.user_id === handoffAgentId);
                          return found ? memberLabel(found) : t('handoffQueue');
                        })()
                      : t('handoffQueue')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={HANDOFF_QUEUE}>
                    {t('handoffQueue')}
                  </SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {memberLabel(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <AiKnowledgeCard
          accountId={accountId}
          canEdit={canEdit}
          hasEmbeddingsKey={
            embeddingsKeyEdited
              ? embeddingsKey.trim().length > 0
              : hasStoredEmbeddingsKey
          }
        />

        <div className="flex items-center justify-between">
          {configured ? (
            <Button
              variant="ghost"
              onClick={handleRemove}
              disabled={!canEdit || removing}
              className="text-destructive hover:text-destructive"
            >
              {removing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="mr-2 h-4 w-4" />
              )}
              {t('remove')}
            </Button>
          ) : (
            <span />
          )}

          <Button onClick={handleSave} disabled={disabled}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
