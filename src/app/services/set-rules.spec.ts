import { SetScore, Tournament } from '../models/models';
import { finishedSetsWon, matchDecided, matchProblem, setTarget, setWinners } from './set-rules';

const best5 = { bestOf: 5 } as Tournament;
const sets = (scores: string): SetScore[] =>
  scores ? scores.split(' ').map((s) => ({ home: +s.split('-')[0], away: +s.split('-')[1] })) : [];

describe('set rules', () => {
  it('plays to 25, and to 15 in the deciding set', () => {
    expect([0, 3, 4].map((i) => setTarget(best5, i))).toEqual([25, 25, 15]);
    expect(setTarget({ bestOf: 1 } as Tournament, 0)).toBe(25);
    expect(setTarget({ bestOf: 3, setPoints: 21, decidingSetPoints: 11 } as Tournament, 2)).toBe(
      11,
    );
  });

  it('accepts finished matches, including long deuces', () => {
    expect(matchProblem('completed', sets('25-20 20-25 25-23 23-25 15-13'), best5)).toBeNull();
    expect(matchProblem('completed', sets('26-24 30-28 25-0'), best5)).toBeNull();
  });

  it('explains results that cannot happen', () => {
    expect(matchProblem('completed', sets('25-20 25-18'), best5)).toContain('win 3 sets');
    expect(matchProblem('completed', sets('30-20 25-18 25-22'), best5)).toContain('Set 1: Past 25');
    expect(matchProblem('completed', sets('25-20 25-18 25-22 25-10'), best5)).toContain(
      'Set 4 was not needed',
    );
    expect(matchProblem('upcoming', sets('1-0'), best5)).toContain('no set scores');
  });

  it('lets the last set of a live match be going on', () => {
    expect(matchProblem('live', sets('25-20 12-10'), best5)).toBeNull();
    expect(matchProblem('live', sets('20-20 12-10'), best5)).toContain('Set 1 is not finished');
    expect(matchDecided(sets('25-20 25-18 12-10'), best5)).toBe(false);
    expect(matchDecided(sets('25-20 25-18 25-10'), best5)).toBe(true);
  });
});

describe('sets won so far', () => {
  it('does not count the set still being played', () => {
    expect(finishedSetsWon(sets('25-20 3-1'), best5)).toEqual({ home: 1, away: 0 });
    expect(setWinners(sets('25-20 3-1'), best5)).toEqual(['home', null]);
  });
});
