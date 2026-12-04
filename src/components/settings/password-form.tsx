'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, KeyRound } from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { useTranslations } from 'next-intl';

const MIN_PASSWORD = 8;

export function PasswordForm() {
  const t = useTranslations('Settings.profile');
  const { profile, user, refreshProfile } = useAuth();
  const supabase = createClient();

  const meta = (user?.user_metadata ?? {}) as {
    username?: string | null;
    has_local_password?: boolean;
  };
  const hasLocalPassword = meta.has_local_password !== false;

  const [username, setUsername] = useState(meta.username ?? '');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.email) {
      toast.error(t('cannotChangeNoEmail'));
      return;
    }
    if (next.length < MIN_PASSWORD) {
      setConfirmError(t('passwordTooShort', { min: MIN_PASSWORD }));
      return;
    }
    if (next !== confirm) {
      setConfirmError(t('passwordMismatch'));
      return;
    }
    setConfirmError(null);
    setSaving(true);

    try {
      if (hasLocalPassword) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: profile.email,
          password: current,
        });
        if (signInError) {
          toast.error(t('currentPasswordIncorrect'));
          return;
        }
      }

      const patchRes = await fetch('/api/auth/user', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: next,
          ...(username.trim() ? { username: username.trim().toLowerCase() } : {}),
        }),
      });
      if (patchRes.ok) {
        await refreshProfile();
      } else {
        const { error: updateError } = await supabase.auth.updateUser({
          password: next,
        });
        if (updateError) {
          toast.error(t('passwordUpdateFailed', { message: updateError.message }));
          return;
        }
      }

      setCurrent('');
      setNext('');
      setConfirm('');
      toast.success(t('passwordUpdated'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('unknownError');
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground">
          <KeyRound className="size-4 text-primary" />
          {hasLocalPassword ? t('passwordTitle') : 'Set Username & Password'}
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          {hasLocalPassword
            ? t('passwordDesc', { min: MIN_PASSWORD })
            : `Add a username and password (${MIN_PASSWORD}+ characters) so you can also sign in without Google.`}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          {!hasLocalPassword && (
            <div className="space-y-2">
              <Label htmlFor="local-username" className="text-foreground">
                Username (optional)
              </Label>
              <Input
                id="local-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="your_username"
                autoComplete="username"
                disabled={saving}
              />
            </div>
          )}

          {hasLocalPassword && (
            <div className="space-y-2">
              <Label htmlFor="current-password" className="text-foreground">
                {t('currentPassword')}
              </Label>
              <Input
                id="current-password"
                type="password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                autoComplete="current-password"
                disabled={saving}
                required
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="new-password" className="text-foreground">
                {t('newPassword')}
              </Label>
              <Input
                id="new-password"
                type="password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                disabled={saving}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password" className="text-foreground">
                {t('confirmPassword')}
              </Label>
              <Input
                id="confirm-password"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                disabled={saving}
                required
              />
            </div>
          </div>

          {confirmError && (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {confirmError}
            </p>
          )}

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={saving || (hasLocalPassword && !current) || !next || !confirm}
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {t('updating')}
                </>
              ) : (
                t('updatePassword')
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
