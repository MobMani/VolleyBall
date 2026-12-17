/** Types of what is entered in the app. The API saves them (see api/VolleyBall.Api/Models). */

/** A team's bidder who has entered the online auction room. */
export interface JoinedCaptain {
  teamId: string;
  name: string;
}

export type TournamentFormat = 'league' | 'knockout';

/** A tournament created in the app. Fixtures are not generated yet. */
export interface TournamentEntry {
  id: string;
  name: string;
  /** "2026-12-20" */
  startDate: string;
  /** Empty when not decided. */
  endDate: string;
  format: TournamentFormat;
}

/** Phone numbers. The API sends these to the organiser only. */
export interface PrivateData {
  /** Players' mobile numbers (+919876543210), by player id. */
  contacts: Record<string, string>;
  /** The mobile number allowed to bid for each team in the online room, by team id. */
  bidders: Record<string, string>;
}

export const EMPTY_PRIVATE: PrivateData = { contacts: {}, bidders: {} };
