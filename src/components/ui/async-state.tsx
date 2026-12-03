'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, Lock, RefreshCw, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function AsyncLoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-20 animate-pulse rounded-2xl border border-border bg-muted/60"
        />
      ))}
    </div>
  );
}

export function AsyncErrorBanner({
  message,
  onRetry,
  isPermissionDenied = false,
}: {
  message: string;
  onRetry?: () => void;
  isPermissionDenied?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-sm text-rose-100 in-data-[mode=light]:border-rose-300 in-data-[mode=light]:bg-rose-50 in-data-[mode=light]:text-rose-800"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {isPermissionDenied ? (
          <Lock className="h-4 w-4 shrink-0 text-rose-300 in-data-[mode=light]:text-rose-600" />
        ) : (
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300 in-data-[mode=light]:text-rose-600" />
        )}
        <span className="truncate">{message}</span>
      </div>
      {onRetry && !isPermissionDenied && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onRetry}
          className="h-8 rounded-xl border-rose-300/35 bg-rose-500/20 text-xs text-white hover:bg-rose-500/30 in-data-[mode=light]:border-rose-300 in-data-[mode=light]:bg-white in-data-[mode=light]:text-rose-700 in-data-[mode=light]:hover:bg-rose-100"
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  );
}

export function AsyncEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Card className="rounded-3xl border border-border bg-card p-10 text-center text-card-foreground backdrop-blur-xl shadow-none">
      <CardContent className="p-0 flex flex-col items-center gap-2.5">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-primary-soft text-primary">
          {icon ?? <Inbox className="h-5 w-5" />}
        </div>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        <p className="max-w-md text-sm text-muted-foreground">{description}</p>
        {action && <div className="pt-2">{action}</div>}
      </CardContent>
    </Card>
  );
}

export function RoleRestrictedNotice({ actionLabel }: { actionLabel: string }) {
  return (
    <div className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground">
      <Lock className="h-3 w-3 shrink-0" />
      <span>Read-only role · {actionLabel} requires Agent or Admin access</span>
    </div>
  );
}
