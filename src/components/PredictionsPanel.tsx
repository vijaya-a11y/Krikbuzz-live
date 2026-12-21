import { CheckCircle2, Lock, Trophy } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import type {
  AuthUser,
  LeaderboardEntry,
  PredictionBucket,
  PredictionRecord,
  Scorecard,
} from '../types/match';

interface PredictionsPanelProps {
  matchId: string;
  scorecard: Scorecard;
  leaderboard: LeaderboardEntry[];
  user: AuthUser | null;
  authToken: string | null;
  onRequireAuth: () => void;
  refreshSignal: number;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5 runs', hint: 'Tight over' },
  { value: '6-10', label: '6–10 runs', hint: 'Balanced' },
  { value: '11+', label: '11+ runs', hint: 'Big over' },
];

export const PredictionsPanel: React.FC<PredictionsPanelProps> = ({
  matchId,
  scorecard,
  leaderboard,
  user,
  authToken,
  onRequireAuth,
  refreshSignal,
}) => {
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadMyPredictions = useCallback(async () => {
    if (!authToken) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/predictions/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setMyPredictions(data.predictions || []);
      }
    } catch {
      // Ignore offline fetch failure
    }
  }, [matchId, authToken]);

  useEffect(() => {
    void loadMyPredictions();
  }, [loadMyPredictions, refreshSignal, scorecard.cycle, scorecard.currentInnings]);

  const targetOver = scorecard.nextPredictableOver;
  const targetInnings = scorecard.currentInnings;
  const existingForTarget =
    targetOver !== null
      ? myPredictions.find((p) => p.innings === targetInnings && p.over === targetOver)
      : undefined;

  const submitPrediction = async (bucket: PredictionBucket) => {
    if (!user || !authToken) {
      onRequireAuth();
      return;
    }
    if (targetOver === null) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          innings: targetInnings,
          over: targetOver,
          bucket,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Could not submit prediction.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Locked in ${bucket} runs for Over ${targetOver}.`,
        });
        setMyPredictions((prev) => [data.prediction, ...prev]);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while saving prediction.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Next Over Prediction Box */}
      <section
        aria-label="Over Run Predictions"
        className="bg-white rounded-2xl border border-slate-200/80 p-5"
      >
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Predict Next Over</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              10 pts exact bucket · 3 pts adjacent bucket · Locks when over starts
            </p>
          </div>
          {targetOver !== null ? (
            <span className="font-mono-num text-xs font-semibold text-emerald-700 shrink-0">
              Inn {targetInnings} · Over {targetOver}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 shrink-0">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Locked
            </span>
          )}
        </div>

        {targetOver === null ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4 text-xs text-slate-600 flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            <span>
              Final over of the innings is underway. Predictions reopen as soon as the next innings starts.
            </span>
          </div>
        ) : existingForTarget ? (
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <div className="text-xs">
                <p className="font-semibold text-emerald-950">
                  Predicted {existingForTarget.bucket} runs for Over {targetOver}
                </p>
                <p className="text-emerald-800/80 mt-0.5">
                  One prediction per over · Scoring automatically at end of over {targetOver}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                type="button"
                disabled={submitting}
                onClick={() => submitPrediction(b.value)}
                className="min-h-[56px] px-2 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-emerald-50 hover:border-emerald-400 active:scale-[0.98] transition-all text-center cursor-pointer disabled:opacity-60"
              >
                <div className="font-mono-num text-sm font-bold text-slate-900">{b.label}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{b.hint}</div>
              </button>
            ))}
          </div>
        )}

        {feedback && (
          <p
            role="status"
            className={`mt-3 text-xs font-medium ${
              feedback.type === 'error' ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {/* User's Recent Predictions */}
        {myPredictions.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-500 mb-2">Your Predictions</h3>
            <ul className="space-y-2">
              {myPredictions.slice(0, 5).map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0"
                >
                  <span className="text-slate-700 font-medium">
                    Inn {p.innings} · Ov {p.over}{' '}
                    <span className="font-mono-num text-slate-900 font-semibold">({p.bucket})</span>
                  </span>
                  {p.status === 'scored' ? (
                    <span className="font-mono-num font-semibold text-slate-800">
                      Actual {p.actualRuns} ({p.actualBucket}) ·{' '}
                      <span className={p.pointsAwarded > 0 ? 'text-emerald-700' : 'text-slate-400'}>
                        +{p.pointsAwarded} pts
                      </span>
                    </span>
                  ) : (
                    <span className="text-slate-400">Pending</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Live Match Leaderboard */}
      <section
        aria-label="Live Predictions Leaderboard"
        className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-600" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">Live Leaderboard</h2>
          </div>
          <span className="text-xs text-slate-500 font-mono-num">
            {leaderboard.length} {leaderboard.length === 1 ? 'fan' : 'fans'}
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm font-medium text-slate-700">No scored predictions yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Sign in and predict the next over to claim #1 on the board.
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-slate-100">
            {leaderboard.map((entry) => {
              const isMe = user?.id === entry.userId;
              return (
                <li
                  key={entry.userId}
                  className={`px-5 py-3 flex items-center justify-between gap-3 text-sm ${
                    isMe ? 'bg-emerald-50/50' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-num text-xs font-bold w-6 text-slate-500">
                      #{entry.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {entry.name}
                        {isMe && <span className="text-xs font-normal text-emerald-700 ml-1.5">(You)</span>}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono-num">
                        {entry.exactHits} exact · {entry.closeHits} close · {entry.totalPredictions} picks
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-num text-sm font-bold text-emerald-700 shrink-0">
                    {entry.points} pts
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
};
