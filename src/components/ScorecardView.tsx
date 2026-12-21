import React, { useState } from 'react';
import type { InningsScorecard, Scorecard } from '../types/match';

interface ScorecardViewProps {
  scorecard: Scorecard;
  usingOfflineCache: boolean;
}

const InningsTable: React.FC<{ data: InningsScorecard }> = ({ data }) => {
  return (
    <div className="space-y-5">
      {/* Batting Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            {data.battingTeam} Batting
          </h3>
          <span className="font-mono-num text-sm font-bold text-slate-900">
            {data.runs}/{data.wickets}{' '}
            <span className="text-xs font-normal text-slate-500">({data.overs} ov)</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-slate-50/70">
                <th className="py-2.5 pl-5 pr-3">Batter</th>
                <th className="py-2.5 px-2 text-right font-mono-num">R</th>
                <th className="py-2.5 px-2 text-right font-mono-num">B</th>
                <th className="py-2.5 px-2 text-right font-mono-num">4s</th>
                <th className="py-2.5 px-2 text-right font-mono-num">6s</th>
                <th className="py-2.5 pl-2 pr-5 text-right font-mono-num">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {data.battingCard.map((b) => (
                <tr key={b.name} className={b.isAtCrease ? 'bg-emerald-50/35' : ''}>
                  <td className="py-3 pl-5 pr-3">
                    <div className="font-semibold text-slate-900">
                      {b.name}
                      {b.onStrike && (
                        <span className="text-emerald-700 ml-1" aria-label="on strike">
                          *
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{b.dismissal}</div>
                  </td>
                  <td className="py-3 px-2 text-right font-mono-num font-bold text-slate-900">
                    {b.runs}
                  </td>
                  <td className="py-3 px-2 text-right font-mono-num text-slate-600">{b.balls}</td>
                  <td className="py-3 px-2 text-right font-mono-num text-slate-600">{b.fours}</td>
                  <td className="py-3 px-2 text-right font-mono-num text-slate-600">{b.sixes}</td>
                  <td className="py-3 pl-2 pr-5 text-right font-mono-num text-slate-600">
                    {b.strikeRate.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            Extras: <strong className="font-mono-num text-slate-900">{data.extras.total}</strong>{' '}
            (wd {data.extras.wides}, nb {data.extras.noBalls}, lb {data.extras.legByes})
          </span>
          <span className="font-mono-num">
            Run Rate: <strong className="text-slate-900">{data.crr.toFixed(2)}</strong>
          </span>
        </div>
      </div>

      {/* Bowling Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">{data.bowlingTeam} Bowling</h3>
        </div>
        {data.bowlingCard.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No deliveries bowled yet in this innings.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 pl-5 pr-3">Bowler</th>
                  <th className="py-2.5 px-2 text-right font-mono-num">O</th>
                  <th className="py-2.5 px-2 text-right font-mono-num">M</th>
                  <th className="py-2.5 px-2 text-right font-mono-num">R</th>
                  <th className="py-2.5 px-2 text-right font-mono-num">W</th>
                  <th className="py-2.5 pl-2 pr-5 text-right font-mono-num">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.bowlingCard.map((bw) => (
                  <tr key={bw.name} className={bw.isCurrent ? 'bg-slate-50/70' : ''}>
                    <td className="py-3 pl-5 pr-3 font-semibold text-slate-900">{bw.name}</td>
                    <td className="py-3 px-2 text-right font-mono-num text-slate-700">{bw.overs}</td>
                    <td className="py-3 px-2 text-right font-mono-num text-slate-600">{bw.maidens}</td>
                    <td className="py-3 px-2 text-right font-mono-num text-slate-700">{bw.runs}</td>
                    <td className="py-3 px-2 text-right font-mono-num font-bold text-slate-900">
                      {bw.wickets}
                    </td>
                    <td className="py-3 pl-2 pr-5 text-right font-mono-num text-slate-600">
                      {bw.economy.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Fall of Wickets */}
      {data.fallOfWickets.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Fall of Wickets</h3>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-700">
            {data.fallOfWickets.map((fow) => (
              <span key={fow.wicketNumber} className="font-mono-num">
                <strong className="text-slate-900">
                  {fow.score}/{fow.wicketNumber}
                </strong>{' '}
                ({fow.player}, {fow.overLabel} ov)
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const ScorecardView: React.FC<ScorecardViewProps> = ({ scorecard, usingOfflineCache }) => {
  const hasInn2 = Boolean(scorecard.innings[1]);
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(scorecard.currentInnings);

  const effectiveInnings = selectedInnings === 2 && !hasInn2 ? 1 : selectedInnings;
  const activeData = effectiveInnings === 2 && scorecard.innings[1] ? scorecard.innings[1] : scorecard.innings[0];

  return (
    <section aria-label="Full Match Scorecard" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => setSelectedInnings(1)}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              effectiveInnings === 1
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {scorecard.innings[0].battingTeamShort} Innings 1 ({scorecard.innings[0].runs}/{scorecard.innings[0].wickets})
          </button>
          {scorecard.innings[1] && (
            <button
              type="button"
              onClick={() => setSelectedInnings(2)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveInnings === 2
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {scorecard.innings[1].battingTeamShort} Innings 2 ({scorecard.innings[1].runs}/{scorecard.innings[1].wickets})
            </button>
          )}
        </div>

        {usingOfflineCache && (
          <span className="text-xs font-medium text-amber-700">
            Showing cached offline scorecard
          </span>
        )}
      </div>

      <InningsTable data={activeData} />
    </section>
  );
};
