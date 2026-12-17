export interface PointsConfig {
  /** Win before the deciding set, e.g. 3-0 or 3-1. */
  win: number;
  /** Win in the deciding set, e.g. 3-2. */
  decidingSetWin: number;
  /** Loss in the deciding set, e.g. 2-3. */
  decidingSetLoss: number;
  /** Loss before the deciding set, e.g. 0-3 or 1-3. */
  loss: number;
}

export interface Tournament {
  name: string;
  startDate: string;
  endDate: string;
  bestOf: 1 | 3 | 5;
  points: PointsConfig;
  /** Points to win a set. Missing: 25. */
  setPoints?: number;
  /** Points to win the deciding set (the 3rd of 3, the 5th of 5). Missing: 15. */
  decidingSetPoints?: number;
}

export interface Team {
  id: string;
  name: string;
  shortName: string;
  logo: string;
  captainId?: string;
}

export interface Player {
  id: string;
  /** Set at the player auction. Empty while the player is not in a team yet. */
  teamId: string;
  name: string;
  /** Optional: the player's preferred number until the team gives one at the auction. */
  jerseyNo?: number;
  /** What the team paid at the auction, if anything. */
  soldPrice?: number;
  position: string;
  /** Path such as "images/players/arjun.webp". Leave empty for the default picture. */
  photo: string;
}

export interface SetScore {
  home: number;
  away: number;
}

export type MatchStatus = 'upcoming' | 'live' | 'completed';

export interface Match {
  id: string;
  homeId: string;
  awayId: string;
  /** Local time, e.g. "2026-12-20T16:00". */
  dateTime: string;
  venue: string;
  status: MatchStatus;
  sets: SetScore[];
}

export interface Rule {
  title: string;
  text: string;
}

export interface TournamentData {
  tournament: Tournament;
  teams: Team[];
  players: Player[];
  matches: Match[];
  rules: Rule[];
}

export interface Standing {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  setsWon: number;
  setsLost: number;
  ralliesWon: number;
  ralliesLost: number;
  points: number;
}
