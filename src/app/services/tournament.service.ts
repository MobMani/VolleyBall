import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api.config';
import { Match, MatchStatus, Player, Rule, SetScore, Team, Tournament } from '../models/models';
import { toApiError } from './api';
import { AuctionSettings, AuctionState, DEFAULT_SETTINGS, Lot } from './auction-rules';
import { Cloud } from './cloud';
import { EMPTY_PRIVATE, JoinedCaptain, PrivateData, TournamentEntry } from './registrations';
import { calculateStandings } from './standings';

export type NewTeam = Omit<Team, 'id' | 'captainId'>;
export type NewPlayer = Pick<Player, 'name' | 'position' | 'photo' | 'jerseyNo'>;
export type NewTournament = Omit<TournamentEntry, 'id'>;

/** The auction as the API sends it: who is in the online room is part of it. */
interface ServerAuction {
  settings: AuctionSettings;
  lot?: Lot | null;
  unsold: string[];
  joined: Record<string, JoinedCaptain>;
}

/** Everything anyone may see, by area: what GET /api/state returns. */
interface PublicState {
  tournament: Tournament;
  rules: Rule[];
  teams: Team[];
  players: Player[];
  matches: Match[];
  tournaments: TournamentEntry[];
  entries: Record<string, string[]>;
  auction: ServerAuction;
}
type Area = keyof PublicState;
const ALL_AREAS: Area[] = [
  'tournament',
  'rules',
  'teams',
  'players',
  'matches',
  'tournaments',
  'entries',
  'auction',
];

const EMPTY_AUCTION: ServerAuction = {
  settings: DEFAULT_SETTINGS,
  lot: null,
  unsold: [],
  joined: {},
};

/**
 * The only place that knows where the data comes from: the API (the api folder). It loads
 * everything once, then follows the API's live updates (/api/events) so every phone sees each
 * change. Changes are sent to the API, which checks them and saves them in its JSON files.
 *
 * Changes made from a button (the auction) never throw: a refused change is shown in syncError.
 * Changes made from a form throw an Error whose message can be shown next to the form.
 */
@Injectable({ providedIn: 'root' })
export class TournamentService {
  private readonly http = inject(HttpClient);
  private readonly cloud = inject(Cloud);
  private readonly state = signal<Partial<PublicState>>({});
  /** Phone numbers. Only the organiser gets these. */
  private readonly privateData = signal<PrivateData>(EMPTY_PRIVATE);
  /** For each area, the number of the newest request for it, so an older answer is ignored. */
  private readonly newest: Partial<Record<Area, number>> = {};
  private requests = 0;
  private events?: EventSource;

  readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  /** Who may register, delete, create tournaments and run the auction: the organiser only. */
  readonly canEdit = computed(() => this.cloud.organiser());
  /** Set when a change was refused or could not be saved. */
  readonly syncError = signal('');

  readonly tournament = computed(() => this.state().tournament);
  readonly teams = computed(() => this.state().teams ?? []);
  readonly players = computed(() => this.state().players ?? []);
  readonly rules = computed(() => this.state().rules ?? []);
  readonly matches = computed(() =>
    [...(this.state().matches ?? [])].sort((a, b) => a.dateTime.localeCompare(b.dateTime)),
  );
  readonly results = computed(() =>
    this.matches()
      .filter((m) => m.status === 'completed')
      .reverse(),
  );
  readonly live = computed(() => this.matches().filter((m) => m.status === 'live'));
  readonly upcoming = computed(() => this.matches().filter((m) => m.status === 'upcoming'));
  readonly standings = computed(() => {
    const t = this.tournament();
    return t ? calculateStandings(this.teams(), this.matches(), t) : [];
  });

  private readonly serverAuction = computed(() => this.state().auction ?? EMPTY_AUCTION);
  readonly auction = computed<AuctionState>(() => {
    const a = this.serverAuction();
    return { settings: a.settings, lot: a.lot ?? null, unsold: a.unsold };
  });
  /** Bidders in the online room, by team id. */
  readonly joined = computed(() => this.serverAuction().joined);
  /** Teams' bidder numbers. Only the organiser has these. */
  readonly bidders = computed(() => this.privateData().bidders);
  readonly tournaments = computed(() =>
    [...(this.state().tournaments ?? [])].sort((a, b) => a.startDate.localeCompare(b.startDate)),
  );
  /** Tournaments starting today or later. */
  readonly upcomingTournaments = computed(() =>
    this.tournaments().filter((t) => t.startDate >= today()),
  );
  /** The registered player who is logged in, if the logged-in number belongs to one. */
  readonly me = computed(() => {
    const id = this.cloud.user()?.playerId;
    return id ? this.players().find((p) => p.id === id) : undefined;
  });

  private readonly teamsById = computed(() => new Map(this.teams().map((t) => [t.id, t])));

  constructor() {
    // The organiser also gets the phone numbers; nobody else can.
    effect(() => {
      const organiser = this.cloud.organiser();
      untracked(() => {
        this.privateData.set(EMPTY_PRIVATE);
        if (organiser) this.refreshPrivate();
      });
    });
    inject(DestroyRef).onDestroy(() => this.events?.close());
  }

  // ---- Loading and live updates ----

  /** Loads everything, and starts following changes. Call again to retry after an error. */
  load(): void {
    this.status.set('loading');
    this.refresh(ALL_AREAS).then(
      () => this.status.set('ready'),
      (e) => {
        console.error(e);
        this.status.set('error');
      },
    );
    this.follow();
  }

  /** Fetches the given areas and puts them in place, unless a newer request overtook this one. */
  private async refresh(areas: Area[]): Promise<void> {
    if (!areas.length) return;
    const request = ++this.requests;
    for (const a of areas) this.newest[a] = request;
    const data = await firstValueFrom(
      this.http.get<Partial<PublicState>>(`${API_URL}/state`, {
        params: areas.length === ALL_AREAS.length ? {} : { areas: areas.join(',') },
      }),
    );
    const fresh = Object.fromEntries(
      Object.entries(data).filter(([a]) => this.newest[a as Area] === request),
    );
    this.state.update((s) => ({ ...s, ...fresh }));
  }

  private refreshPrivate(): void {
    firstValueFrom(this.http.get<PrivateData>(`${API_URL}/private`)).then(
      (p) => {
        if (this.cloud.organiser()) this.privateData.set(p);
      },
      (e) => console.error(e),
    );
  }

  /** Server-sent events from the API: after each change, it names the areas that changed. */
  private follow(): void {
    if (this.events || typeof EventSource === 'undefined') return;
    let connected = false;
    this.events = new EventSource(`${API_URL}/events`);
    // On reconnecting (e.g. the phone slept), changes may have been missed: fetch everything.
    this.events.addEventListener('ready', () => {
      if (connected) this.refresh(ALL_AREAS).catch(console.error);
      connected = true;
    });
    this.events.addEventListener('changed', (e) => {
      const names = (e as MessageEvent<string>).data.split(',');
      this.refresh(ALL_AREAS.filter((a) => names.includes(a))).catch(console.error);
      if (names.includes('private')) {
        if (this.cloud.organiser()) this.refreshPrivate();
        // The organiser may have made this number a player or a team's bidder.
        if (this.cloud.user()) this.cloud.refreshMe().catch(console.error);
      }
    });
  }

  // ---- Sending changes ----

  /** Sends a change from a form, then fetches what it changed. Throws a readable Error. */
  private async send<T>(
    method: 'POST' | 'PUT' | 'DELETE',
    path: string,
    body: unknown,
    changes: Area[],
    alsoPrivate = false,
  ): Promise<T> {
    try {
      const result = await firstValueFrom(
        this.http.request<T>(method, `${API_URL}/${path}`, { body: body ?? undefined }),
      );
      await this.refresh(changes);
      if (alsoPrivate && this.cloud.organiser()) this.refreshPrivate();
      return result;
    } catch (e) {
      throw toApiError(e);
    }
  }

  /** Sends a change from a button. Never throws: a refused change is shown in syncError. */
  private async act(
    path: string,
    body: unknown,
    changes: Area[],
    method: 'POST' | 'PUT' | 'DELETE' = 'POST',
  ): Promise<void> {
    this.syncError.set('');
    try {
      await this.send(method, path, body, changes);
    } catch (e) {
      this.syncError.set((e as Error).message);
    }
  }

  /** Registers a team and returns its new id. */
  async addTeam(team: NewTeam): Promise<string> {
    return (await this.send<Team>('POST', 'teams', team, ['teams'])).id;
  }

  /**
   * The organiser registers a player with no team. The team is set later at the auction.
   * mobile is in international form (+919876543210); see normalisePhone().
   */
  async addPlayer(player: NewPlayer, mobile: string): Promise<string> {
    const p = await this.send<Player>('POST', 'players', { ...player, mobile }, ['players'], true);
    return p.id;
  }

  /** The player id registered with the logged-in number, or null (also when not logged in). */
  async myPlayerId(): Promise<string | null> {
    const me = await this.cloud.refreshMe().catch(() => this.cloud.user());
    return me?.playerId ?? null;
  }

  /** A logged-in person who is not a player yet registers themselves. Returns the new id. */
  async registerMe(player: NewPlayer): Promise<string> {
    if (!this.cloud.user()) throw new Error('Log in first.');
    const p = await this.send<Player>('POST', 'players/me', player, ['players']);
    await this.cloud.refreshMe();
    return p.id;
  }

  /** The player's mobile number. Only the organiser has these. */
  mobileOf(playerId: string): string | undefined {
    return this.privateData().contacts[playerId];
  }

  /** The player already registered with this number, if any. Only the organiser can tell. */
  playerWithMobile(mobile: string): Player | undefined {
    const contacts = this.privateData().contacts;
    const id = Object.keys(contacts).find((pid) => contacts[pid] === mobile);
    return id ? this.players().find((p) => p.id === id) : undefined;
  }

  /** Online room: the mobile number allowed to bid for the team, or '' for none. */
  setBidder(teamId: string, mobile: string): Promise<void> {
    return this.send<void>(
      'PUT',
      `teams/${enc(teamId)}/bidder`,
      { phone: mobile },
      ['auction'],
      true,
    );
  }

  async addTournament(t: NewTournament): Promise<string> {
    return (await this.send<TournamentEntry>('POST', 'tournaments', t, ['tournaments'])).id;
  }

  /** Deletes a tournament and the list of players who joined it. */
  deleteTournament(id: string): Promise<void> {
    return this.act(`tournaments/${enc(id)}`, null, ['tournaments', 'entries'], 'DELETE');
  }

  /** Players who joined the tournament, in joining order. */
  entrants(tournamentId: string): Player[] {
    const ids = this.state().entries?.[tournamentId] ?? [];
    return ids.map((id) => this.players().find((p) => p.id === id)).filter((p): p is Player => !!p);
  }

  /** True when the logged-in player has joined the tournament. */
  hasJoined(tournamentId: string): boolean {
    const me = this.me();
    return !!me && (this.state().entries?.[tournamentId] ?? []).includes(me.id);
  }

  /** The logged-in player joins the tournament. Throws if nobody, or no player, is logged in. */
  async joinTournament(tournamentId: string): Promise<void> {
    if (!this.me()) throw new Error('Only a logged-in registered player can join.');
    if (this.hasJoined(tournamentId)) return;
    await this.send('POST', `tournaments/${enc(tournamentId)}/entries/me`, null, ['entries']);
  }

  async leaveTournament(tournamentId: string): Promise<void> {
    if (!this.me()) return;
    await this.send('DELETE', `tournaments/${enc(tournamentId)}/entries/me`, null, ['entries']);
  }

  // ---- Auction (organiser) ----

  setAuctionSettings(settings: AuctionSettings): Promise<void> {
    return this.act('auction/settings', settings, ['auction'], 'PUT');
  }

  /** Puts a player up for auction. */
  startLot(playerId: string): Promise<void> {
    return this.act('auction/lot', { playerId }, ['auction']);
  }

  /** The team bids the next amount (the organiser taps it for the team). */
  placeBid(teamId: string): Promise<void> {
    return this.act('auction/bids', { teamId }, ['auction']);
  }

  undoBid(): Promise<void> {
    return this.act('auction/undo', null, ['auction']);
  }

  /** Sells the player up for auction to the highest bidder. */
  sellLot(): Promise<void> {
    return this.act('auction/sell', null, ['auction', 'players']);
  }

  /** No team wanted the player: move them to the unsold list. */
  unsoldLot(): Promise<void> {
    return this.act('auction/unsold', null, ['auction']);
  }

  /** Takes the player off the block without a result, back into the pool. */
  cancelLot(): Promise<void> {
    return this.act('auction/cancel', null, ['auction']);
  }

  /** Undoes a sale: the player goes back to the pool and the team gets the money back. */
  release(playerId: string): Promise<void> {
    return this.act(`players/${enc(playerId)}/release`, null, ['players', 'teams']);
  }

  /** Makes the player captain of their team. */
  setCaptain(teamId: string, playerId: string): Promise<void> {
    return this.act(`teams/${enc(teamId)}/captain`, { playerId }, ['teams'], 'PUT');
  }

  // ---- Auction room (team bidders) ----

  /** The logged-in team bidder enters the room. */
  enterRoom(): Promise<JoinedCaptain> {
    return this.send<JoinedCaptain>('POST', 'room/me', null, ['auction']);
  }

  leaveRoom(): Promise<void> {
    return this.send<void>('DELETE', 'room/me', null, ['auction']);
  }

  /**
   * The logged-in team bidder bids. playerId and amount are what they saw, so a bid made after
   * someone else's is refused (with a message saying so) rather than raised.
   */
  bid(playerId: string, amount: number): Promise<void> {
    return this.send<void>('POST', 'room/bids', { playerId, amount }, ['auction']);
  }

  /** The organiser takes a team's bidder out of the room. They can come back. */
  removeFromRoom(teamId: string): Promise<void> {
    return this.act(`room/${enc(teamId)}`, null, ['auction'], 'DELETE');
  }

  // ---- Deleting ----

  /** Why the team cannot be deleted, or null when it can. The API checks this too. */
  cannotDeleteTeam(teamId: string): string | null {
    if (this.auction().lot?.bids.some((b) => b.teamId === teamId)) {
      return 'This team has bid on the player up for auction. Finish that player first.';
    }
    if (this.matches().some((m) => m.homeId === teamId || m.awayId === teamId)) {
      return 'This team has matches. Delete its matches first.';
    }
    return null;
  }

  // ---- Matches (organiser only) ----

  /** Adds a fixture and returns its id. */
  async addMatch(details: MatchDetails): Promise<string> {
    return (await this.send<Match>('POST', 'matches', details, ['matches'])).id;
  }

  /** Changes the teams, time or venue. The score stays. */
  async updateMatch(id: string, details: MatchDetails): Promise<void> {
    await this.send('PUT', `matches/${enc(id)}`, details, ['matches']);
  }

  /** Saves the status and set scores. The API refuses a score that cannot happen. */
  async setScore(id: string, status: MatchStatus, sets: SetScore[]): Promise<void> {
    await this.send('PUT', `matches/${enc(id)}/score`, { status, sets }, ['matches']);
  }

  async deleteMatch(id: string): Promise<void> {
    await this.send('DELETE', `matches/${enc(id)}`, null, ['matches']);
  }

  /** Deletes a team. Its players go back to the auction pool. Throws if it cannot be deleted. */
  async deleteTeam(teamId: string): Promise<void> {
    const reason = this.cannotDeleteTeam(teamId);
    if (reason) throw new Error(reason);
    await this.send('DELETE', `teams/${enc(teamId)}`, null, ['teams', 'players', 'auction'], true);
  }

  /** Why the player cannot be deleted, or null when they can. */
  cannotDeletePlayer(_playerId: string): string | null {
    return null;
  }

  /** Deletes a player, their sale (the team gets the money back) and their entries. */
  async deletePlayer(playerId: string): Promise<void> {
    await this.send(
      'DELETE',
      `players/${enc(playerId)}`,
      null,
      ['players', 'teams', 'entries', 'auction'],
      true,
    );
  }

  // ---- Look-ups ----

  team(id: string): Team | undefined {
    return this.teamsById().get(id);
  }

  match(id: string): Match | undefined {
    return this.matches().find((m) => m.id === id);
  }

  squad(teamId: string): Player[] {
    return this.players().filter((p) => p.teamId === teamId);
  }

  captain(team: Team): Player | undefined {
    return this.players().find((p) => p.id === team.captainId);
  }
}

function enc(id: string): string {
  return encodeURIComponent(id);
}

/** Today as "2026-12-16" in local time. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** What the organiser fills in for a fixture. dateTime is local time, "2026-12-20T16:00". */
export interface MatchDetails {
  homeId: string;
  awayId: string;
  dateTime: string;
  venue: string;
}
