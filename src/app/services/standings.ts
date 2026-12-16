import { Match, SetScore, Standing, Team, Tournament, TournamentData } from '../models/models';

export function setsWon(sets: SetScore[]): SetScore {
  return {
    home: sets.filter((s) => s.home > s.away).length,
    away: sets.filter((s) => s.away > s.home).length,
  };
}

export function rallyTotals(sets: SetScore[]): SetScore {
  return {
    home: sets.reduce((sum, s) => sum + s.home, 0),
    away: sets.reduce((sum, s) => sum + s.away, 0),
  };
}

export function setsNeeded(bestOf: number): number {
  return Math.floor(bestOf / 2) + 1;
}

/** Table points for each side, or null while the match has no winner. */
export function matchPoints(match: Match, t: Tournament): SetScore | null {
  const score = setsWon(match.sets);
  const needed = setsNeeded(t.bestOf);
  if (match.status !== 'completed' || Math.max(score.home, score.away) !== needed) return null;

  // In a single-set match there is no deciding set, so a win is always a full win.
  const deciding = t.bestOf > 1 && match.sets.length === t.bestOf;
  const win = deciding ? t.points.decidingSetWin : t.points.win;
  const loss = deciding ? t.points.decidingSetLoss : t.points.loss;
  return score.home > score.away ? { home: win, away: loss } : { home: loss, away: win };
}

/** Ranked by matches won, points, set ratio, then rally-point ratio. */
export function calculateStandings(teams: Team[], matches: Match[], t: Tournament): Standing[] {
  const table = new Map<string, Standing>(
    teams.map((team) => [
      team.id,
      {
        teamId: team.id,
        played: 0,
        won: 0,
        lost: 0,
        setsWon: 0,
        setsLost: 0,
        ralliesWon: 0,
        ralliesLost: 0,
        points: 0,
      },
    ]),
  );

  for (const match of matches) {
    const points = matchPoints(match, t);
    const home = table.get(match.homeId);
    const away = table.get(match.awayId);
    if (!points || !home || !away) continue;

    const sets = setsWon(match.sets);
    const rallies = rallyTotals(match.sets);
    addResult(home, sets.home, sets.away, rallies.home, rallies.away, points.home);
    addResult(away, sets.away, sets.home, rallies.away, rallies.home, points.away);
  }

  return [...table.values()].sort(
    (a, b) =>
      b.won - a.won ||
      b.points - a.points ||
      compareRatio(b.setsWon, b.setsLost, a.setsWon, a.setsLost) ||
      compareRatio(b.ralliesWon, b.ralliesLost, a.ralliesWon, a.ralliesLost),
  );
}

function addResult(
  row: Standing,
  setsFor: number,
  setsAgainst: number,
  ralliesFor: number,
  ralliesAgainst: number,
  points: number,
): void {
  row.played++;
  if (setsFor > setsAgainst) row.won++;
  else row.lost++;
  row.setsWon += setsFor;
  row.setsLost += setsAgainst;
  row.ralliesWon += ralliesFor;
  row.ralliesLost += ralliesAgainst;
  row.points += points;
}

/** Positive when won1:lost1 is the better ratio. Cross-multiplying avoids dividing by zero. */
function compareRatio(won1: number, lost1: number, won2: number, lost2: number): number {
  return won1 * lost2 - won2 * lost1;
}

/** Finds typing mistakes in the JSON files. Returns one message per problem. */
export function findDataProblems(data: TournamentData): string[] {
  const problems: string[] = [];
  const teamIds = new Set(data.teams.map((t) => t.id));
  const playerTeams = new Map(data.players.map((p) => [p.id, p.teamId]));
  const needed = setsNeeded(data.tournament.bestOf);

  for (const [label, items] of [
    ['team', data.teams],
    ['player', data.players],
    ['match', data.matches],
  ] as const) {
    const seen = new Set<string>();
    for (const { id } of items) {
      if (seen.has(id)) problems.push(`Duplicate ${label} id "${id}"`);
      seen.add(id);
    }
  }

  for (const team of data.teams) {
    if (team.captainId && playerTeams.get(team.captainId) !== team.id) {
      problems.push(`${team.name}: captain "${team.captainId}" is not in this team`);
    }
  }
  for (const player of data.players) {
    if (player.teamId && !teamIds.has(player.teamId)) {
      problems.push(`Player ${player.name}: unknown team "${player.teamId}"`);
    }
  }
  for (const match of data.matches) {
    const name = `Match ${match.id}`;
    for (const id of [match.homeId, match.awayId]) {
      if (!teamIds.has(id)) problems.push(`${name}: unknown team "${id}"`);
    }
    if (match.homeId === match.awayId) problems.push(`${name}: a team cannot play itself`);
    if (Number.isNaN(Date.parse(match.dateTime))) problems.push(`${name}: invalid dateTime`);
    if (!['upcoming', 'live', 'completed'].includes(match.status)) {
      problems.push(`${name}: unknown status "${match.status}"`);
    }
    if (match.status === 'upcoming' && match.sets.length) {
      problems.push(`${name}: has set scores but is still "upcoming"`);
    }
    if (match.status === 'completed') {
      const score = setsWon(match.sets);
      const high = Math.max(score.home, score.away);
      const low = Math.min(score.home, score.away);
      if (high !== needed || low >= needed || high + low !== match.sets.length) {
        problems.push(`${name}: completed, but no team has won exactly ${needed} set(s)`);
      }
    }
  }
  return problems;
}
