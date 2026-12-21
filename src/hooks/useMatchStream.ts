
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BallRecord,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchInfo,
  PredictionBucket,
  Scorecard,
  ServerWsEvent,
} from '../types/match';

const API_URL = 'https://krikbuzz-live-production-3ce6b11c.up.railway.app';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

interface OfflineSnapshot {
  match: MatchInfo;
  scorecard: Scorecard;
  balls: BallRecord[];
  summaries: InningsSummaryRecord[];
  cachedAt: string;
}

function getCacheKey(matchId: string) {
  return `krikbuzz_offline_snapshot_${matchId}`;
}

function readOfflineSnapshot(matchId: string): OfflineSnapshot | null {
  try {
    const raw = localStorage.getItem(getCacheKey(matchId));
    if (!raw) return null;
    return JSON.parse(raw) as OfflineSnapshot;
  } catch {
    return null;
  }
}

function writeOfflineSnapshot(matchId: string, snapshot: OfflineSnapshot): void {
  try {
    localStorage.setItem(getCacheKey(matchId), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function useMatchStream(params: {
  matchId: string;
  wicketAlertsEnabled: boolean;
  onOverScored?: (info: {
    innings: number;
    over: number;
    actualRuns: number;
    actualBucket: PredictionBucket;
  }) => void;
}) {
  const { matchId, wicketAlertsEnabled, onOverScored } = params;

  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summaries, setSummaries] = useState<InningsSummaryRecord[]>([]);
  const [connectedFans, setConnectedFans] = useState<number>(1);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [wicketBanner, setWicketBanner] = useState<BallRecord | null>(null);
  const [simulatorPaused, setSimulatorPaused] = useState<boolean>(false);
  const [usingOfflineCache, setUsingOfflineCache] = useState<boolean>(false);

  const lastSeqRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const wicketAlertsRef = useRef<boolean>(wicketAlertsEnabled);
  const onOverScoredRef = useRef(onOverScored);
  const matchRef = useRef<MatchInfo | null>(null);

  wicketAlertsRef.current = wicketAlertsEnabled;
  onOverScoredRef.current = onOverScored;
  matchRef.current = match;

  const notifyWicket = useCallback((ball: BallRecord) => {
    setWicketBanner(ball);

    setTimeout(() => {
      setWicketBanner((curr) => (curr?.seq === ball.seq ? null : curr));
    }, 6500);

    if (
      wicketAlertsRef.current &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(`WICKET! ${ball.dismissedPlayer || ball.batter} OUT`, {
          body: `${ball.overLabel} ov · ${ball.commentary}`,
          icon: '/pwa-192x192.png',
          tag: `wicket-${ball.matchId}-${ball.seq}`,
        });
      } catch {
        // Ignore browser notification restrictions
      }
    }
  }, []);

  const hydrateInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUsingOfflineCache(false);

    try {
      const [matchRes, chatRes, lbRes] = await Promise.all([
        fetch(`${API_URL}/api/matches/${encodeURIComponent(matchId)}`),
        fetch(`${API_URL}/api/matches/${encodeURIComponent(matchId)}/chat`),
        fetch(`${API_URL}/api/matches/${encodeURIComponent(matchId)}/leaderboard`),
      ]);

      if (!matchRes.ok) {
        throw new Error(`Failed to load match (${matchRes.status})`);
      }

      const matchData = await matchRes.json();
      const chatData = chatRes.ok ? await chatRes.json() : { messages: [] };
      const lbData = lbRes.ok ? await lbRes.json() : { leaderboard: [] };

      const sc: Scorecard = matchData.scorecard;

      setMatch(matchData.match);
      setScorecard(sc);
      setBalls(sc.recentBalls || []);
      setSummaries(matchData.summaries || []);
      setConnectedFans(matchData.connectedFans || 1);
      setSimulatorPaused(Boolean(matchData.simulatorPaused));
      setChatMessages(chatData.messages || []);
      setLeaderboard(lbData.leaderboard || []);

      lastSeqRef.current = sc.lastSeq || 0;

      writeOfflineSnapshot(matchId, {
        match: matchData.match,
        scorecard: sc,
        balls: sc.recentBalls || [],
        summaries: matchData.summaries || [],
        cachedAt: new Date().toISOString(),
      });
    } catch (err) {
      const cached = readOfflineSnapshot(matchId);

      if (cached) {
        setMatch(cached.match);
        setScorecard(cached.scorecard);
        setBalls(cached.balls);
        setSummaries(cached.summaries);
        lastSeqRef.current = cached.scorecard.lastSeq || 0;
        setUsingOfflineCache(true);
        setConnectionState('offline');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to connect to match feed.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    lastSeqRef.current = 0;
    let disposed = false;

    const connectWs = () => {
      if (disposed) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionState('offline');
        return;
      }

      const since = lastSeqRef.current;
      const wsBaseURL = API_URL.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');
      const wsUrl = `${wsBaseURL}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;

      setConnectionState(
        reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting'
      );

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;

        reconnectAttemptRef.current = 0;
        setConnectionState('connected');
        setUsingOfflineCache(false);
      };

      ws.onmessage = (event) => {
        if (disposed) return;

        try {
          const data = JSON.parse(event.data) as ServerWsEvent;

          if (data.type === 'ball') {
            if (data.seq > lastSeqRef.current) {
              lastSeqRef.current = data.seq;
            }

            setScorecard(data.scorecard);

            setBalls((prev) => {
              if (prev.some((b) => b.seq === data.ball.seq)) {
                return prev.map((b) =>
                  b.seq === data.ball.seq ? data.ball : b
                );
              }

              const filtered = prev.filter(
                (b) => b.cycle === data.ball.cycle
              );

              const next = [data.ball, ...filtered].slice(0, 60);

              if (matchRef.current) {
                writeOfflineSnapshot(matchId, {
                  match: matchRef.current,
                  scorecard: data.scorecard,
                  balls: next,
                  summaries: [],
                  cachedAt: new Date().toISOString(),
                });
              }

              return next;
            });

            if (data.ball.isWicket && !data.replayed) {
              notifyWicket(data.ball);
            }
          } else if (data.type === 'commentary_update') {
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === data.seq
                  ? {
                      ...b,
                      commentary: data.commentary,
                      aiCommentary: true,
                    }
                  : b
              )
            );
          } else if (data.type === 'chat') {
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === data.message.id)) {
                return prev;
              }

              return [...prev, data.message].slice(-100);
            });
          } else if (data.type === 'leaderboard') {
            setLeaderboard(data.leaderboard);

            if (data.scoredOver && onOverScoredRef.current) {
              onOverScoredRef.current(data.scoredOver);
            }
          } else if (data.type === 'innings_summary') {
            setSummaries((prev) => {
              const filtered = prev.filter(
                (s) =>
                  !(
                    s.cycle === data.summary.cycle &&
                    s.innings === data.summary.innings
                  )
              );

              return [data.summary, ...filtered];
            });
          } else if (data.type === 'sync_complete') {
            lastSeqRef.current = Math.max(
              lastSeqRef.current,
              data.lastSeq
            );

            setScorecard(data.scorecard);
          }
        } catch {
          // Ignore malformed WebSocket messages
        }
      };

      ws.onclose = () => {
        if (disposed) return;

        setConnectionState(
          navigator.onLine ? 'reconnecting' : 'offline'
        );

        const delay = Math.min(
          10_000,
          800 * Math.pow(1.6, reconnectAttemptRef.current)
        );

        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = setTimeout(connectWs, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    void hydrateInitial().then(() => {
      if (!disposed) {
        connectWs();
      }
    });

    const handleOnline = () => {
      reconnectAttemptRef.current = 0;

      if (wsRef.current) {
        wsRef.current.close();
      } else {
        connectWs();
      }
    };

    const handleOffline = () => {
      setConnectionState('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      disposed = true;

      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);

      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }

      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [matchId, hydrateInitial, notifyWicket]);

  return {
    match,
    scorecard,
    balls,
    chatMessages,
    leaderboard,
    summaries,
    connectedFans,
    connectionState,
    loading,
    error,
    wicketBanner,
    dismissWicketBanner: () => setWicketBanner(null),
    simulatorPaused,
    setSimulatorPaused,
    usingOfflineCache,
    retry: hydrateInitial,
  };
}
