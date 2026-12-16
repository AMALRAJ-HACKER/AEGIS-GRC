import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Camera, LogOut, ShieldCheck, User, Mail, Phone, Lock, KeyRound, Check, X } from 'lucide-react';
import { useCurrentOrg } from '@/hooks/useOrg';
import { useAuth } from '@/hooks/useAuth';
import { updateProfile, uploadAvatar } from '@/services/api';
import { logActivity, roleLabel } from '@/lib/format';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, PasswordInput } from '@/components/ui/Input';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/States';
import { supabase } from '@/lib/supabase';

export function ProfilePage() {
  const { signOut } = useAuth();
  const { data: orgCtx, isLoading } = useCurrentOrg();
  const { profile, userId, orgId, role, org } = orgCtx ?? {
    profile: null,
    userId: '',
    orgId: '',
    role: 'staff',
    org: null,
  };
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    full_name: profile?.full_name ?? '',
    job_title: profile?.job_title ?? '',
    department: profile?.department ?? '',
    phone: profile?.phone ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (profile) {
      setForm({
        full_name: profile.full_name ?? '',
        job_title: profile.job_title ?? '',
        department: profile.department ?? '',
        phone: profile.phone ?? '',
      });
    }
  }, [profile]);

  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);
  const [pwdSaving, setPwdSaving] = useState(false);

  const pwdMinLength = newPassword.length >= 8;
  const pwdUpper = /[A-Z]/.test(newPassword);
  const pwdLower = /[a-z]/.test(newPassword);
  const pwdNumber = /[0-9]/.test(newPassword);
  const pwdMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const isPwdValid = pwdMinLength && pwdUpper && pwdLower && pwdNumber && pwdMatch;

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdSuccess(null);

    if (!isPwdValid) {
      setPwdError('Please satisfy all password complexity requirements.');
      return;
    }

    setPwdSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPwdError(error.message);
      } else {
        setPwdSuccess('Your password has been updated.');
        setNewPassword('');
        setConfirmPassword('');
        await logActivity(orgId, 'password_updated', 'profile', userId);
        setTimeout(() => {
          setShowPasswordChange(false);
          setPwdSuccess(null);
        }, 3000);
      }
    } catch (err: any) {
      setPwdError(err?.message || 'Failed to update password.');
    } finally {
      setPwdSaving(false);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await updateProfile(userId, form);
      await logActivity(orgId, 'profile_updated', 'profile', userId);
      queryClient.invalidateQueries({ queryKey: ['currentOrg'] });
      setSavedMsg('Profile changes saved.');
      setTimeout(() => setSavedMsg(null), 2500);
    } finally {
      setSaving(false);
    }
  };

  const onAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploading(true);
    try {
      await uploadAvatar(userId, f);
      queryClient.invalidateQueries({ queryKey: ['currentOrg'] });
    } finally {
      setUploading(false);
    }
  };

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading profile">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-line pb-5 lg:flex-row lg:items-center">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-3.5">
            <Avatar name={profile?.full_name} url={profile?.avatar_url} size={52} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-medium tracking-tight text-navy">
                  {profile?.full_name ?? 'User'}
                </h1>
                <Badge label={roleLabel(role)} tone="info" />
              </div>
              <p className="mt-0.5 text-sm text-ink-secondary">
                {org?.name ?? 'No organization'} · {orgId ? 'Organization Member' : 'Independent'}
              </p>
            </div>
          </div>
        </div>

        <div className="hidden items-center gap-2.5 sm:flex">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface-subtle text-navy">
            <ShieldCheck size={18} stroke="currentColor" />
          </span>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-ink-muted">
            Verified member
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <Card className="h-full">
            <CardHeader title="Profile Picture" subtitle="Upload a workspace portrait" />
            <CardBody className="flex flex-col items-center gap-4 py-6">
              <div className="relative">
                <Avatar name={profile?.full_name} url={profile?.avatar_url} size={112} />
                <button
                  type="button"
                  onClick={() => document.getElementById('avatar-input')?.click()}
                  disabled={uploading}
                  className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full border border-surface bg-navy text-white transition-colors hover:bg-navy-dark focus-ring disabled:opacity-50"
                  aria-label="Change avatar"
                >
                  <Camera size={15} stroke="currentColor" />
                </button>
                <input
                  id="avatar-input"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onAvatar}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={uploading}
                onClick={() => document.getElementById('avatar-input')?.click()}
              >
                Change Avatar
              </Button>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-8">
          <form onSubmit={save}>
            <Card>
              <CardHeader title="Basic Information" subtitle="Personal and organizational contact details" />
              <CardBody className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Input
                    label="Full Name"
                    value={form.full_name}
                    onChange={(e) => set('full_name', e.target.value)}
                    required
                  />
                  <Input
                    label="Job Title"
                    value={form.job_title}
                    onChange={(e) => set('job_title', e.target.value)}
                    placeholder="e.g. GRC Analyst"
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Input
                    label="Department"
                    value={form.department}
                    onChange={(e) => set('department', e.target.value)}
                    placeholder="e.g. Information Security"
                  />
                  <Input
                    label="Phone"
                    value={form.phone}
                    onChange={(e) => set('phone', e.target.value)}
                    placeholder="+1 555 0100"
                  />
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <Button type="submit" loading={saving}>
                    Save Changes
                  </Button>
                  {savedMsg && <span className="text-xs font-medium text-emerald">{savedMsg}</span>}
                </div>
              </CardBody>
            </Card>
          </form>

          <Card>
            <CardHeader title="Account Details" subtitle="Managed by your organization administrator" />
            <CardBody className="divide-y divide-line p-0">
              <div className="flex items-center gap-3 px-5 py-3.5">
                <User className="h-4 w-4 text-ink-muted" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-navy">{profile?.email ?? '—'}</div>
                  <div className="text-[11px] text-ink-muted">Work Email</div>
                </div>
                <span className="font-mono text-[10px] uppercase text-ink-muted">Read-Only</span>
              </div>

              <div className="flex items-center gap-3 px-5 py-3.5">
                <Mail className="h-4 w-4 text-ink-muted" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-navy">{orgId ? 'Active' : 'None'}</div>
                  <div className="text-[11px] text-ink-muted">Organization</div>
                </div>
                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                  {orgId ? orgId.slice(0, 8) : '—'}
                </span>
              </div>

              <div className="flex items-center gap-3 px-5 py-3.5">
                <Phone className="h-4 w-4 text-ink-muted" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-navy">{form.phone || 'Not set'}</div>
                  <div className="text-[11px] text-ink-muted">Mobile Number</div>
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Security & Authentication" subtitle="Password and session controls" />
            <CardBody className="space-y-4">
              {!showPasswordChange ? (
                <div className="flex items-center justify-between rounded-lg border border-line bg-canvas/60 p-3.5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-navy">
                      <KeyRound size={16} stroke="currentColor" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-navy">Password</p>
                      <p className="text-xs text-ink-muted">Update your account login password</p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setShowPasswordChange(true);
                      setPwdError(null);
                      setPwdSuccess(null);
                    }}
                  >
                    Change Password
                  </Button>
                </div>
              ) : (
                <form onSubmit={changePassword} className="space-y-4 rounded-lg border border-line bg-canvas/50 p-4">
                  <div className="flex items-center justify-between border-b border-line pb-2.5">
                    <div className="flex items-center gap-2">
                      <Lock size={15} className="text-navy" />
                      <span className="text-xs font-bold uppercase tracking-wider text-navy">
                        Change Account Password
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPasswordChange(false);
                        setPwdError(null);
                        setPwdSuccess(null);
                      }}
                      className="text-xs font-semibold text-ink-muted hover:text-navy"
                    >
                      Cancel
                    </button>
                  </div>

                  {pwdError && (
                    <p className="rounded-lg border border-crimson/30 bg-crimson-light px-3 py-2 text-xs font-medium text-crimson">
                      {pwdError}
                    </p>
                  )}

                  {pwdSuccess && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald/30 bg-emerald-light px-3 py-2 text-xs font-medium text-emerald-dark">
                      <Check size={14} />
                      <span>{pwdSuccess}</span>
                    </div>
                  )}

                  <PasswordInput
                    label="New Password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                  />

                  <PasswordInput
                    label="Confirm New Password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                  />

                  <div className="space-y-1.5 rounded-lg border border-line bg-surface p-3 text-xs">
                    <span className="mb-1 block font-semibold text-navy">Password Requirements</span>
                    {[
                      [pwdMinLength, 'Minimum 8 characters'],
                      [pwdUpper, 'At least one uppercase letter (A-Z)'],
                      [pwdLower, 'At least one lowercase letter (a-z)'],
                      [pwdNumber, 'At least one number (0-9)'],
                      [pwdMatch, 'Passwords match'],
                    ].map(([met, label]) => (
                      <div key={String(label)} className="flex items-center gap-2">
                        {met ? (
                          <Check size={13} className="text-emerald" />
                        ) : (
                          <X size={13} className="text-ink-muted" />
                        )}
                        <span className={met ? 'font-medium text-emerald-dark' : 'text-ink-muted'}>{label}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <Button type="submit" size="sm" loading={pwdSaving} disabled={!isPwdValid || pwdSaving}>
                      Save New Password
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowPasswordChange(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}

              <div className="pt-1">
                <Button variant="danger" onClick={() => signOut()} className="flex w-full items-center justify-center gap-2">
                  <LogOut size={15} stroke="currentColor" />
                  Sign Out
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
