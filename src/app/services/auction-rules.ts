import { Player } from '../models/models';

/** Rules for the player auction, set by the organiser before it starts. */
export interface AuctionSettings {
  /** Money each team can spend in total. */
  purse: number;
  /** Opening bid for every player. */
  basePrice: number;
  /** Each new bid is the last bid plus this. */
  increment: number;
  /** Most players a team can buy. */
  maxSquad: number;
}

export const DEFAULT_SETTINGS: AuctionSettings = {
  purse: 1000,
  basePrice: 20,
  increment: 10,
  maxSquad: 12,
};

export interface Bid {
  teamId: string;
  amount: number;
}

/** The player being auctioned now and the bids so far, oldest first. */
export interface Lot {
  playerId: string;
  bids: Bid[];
}

export interface AuctionState {
  settings: AuctionSettings;
  lot: Lot | null;
  /** Players who got no bid. They can be brought back later. */
  unsold: string[];
}

export const EMPTY_AUCTION: AuctionState = { settings: DEFAULT_SETTINGS, lot: null, unsold: [] };

/** The amount the next bid must be: the base price, then the last bid plus the increment. */
export function nextBid(lot: Lot, s: AuctionSettings): number {
  const last = lot.bids.at(-1);
  return last ? last.amount + s.increment : s.basePrice;
}

/** What the team has left to spend. */
export function purseLeft(teamId: string, players: Player[], s: AuctionSettings): number {
  return players
    .filter((p) => p.teamId === teamId)
    .reduce((left, p) => left - (p.soldPrice ?? 0), s.purse);
}

/** Why the team cannot make the next bid, or null when it can. */
export function cannotBid(
  teamId: string,
  lot: Lot,
  players: Player[],
  s: AuctionSettings,
): string | null {
  if (lot.bids.at(-1)?.teamId === teamId) return 'Highest bid';
  if (players.filter((p) => p.teamId === teamId).length >= s.maxSquad) return 'Squad full';
  if (purseLeft(teamId, players, s) < nextBid(lot, s)) return 'Not enough purse';
  return null;
}
