import type {
  BallRecord,
  BatterStats,
  BowlerStats,
  ExtraType,
  FallOfWicket,
  InningsScorecard,
  MatchInfo,
  PredictionBucket,
  Scorecard,
} from '../src/types/match';
import { getDb } from './db';

interface TeamSquad {
  name: string;
  short: string;
  batters: string[];
  bowlers: string[];
}

const SQUADS: Record<string, { teamA: TeamSquad; teamB: TeamSquad }> = {
  demo: {
    teamA: {
      name: 'India',
      short: 'IND',
      batters: [
        'Rohit Sharma',
        'Yashasvi Jaiswal',
        'Virat Kohli',
        'Suryakumar Yadav',
        'Rishabh Pant',
        'Hardik Pandya',
        'Ravindra Jadeja',
        'Axar Patel',
        'Kuldeep Yadav',
        'Jasprit Bumrah',
        'Arshdeep Singh',
      ],
      bowlers: [
        'Jasprit Bumrah',
        'Arshdeep Singh',
        'Hardik Pandya',
        'Kuldeep Yadav',
        'Axar Patel',
        'Ravindra Jadeja',
      ],
    },
    teamB: {
      name: 'Australia',
      short: 'AUS',
      batters: [
        'Travis Head',
        'David Warner',
        'Mitchell Marsh',
        'Glenn Maxwell',
        'Marcus Stoinis',
        'Tim David',
        'Matthew Wade',
        'Pat Cummins',
        'Mitchell Starc',
        'Adam Zampa',
        'Josh Hazlewood',
      ],
      bowlers: [
        'Mitchell Starc',
        'Josh Hazlewood',
        'Pat Cummins',
        'Adam Zampa',
        'Glenn Maxwell',
        'Marcus Stoinis',
      ],
    },
  },
  'ind-eng': {
    teamA: {
      name: 'India',
      short: 'IND',
      batters: [
        'Shubman Gill',
        'Rohit Sharma',
        'Virat Kohli',
        'Shreyas Iyer',
        'KL Rahul',
        'Hardik Pandya',
        'Ravindra Jadeja',
        'Washington Sundar',
        'Kuldeep Yadav',
        'Mohammed Shami',
        'Jasprit Bumrah',
      ],
      bowlers: [
        'Jasprit Bumrah',
        'Mohammed Shami',
        'Hardik Pandya',
        'Kuldeep Yadav',
        'Ravindra Jadeja',
        'Washington Sundar',
      ],
    },
    teamB: {
      name: 'England',
      short: 'ENG',
      batters: [
        'Phil Salt',
        'Ben Duckett',
        'Joe Root',
        'Harry Brook',
        'Jos Buttler',
        'Liam Livingstone',
        'Jacob Bethell',
        'Brydon Carse',
        'Jofra Archer',
        'Adil Rashid',
        'Mark Wood',
      ],
      bowlers: [
        'Jofra Archer',
        'Mark Wood',
        'Brydon Carse',
        'Adil Rashid',
        'Liam Livingstone',
        'Jacob Bethell',
      ],
    },
  },
};

interface BallRow {
  id: number;
  match_id: string;
  seq: number;
  cycle: number;
  innings: number;
  over_num: number;
  ball_in_over: number;
  legal_ball_in_over: number;
  over_label: string;
  batting_team: string;
  bowling_team: string;
  batter: string;
  non_striker: string;
  bowler: string;
  runs_off_bat: number;
  extras: number;
  extra_type: string | null;
  total_runs: number;
  is_wicket: number;
  wicket_type: string | null;
  dismissed_player: string | null;
  commentary: string;
  ai_commentary: number;
  created_at: string;
}

interface MatchRow {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  team_a_short: string;
  team_b_short: string;
  venue: string;
  format: string;
  total_overs: number;
  status: string;
  current_innings: number;
  target: number | null;
  cycle: number;
  updated_at: string;
}

export function mapBallRow(row: BallRow): BallRecord {
  return {
    id: row.id,
    matchId: row.match_id,
    seq: row.seq,
    cycle: row.cycle,
    innings: row.innings === 2 ? 2 : 1,
    over: row.over_num,
    ball: row.ball_in_over,
    legalBallInOver: row.legal_ball_in_over,
    overLabel: row.over_label,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    batter: row.batter,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    runsOffBat: row.runs_off_bat,
    extras: row.extras,
    extraType: (row.extra_type as ExtraType) || null,
    totalRuns: row.total_runs,
    isWicket: row.is_wicket === 1,
    wicketType: row.wicket_type,
    dismissedPlayer: row.dismissed_player,
    commentary: row.commentary,
    aiCommentary: row.ai_commentary === 1,
    createdAt: row.created_at,
  };
}

export function mapMatchRow(row: MatchRow): MatchInfo {
  return {
    id: row.id,
    title: row.title,
    teamA: row.team_a,
    teamB: row.team_b,
    teamAShort: row.team_a_short,
    teamBShort: row.team_b_short,
    venue: row.venue,
    format: row.format,
    totalOvers: row.total_overs,
    status: (row.status as MatchInfo['status']) || 'live',
    currentInnings: row.current_innings === 2 ? 2 : 1,
    target: row.target,
    cycle: row.cycle,
    updatedAt: row.updated_at,
  };
}

export function seedDefaultMatches(): void {
  const db = getDb();
  const now = new Date().toISOString();

  const existingDemo = db.prepare('SELECT id FROM matches WHERE id = ?').get('demo');
  if (!existingDemo) {
    db.prepare(
      `INSERT INTO matches
       (id, title, team_a, team_b, team_a_short, team_b_short, venue, format, total_overs, status, current_innings, target, cycle, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'demo',
      'India vs Australia · T20 Blitz',
      'India',
      'Australia',
      'IND',
      'AUS',
      'Wankhede Stadium, Mumbai',
      'T20 Blitz (5 Overs)',
      5,
      'live',
      1,
      null,
      1,
      now
    );
  }

  const existingIndEng = db.prepare('SELECT id FROM matches WHERE id = ?').get('ind-eng');
  if (!existingIndEng) {
    db.prepare(
      `INSERT INTO matches
       (id, title, team_a, team_b, team_a_short, team_b_short, venue, format, total_overs, status, current_innings, target, cycle, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'ind-eng',
      'India vs England · Floodlight T20',
      'India',
      'England',
      'IND',
      'ENG',
      'M. Chinnaswamy Stadium, Bengaluru',
      'T20 (10 Overs)',
      10,
      'live',
      1,
      null,
      1,
      now
    );
  }
}

export function listMatches(): MatchInfo[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM matches ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, id ASC').all('demo') as MatchRow[];
  return rows.map(mapMatchRow);
}

export function getMatch(matchId: string): MatchInfo | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId) as MatchRow | undefined;
  return row ? mapMatchRow(row) : null;
}

export function getBallsSince(matchId: string, sinceSeq: number, limit = 500): BallRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?')
    .all(matchId, sinceSeq, limit) as BallRow[];
  return rows.map(mapBallRow);
}

export function getCycleBalls(matchId: string, cycle: number, innings?: number): BallRecord[] {
  const db = getDb();
  if (innings) {
    const rows = db
      .prepare('SELECT * FROM balls WHERE match_id = ? AND cycle = ? AND innings = ? ORDER BY seq ASC')
      .all(matchId, cycle, innings) as BallRow[];
    return rows.map(mapBallRow);
  }
  const rows = db
    .prepare('SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC')
    .all(matchId, cycle) as BallRow[];
  return rows.map(mapBallRow);
}

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completedOvers}.${rem}`;
}

export function getRunsBucket(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function buildInningsScorecard(
  match: MatchInfo,
  inningsNum: 1 | 2,
  balls: BallRecord[]
): InningsScorecard {
  const squads = SQUADS[match.id] || SQUADS.demo;
  const battingSquad = inningsNum === 1 ? squads.teamA : squads.teamB;
  const bowlingSquad = inningsNum === 1 ? squads.teamB : squads.teamA;

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;
  let legByes = 0;

  const batterOrder: string[] = [];
  const batterMap = new Map<string, BatterStats>();
  const bowlerOrder: string[] = [];
  const bowlerMap = new Map<
    string,
    {
      name: string;
      legalBalls: number;
      runs: number;
      wickets: number;
      overRuns: Map<number, { runs: number; legal: number }>;
    }
  >();
  const fallOfWickets: FallOfWicket[] = [];

  const ensureBatter = (name: string) => {
    if (!batterMap.has(name)) {
      batterOrder.push(name);
      batterMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: 'not out',
        onStrike: false,
        isAtCrease: false,
      });
    }
    return batterMap.get(name)!;
  };

  const ensureBowler = (name: string) => {
    if (!bowlerMap.has(name)) {
      bowlerOrder.push(name);
      bowlerMap.set(name, {
        name,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        overRuns: new Map(),
      });
    }
    return bowlerMap.get(name)!;
  };

  let striker = battingSquad.batters[0];
  let nonStriker = battingSquad.batters[1];
  let nextBatterIdx = 2;
  let lastBowler = bowlingSquad.bowlers[0];

  ensureBatter(striker);
  ensureBatter(nonStriker);

  for (const b of balls) {
    runs += b.totalRuns;
    const isLegal = b.extraType !== 'WD' && b.extraType !== 'NB';
    if (isLegal) {
      legalBalls += 1;
    }

    if (b.extraType === 'WD') wides += b.extras;
    if (b.extraType === 'NB') noBalls += b.extras;
    if (b.extraType === 'LB') legByes += b.extras;

    const bat = ensureBatter(b.batter);
    ensureBatter(b.nonStriker);
    if (b.extraType !== 'WD') {
      bat.balls += 1;
    }
    bat.runs += b.runsOffBat;
    if (b.runsOffBat === 4) bat.fours += 1;
    if (b.runsOffBat === 6) bat.sixes += 1;

    const bowl = ensureBowler(b.bowler);
    lastBowler = b.bowler;
    if (isLegal) {
      bowl.legalBalls += 1;
    }
    const bowlerChargedRuns = b.extraType === 'LB' ? 0 : b.totalRuns;
    bowl.runs += bowlerChargedRuns;
    const overTrack = bowl.overRuns.get(b.over) || { runs: 0, legal: 0 };
    overTrack.runs += bowlerChargedRuns;
    if (isLegal) overTrack.legal += 1;
    bowl.overRuns.set(b.over, overTrack);

    striker = b.batter;
    nonStriker = b.nonStriker;

    if (b.isWicket) {
      wickets += 1;
      const dismissedName = b.dismissedPlayer || b.batter;
      const dismissedBat = ensureBatter(dismissedName);
      dismissedBat.isOut = true;
      dismissedBat.dismissal =
        b.wicketType === 'run out'
          ? 'run out'
          : `${b.wicketType || 'out'} b ${b.bowler}`;

      if (b.wicketType !== 'run out') {
        bowl.wickets += 1;
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        overLabel: b.overLabel,
        player: dismissedName,
        dismissal: dismissedBat.dismissal,
      });

      const incoming = battingSquad.batters[nextBatterIdx];
      nextBatterIdx += 1;
      if (incoming) {
        ensureBatter(incoming);
        if (dismissedName === striker) {
          striker = incoming;
        } else {
          nonStriker = incoming;
        }
      }
    } else if (b.runsOffBat % 2 === 1 || (b.extraType === 'LB' && b.extras % 2 === 1)) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }

    // End of over strike swap
    if (isLegal && b.legalBallInOver === 6) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }
  }

  const battingCard: BatterStats[] = batterOrder.map((name) => {
    const stat = batterMap.get(name)!;
    stat.strikeRate = stat.balls > 0 ? Number(((stat.runs / stat.balls) * 100).toFixed(1)) : 0;
    stat.onStrike = !stat.isOut && name === striker;
    stat.isAtCrease = !stat.isOut && (name === striker || name === nonStriker);
    return stat;
  });

  const bowlingCard: BowlerStats[] = bowlerOrder.map((name) => {
    const b = bowlerMap.get(name)!;
    let maidens = 0;
    for (const entry of b.overRuns.values()) {
      if (entry.legal === 6 && entry.runs === 0) {
        maidens += 1;
      }
    }
    const oversDecimal = b.legalBalls / 6;
    const economy = oversDecimal > 0 ? Number((b.runs / oversDecimal).toFixed(2)) : 0;
    return {
      name: b.name,
      overs: formatOvers(b.legalBalls),
      legalBalls: b.legalBalls,
      maidens,
      runs: b.runs,
      wickets: b.wickets,
      economy,
      isCurrent: name === lastBowler,
    };
  });

  const oversDecimal = legalBalls / 6;
  const crr = oversDecimal > 0 ? Number((runs / oversDecimal).toFixed(2)) : 0;

  return {
    innings: inningsNum,
    battingTeam: battingSquad.name,
    battingTeamShort: battingSquad.short,
    bowlingTeam: bowlingSquad.name,
    bowlingTeamShort: bowlingSquad.short,
    runs,
    wickets,
    overs: formatOvers(legalBalls),
    legalBalls,
    crr,
    extras: {
      total: wides + noBalls + legByes,
      wides,
      noBalls,
      legByes,
    },
    battingCard,
    bowlingCard,
    fallOfWickets,
  };
}

export function computeScorecard(matchId: string): Scorecard {
  const match = getMatch(matchId);
  if (!match) {
    throw new Error(`Match ${matchId} not found`);
  }
  const cycleBalls = getCycleBalls(matchId, match.cycle);
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inn1 = buildInningsScorecard(match, 1, inn1Balls);
  const inn2 = match.currentInnings === 2 || inn2Balls.length > 0
    ? buildInningsScorecard(match, 2, inn2Balls)
    : null;

  const active = match.currentInnings === 2 && inn2 ? inn2 : inn1;
  const activeBalls = match.currentInnings === 2 ? inn2Balls : inn1Balls;

  const totalAllowedBalls = match.totalOvers * 6;
  const remainingBalls = Math.max(0, totalAllowedBalls - active.legalBalls);
  const completedOvers = Math.floor(active.legalBalls / 6);
  const ballsIntoCurrentOver = active.legalBalls % 6;

  // Determine active over number & whether it has started
  let currentOverNumber = completedOvers + 1;
  let currentOverStarted = false;
  const ballsInWorkingOver = activeBalls.filter((b) => b.over === currentOverNumber);
  if (ballsInWorkingOver.length > 0) {
    currentOverStarted = true;
  }
  if (completedOvers >= match.totalOvers) {
    currentOverNumber = match.totalOvers;
    currentOverStarted = true;
  }

  let nextPredictableOver: number | null = null;
  if (match.status === 'live') {
    const candidateOver = currentOverStarted ? currentOverNumber + 1 : currentOverNumber;
    if (candidateOver <= match.totalOvers) {
      nextPredictableOver = candidateOver;
    }
  }

  // Current over ball strip
  const stripOverNum =
    ballsInWorkingOver.length > 0
      ? currentOverNumber
      : completedOvers > 0
        ? completedOvers
        : 1;
  const currentOverBalls = activeBalls
    .filter((b) => b.over === stripOverNum)
    .map((b) => ({
      seq: b.seq,
      label: formatBallPillLabel(b),
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      extraType: b.extraType,
    }));

  const target = match.currentInnings === 2 ? (match.target ?? inn1.runs + 1) : null;
  const neededRuns = target !== null ? Math.max(0, target - active.runs) : null;
  const rrr =
    target !== null && remainingBalls > 0 && neededRuns !== null && neededRuns > 0
      ? Number(((neededRuns / remainingBalls) * 6).toFixed(2))
      : null;

  let resultText: string | null = null;
  if (match.status === 'completed' && inn2 && target !== null) {
    if (inn2.runs >= target) {
      const wicketsLeft = Math.max(1, 10 - inn2.wickets);
      resultText = `${inn2.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn2.runs === target - 1) {
      resultText = 'Match tied — Super Over energy!';
    } else {
      const margin = target - 1 - inn2.runs;
      resultText = `${inn1.battingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  } else if (match.status === 'innings_break') {
    resultText = `Innings Break · ${inn2?.battingTeam || match.teamB} need ${inn1.runs + 1} runs from ${match.totalOvers} overs`;
  } else if (target !== null && neededRuns !== null && neededRuns > 0) {
    resultText = `${active.battingTeam} need ${neededRuns} runs off ${remainingBalls} ball${remainingBalls === 1 ? '' : 's'}`;
  } else if (ballsIntoCurrentOver === 0 && completedOvers > 0 && match.status === 'live') {
    resultText = `End of over ${completedOvers} · ${active.battingTeam} ${active.runs}/${active.wickets}`;
  }

  const striker = active.battingCard.find((b) => b.onStrike) || active.battingCard.find((b) => b.isAtCrease) || null;
  const nonStriker =
    active.battingCard.find((b) => b.isAtCrease && b.name !== striker?.name) || null;
  const currentBowler = active.bowlingCard.find((b) => b.isCurrent) || null;

  const db = getDb();
  const maxSeqRow = db
    .prepare('SELECT COALESCE(MAX(seq), 0) as maxSeq FROM balls WHERE match_id = ?')
    .get(matchId) as { maxSeq: number };

  return {
    matchId: match.id,
    cycle: match.cycle,
    status: match.status,
    currentInnings: match.currentInnings,
    totalOvers: match.totalOvers,
    battingTeam: active.battingTeam,
    battingTeamShort: active.battingTeamShort,
    bowlingTeam: active.bowlingTeam,
    bowlingTeamShort: active.bowlingTeamShort,
    runs: active.runs,
    wickets: active.wickets,
    overs: active.overs,
    legalBalls: active.legalBalls,
    crr: active.crr,
    rrr,
    target,
    neededRuns,
    remainingBalls,
    resultText,
    currentOverNumber,
    currentOverStarted,
    nextPredictableOver,
    striker,
    nonStriker,
    currentBowler,
    currentOverBalls,
    recentBalls: cycleBalls.slice(-30).reverse(),
    innings: [inn1, inn2],
    lastSeq: maxSeqRow.maxSeq,
    updatedAt: match.updatedAt,
  };
}

export function formatBallPillLabel(b: BallRecord): string {
  if (b.isWicket) return 'W';
  if (b.extraType === 'WD') return b.totalRuns > 1 ? `${b.totalRuns}wd` : 'WD';
  if (b.extraType === 'NB') return b.runsOffBat > 0 ? `${b.totalRuns}nb` : 'NB';
  if (b.extraType === 'LB') return `${b.extras}lb`;
  return String(b.runsOffBat);
}

function buildDeterministicCommentary(params: {
  batter: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  overLabel: string;
}): string {
  const { batter, bowler, runsOffBat, extraType, isWicket, wicketType, totalRuns } = params;
  if (isWicket) {
    if (wicketType === 'bowled') return `BOWLED! ${bowler} crashes through ${batter}'s defence and rattles the timber!`;
    if (wicketType === 'caught') return `OUT! ${batter} skies ${bowler} and the fielder makes no mistake in the deep.`;
    if (wicketType === 'lbw') return `LBW! ${bowler} traps ${batter} plumb in front of middle stump.`;
    if (wicketType === 'stumped') return `STUMPED! ${batter} dances down to ${bowler} and the keeper whips off the bails.`;
    return `WICKET! ${batter} is run out after a sharp throw from the inner ring.`;
  }
  if (extraType === 'WD') return `Wide signalled — ${bowler} strays down the leg side, ${totalRuns} extra added.`;
  if (extraType === 'NB') {
    return runsOffBat > 0
      ? `No-ball! ${bowler} oversteps and ${batter} punishes it for ${runsOffBat} off the bat.`
      : `No-ball called against ${bowler} for overstepping; free hit coming up.`;
  }
  if (extraType === 'LB') return `Off the pads from ${bowler}, ${batter} steals ${totalRuns} leg bye.`;
  if (runsOffBat === 6) return `SIX! ${batter} launches ${bowler} cleanly over deep mid-wicket into the stands!`;
  if (runsOffBat === 4) return `FOUR! Crisp timing from ${batter}, threading the gap off ${bowler} to the fence.`;
  if (runsOffBat === 3) return `Hard running! ${batter} pushes ${bowler} into the deep and comes back for three.`;
  if (runsOffBat === 2) return `Good placement by ${batter} off ${bowler}, comfortably back for a brace.`;
  if (runsOffBat === 1) return `${batter} nudges ${bowler} into the off-side and rotates strike for a single.`;
  return `Dot ball — ${bowler} hits a tight length and ${batter} defends solidly.`;
}

export interface SimulateBallOverrides {
  runsOffBat?: number;
  isWicket?: boolean;
  extraType?: ExtraType;
  wicketType?: string;
}

export interface BowlResult {
  ball: BallRecord;
  scorecard: Scorecard;
  overCompleted: {
    innings: 1 | 2;
    over: number;
    actualRuns: number;
    actualBucket: PredictionBucket;
    cycle: number;
  } | null;
  inningsEnded: {
    innings: 1 | 2;
    cycle: number;
    battingTeam: string;
    scoreLine: string;
  } | null;
  matchEnded: boolean;
}

function pickWeightedOutcome(overrides?: SimulateBallOverrides): {
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
} {
  if (overrides && (overrides.runsOffBat !== undefined || overrides.isWicket !== undefined || overrides.extraType !== undefined)) {
    const extraType = overrides.extraType ?? null;
    const isWicket = Boolean(overrides.isWicket);
    const runsOffBat = isWicket ? 0 : Math.max(0, Math.min(6, overrides.runsOffBat ?? 0));
    const extras = extraType === 'WD' || extraType === 'NB' ? 1 : extraType === 'LB' ? 1 : 0;
    return {
      runsOffBat: extraType === 'WD' || extraType === 'LB' ? 0 : runsOffBat,
      extras,
      extraType,
      isWicket,
      wicketType: isWicket ? overrides.wicketType || 'caught' : null,
    };
  }

  const r = Math.random();
  if (r < 0.27) return { runsOffBat: 0, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.60) return { runsOffBat: 1, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.72) return { runsOffBat: 2, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.84) return { runsOffBat: 4, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.91) return { runsOffBat: 6, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.945) return { runsOffBat: 0, extras: 1, extraType: 'WD', isWicket: false, wicketType: null };
  if (r < 0.96) return { runsOffBat: 1, extras: 1, extraType: 'NB', isWicket: false, wicketType: null };
  if (r < 0.97) return { runsOffBat: 0, extras: 1, extraType: 'LB', isWicket: false, wicketType: null };

  const wicketTypes = ['caught', 'bowled', 'lbw', 'caught', 'run out', 'stumped'];
  const wicketType = wicketTypes[Math.floor(Math.random() * wicketTypes.length)];
  return { runsOffBat: 0, extras: 0, extraType: null, isWicket: true, wicketType };
}

export function simulateNextBall(matchId: string, overrides?: SimulateBallOverrides): BowlResult {
  const db = getDb();
  let match = getMatch(matchId);
  if (!match) {
    throw new Error(`Match ${matchId} not found`);
  }

  const now = new Date().toISOString();

  // If match is completed, automatically roll into next cycle so always-live demo loops forever
  // while keeping `seq` strictly monotonically increasing!
  if (match.status === 'completed') {
    const nextCycle = match.cycle + 1;
    db.prepare(
      `UPDATE matches SET status = 'live', current_innings = 1, target = NULL, cycle = ?, updated_at = ? WHERE id = ?`
    ).run(nextCycle, now, matchId);
    match = getMatch(matchId)!;
  } else if (match.status === 'innings_break') {
    db.prepare(
      `UPDATE matches SET status = 'live', current_innings = 2, updated_at = ? WHERE id = ?`
    ).run(now, matchId);
    match = getMatch(matchId)!;
  }

  const squads = SQUADS[matchId] || SQUADS.demo;
  const currentInnings = match.currentInnings;
  const battingSquad = currentInnings === 1 ? squads.teamA : squads.teamB;
  const bowlingSquad = currentInnings === 1 ? squads.teamB : squads.teamA;

  const existingInningsBalls = getCycleBalls(matchId, match.cycle, currentInnings);
  const preScore = buildInningsScorecard(match, currentInnings, existingInningsBalls);

  const completedOvers = Math.floor(preScore.legalBalls / 6);
  const overNum = completedOvers + 1;
  const legalSoFarInOver = preScore.legalBalls % 6;
  const deliveriesInThisOver = existingInningsBalls.filter((b) => b.over === overNum).length;

  const strikerObj = preScore.battingCard.find((b) => b.onStrike) || preScore.battingCard[0];
  const nonStrikerObj =
    preScore.battingCard.find((b) => b.isAtCrease && b.name !== strikerObj?.name) ||
    preScore.battingCard[1];

  const batter = strikerObj?.name || battingSquad.batters[0];
  const nonStriker = nonStrikerObj?.name || battingSquad.batters[1];
  const bowler = bowlingSquad.bowlers[(overNum - 1) % bowlingSquad.bowlers.length];

  const outcome = pickWeightedOutcome(overrides);
  const isLegal = outcome.extraType !== 'WD' && outcome.extraType !== 'NB';
  const newLegalInOver = isLegal ? legalSoFarInOver + 1 : legalSoFarInOver;
  const overLabel = `${overNum - 1}.${Math.max(1, newLegalInOver)}`;
  const totalRuns = outcome.runsOffBat + outcome.extras;
  const dismissedPlayer = outcome.isWicket ? batter : null;

  const commentary = buildDeterministicCommentary({
    batter,
    bowler,
    runsOffBat: outcome.runsOffBat,
    extras: outcome.extras,
    extraType: outcome.extraType,
    totalRuns,
    isWicket: outcome.isWicket,
    wicketType: outcome.wicketType,
    overLabel,
  });

  const insertTx = db.transaction(() => {
    const seqRow = db
      .prepare('SELECT COALESCE(MAX(seq), 0) as maxSeq FROM balls WHERE match_id = ?')
      .get(matchId) as { maxSeq: number };
    const nextSeq = seqRow.maxSeq + 1;

    const info = db
      .prepare(
        `INSERT INTO balls (
          match_id, seq, cycle, innings, over_num, ball_in_over, legal_ball_in_over, over_label,
          batting_team, bowling_team, batter, non_striker, bowler,
          runs_off_bat, extras, extra_type, total_runs, is_wicket, wicket_type, dismissed_player,
          commentary, ai_commentary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        matchId,
        nextSeq,
        match!.cycle,
        currentInnings,
        overNum,
        deliveriesInThisOver + 1,
        newLegalInOver,
        overLabel,
        battingSquad.name,
        bowlingSquad.name,
        batter,
        nonStriker,
        bowler,
        outcome.runsOffBat,
        outcome.extras,
        outcome.extraType,
        totalRuns,
        outcome.isWicket ? 1 : 0,
        outcome.wicketType,
        dismissedPlayer,
        commentary,
        now
      );

    const newTotalRuns = preScore.runs + totalRuns;
    const newWickets = preScore.wickets + (outcome.isWicket ? 1 : 0);
    const newLegalTotal = preScore.legalBalls + (isLegal ? 1 : 0);
    const maxLegalBalls = match!.totalOvers * 6;

    const overJustFinished = isLegal && newLegalInOver === 6;
    const allOut = newWickets >= 10;
    const oversDone = newLegalTotal >= maxLegalBalls;
    const targetChased = currentInnings === 2 && match!.target !== null && newTotalRuns >= match!.target;

    let inningsEnded: BowlResult['inningsEnded'] = null;
    let matchEnded = false;

    if (currentInnings === 1 && (allOut || oversDone)) {
      const target = newTotalRuns + 1;
      db.prepare(
        `UPDATE matches SET status = 'innings_break', target = ?, updated_at = ? WHERE id = ?`
      ).run(target, now, matchId);
      inningsEnded = {
        innings: 1,
        cycle: match!.cycle,
        battingTeam: battingSquad.name,
        scoreLine: `${newTotalRuns}/${newWickets} (${formatOvers(newLegalTotal)} ov)`,
      };
    } else if (currentInnings === 2 && (targetChased || allOut || oversDone)) {
      db.prepare(`UPDATE matches SET status = 'completed', updated_at = ? WHERE id = ?`).run(now, matchId);
      inningsEnded = {
        innings: 2,
        cycle: match!.cycle,
        battingTeam: battingSquad.name,
        scoreLine: `${newTotalRuns}/${newWickets} (${formatOvers(newLegalTotal)} ov)`,
      };
      matchEnded = true;
    } else {
      db.prepare(`UPDATE matches SET updated_at = ? WHERE id = ?`).run(now, matchId);
    }

    let overCompleted: BowlResult['overCompleted'] = null;
    if (overJustFinished || allOut || targetChased) {
      // Score this over if 6 legal balls completed (or innings ended mid-over)
      if (overJustFinished) {
        const overRunsRow = db
          .prepare(
            `SELECT COALESCE(SUM(total_runs), 0) as total
             FROM balls
             WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ?`
          )
          .get(matchId, match!.cycle, currentInnings, overNum) as { total: number };
        overCompleted = {
          innings: currentInnings,
          over: overNum,
          actualRuns: overRunsRow.total,
          actualBucket: getRunsBucket(overRunsRow.total),
          cycle: match!.cycle,
        };
      }
    }

    const insertedRow = db.prepare('SELECT * FROM balls WHERE id = ?').get(info.lastInsertRowid) as BallRow;
    return {
      ball: mapBallRow(insertedRow),
      overCompleted,
      inningsEnded,
      matchEnded,
    };
  });

  const txResult = insertTx();
  const scorecard = computeScorecard(matchId);

  return {
    ball: txResult.ball,
    scorecard,
    overCompleted: txResult.overCompleted,
    inningsEnded: txResult.inningsEnded,
    matchEnded: txResult.matchEnded,
  };
}

export function updateBallCommentary(matchId: string, seq: number, commentary: string): void {
  const db = getDb();
  db.prepare('UPDATE balls SET commentary = ?, ai_commentary = 1 WHERE match_id = ? AND seq = ?').run(
    commentary,
    matchId,
    seq
  );
}
