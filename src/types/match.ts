export type UserRole = 'fan' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type ExtraType = 'WD' | 'NB' | 'LB' | null;

export interface MatchInfo {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  venue: string;
  format: string;
  totalOvers: number;
  status: 'live' | 'innings_break' | 'completed';
  currentInnings: 1 | 2;
  target: number | null;
  cycle: number;
  updatedAt: string;
}

export interface BallRecord {
  id?: number;
  matchId: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  over: number; // 1-indexed over number (e.g., 1..totalOvers)
  ball: number; // 1-indexed legal ball within over (0..6, shows delivery index)
  legalBallInOver: number; // 1..6 for legal balls, stays at current count for WD/NB
  overLabel: string; // e.g., "2.4"
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  dismissedPlayer: string | null;
  commentary: string;
  aiCommentary: boolean;
  createdAt: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
  onStrike: boolean;
  isAtCrease: boolean;
}

export interface BowlerStats {
  name: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  isCurrent: boolean;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overLabel: string;
  player: string;
  dismissal: string;
}

export interface InningsScorecard {
  innings: 1 | 2;
  battingTeam: string;
  battingTeamShort: string;
  bowlingTeam: string;
  bowlingTeamShort: string;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  crr: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    legByes: number;
  };
  battingCard: BatterStats[];
  bowlingCard: BowlerStats[];
  fallOfWickets: FallOfWicket[];
}

export interface Scorecard {
  matchId: string;
  cycle: number;
  status: 'live' | 'innings_break' | 'completed';
  currentInnings: 1 | 2;
  totalOvers: number;
  battingTeam: string;
  battingTeamShort: string;
  bowlingTeam: string;
  bowlingTeamShort: string;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  crr: number;
  rrr: number | null;
  target: number | null;
  neededRuns: number | null;
  remainingBalls: number;
  resultText: string | null;
  currentOverNumber: number; // 1-indexed over currently being bowled (or last completed)
  currentOverStarted: boolean;
  nextPredictableOver: number | null;
  striker: BatterStats | null;
  nonStriker: BatterStats | null;
  currentBowler: BowlerStats | null;
  currentOverBalls: Array<{
    seq: number;
    label: string;
    totalRuns: number;
    isWicket: boolean;
    extraType: ExtraType;
  }>;
  recentBalls: BallRecord[];
  innings: [InningsScorecard, InningsScorecard | null];
  lastSeq: number;
  updatedAt: string;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  cycle: number;
  userId: string;
  userName?: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  closeHits: number;
  totalPredictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface InningsSummaryRecord {
  id?: number;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  scoreLine: string;
  summary: string;
  highlights: string[];
  createdAt: string;
}

export type ServerWsEvent =
  | {
      type: 'ball';
      seq: number;
      matchId: string;
      ball: BallRecord;
      scorecard: Scorecard;
      replayed?: boolean;
      // Top-level convenience fields matching contract
      innings: 1 | 2;
      over: number;
      runs: number;
      isWicket: boolean;
      commentary: string;
    }
  | {
      type: 'commentary_update';
      matchId: string;
      seq: number;
      commentary: string;
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessage;
    }
  | {
      type: 'leaderboard';
      matchId: string;
      leaderboard: LeaderboardEntry[];
      scoredOver?: {
        innings: number;
        over: number;
        actualRuns: number;
        actualBucket: PredictionBucket;
      };
    }
  | {
      type: 'innings_summary';
      matchId: string;
      summary: InningsSummaryRecord;
    }
  | {
      type: 'sync_complete';
      matchId: string;
      lastSeq: number;
      replayedCount: number;
      scorecard: Scorecard;
    };
