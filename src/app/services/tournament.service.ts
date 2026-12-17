import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { forkJoin } from 'rxjs';
import { API_URL } from '../api.config';
import { Match, Player, Rule, Team, Tournament, TournamentData } from '../models/models';
import { AuctionSettings, cannotBid, nextBid } from './auction-rules';
import { Cloud } from './cloud';
import {
  EMPTY_REGISTRATIONS,
  JoinedCaptain,
  Registrations,
  Sale,
  TournamentEntry,
  normaliseRegistrations,
} from './registrations';
import { calculateStandings, findDataProblems } from './standings';

export type { Sale } from './registrations';

const STORAGE_KEY = 'volley-registrations';

export type NewTeam = Omit<Team, 'id'>;
export type NewPlayer = Pick<Player, 'name' | 'position' | 'photo' | 'jerseyNo'>;
export type NewTournament = Omit<TournamentEntry, 'id'>;

/**
 * The only place that knows where the data comes from: the API's JSON files, plus what is entered in
 * the app. That is saved in Firebase when firebase.config.ts is filled in, else in this browser.
 */
@Injectable({ providedIn: 'root' })
export class TournamentService {
  private readonly http = inject(HttpClient);
  private readonly cloud = inject(Cloud);
  private readonly files = signal<TournamentData | null>(null);
  private readonly registered = signal<Registrations>(
    this.cloud.enabled ? EMPTY_REGISTRATIONS : readRegistrations(),
  );
  /** Online only: true once the first copy of the data has arrived from Firebase. */
  private readonly cloudReady = signal(false);
  private stopWatching?: Promise<() => void>;

  /** True when data is shared through Firebase. */
  readonly online = this.cloud.enabled;
  /** Online, organiser only: true once the phone numbers have arrived, so saving keeps them. */
  private readonly privateReady = signal(false);
  /** Who may register, delete, create tournaments and run the auction: the admin only. */
  readonly canEdit = computed(
    () => this.cloud.organiser() && (!this.online || this.privateReady()),
  );
  /** Set when a change could not be saved online. */
  readonly syncError = signal('');

  /** The JSON files plus everything registered in the app. */
  private readonly data = computed<TournamentData | null>(() => {
    const files = this.files();
    if (!files) return null;
    const reg = this.registered();
    return {
      ...files,
      teams: [...files.teams, ...reg.teams].map((t) =>
        t.id in reg.captains ? { ...t, captainId: reg.captains[t.id] || undefined } : t,
      ),
      players: [...files.players, ...reg.players].map((p) =>
        reg.sales[p.id] ? { ...p, ...reg.sales[p.id] } : p,
      ),
    };
  });

  readonly auction = computed(() => this.registered().auction);
  readonly joined = computed(() => this.registered().joined);
  /** Teams' bidder numbers. Online, only the organiser has these. */
  readonly bidders = computed(() => this.registered().bidders);
  readonly tournaments = computed(() =>
    [...this.registered().tournaments].sort((a, b) => a.startDate.localeCompare(b.startDate)),
  );
  /** Online: the player id registered with the logged-in number, looked up in Firebase. */
  private readonly onlinePlayerId = signal<string | null>(null);
  /** The registered player who is logged in, if the logged-in number belongs to one. */
  readonly me = computed(() => {
    const user = this.cloud.user();
    if (!user) return undefined;
    if (!this.online) return this.playerWithMobile(user.phone);
    const id = this.onlinePlayerId();
    return id ? this.players().find((p) => p.id === id) : undefined;
  });

  /** Tournaments starting today or later. */
  readonly upcomingTournaments = computed(() =>
    this.tournaments().filter((t) => t.startDate >= today()),
  );

  constructor() {
    if (!this.online) return;
    // Find which player the logged-in number belongs to (only they and the admin may see it).
    effect(() => {
      const user = this.cloud.user();
      untracked(() => {
        this.onlinePlayerId.set(null);
        if (user) this.cloud.playerIdFor(user.phone).then((id) => this.onlinePlayerId.set(id));
      });
    });
    // The organiser also gets the private data (phone numbers); nobody else can read it.
    let stop: Promise<() => void> | undefined;
    effect(() => {
      const organiser = this.cloud.organiser();
      untracked(() => {
        stop?.then((s) => s());
        stop = undefined;
        this.privateReady.set(false);
        this.registered.update((r) => ({ ...r, contacts: {}, bidders: {} }));
        if (!organiser) return;
        stop = this.cloud.watchPrivate((priv) => {
          this.registered.update((r) => ({ ...r, ...priv }));
          this.privateReady.set(true);
        });
      });
    });
  }

  readonly status = signal<'loading' | 'ready' | 'error'>('loading');

  readonly tournament = computed(() => this.data()?.tournament);
  readonly teams = computed(() => this.data()?.teams ?? []);
  readonly players = computed(() => this.data()?.players ?? []);
  readonly rules = computed(() => this.data()?.rules ?? []);
  readonly matches = computed(() =>
    [...(this.data()?.matches ?? [])].sort((a, b) => a.dateTime.localeCompare(b.dateTime)),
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

  private readonly teamsById = computed(() => new Map(this.teams().map((t) => [t.id, t])));

  load(): void {
    this.status.set('loading');
    if (this.online && !this.stopWatching) {
      this.stopWatching = this.cloud.watchRegistrations(
        (reg) => {
          // Keep the private part, which comes from its own document.
          const { contacts, bidders } = this.registered();
          this.registered.set({ ...reg, contacts, bidders });
          this.cloudReady.set(true);
          this.markReady();
        },
        (err) => {
          console.error(err);
          this.status.set('error');
          this.stopWatching = undefined;
        },
      );
    }
    forkJoin({
      tournament: this.http.get<Tournament>(`${API_URL}/tournament`),
      teams: this.http.get<Team[]>(`${API_URL}/teams`),
      players: this.http.get<Player[]>(`${API_URL}/players`),
      matches: this.http.get<Match[]>(`${API_URL}/matches`),
      rules: this.http.get<Rule[]>(`${API_URL}/rules`),
    }).subscribe({
      next: (data) => {
        this.files.set(data);
        this.markReady();
      },
      error: (err) => {
        console.error(err);
        this.status.set('error');
      },
    });
  }

  private markReady(): void {
    if (!this.files() || (this.online && !this.cloudReady())) return;
    if (this.status() !== 'ready') {
      findDataProblems(this.data()!).forEach((p) => console.warn('[data]', p));
    }
    this.status.set('ready');
  }

  /** Registers a team and returns its new id. Throws if the browser cannot save it. */
  addTeam(team: NewTeam): string {
    const taken = this.teams().map((t) => t.id);
    const id = uniqueId(slug(team.shortName || team.name) || 'team', taken);
    const reg = this.registered();
    this.save({ ...reg, teams: [...reg.teams, { ...team, id }] });
    return id;
  }

  /**
   * Registers a player with no team. The team is set later at the auction.
   * mobile is in international form (+919876543210); see normalisePhone().
   */
  addPlayer(player: NewPlayer, mobile: string): string {
    const taken = this.players().map((p) => p.id);
    const id = uniqueId('p' + (taken.length + 1), taken);
    const reg = this.registered();
    this.save({
      ...reg,
      players: [...reg.players, { ...player, id, teamId: '' }],
      contacts: { ...reg.contacts, [id]: mobile },
    });
    return id;
  }

  /**
   * The player id registered with the logged-in number, or null when there is none (or
   * nobody is logged in). Online this asks Firebase, so it is async.
   */
  async myPlayerId(): Promise<string | null> {
    const user = this.cloud.user();
    if (!user) return null;
    if (!this.online) return this.playerWithMobile(user.phone)?.id ?? null;
    const id = await this.cloud.playerIdFor(user.phone);
    this.onlinePlayerId.set(id);
    return id;
  }

  /**
   * A logged-in person who is not a player yet registers themselves, with the number they
   * logged in with. Returns the new player id.
   */
  async registerMe(player: NewPlayer): Promise<string> {
    const user = this.cloud.user();
    if (!user) throw new Error('Log in first.');
    if (await this.myPlayerId()) throw new Error('This number is already registered.');
    // The id comes from the number, so two people registering at once cannot clash.
    const id = uniqueId(
      'm' + user.phone.slice(-10),
      this.players().map((p) => p.id),
    );
    if (this.online) {
      await this.cloud.registerSelf(id, player, user.phone);
      this.onlinePlayerId.set(id);
      return id;
    }
    const reg = this.registered();
    this.saveLocal({
      ...reg,
      players: [...reg.players, { ...player, id, teamId: '' }],
      contacts: { ...reg.contacts, [id]: user.phone },
    });
    return id;
  }

  /** The player's mobile number. Online, only the organiser has these. */
  mobileOf(playerId: string): string | undefined {
    return this.registered().contacts[playerId];
  }

  /** The player already registered with this number, if any. */
  playerWithMobile(mobile: string): Player | undefined {
    const id = Object.keys(this.registered().contacts).find(
      (pid) => this.registered().contacts[pid] === mobile,
    );
    return id ? this.players().find((p) => p.id === id) : undefined;
  }

  /** Online room: the mobile number allowed to bid for the team, or '' for none. */
  setBidder(teamId: string, mobile: string): void {
    const reg = this.registered();
    const { [teamId]: _, ...bidders } = reg.bidders;
    // One number bids for one team only.
    for (const [t, m] of Object.entries(bidders)) if (m === mobile) delete bidders[t];
    this.save({ ...reg, bidders: mobile ? { ...bidders, [teamId]: mobile } : bidders });
  }

  addTournament(t: NewTournament): string {
    const reg = this.registered();
    const id = uniqueId(
      slug(t.name) || 'tournament',
      reg.tournaments.map((x) => x.id),
    );
    this.save({ ...reg, tournaments: [...reg.tournaments, { ...t, id }] });
    return id;
  }

  /** Deletes a tournament and the list of players who joined it. */
  deleteTournament(id: string): void {
    const reg = this.registered();
    const { [id]: _, ...entries } = reg.entries;
    this.save({ ...reg, tournaments: reg.tournaments.filter((t) => t.id !== id), entries });
  }

  /** Players who joined the tournament, in joining order. */
  entrants(tournamentId: string): Player[] {
    const ids = this.registered().entries[tournamentId] ?? [];
    return ids.map((id) => this.players().find((p) => p.id === id)).filter((p): p is Player => !!p);
  }

  /** True when the logged-in player has joined the tournament. */
  hasJoined(tournamentId: string): boolean {
    const me = this.me();
    return !!me && (this.registered().entries[tournamentId] ?? []).includes(me.id);
  }

  /** The logged-in player joins the tournament. Throws if nobody, or no player, is logged in. */
  async joinTournament(tournamentId: string): Promise<void> {
    const me = this.me();
    if (!me) throw new Error('Only a logged-in registered player can join.');
    if (this.hasJoined(tournamentId)) return;
    if (this.online) return this.cloud.joinTournament(tournamentId, me.id);
    const reg = this.registered();
    const ids = reg.entries[tournamentId] ?? [];
    this.saveLocal({ ...reg, entries: { ...reg.entries, [tournamentId]: [...ids, me.id] } });
  }

  async leaveTournament(tournamentId: string): Promise<void> {
    const me = this.me();
    if (!me) return;
    if (this.online) return this.cloud.leaveTournament(tournamentId, me.id);
    const reg = this.registered();
    const ids = (reg.entries[tournamentId] ?? []).filter((id) => id !== me.id);
    this.saveLocal({ ...reg, entries: { ...reg.entries, [tournamentId]: ids } });
  }

  /** Changes the auction rules. */
  setAuctionSettings(settings: AuctionSettings): void {
    const reg = this.registered();
    this.save({ ...reg, auction: { ...reg.auction, settings } });
  }

  /** Puts a player up for auction. Ignored while another player is up. */
  startLot(playerId: string): void {
    const reg = this.registered();
    if (reg.auction.lot) return;
    const unsold = reg.auction.unsold.filter((id) => id !== playerId);
    this.save({ ...reg, auction: { ...reg.auction, unsold, lot: { playerId, bids: [] } } });
  }

  /** The team bids the next amount. Ignored when the rules do not allow it. */
  placeBid(teamId: string): void {
    const reg = this.registered();
    const { lot, settings } = reg.auction;
    if (!lot || cannotBid(teamId, lot, this.players(), settings)) return;
    const bids = [...lot.bids, { teamId, amount: nextBid(lot, settings) }];
    this.save({ ...reg, auction: { ...reg.auction, lot: { ...lot, bids } } });
  }

  undoBid(): void {
    const reg = this.registered();
    const lot = reg.auction.lot;
    if (!lot?.bids.length) return;
    const bids = lot.bids.slice(0, -1);
    this.save({ ...reg, auction: { ...reg.auction, lot: { ...lot, bids } } });
  }

  /** Sells the player up for auction to the highest bidder. */
  sellLot(): void {
    const reg = this.registered();
    const lot = reg.auction.lot;
    const top = lot?.bids.at(-1);
    if (!lot || !top) return;
    const player = this.players().find((p) => p.id === lot.playerId);
    const sale: Sale = { teamId: top.teamId, soldPrice: top.amount };
    if (player?.jerseyNo != null) sale.jerseyNo = player.jerseyNo;
    this.save({
      ...reg,
      sales: { ...reg.sales, [lot.playerId]: sale },
      auction: { ...reg.auction, lot: null },
    });
  }

  /** No team wanted the player: move them to the unsold list. */
  unsoldLot(): void {
    const reg = this.registered();
    const lot = reg.auction.lot;
    if (!lot) return;
    const unsold = [...reg.auction.unsold, lot.playerId];
    this.save({ ...reg, auction: { ...reg.auction, lot: null, unsold } });
  }

  /** Takes the player off the block without a result, back into the pool. */
  cancelLot(): void {
    const reg = this.registered();
    this.save({ ...reg, auction: { ...reg.auction, lot: null } });
  }

  /** Puts a player straight into a team, outside the bidding. */
  sell(playerId: string, sale: Sale): void {
    const reg = this.registered();
    this.save({ ...reg, sales: { ...reg.sales, [playerId]: sale } });
  }

  /** Undoes a sale: the player goes back to the pool and the team gets the money back. */
  release(playerId: string): void {
    const reg = this.registered();
    const { [playerId]: _, ...sales } = reg.sales;
    // A player from players.json may already have a team there: override it with none.
    const fromFile = this.files()?.players.find((p) => p.id === playerId);
    if (fromFile?.teamId) sales[playerId] = { teamId: '' };
    this.save({ ...reg, sales, captains: withoutCaptain(reg.captains, playerId, this.teams()) });
  }

  /** Makes the player captain of their team. */
  setCaptain(teamId: string, playerId: string): void {
    const reg = this.registered();
    this.save({ ...reg, captains: { ...reg.captains, [teamId]: playerId } });
  }

  /**
   * Why the team cannot be deleted, or null when it can. Teams from teams.json are
   * removed by editing that file.
   */
  cannotDeleteTeam(teamId: string): string | null {
    if (!this.registered().teams.some((t) => t.id === teamId)) {
      return 'This team comes from teams.json in the API (App_Data folder). Remove it from that file instead.';
    }
    if (this.auction().lot?.bids.some((b) => b.teamId === teamId)) {
      return 'This team has bid on the player up for auction. Finish that player first.';
    }
    if (this.matches().some((m) => m.homeId === teamId || m.awayId === teamId)) {
      return 'This team has matches. Remove them from matches.json in the API (App_Data folder) first.';
    }
    return null;
  }

  /** Deletes a team. Its players go back to the auction pool. Throws if it cannot be deleted. */
  deleteTeam(teamId: string): void {
    const reason = this.cannotDeleteTeam(teamId);
    if (reason) throw new Error(reason);
    const reg = this.registered();
    const sales = Object.fromEntries(
      Object.entries(reg.sales).filter(([, sale]) => sale.teamId !== teamId),
    );
    const { [teamId]: _, ...captains } = reg.captains;
    const { [teamId]: _b, ...bidders } = reg.bidders;
    this.save({
      ...reg,
      teams: reg.teams.filter((t) => t.id !== teamId),
      sales,
      captains,
      bidders,
    });
  }

  /** Why the player cannot be deleted, or null when they can. */
  cannotDeletePlayer(playerId: string): string | null {
    return this.registered().players.some((p) => p.id === playerId)
      ? null
      : 'This player comes from players.json in the API (App_Data folder). Remove them from that file instead.';
  }

  /** Deletes a player, and their sale (the team gets the money back). Throws if not allowed. */
  deletePlayer(playerId: string): void {
    const reason = this.cannotDeletePlayer(playerId);
    if (reason) throw new Error(reason);
    const reg = this.registered();
    const { [playerId]: _, ...sales } = reg.sales;
    const { lot, unsold } = reg.auction;
    this.save({
      ...reg,
      players: reg.players.filter((p) => p.id !== playerId),
      contacts: Object.fromEntries(Object.entries(reg.contacts).filter(([id]) => id !== playerId)),
      entries: Object.fromEntries(
        Object.entries(reg.entries).map(([t, ids]) => [t, ids.filter((id) => id !== playerId)]),
      ),
      sales,
      captains: withoutCaptain(reg.captains, playerId, this.teams()),
      auction: {
        ...reg.auction,
        lot: lot?.playerId === playerId ? null : lot,
        unsold: unsold.filter((id) => id !== playerId),
      },
    });
  }

  /** Online room: shows (or with null, removes) a captain in the list of who has joined. */
  setJoined(uid: string, captain: JoinedCaptain | null): void {
    const reg = this.registered();
    const { [uid]: _, ...joined } = reg.joined;
    this.save({ ...reg, joined: captain ? { ...joined, [uid]: captain } : joined });
  }

  /** Online only: the teams and players saved in this browser before going online. */
  localData(): Registrations | null {
    if (!this.online) return null;
    const local = readRegistrations();
    return local.teams.length || local.players.length ? local : null;
  }

  /** Online only: copies this browser's teams, players and auction results to Firebase. */
  importLocal(): void {
    const local = this.localData();
    if (!local) return;
    // A half-finished bid from offline would confuse the room, so it is dropped.
    this.save({ ...local, auction: { ...local.auction, lot: null }, joined: {} });
  }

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

  private save(reg: Registrations): void {
    if (this.online) {
      // Saving before the private data has loaded would wipe the phone numbers.
      if (!this.canEdit()) throw new Error('Only the logged-in organiser can make changes.');
      // Show the change at once. If Firebase refuses it, its next update puts the old data back.
      const prev = this.registered();
      this.registered.set(reg);
      this.syncError.set('');
      this.cloud.save(prev, reg).catch((err) => {
        console.error(err);
        this.syncError.set(
          'A change was not saved. Check the internet connection and that you are signed in as the organiser.',
        );
      });
      return;
    }
    this.saveLocal(reg);
  }

  /** Offline: saves in this browser. Players' own joins use this directly, without admin rights. */
  private saveLocal(reg: Registrations): void {
    // setItem throws when storage is full (e.g. many photos), before anything changes.
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reg));
    this.registered.set(reg);
  }
}

/** Today as "2026-12-16" in local time. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readRegistrations(): Registrations {
  try {
    return normaliseRegistrations(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return EMPTY_REGISTRATIONS;
  }
}

/** Copy of the captains map in which playerId captains no team ('' clears a captain set in teams.json). */
function withoutCaptain(
  captains: Record<string, string>,
  playerId: string,
  teams: Team[],
): Record<string, string> {
  const next = { ...captains };
  for (const t of teams) if (t.captainId === playerId) next[t.id] = '';
  return next;
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function uniqueId(base: string, taken: string[]): string {
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}
