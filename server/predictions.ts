import crypto from 'crypto';
import type { LeaderboardEntry, PredictionBucket, PredictionRecord } from '../src/types/match';
import { getDb } from './db';
import { computeScorecard, getMatch, getRunsBucket } from './matchEngine';

const VALID_BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

interface PredictionRow {
  id: string;
  match_id: string;
  cycle: number;
  user_id: string;
  user_name?: string;
  innings: number;
  over_num: number;
  bucket: string;
  status: string;
  actual_runs: number | null;
  actual_bucket: string | null;
  points_awarded: number;
  created_at: string;
}

function mapPredictionRow(row: PredictionRow): PredictionRecord {
  return {
    id: row.id,
    matchId: row.match_id,
    cycle: row.cycle,
    userId: row.user_id,
    userName: row.user_name,
    innings: row.innings,
    over: row.over_num,
    bucket: row.bucket as PredictionBucket,
    status: row.status === 'scored' ? 'scored' : 'pending',
    actualRuns: row.actual_runs,
    actualBucket: (row.actual_bucket as PredictionBucket) || null,
    pointsAwarded: row.points_awarded,
    createdAt: row.created_at,
  };
}

export function calculatePredictionPoints(
  predicted: PredictionBucket,
  actual: PredictionBucket
): number {
  const predIdx = VALID_BUCKETS.indexOf(predicted);
  const actualIdx = VALID_BUCKETS.indexOf(actual);
  if (predIdx === -1 || actualIdx === -1) return 0;
  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function createPrediction(params: {
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: string;
}): { prediction: PredictionRecord } | { error: string; status: number } {
  const match = getMatch(params.matchId);
  if (!match) {
    return { error: `Match '${params.matchId}' not found.`, status: 404 };
  }

  const innings = Number(params.innings);
  const over = Number(params.over);
  const bucket = String(params.bucket || '') as PredictionBucket;

  if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
    return { error: 'Innings must be 1 or 2.', status: 400 };
  }
  if (!Number.isInteger(over) || over < 1 || over > match.totalOvers) {
    return { error: `Over must be an integer between 1 and ${match.totalOvers}.`, status: 400 };
  }
  if (!VALID_BUCKETS.includes(bucket)) {
    return { error: "Bucket must be one of '0-5', '6-10', or '11+'.", status: 400 };
  }

  const scorecard = computeScorecard(params.matchId);

  // Locking checks: predictions lock as soon as the over has started (or passed)
  if (match.status === 'completed') {
    return { error: 'This match cycle has finished; wait for the next live over.', status: 409 };
  }
  if (innings < scorecard.currentInnings) {
    return { error: `Innings ${innings} has already ended.`, status: 409 };
  }
  if (innings === scorecard.currentInnings) {
    const completedOvers = Math.floor(scorecard.legalBalls / 6);
    if (over <= completedOvers) {
      return { error: `Over ${over} is already completed and locked.`, status: 409 };
    }
    if (over === scorecard.currentOverNumber && scorecard.currentOverStarted) {
      return { error: `Predictions for over ${over} are locked because the over has already started.`, status: 409 };
    }
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  try {
    db.prepare(
      `INSERT INTO predictions
       (id, match_id, cycle, user_id, innings, over_num, bucket, status, points_awarded, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)`
    ).run(id, params.matchId, match.cycle, params.userId, innings, over, bucket, now);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return { error: `You already submitted a prediction for Innings ${innings}, Over ${over}.`, status: 409 };
    }
    throw err;
  }

  const row = db
    .prepare(
      `SELECT p.*, u.name as user_name
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`
    )
    .get(id) as PredictionRow;

  return { prediction: mapPredictionRow(row) };
}

export function scorePredictionsForOver(params: {
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  actualRuns: number;
}): { scoredCount: number; actualBucket: PredictionBucket } {
  const db = getDb();
  const actualBucket = getRunsBucket(params.actualRuns);

  const pending = db
    .prepare(
      `SELECT id, bucket FROM predictions
       WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ? AND status = 'pending'`
    )
    .all(params.matchId, params.cycle, params.innings, params.over) as Array<{
    id: string;
    bucket: PredictionBucket;
  }>;

  if (pending.length === 0) {
    return { scoredCount: 0, actualBucket };
  }

  const updateStmt = db.prepare(
    `UPDATE predictions
     SET status = 'scored', actual_runs = ?, actual_bucket = ?, points_awarded = ?
     WHERE id = ?`
  );

  const tx = db.transaction(() => {
    for (const p of pending) {
      const pts = calculatePredictionPoints(p.bucket, actualBucket);
      updateStmt.run(params.actualRuns, actualBucket, pts, p.id);
    }
  });
  tx();

  return { scoredCount: pending.length, actualBucket };
}

export function getLeaderboard(matchId: string): LeaderboardEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         p.user_id as userId,
         u.name as name,
         COALESCE(SUM(p.points_awarded), 0) as points,
         SUM(CASE WHEN p.points_awarded = 10 THEN 1 ELSE 0 END) as exactHits,
         SUM(CASE WHEN p.points_awarded = 3 THEN 1 ELSE 0 END) as closeHits,
         COUNT(p.id) as totalPredictions
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = ?
       GROUP BY p.user_id, u.name
       ORDER BY points DESC, exactHits DESC, totalPredictions ASC, u.name ASC
       LIMIT 50`
    )
    .all(matchId) as Array<{
    userId: string;
    name: string;
    points: number;
    exactHits: number;
    closeHits: number;
    totalPredictions: number;
  }>;

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row.userId,
    name: row.name,
    points: Number(row.points),
    exactHits: Number(row.exactHits),
    closeHits: Number(row.closeHits),
    totalPredictions: Number(row.totalPredictions),
  }));
}

export function getUserPredictions(matchId: string, userId: string): PredictionRecord[] {
  const db = getDb();
  const match = getMatch(matchId);
  if (!match) return [];
  const rows = db
    .prepare(
      `SELECT p.*, u.name as user_name
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = ? AND p.user_id = ? AND p.cycle = ?
       ORDER BY p.innings DESC, p.over_num DESC`
    )
    .all(matchId, userId, match.cycle) as PredictionRow[];
  return rows.map(mapPredictionRow);
}
