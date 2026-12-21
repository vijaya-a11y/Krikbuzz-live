import { Bell, BellOff, Radio, WifiOff } from 'lucide-react';
import React from 'react';
import type { ConnectionState } from '../hooks/useMatchStream';
import type { MatchInfo, Scorecard } from '../types/match';

interface ScoreboardHeroProps {
  match: MatchInfo;
  matches: Array<MatchInfo & { scorecard?: Scorecard }>;
  selectedMatchId: string;
  onSelectMatch: (id: string) => void;
  scorecard: Scorecard;
  connectionState: ConnectionState;
  wicketAlertsEnabled: boolean;
  onToggleWicketAlerts: () => void;
  usingOfflineCache: boolean;
}

export const ScoreboardHero: React.FC<ScoreboardHeroProps> = ({
  match,
  matches,
  selectedMatchId,
  onSelectMatch,
  scorecard,
  connectionState,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
  usingOfflineCache,
}) => {
  const inn1 = scorecard.innings[0];
  const inn2 = scorecard.innings[1];

  return (
    <section
      aria-label="Live Match Scoreboard"
      className="bg-[#0F172A] text-white border-b border-slate-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-5">
        {/* Top Context Row: Match Selector + Real Connection State + Wicket Alerts */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            {matches.length > 1 ? (
              <div className="flex items-center gap-1 p-0.5 bg-white/5 rounded-lg border border-white/10">
                {matches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMatch(m.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      m.id === selectedMatchId
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {m.teamAShort} vs {m.teamBShort}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-xs font-medium text-slate-300 truncate">{match.title}</span>
            )}
            <span className="hidden sm:inline text-xs text-slate-400 truncate">
              {match.venue} <span aria-hidden="true">·</span> {match.format}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-300"
            >
              {connectionState === 'connected' ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
                  <span className="text-white">Live</span>
                </>
              ) : connectionState === 'offline' || usingOfflineCache ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span className="text-amber-300">Offline Snapshot</span>
                </>
              ) : (
                <>
                  <Radio className="w-3.5 h-3.5 text-amber-400 animate-pulse" aria-hidden="true" />
                  <span className="text-amber-200">Syncing</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleWicketAlerts}
              aria-pressed={wicketAlertsEnabled}
              title={wicketAlertsEnabled ? 'Disable wicket push alerts' : 'Enable wicket push alerts'}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                wicketAlertsEnabled
                  ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
              }`}
            >
              {wicketAlertsEnabled ? (
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{wicketAlertsEnabled ? 'Wicket Alerts On' : 'Wicket Alerts'}</span>
            </button>
          </div>
        </div>

        {/* Main Broadcast Score Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 items-center">
          {/* Primary Score Anchor */}
          <div className="lg:col-span-5" aria-live="polite">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-emerald-400">
                {scorecard.battingTeamShort}
              </span>
              <span className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums leading-none">
                {scorecard.runs}/{scorecard.wickets}
              </span>
              <span className="font-mono-num text-sm sm:text-base text-slate-300">
                ({scorecard.overs} / {scorecard.totalOvers} ov)
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-300">
              <span className="font-mono-num">
                CRR <strong className="text-white font-semibold">{scorecard.crr.toFixed(2)}</strong>
              </span>
              {scorecard.rrr !== null && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono-num">
                    RRR <strong className="text-amber-300 font-semibold">{scorecard.rrr.toFixed(2)}</strong>
                  </span>
                </>
              )}
              {scorecard.target !== null && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono-num">
                    Target <strong className="text-white font-semibold">{scorecard.target}</strong>
                  </span>
                </>
              )}
              {inn2 && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono-num text-slate-400">
                    {inn1.battingTeamShort} {inn1.runs}/{inn1.wickets} ({inn1.overs})
                  </span>
                </>
              )}
            </div>

            {scorecard.resultText && (
              <p className="mt-2 text-xs sm:text-sm font-medium text-emerald-300">
                {scorecard.resultText}
              </p>
            )}
          </div>

          {/* Active Crease & Bowler Strip */}
          <div className="lg:col-span-4 grid grid-cols-2 gap-3 border-t lg:border-t-0 lg:border-l border-white/10 pt-3.5 lg:pt-0 lg:pl-5">
            <div className="space-y-2 min-w-0">
              <p className="text-[11px] font-medium text-slate-400">At the crease</p>
              {scorecard.striker && (
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold text-white truncate">
                    {scorecard.striker.name}
                    <span className="text-emerald-400 ml-1" aria-label="on strike">*</span>
                  </span>
                  <span className="font-mono-num text-xs text-slate-200 shrink-0">
                    {scorecard.striker.runs}({scorecard.striker.balls})
                  </span>
                </div>
              )}
              {scorecard.nonStriker && (
                <div className="flex items-baseline justify-between gap-2 text-sm text-slate-300">
                  <span className="truncate">{scorecard.nonStriker.name}</span>
                  <span className="font-mono-num text-xs text-slate-400 shrink-0">
                    {scorecard.nonStriker.runs}({scorecard.nonStriker.balls})
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2 min-w-0 pl-3 border-l border-white/10">
              <p className="text-[11px] font-medium text-slate-400">Bowling</p>
              {scorecard.currentBowler ? (
                <>
                  <p className="text-sm font-semibold text-white truncate">
                    {scorecard.currentBowler.name}
                  </p>
                  <p className="font-mono-num text-xs text-slate-300">
                    {scorecard.currentBowler.wickets}-{scorecard.currentBowler.runs}{' '}
                    <span className="text-slate-400">({scorecard.currentBowler.overs} ov)</span>
                  </p>
                  <p className="font-mono-num text-[11px] text-slate-400">
                    Econ {scorecard.currentBowler.economy.toFixed(2)}
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-400">Waiting for first ball</p>
              )}
            </div>
          </div>

          {/* This Over Ball-by-Ball Strip */}
          <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-white/10 pt-3.5 lg:pt-0 lg:pl-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-medium text-slate-400">
                Over {scorecard.currentOverNumber}
              </span>
              <span className="font-mono-num text-[11px] text-slate-400">
                Seq #{scorecard.lastSeq}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap" aria-label="Current over deliveries">
              {scorecard.currentOverBalls.length === 0 ? (
                <span className="text-xs text-slate-400">New over about to begin</span>
              ) : (
                scorecard.currentOverBalls.map((b) => {
                  const style = b.isWicket
                    ? 'bg-red-600 text-white'
                    : b.label === '6'
                      ? 'bg-amber-500 text-slate-950'
                      : b.label === '4'
                        ? 'bg-emerald-500 text-slate-950'
                        : b.extraType
                          ? 'bg-slate-700 text-amber-200'
                          : 'bg-slate-800 text-slate-200';
                  return (
                    <span
                      key={b.seq}
                      className={`min-w-[30px] h-[30px] px-1.5 rounded-full font-mono-num text-xs font-bold inline-flex items-center justify-center ${style}`}
                    >
                      {b.label}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
