import matches from '../../../api/VolleyBall.Api/App_Data/matches.json';
import players from '../../../api/VolleyBall.Api/App_Data/players.json';
import rules from '../../../api/VolleyBall.Api/App_Data/rules.json';
import teams from '../../../api/VolleyBall.Api/App_Data/teams.json';
import tournament from '../../../api/VolleyBall.Api/App_Data/tournament.json';
import { Match, Team, Tournament, TournamentData } from '../models/models';
import { calculateStandings, findDataProblems, matchPoints } from './standings';

const T: Tournament = {
  name: 'Test',
  startDate: '2026-01-01',
  endDate: '2026-01-02',
  bestOf: 5,
  points: { win: 3, decidingSetWin: 2, decidingSetLoss: 1, loss: 0 },
};
const team = (id: string): Team => ({ id, name: id, shortName: id, logo: '' });
const match = (
  homeId: string,
  awayId: string,
  scores: string,
  extra: Partial<Match> = {},
): Match => ({
  id: homeId + awayId + scores,
  homeId,
  awayId,
  dateTime: '2026-01-01T10:00',
  venue: '',
  status: 'completed',
  sets: scores.split(' ').map((s) => {
    const [home, away] = s.split('-').map(Number);
    return { home, away };
  }),
  ...extra,
});

describe('matchPoints', () => {
  it('gives 3-0 for a win in three or four sets', () => {
    expect(matchPoints(match('a', 'b', '25-1 25-1 25-1'), T)).toEqual({ home: 3, away: 0 });
    expect(matchPoints(match('a', 'b', '1-25 25-1 1-25 1-25'), T)).toEqual({ home: 0, away: 3 });
  });

  it('gives 2-1 when the deciding set is played', () => {
    expect(matchPoints(match('a', 'b', '25-1 1-25 25-1 1-25 15-9'), T)).toEqual({
      home: 2,
      away: 1,
    });
  });

  it('supports best of 3', () => {
    const t3: Tournament = { ...T, bestOf: 3 };
    expect(matchPoints(match('a', 'b', '25-1 25-1'), t3)).toEqual({ home: 3, away: 0 });
    expect(matchPoints(match('a', 'b', '25-1 1-25 9-15'), t3)).toEqual({ home: 1, away: 2 });
  });

  it('gives nothing until the match is completed', () => {
    expect(matchPoints(match('a', 'b', '25-1 25-1 25-1', { status: 'live' }), T)).toBeNull();
    expect(matchPoints(match('a', 'b', '25-1 25-1'), T)).toBeNull();
  });
});

describe('calculateStandings', () => {
  it('ranks by matches won before points', () => {
    // b wins twice 3-2 (4 pts). a wins once 3-0 and loses twice 2-3 (5 pts).
    const table = calculateStandings(
      [team('a'), team('b'), team('c')],
      [
        match('b', 'a', '25-1 1-25 25-1 1-25 15-9'),
        match('b', 'a', '25-1 1-25 25-1 1-25 15-9'),
        match('a', 'c', '25-1 25-1 25-1'),
      ],
      T,
    );
    expect(table.map((s) => [s.teamId, s.won, s.points])).toEqual([
      ['b', 2, 4],
      ['a', 1, 5],
      ['c', 0, 0],
    ]);
  });

  it('breaks ties by set ratio, then rally ratio', () => {
    const bySets = calculateStandings(
      [team('a'), team('b'), team('c'), team('d')],
      [match('a', 'c', '25-1 1-25 25-1 25-1'), match('b', 'd', '25-20 25-20 25-20')],
      T,
    );
    expect(bySets[0].teamId).toBe('b');

    const byRallies = calculateStandings(
      [team('a'), team('b'), team('c'), team('d')],
      [match('a', 'c', '25-20 25-20 25-20'), match('b', 'd', '25-10 25-10 25-10')],
      T,
    );
    expect(byRallies[0].teamId).toBe('b');
  });
});

describe('findDataProblems', () => {
  const data = { tournament, teams, players, matches, rules } as unknown as TournamentData;

  // Runs on the API's real files in api/VolleyBall.Api/App_Data, so "npm test" also checks your edits.
  it('finds no mistakes in the API App_Data files', () => {
    expect(findDataProblems(data)).toEqual([]);
  });

  it('reports an unknown team and an unfinished "completed" match', () => {
    const bad = match('a', 'nobody', '25-1', { id: '99' });
    const problems = findDataProblems({ ...data, teams: [team('a')], players: [], matches: [bad] });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('nobody');
  });
});
