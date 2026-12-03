'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Brain,
  Briefcase,
  Building2,
  CheckSquare,
  Loader2,
  Megaphone,
  MessageSquare,
  Package,
  Search,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { GlobalSearchResult } from '@/types';

const TYPE_ICON: Record<GlobalSearchResult['type'], typeof Users> = {
  contact: Users,
  company: Building2,
  lead: Target,
  conversation: MessageSquare,
  deal: Briefcase,
  campaign: Megaphone,
  task: CheckSquare,
  product: Package,
  requirement: Brain,
  opportunity: Sparkles,
};

export function GlobalSearchTrigger({
  variant = 'header',
}: {
  variant?: 'header' | 'dashboard';
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GlobalSearchResult[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      const id = setTimeout(() => {
        setResults([]);
        setLoading(false);
      }, 0);
      return () => clearTimeout(id);
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        const json = await res.json().catch(() => ({}));
        if (!cancelled) {
          setResults((json.results as GlobalSearchResult[]) ?? []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open global workspace search"
        className={
          variant === 'dashboard'
            ? 'flex h-9 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 text-xs text-white/80 transition-colors hover:bg-white/20 hover:text-white in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground/80 in-data-[mode=light]:hover:bg-black/10'
            : 'flex h-9 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white/80 transition-colors hover:bg-white/20 hover:text-white sm:px-3 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground/80 in-data-[mode=light]:hover:bg-black/10'
        }
      >
        <Search className="h-3.5 w-3.5 text-emerald-300 in-data-[mode=light]:text-emerald-600" />
        <span className="hidden md:inline">Search workspace...</span>
        <kbd className="hidden rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/70 lg:inline in-data-[mode=light]:border-black/15 in-data-[mode=light]:bg-white/80 in-data-[mode=light]:text-muted-foreground">
          ⌘K
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-border bg-popover text-popover-foreground backdrop-blur-2xl sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Search className="h-4 w-4 text-primary" />
              Global Workspace Search
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Search across contacts, leads, conversations, deals, campaigns, and tasks.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a name, company, campaign, deal, or task..."
              className="border-border bg-muted/60 text-foreground placeholder:text-muted-foreground"
            />

            <div className="max-h-80 space-y-1 overflow-y-auto pr-1">
              {loading && (
                <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Searching workspace...
                </div>
              )}

              {!loading && query.trim() && results.length === 0 && (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No matching records found for &ldquo;{query}&rdquo;.
                </p>
              )}

              {!loading && !query.trim() && (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Try searching for &ldquo;Elena&rdquo;, &ldquo;Nordic&rdquo;, &ldquo;Meta&rdquo;, or &ldquo;pricing&rdquo;.
                </p>
              )}

              {!loading &&
                results.map((item) => {
                  const Icon = TYPE_ICON[item.type] ?? Users;
                  return (
                    <button
                      key={`${item.type}-${item.id}`}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        router.push(item.href);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-3 py-2.5 text-left transition-colors hover:bg-muted/70"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-popover-foreground">{item.title}</p>
                          <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                        </div>
                      </div>
                      {item.badge && (
                        <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
