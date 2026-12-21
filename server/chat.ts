import crypto from 'crypto';
import type { AuthUser, ChatMessage, UserRole } from '../src/types/match';
import { moderateChatMessage } from './ai';
import { getDb } from './db';
import { getMatch } from './matchEngine';

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10_000;

// Sliding window timestamps per userId (in-memory, fast O(1) for <= 5 entries)
const userRateWindows = new Map<string, number[]>();

export function resetRateLimitsForTest(): void {
  userRateWindows.clear();
}

export function checkChatRateLimit(userId: string, now = Date.now()): {
  allowed: boolean;
  retryAfterMs?: number;
} {
  const existing = userRateWindows.get(userId) || [];
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = existing.filter((ts) => ts > cutoff);

  if (recent.length >= RATE_LIMIT_MAX) {
    const oldest = recent[0];
    const retryAfterMs = Math.max(100, oldest + RATE_LIMIT_WINDOW_MS - now);
    userRateWindows.set(userId, recent);
    return { allowed: false, retryAfterMs };
  }

  recent.push(now);
  userRateWindows.set(userId, recent);
  return { allowed: true };
}

interface ChatRow {
  id: string;
  match_id: string;
  user_id: string;
  user_name: string;
  user_role: string;
  text: string;
  created_at: string;
}

export function getRecentChat(matchId: string, limit = 60): ChatMessage[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, match_id, user_id, user_name, user_role, text, created_at
       FROM chat_messages
       WHERE match_id = ?
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(matchId, limit) as ChatRow[];

  return rows.reverse().map((r) => ({
    id: r.id,
    matchId: r.match_id,
    userId: r.user_id,
    userName: r.user_name,
    userRole: (r.user_role === 'admin' ? 'admin' : 'fan') as UserRole,
    text: r.text,
    createdAt: r.created_at,
  }));
}

export async function postChatMessage(params: {
  matchId: string;
  user: AuthUser;
  text: string;
}): Promise<{ message: ChatMessage } | { error: string; status: number; retryAfterMs?: number }> {
  const match = getMatch(params.matchId);
  if (!match) {
    return { error: `Match '${params.matchId}' not found.`, status: 404 };
  }

  const text = String(params.text || '').trim();
  if (!text) {
    return { error: 'Message text cannot be empty.', status: 400 };
  }
  if (text.length > 400) {
    return { error: 'Message cannot exceed 400 characters.', status: 400 };
  }

  // Enforce 5 messages per 10 seconds sliding window
  const rate = checkChatRateLimit(params.user.id);
  if (!rate.allowed) {
    return {
      error: 'Rate limit exceeded: maximum 5 messages per 10 seconds.',
      status: 429,
      retryAfterMs: rate.retryAfterMs,
    };
  }

  // Enforce AI + deterministic moderation (HTTP 422 on abuse)
  const mod = await moderateChatMessage(text);
  if (!mod.allowed) {
    return {
      error: mod.reason || 'Message blocked by chat moderation.',
      status: 422,
    };
  }

  const db = getDb();
  const message: ChatMessage = {
    id: crypto.randomUUID(),
    matchId: params.matchId,
    userId: params.user.id,
    userName: params.user.name,
    userRole: params.user.role,
    text,
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    message.id,
    message.matchId,
    message.userId,
    message.userName,
    message.userRole,
    message.text,
    message.createdAt
  );

  return { message };
}
