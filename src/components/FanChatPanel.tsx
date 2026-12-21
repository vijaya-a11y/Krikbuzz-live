import { Send, ShieldAlert } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { AuthUser, ChatMessage } from '../types/match';

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: AuthUser | null;
  authToken: string | null;
  onRequireAuth: () => void;
}

export const FanChatPanel: React.FC<FanChatPanelProps> = ({
  matchId,
  messages,
  user,
  authToken,
  onRequireAuth,
}) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !authToken) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ text: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          res.status === 422
            ? `Moderated (422): ${data.error}`
            : res.status === 429
              ? `Slow down (429): ${data.error}`
              : data.error || 'Could not send message.'
        );
        return;
      }
      setText('');
    } catch {
      setErrorMsg('Unable to send message while offline.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Live Fan Chat"
      className="bg-white rounded-2xl border border-slate-200/80 flex flex-col h-[520px] lg:h-[580px] overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
        <div>
          <h2 className="text-base font-bold text-slate-900">Fan Chat</h2>
          <p className="text-[11px] text-slate-500">AI moderated · 5 messages / 10s limit</p>
        </div>
        <span className="font-mono-num text-xs text-slate-500">{messages.length} msgs</span>
      </div>

      <div
        className="flex-1 overflow-y-auto px-5 py-4 space-y-3"
        aria-live="polite"
        aria-relevant="additions"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-slate-700">The stands are warming up</p>
            <p className="text-xs text-slate-500 mt-1">
              Drop a reaction to the latest over — all fans see messages live.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = user?.id === m.userId;
            const time = new Date(m.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <div key={m.id} className="space-y-0.5">
                <div className="flex items-baseline gap-2 text-xs">
                  <span className={`font-semibold ${isMine ? 'text-emerald-700' : 'text-slate-900'}`}>
                    {m.userName}
                  </span>
                  {m.userRole === 'admin' && (
                    <span className="text-[11px] font-semibold text-amber-700">Admin</span>
                  )}
                  <span className="font-mono-num text-[11px] text-slate-400">{time}</span>
                </div>
                <p className="text-sm text-slate-700 leading-snug break-words">{m.text}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-slate-100 bg-slate-50/70 flex items-center gap-2 shrink-0"
      >
        <label htmlFor="fan-chat-input" className="sr-only">
          Write a fan chat message
        </label>
        <input
          id="fan-chat-input"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={400}
          placeholder={user ? 'Cheer for your team...' : 'Sign in to join fan chat...'}
          onFocus={() => {
            if (!user) onRequireAuth();
          }}
          className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && !text.trim())}
          aria-label="Send message"
          className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-emerald-700 text-white hover:bg-emerald-800 transition-colors inline-flex items-center justify-center disabled:opacity-50 cursor-pointer"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
};
