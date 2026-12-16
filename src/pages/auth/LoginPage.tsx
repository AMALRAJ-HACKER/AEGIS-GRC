import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AegisMark } from '@/components/brand/AegisMark';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input, PasswordInput } from '@/components/ui/Input';

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) {
      if (error.message.includes('Email not confirmed')) {
        setError('Your email is not confirmed yet.');
        await supabase.auth.resend({ type: 'signup', email: email.trim() });
        setInfo('We re-sent the confirmation link to your email.');
      } else if (error.message.includes('Invalid login')) {
        setError('Invalid email or password.');
      } else {
        setError(error.message);
      }
      return;
    }
    navigate('/dashboard', { replace: true });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-start">
          <Link
            to="/"
            className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-navy/15 bg-navy text-white transition-colors hover:bg-navy-dark focus-ring"
          >
            <AegisMark size={24} />
          </Link>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy">AEGIS GRC</h1>
          <p className="mt-0.5 text-xs text-ink-secondary">Governance, Risk &amp; Compliance — Deterministic Workspace</p>
        </div>

        <form onSubmit={submit} className="card space-y-4 p-6">
          <h2 className="font-display text-lg font-medium text-navy">Sign In</h2>
          <Input label="Work Email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          <PasswordInput label="Password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          {error && <p className="rounded-lg border border-crimson/25 bg-crimson-light px-3 py-2 text-xs font-medium text-crimson">{error}</p>}
          {info && <p className="rounded-lg border border-accent/25 bg-accent-light px-3 py-2 text-xs font-medium text-accent-dark">{info}</p>}
          <Button type="submit" loading={loading} className="w-full">Sign In</Button>
          <div className="flex items-center justify-between text-xs">
            <Link to="/reset-password" className="font-semibold text-accent hover:underline">Forgot password?</Link>
            <Link to="/signup" className="font-semibold text-accent hover:underline">Create a new workspace</Link>
          </div>
        </form>
        <p className="mt-4 text-center text-[11px] text-ink-muted">
          AEGIS GRC provides deterministic compliance tracking and does not guarantee legal certification.
        </p>
      </div>
    </div>
  );
}
