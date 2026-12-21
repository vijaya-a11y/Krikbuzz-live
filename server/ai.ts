import { GoogleGenAI } from '@google/genai';
import type { BallRecord, InningsSummaryRecord, Scorecard } from '../src/types/match';
import { getDb } from './db';
import { computeScorecard, getCycleBalls, getMatch } from './matchEngine';

const FAST_MODEL = 'gemini-helium';

let cachedAi: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

// Fast deterministic pre-filter for obvious abuse, hate speech, slurs, or harassment
const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(f+u+c+k+|sh+i+t+|b+i+t+c+h+|a+s+s+h+o+l+e+|b+a+s+t+a+r+d+|c+u+n+t+|d+i+c+k+h+e+a+d+)\b/i,
  /\b(idiot|moron|loser|stupid\s+f|shut\s+the\s+f|kill\s+yourself|kys|go\s+die|trash\s+human)\b/i,
  /\b(mc|bc|madarchod|behenchod|chutiya|bhosdike|harami|gandu|kamine)\b/i,
  /\b(slur|hate\s+you\s+all|burn\s+in\s+hell|die\s+already|stupid\s+idiot)\b/i,
];

export async function moderateChatMessage(text: string): Promise<{
  allowed: boolean;
  reason?: string;
}> {
  const trimmed = text.trim();
  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        reason: 'Message contains abusive, hateful, or profane language.',
      };
    }
  }

  const ai = getAiClient();
  if (!ai) {
    return { allowed: true };
  }

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: FAST_MODEL,
        input: `Classify this live cricket fan chat message for moderation:\n"${trimmed.slice(0, 400)}"`,
        system_instruction:
          'You moderate a live cricket fan chat. Friendly sports banter, cheering, and normal match critique are ALLOWED. Block profanity, personal attacks, slurs, hate speech, harassment, threats, or explicit abuse. Return JSON only.',
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              allowed: { type: 'boolean' },
              reason: { type: 'string' },
            },
            required: ['allowed', 'reason'],
          },
        },
        store: false,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);

    if (!interaction?.output_text) {
      return { allowed: true };
    }
    const parsed = JSON.parse(interaction.output_text.trim()) as {
      allowed?: boolean;
      reason?: string;
    };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || 'Message flagged as abusive by AI moderation.',
      };
    }
    return { allowed: true };
  } catch {
    // Deterministic pre-filter already ran; fail-open on transient LLM timeout so benign fans aren't blocked
    return { allowed: true };
  }
}

let activeCommentaryCalls = 0;
const MAX_CONCURRENT_COMMENTARY = 2;

export async function generateNonBlockingBallCommentary(ball: BallRecord): Promise<string | null> {
  const ai = getAiClient();
  if (!ai || activeCommentaryCalls >= MAX_CONCURRENT_COMMENTARY) {
    return null;
  }

  activeCommentaryCalls += 1;
  try {
    const ballFacts = {
      over: ball.overLabel,
      battingTeam: ball.battingTeam,
      batter: ball.batter,
      bowler: ball.bowler,
      runsOffBat: ball.runsOffBat,
      extras: ball.extras,
      extraType: ball.extraType,
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      dismissedPlayer: ball.dismissedPlayer,
    };

    const interaction = await Promise.race([
      ai.interactions.create({
        model: FAST_MODEL,
        input: JSON.stringify(ballFacts),
        system_instruction:
          'You are a crisp cricket TV commentator. Write EXACTLY ONE vivid sentence (max 20 words) describing ONLY the ball JSON provided. Never mention any score, speed, shot distance, or fact not present in the JSON. No quotes, no emojis.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);

    const line = interaction?.output_text?.replace(/\s+/g, ' ').trim();
    if (!line || line.length < 10 || line.length > 220) {
      return null;
    }
    return line;
  } catch {
    return null;
  } finally {
    activeCommentaryCalls = Math.max(0, activeCommentaryCalls - 1);
  }
}

function buildGroundedMatchContext(matchId: string): {
  scorecard: Scorecard;
  snapshot: Record<string, unknown>;
} {
  const match = getMatch(matchId);
  if (!match) {
    throw new Error(`Match '${matchId}' not found.`);
  }
  const scorecard = computeScorecard(matchId);
  const allBatters = [
    ...scorecard.innings[0].battingCard.map((b) => ({ ...b, innings: 1, team: scorecard.innings[0].battingTeam })),
    ...(scorecard.innings[1]?.battingCard.map((b) => ({
      ...b,
      innings: 2,
      team: scorecard.innings[1]!.battingTeam,
    })) || []),
  ];
  const allBowlers = [
    ...scorecard.innings[0].bowlingCard.map((b) => ({ ...b, innings: 1, team: scorecard.innings[0].bowlingTeam })),
    ...(scorecard.innings[1]?.bowlingCard.map((b) => ({
      ...b,
      innings: 2,
      team: scorecard.innings[1]!.bowlingTeam,
    })) || []),
  ];

  const sortedBatters = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const sortedBowlers = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);

  const cycleBalls = getCycleBalls(matchId, match.cycle);

  const snapshot = {
    match: {
      id: match.id,
      title: match.title,
      teams: [match.teamA, match.teamB],
      venue: match.venue,
      format: match.format,
      totalOversPerInnings: match.totalOvers,
      status: scorecard.status,
      currentInnings: scorecard.currentInnings,
      target: scorecard.target,
      resultText: scorecard.resultText,
    },
    liveScore: {
      battingTeam: scorecard.battingTeam,
      bowlingTeam: scorecard.bowlingTeam,
      runs: scorecard.runs,
      wickets: scorecard.wickets,
      overs: scorecard.overs,
      crr: scorecard.crr,
      rrr: scorecard.rrr,
      neededRuns: scorecard.neededRuns,
      remainingBalls: scorecard.remainingBalls,
    },
    leaders: {
      topScorer: sortedBatters[0]
        ? {
            name: sortedBatters[0].name,
            team: sortedBatters[0].team,
            runs: sortedBatters[0].runs,
            balls: sortedBatters[0].balls,
            fours: sortedBatters[0].fours,
            sixes: sortedBatters[0].sixes,
            strikeRate: sortedBatters[0].strikeRate,
          }
        : null,
      topWicketTaker:
        sortedBowlers[0] && sortedBowlers[0].wickets > 0
          ? {
              name: sortedBowlers[0].name,
              team: sortedBowlers[0].team,
              wickets: sortedBowlers[0].wickets,
              runs: sortedBowlers[0].runs,
              overs: sortedBowlers[0].overs,
              economy: sortedBowlers[0].economy,
            }
          : null,
    },
    innings1: {
      battingTeam: scorecard.innings[0].battingTeam,
      runs: scorecard.innings[0].runs,
      wickets: scorecard.innings[0].wickets,
      overs: scorecard.innings[0].overs,
      extras: scorecard.innings[0].extras,
      battingCard: scorecard.innings[0].battingCard,
      bowlingCard: scorecard.innings[0].bowlingCard,
      fallOfWickets: scorecard.innings[0].fallOfWickets,
    },
    innings2: scorecard.innings[1]
      ? {
          battingTeam: scorecard.innings[1].battingTeam,
          runs: scorecard.innings[1].runs,
          wickets: scorecard.innings[1].wickets,
          overs: scorecard.innings[1].overs,
          extras: scorecard.innings[1].extras,
          battingCard: scorecard.innings[1].battingCard,
          bowlingCard: scorecard.innings[1].bowlingCard,
          fallOfWickets: scorecard.innings[1].fallOfWickets,
        }
      : null,
    recentBalls: cycleBalls.slice(-18).map((b) => ({
      seq: b.seq,
      innings: b.innings,
      overLabel: b.overLabel,
      batter: b.batter,
      bowler: b.bowler,
      runsOffBat: b.runsOffBat,
      extras: b.extras,
      extraType: b.extraType,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
    })),
  };

  return { scorecard, snapshot };
}

function deterministicGroundedFallback(question: string, scorecard: Scorecard): string {
  const q = question.toLowerCase();
  const allBatters = [
    ...scorecard.innings[0].battingCard,
    ...(scorecard.innings[1]?.battingCard || []),
  ];
  const allBowlers = [
    ...scorecard.innings[0].bowlingCard,
    ...(scorecard.innings[1]?.bowlingCard || []),
  ];

  if (/(top\s*scorer|most\s*runs|highest\s*score|leading\s*batter)/i.test(q)) {
    const top = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    if (!top || top.balls === 0) {
      return 'No balls have been faced yet in this match cycle, so there is no top scorer yet.';
    }
    return `The current top scorer is ${top.name} with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes, SR ${top.strikeRate}).`;
  }

  if (/(top\s*bowler|most\s*wickets|leading\s*wicket|best\s*bowler)/i.test(q)) {
    const top = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    if (!top || top.wickets === 0) {
      return 'No wickets have fallen yet in the stored match data.';
    }
    return `The leading wicket-taker is ${top.name} with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runs} runs in ${top.overs} overs (Econ ${top.economy}).`;
  }

  if (/(score|runs|wickets|overs|run\s*rate|crr|rrr|target)/i.test(q)) {
    const targetInfo =
      scorecard.target !== null
        ? ` Target is ${scorecard.target}${scorecard.neededRuns !== null ? `, needing ${scorecard.neededRuns} off ${scorecard.remainingBalls} balls` : ''}.`
        : '';
    return `${scorecard.battingTeam} are ${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs (CRR ${scorecard.crr}).${targetInfo}`;
  }

  return "I can only answer questions backed by this live match's stored scorecard and ball-by-ball data. That information isn't available in the current match records.";
}

export async function askTheMatch(matchId: string, question: string): Promise<{
  answer: string;
  grounded: boolean;
}> {
  const { scorecard, snapshot } = buildGroundedMatchContext(matchId);
  const ai = getAiClient();

  if (!ai) {
    return {
      answer: deterministicGroundedFallback(question, scorecard),
      grounded: true,
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: FAST_MODEL,
      input: `LIVE MATCH DATA SNAPSHOT (sole source of truth):\n${JSON.stringify(snapshot)}\n\nFAN QUESTION: ${question}`,
      system_instruction: [
        'You are the grounded AI analyst for Krikbuzz Live.',
        'STRICT GROUNDING RULES:',
        '1. Answer ONLY using exact facts and numbers present in the LIVE MATCH DATA SNAPSHOT JSON.',
        '2. NEVER invent, guess, extrapolate, or recall outside facts (e.g., career stats, past World Cups, weather, pitch reports, ticket prices, player ages, or players not in the snapshot).',
        '3. If the question asks anything that cannot be directly verified from the snapshot, you MUST refuse clearly and say that the stored live match data does not contain that information.',
        '4. Keep answers concise (1-3 sentences) and cite exact figures from the snapshot.',
      ].join('\n'),
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      return {
        answer: deterministicGroundedFallback(question, scorecard),
        grounded: true,
      };
    }
    return { answer, grounded: true };
  } catch {
    return {
      answer: deterministicGroundedFallback(question, scorecard),
      grounded: true,
    };
  }
}

export async function generateInningsSummary(params: {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  scoreLine: string;
}): Promise<InningsSummaryRecord> {
  const db = getDb();
  const scorecard = computeScorecard(params.matchId);
  const innCard = params.innings === 1 ? scorecard.innings[0] : scorecard.innings[1];
  const topBat = innCard ? [...innCard.battingCard].sort((a, b) => b.runs - a.runs)[0] : null;
  const topBowl = innCard ? [...innCard.bowlingCard].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] : null;

  let summary = `${params.battingTeam} finished innings ${params.innings} at ${params.scoreLine} with a run rate of ${innCard?.crr ?? 0}.`;
  let highlights: string[] = [
    topBat
      ? `${topBat.name} led the batting with ${topBat.runs} (${topBat.balls}b, ${topBat.fours}x4, ${topBat.sixes}x6).`
      : `${params.battingTeam} posted ${params.scoreLine}.`,
    topBowl
      ? `${topBowl.name} spearheaded the bowling with ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs.`
      : `Bowling unit conceded ${innCard?.extras.total ?? 0} extras across the innings.`,
    `Innings included ${innCard?.fallOfWickets.length ?? 0} wicket(s) and ${innCard?.extras.total ?? 0} extra run(s).`,
  ];

  const ai = getAiClient();
  if (ai && innCard) {
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model: FAST_MODEL,
          input: JSON.stringify({
            innings: params.innings,
            battingTeam: params.battingTeam,
            scoreLine: params.scoreLine,
            crr: innCard.crr,
            extras: innCard.extras,
            battingCard: innCard.battingCard,
            bowlingCard: innCard.bowlingCard,
            fallOfWickets: innCard.fallOfWickets,
          }),
          system_instruction:
            'Summarize this completed cricket innings strictly from the provided JSON data. Never invent any numbers. Provide a concise 1-2 sentence summary and exactly 3 factual bullet highlights.',
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                highlights: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
              required: ['summary', 'highlights'],
            },
          },
          store: false,
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);

      if (interaction?.output_text) {
        const parsed = JSON.parse(interaction.output_text.trim()) as {
          summary?: string;
          highlights?: string[];
        };
        if (parsed.summary) summary = parsed.summary;
        if (Array.isArray(parsed.highlights) && parsed.highlights.length >= 3) {
          highlights = parsed.highlights.slice(0, 3);
        }
      }
    } catch {
      // Keep deterministic grounded summary
    }
  }

  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO innings_summaries
     (match_id, cycle, innings, batting_team, score_line, summary, highlights_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.matchId,
    params.cycle,
    params.innings,
    params.battingTeam,
    params.scoreLine,
    summary,
    JSON.stringify(highlights),
    createdAt
  );

  return {
    matchId: params.matchId,
    cycle: params.cycle,
    innings: params.innings,
    battingTeam: params.battingTeam,
    scoreLine: params.scoreLine,
    summary,
    highlights,
    createdAt,
  };
}

export function getInningsSummaries(matchId: string): InningsSummaryRecord[] {
  const db = getDb();
  const match = getMatch(matchId);
  if (!match) return [];
  const rows = db
    .prepare(
      `SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings DESC`
    )
    .all(matchId, match.cycle) as Array<{
    id: number;
    match_id: string;
    cycle: number;
    innings: number;
    batting_team: string;
    score_line: string;
    summary: string;
    highlights_json: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    matchId: r.match_id,
    cycle: r.cycle,
    innings: r.innings === 2 ? 2 : 1,
    battingTeam: r.batting_team,
    scoreLine: r.score_line,
    summary: r.summary,
    highlights: JSON.parse(r.highlights_json) as string[],
    createdAt: r.created_at,
  }));
}
