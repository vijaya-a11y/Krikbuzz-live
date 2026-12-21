import { Pause, Play, Shield, X, Zap } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { AuthUser } from '../types/match';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'admin-claim'>('login');
  const [canClaimAdmin, setCanClaimAdmin] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    fetch('/api/auth/admin-status')
      .then((r) => r.json())
      .then((d) => setCanClaimAdmin(Boolean(d.canClaimFirstRunAdmin)))
      .catch(() => setCanClaimAdmin(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const endpoint =
      mode === 'login'
        ? '/api/auth/login'
        : mode === 'signup'
          ? '/api/auth/signup'
          : '/api/auth/admin-claim';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'login'
            ? { email, password }
            : { email, password, name: name || (mode === 'admin-claim' ? 'Match Admin' : '') }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
        return;
      }
      onAuthenticated(data.token, data.user);
      onClose();
      setName('');
      setEmail('');
      setPassword('');
    } catch {
      setError('Unable to reach server. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 id="auth-modal-title" className="text-lg font-bold text-slate-900">
            {mode === 'login'
              ? 'Sign in to Krikbuzz Live'
              : mode === 'signup'
                ? 'Create Fan Account'
                : 'Claim Match Admin Access'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`flex-1 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Sign Up
          </button>
          {canClaimAdmin && (
            <button
              type="button"
              onClick={() => {
                setMode('admin-claim');
                setError(null);
              }}
              className={`flex-1 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'admin-claim' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Setup Admin
            </button>
          )}
        </div>

        {mode === 'admin-claim' && (
          <p className="text-xs text-slate-600 mb-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
            One-time first-run setup: create the administrator account to control the match simulator. This locks automatically once claimed.
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode !== 'login' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Display Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={mode === 'admin-claim' ? 'Match Admin' : 'e.g. Aarav Sharma'}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === 'admin-claim' ? 8 : 6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'admin-claim' ? 'Min 8 characters' : 'Min 6 characters'}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'signup'
                  ? 'Create Fan Account'
                  : 'Create Admin Account'}
          </button>
        </form>
      </div>
    </div>
  );
};

interface AdminControlsBarProps {
  matchId: string;
  authToken: string;
  simulatorPaused: boolean;
  onPausedChange: (paused: boolean) => void;
}

export const AdminControlsBar: React.FC<AdminControlsBarProps> = ({
  matchId,
  authToken,
  simulatorPaused,
  onPausedChange,
}) => {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const sendSim = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error || 'Action failed');
        return;
      }
      if (typeof data.simulatorPaused === 'boolean') {
        onPausedChange(data.simulatorPaused);
      }
      if (data.ball) {
        setStatusMsg(`Bowled seq #${data.ball.seq} (${data.ball.overLabel})`);
      }
    } catch {
      setStatusMsg('Network error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Admin Simulator Controls"
      className="bg-slate-900 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
        <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Admin Simulator Controls</span>
        {statusMsg && <span className="text-slate-300 font-normal">· {statusMsg}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => sendSim({ action: simulatorPaused ? 'resume' : 'pause' })}
          className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          {simulatorPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          <span>{simulatorPaused ? 'Resume Auto' : 'Pause Auto'}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => sendSim({})}
          className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Bowl Ball</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => sendSim({ runsOffBat: 4 })}
          className="min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-mono-num text-xs font-semibold cursor-pointer"
        >
          +4
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => sendSim({ runsOffBat: 6 })}
          className="min-h-[36px] px-2.5 rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 font-mono-num text-xs font-bold cursor-pointer"
        >
          +6
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => sendSim({ isWicket: true, wicketType: 'bowled' })}
          className="min-h-[36px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 font-mono-num text-xs font-bold cursor-pointer"
        >
          Wicket
        </button>
      </div>
    </section>
  );
};
