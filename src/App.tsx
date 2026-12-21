import {
  Activity,
  ClipboardList,
  LogOut,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AskMatchPanel } from './components/AskMatchPanel';
import { AdminControlsBar, AuthModal } from './components/AuthModal';
import { BallFeed } from './components/BallFeed';
import { FanChatPanel } from './components/FanChatPanel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ScoreboardHero } from './components/ScoreboardHero';
import { ScorecardView } from './components/ScorecardView';
import { useMatchStream } from './hooks/useMatchStream';
import type { AuthUser, MatchInfo, Scorecard } from './types/match';

type MobileTab = 'live' | 'scorecard' | 'predict' | 'chat' | 'ask';
type MainTab = 'live' | 'scorecard';
type SideTab = 'predict' | 'chat' | 'ask';

export function App() {
  const [selectedMatchId, setSelectedMatchId] = useState<string>('demo');
  const [matches, setMatches] = useState<Array<MatchInfo & { scorecard?: Scorecard }>>([]);
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');
  const [mainTab, setMainTab] = useState<MainTab>('live');
  const [sideTab, setSideTab] = useState<SideTab>('predict');

  // Auth held in React memory (never persisted to localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);
  const [predictionRefreshSignal, setPredictionRefreshSignal] = useState(0);

  const handleOverScored = useCallback(() => {
    setPredictionRefreshSignal((n) => n + 1);
  }, []);

  const stream = useMatchStream({
    matchId: selectedMatchId,
    wicketAlertsEnabled,
    onOverScored: handleOverScored,
  });

  useEffect(() => {
    fetch('/api/matches')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.matches) setMatches(d.matches);
      })
      .catch(() => {
        // Offline cache handles match display
      });
  }, []);

  const handleToggleWicketAlerts = async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        try {
          await Notification.requestPermission();
        } catch {
          // Proceed with in-app wicket alerts even if OS permission denied
        }
      }
    }
    setWicketAlertsEnabled(true);
  };

  const handleNavClick = (tab: MobileTab) => {
    setMobileTab(tab);
    if (tab === 'live' || tab === 'scorecard') {
      setMainTab(tab);
    } else {
      setSideTab(tab);
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900 pb-16 md:pb-0">
      {/* Top Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 h-13 sm:h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('live');
            }}
            className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Krikbuzz <span className="text-emerald-700">Live</span>
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            {(
              [
                { id: 'live', label: 'Live Feed' },
                { id: 'scorecard', label: 'Scorecard' },
                { id: 'predict', label: 'Predictions' },
                { id: 'chat', label: 'Fan Chat' },
                { id: 'ask', label: 'Ask Match' },
              ] as Array<{ id: MobileTab; label: string }>
            ).map((item) => {
              const isActive =
                item.id === 'live' || item.id === 'scorecard'
                  ? mainTab === item.id
                  : sideTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-slate-900 border-emerald-700 font-semibold'
                      : 'border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                title={`Signed in as ${user.name} (${user.role}). Click to sign out.`}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="max-w-[110px] truncate">{user.name}</span>
                <LogOut className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Live Wicket Alert Toast */}
      {stream.wicketBanner && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-lg bg-red-600 text-white rounded-xl px-4 py-3 shadow-xl flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="font-display text-base font-bold tracking-wide">
              WICKET · {stream.wicketBanner.dismissedPlayer || stream.wicketBanner.batter} OUT
            </p>
            <p className="text-xs text-red-100 truncate">{stream.wicketBanner.commentary}</p>
          </div>
          <button
            type="button"
            onClick={stream.dismissWicketBanner}
            aria-label="Dismiss wicket alert"
            className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-white/15 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Hero Live Scoreboard */}
      {stream.match && stream.scorecard ? (
        <ScoreboardHero
          match={stream.match}
          matches={matches}
          selectedMatchId={selectedMatchId}
          onSelectMatch={setSelectedMatchId}
          scorecard={stream.scorecard}
          connectionState={stream.connectionState}
          wicketAlertsEnabled={wicketAlertsEnabled}
          onToggleWicketAlerts={() => void handleToggleWicketAlerts()}
          usingOfflineCache={stream.usingOfflineCache}
        />
      ) : stream.error ? (
        <div className="max-w-3xl mx-auto w-full px-4 py-12">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
            <h1 className="text-lg font-bold text-slate-900">Unable to load live match</h1>
            <p className="text-sm text-slate-600">{stream.error}</p>
            <button
              type="button"
              onClick={() => void stream.retry()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Retry Connection</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-[#0F172A] text-white py-8">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 animate-pulse space-y-3">
            <div className="h-4 bg-slate-700 rounded w-48" />
            <div className="h-12 bg-slate-800 rounded w-64" />
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      {stream.scorecard && (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
          {/* Secondary Utility Row: PWA Install + Admin Simulator Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="hidden lg:inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
              <button
                type="button"
                onClick={() => setMainTab('live')}
                className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mainTab === 'live' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ball-by-Ball Feed
              </button>
              <button
                type="button"
                onClick={() => setMainTab('scorecard')}
                className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mainTab === 'scorecard'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Full Scorecard
              </button>
            </div>

            <div className="flex items-center gap-2.5 ml-auto">
              <PWAInstallButton />
            </div>
          </div>

          {user?.role === 'admin' && authToken && (
            <AdminControlsBar
              matchId={selectedMatchId}
              authToken={authToken}
              simulatorPaused={stream.simulatorPaused}
              onPausedChange={stream.setSimulatorPaused}
            />
          )}

          {/* Desktop 12-Column Grid / Mobile Single Active Tab */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Primary Column: Ball-by-Ball or Scorecard */}
            <div
              className={`lg:col-span-7 xl:col-span-8 ${
                mobileTab === 'live' || mobileTab === 'scorecard' ? 'block' : 'hidden lg:block'
              }`}
            >
              {(mobileTab === 'scorecard' || (mobileTab !== 'live' && mainTab === 'scorecard')) ? (
                <ScorecardView
                  scorecard={stream.scorecard}
                  usingOfflineCache={stream.usingOfflineCache}
                />
              ) : (
                <BallFeed
                  balls={stream.balls}
                  summaries={stream.summaries}
                  loading={stream.loading}
                />
              )}
            </div>

            {/* Interactive Companion Column: Predictions, Fan Chat, Ask the Match */}
            <aside
              aria-label="Predictions, fan chat, and match Q&A"
              className={`lg:col-span-5 xl:col-span-4 space-y-4 ${
                mobileTab === 'predict' || mobileTab === 'chat' || mobileTab === 'ask'
                  ? 'block'
                  : 'hidden lg:block'
              }`}
            >
              {/* Desktop Companion Switcher */}
              <div className="hidden lg:grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl">
                {(
                  [
                    { id: 'predict', label: 'Predict' },
                    { id: 'chat', label: 'Fan Chat' },
                    { id: 'ask', label: 'Ask Match' },
                  ] as Array<{ id: SideTab; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSideTab(t.id)}
                    className={`min-h-[38px] px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      sideTab === t.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {(mobileTab === 'predict' || (mobileTab !== 'chat' && mobileTab !== 'ask' && sideTab === 'predict')) && (
                <PredictionsPanel
                  matchId={selectedMatchId}
                  scorecard={stream.scorecard}
                  leaderboard={stream.leaderboard}
                  user={user}
                  authToken={authToken}
                  onRequireAuth={() => setAuthModalOpen(true)}
                  refreshSignal={predictionRefreshSignal}
                />
              )}

              {(mobileTab === 'chat' || (mobileTab !== 'predict' && mobileTab !== 'ask' && sideTab === 'chat')) && (
                <FanChatPanel
                  matchId={selectedMatchId}
                  messages={stream.chatMessages}
                  user={user}
                  authToken={authToken}
                  onRequireAuth={() => setAuthModalOpen(true)}
                />
              )}

              {(mobileTab === 'ask' || (mobileTab !== 'predict' && mobileTab !== 'chat' && sideTab === 'ask')) && (
                <AskMatchPanel matchId={selectedMatchId} />
              )}
            </aside>
          </div>
        </main>
      )}

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {(
            [
              { id: 'live', label: 'Live', icon: Activity },
              { id: 'scorecard', label: 'Card', icon: ClipboardList },
              { id: 'predict', label: 'Predict', icon: Trophy },
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'ask', label: 'Ask AI', icon: Sparkles },
            ] as Array<{ id: MobileTab; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                  active ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(token, authUser) => {
          setAuthToken(token);
          setUser(authUser);
        }}
      />
    </div>
  );
}

export default App;
