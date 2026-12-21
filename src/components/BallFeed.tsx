import { Sparkles } from 'lucide-react';
import React from 'react';
import type { BallRecord, InningsSummaryRecord } from '../types/match';

interface BallFeedProps {
  balls: BallRecord[];
  summaries: InningsSummaryRecord[];
  loading: boolean;
}

function getBallBadge(ball: BallRecord): { label: string; className: string } {
  if (ball.isWicket) {
    return { label: 'W', className: 'bg-red-600 text-white' };
  }
  if (ball.runsOffBat === 6) {
    return { label: '6', className: 'bg-amber-500 text-slate-950' };
  }
  if (ball.runsOffBat === 4) {
    return { label: '4', className: 'bg-emerald-600 text-white' };
  }
  if (ball.extraType === 'WD') {
    return { label: 'WD', className: 'bg-slate-200 text-slate-800' };
  }
  if (ball.extraType === 'NB') {
    return { label: 'NB', className: 'bg-slate-200 text-slate-800' };
  }
  if (ball.extraType === 'LB') {
    return { label: 'LB', className: 'bg-slate-200 text-slate-800' };
  }
  return {
    label: String(ball.totalRuns),
    className: ball.totalRuns === 0 ? 'bg-slate-100 text-slate-600' : 'bg-slate-800 text-white',
  };
}

export const BallFeed: React.FC<BallFeedProps> = ({ balls, summaries, loading }) => {
  if (loading && balls.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4" aria-busy="true">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="flex gap-3 animate-pulse">
            <div className="w-10 h-10 rounded-full bg-slate-200 shrink-0" />
            <div className="flex-1 space-y-2 py-1">
              <div className="h-3.5 bg-slate-200 rounded w-1/3" />
              <div className="h-3.5 bg-slate-100 rounded w-5/6" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Good-to-have G2: AI Innings Summary with 3 Grounded Highlights */}
      {summaries.length > 0 && (
        <section
          aria-label="Innings Summary Highlights"
          className="bg-white rounded-2xl border border-slate-200/80 p-5"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">
                Innings {summaries[0].innings} Summary · {summaries[0].battingTeam} ({summaries[0].scoreLine})
              </h2>
            </div>
            <span className="text-xs text-slate-500">AI Highlights</span>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">{summaries[0].summary}</p>
          <ol className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            {summaries[0].highlights.slice(0, 3).map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                <span className="font-mono-num text-xs font-bold text-emerald-700 mt-0.5 shrink-0">
                  0{idx + 1}.
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Ball-by-Ball Live Commentary Stream */}
      <section
        aria-label="Ball by ball commentary"
        aria-live="polite"
        className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Live Commentary</h2>
          <span className="text-xs text-slate-500 font-mono-num">
            {balls.length} {balls.length === 1 ? 'delivery' : 'deliveries'}
          </span>
        </div>

        {balls.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-700">Waiting for the first delivery</p>
            <p className="text-xs text-slate-500 mt-1">
              Live ball-by-ball updates stream automatically every few seconds.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {balls.map((ball, index) => {
              const badge = getBallBadge(ball);
              const isEndOfOver =
                ball.extraType !== 'WD' &&
                ball.extraType !== 'NB' &&
                ball.legalBallInOver === 6;

              return (
                <li
                  key={ball.seq}
                  className={`px-5 py-4 transition-colors ${
                    index === 0 ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'
                  }`}
                >
                  {isEndOfOver && (
                    <div className="mb-2.5 pb-2 border-b border-slate-100 flex items-center justify-between text-xs font-medium text-slate-500">
                      <span>End of Over {ball.over}</span>
                      <span className="font-mono-num">Innings {ball.innings}</span>
                    </div>
                  )}

                  <div className="flex items-start gap-3.5">
                    <div className="flex flex-col items-center shrink-0 w-11">
                      <span className="font-mono-num text-xs font-semibold text-slate-500 mb-1.5">
                        {ball.overLabel}
                      </span>
                      <span
                        className={`w-8 h-8 rounded-full font-mono-num text-xs font-bold inline-flex items-center justify-center ${badge.className}`}
                        aria-label={ball.isWicket ? 'Wicket' : `${ball.totalRuns} runs`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mb-1">
                        <span className="font-semibold text-slate-800">
                          {ball.bowler} to {ball.batter}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {ball.isWicket
                            ? `OUT (${ball.wicketType || 'wicket'})`
                            : ball.extraType
                              ? `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} (${ball.extraType})`
                              : ball.runsOffBat === 0
                                ? 'no run'
                                : `${ball.runsOffBat} run${ball.runsOffBat === 1 ? '' : 's'}`}
                        </span>
                        {ball.aiCommentary && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-medium">AI Call</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm text-slate-800 leading-relaxed">{ball.commentary}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
