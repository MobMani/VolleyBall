import { MatchStatus, SetScore, Tournament } from '../models/models';
import { setsNeeded, setsWon } from './standings';

/*
 * When a set and a match are over. A set is won by the first team to reach the set's points
 * (25, or 15 in the deciding set) with a lead of 2; if it is close, play goes on until one team
 * leads by 2 (26-24, 27-25, ...). The API checks the same rules (Services/SetRules.cs) and has
 * the last word; these copies let the score editor explain a problem before saving.
 */

const SET_POINTS = 25;
const DECIDING_SET_POINTS = 15;

/** Points needed to win set number `index` (0 for the first set). */
export function setTarget(t: Tournament, index: number): number {
  return t.bestOf > 1 && index === t.bestOf - 1
    ? (t.decidingSetPoints ?? DECIDING_SET_POINTS)
    : (t.setPoints ?? SET_POINTS);
}

/** True when the set has a winner. */
export function setFinished(s: SetScore, target: number): boolean {
  return Math.max(s.home, s.away) >= target && Math.abs(s.home - s.away) >= 2;
}

/** Why the set score cannot happen, or null when it can. */
export function setProblem(s: SetScore, target: number): string | null {
  const ok = (n: number) => Number.isInteger(n) && n >= 0 && n <= 99;
  if (!ok(s.home) || !ok(s.away)) return 'Points must be 0 to 99';
  if (Math.max(s.home, s.away) > target && Math.abs(s.home - s.away) > 2) {
    return `Past ${target} the set ends at a 2-point lead`;
  }
  return null;
}

/** Why the score cannot be saved, or null when it can. Same messages as the API. */
export function matchProblem(status: MatchStatus, sets: SetScore[], t: Tournament): string | null {
  if (status === 'upcoming') {
    return sets.length ? 'A match that has not started has no set scores.' : null;
  }
  if (sets.length > t.bestOf) return `A best-of-${t.bestOf} match has ${t.bestOf} sets at most.`;

  const needed = setsNeeded(t.bestOf);
  let home = 0;
  let away = 0;
  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    const target = setTarget(t, i);
    const problem = setProblem(s, target);
    if (problem) return `Set ${i + 1}: ${problem}.`;
    if (home === needed || away === needed) {
      return `Set ${i + 1} was not needed: the match was already won.`;
    }
    if (!setFinished(s, target)) {
      if (status === 'completed' || i < sets.length - 1) {
        return `Set ${i + 1} is not finished: a team needs ${target} points and a 2-point lead.`;
      }
      continue;
    }
    if (s.home > s.away) home++;
    else away++;
  }
  if (status === 'completed' && home !== needed && away !== needed) {
    return `A finished match needs a team to win ${needed} set${needed === 1 ? '' : 's'}.`;
  }
  return null;
}

/** True when one team has won enough sets, so no more sets can be added. */
export function matchDecided(sets: SetScore[], t: Tournament): boolean {
  const needed = setsNeeded(t.bestOf);
  let home = 0;
  let away = 0;
  sets.forEach((s, i) => {
    if (!setFinished(s, setTarget(t, i))) return;
    if (s.home > s.away) home++;
    else away++;
  });
  return home >= needed || away >= needed;
}

/** Who won each set: 'home', 'away', or null while the set is still being played. */
export function setWinners(
  sets: SetScore[],
  t: Tournament | undefined,
): ('home' | 'away' | null)[] {
  return sets.map((s, i) => {
    if (t && !setFinished(s, setTarget(t, i))) return null;
    return s.home > s.away ? 'home' : s.away > s.home ? 'away' : null;
  });
}

/** Sets won so far. Unlike setsWon(), a set still being played does not count. */
export function finishedSetsWon(sets: SetScore[], t: Tournament | undefined): SetScore {
  if (!t) return setsWon(sets);
  const winners = setWinners(sets, t);
  return {
    home: winners.filter((w) => w === 'home').length,
    away: winners.filter((w) => w === 'away').length,
  };
}
