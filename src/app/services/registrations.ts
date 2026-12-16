import { Player, Team } from '../models/models';
import { AuctionState, DEFAULT_SETTINGS, EMPTY_AUCTION } from './auction-rules';

/** What the auction decided for one player. */
export interface Sale {
  teamId: string;
  jerseyNo?: number;
  soldPrice?: number;
}

/** A captain who has joined the online auction room. */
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

/** Keys of Registrations that hold phone numbers. Online they are never in public documents. */
export const PRIVATE_KEYS = ['contacts', 'bidders'] as const;

/**
 * Everything entered in the app. Saved in this browser (offline) or in Firebase (online).
 * Teams and players from the JSON files are not in here; these are merged over them.
 */
export interface Registrations {
  teams: Team[];
  players: Player[];
  /** Auction results by player id. Overrides teamId, jerseyNo and soldPrice. */
  sales: Record<string, Sale>;
  /** Captains chosen in the app, by team id. Overrides captainId ('' means none). */
  captains: Record<string, string>;
  /** The auction in progress, so a page refresh does not lose the bids. */
  auction: AuctionState;
  /** Captains in the online room, by their sign-in id. Always empty offline. */
  joined: Record<string, JoinedCaptain>;
  tournaments: TournamentEntry[];
  /** Players who joined each tournament: tournament id -> player ids, in joining order. */
  entries: Record<string, string[]>;
  /** Private: players' mobile numbers (+919876543210), by player id. */
  contacts: Record<string, string>;
  /** Private: the mobile number allowed to bid for each team in the online room, by team id. */
  bidders: Record<string, string>;
}

export const EMPTY_REGISTRATIONS: Registrations = {
  teams: [],
  players: [],
  sales: {},
  captains: {},
  auction: EMPTY_AUCTION,
  joined: {},
  tournaments: [],
  entries: {},
  contacts: {},
  bidders: {},
};

/** Fills in anything missing from saved data, e.g. data saved by an older version. */
export function normaliseRegistrations(saved: Partial<Registrations> | null): Registrations {
  return {
    teams: saved?.teams ?? [],
    players: saved?.players ?? [],
    sales: saved?.sales ?? {},
    captains: saved?.captains ?? {},
    auction: {
      ...EMPTY_AUCTION,
      ...saved?.auction,
      settings: { ...DEFAULT_SETTINGS, ...saved?.auction?.settings },
    },
    joined: saved?.joined ?? {},
    tournaments: saved?.tournaments ?? [],
    entries: saved?.entries ?? {},
    contacts: saved?.contacts ?? {},
    bidders: saved?.bidders ?? {},
  };
}
