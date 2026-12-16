import { Injectable, computed, signal } from '@angular/core';
import type { Auth, ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { ADMIN_PHONES } from '../admins';
import { TOURNAMENT_ID, firebaseConfig } from '../firebase.config';
import { Player, Team } from '../models/models';
import { PRIVATE_KEYS, Registrations, normaliseRegistrations } from './registrations';

/** A captain in the online room. Firestore rules check their number is their team's bidder. */
export interface Member {
  uid: string;
  teamId: string;
  name: string;
  phone: string;
}

/** A bid sent from a captain's phone. The organiser's app accepts or drops it. */
export interface BidRequest {
  id: string;
  uid: string;
  teamId: string;
  playerId: string;
  amount: number;
}

export interface CloudUser {
  uid: string;
  /** "+919876543210" */
  phone: string;
  /** The number is in ADMIN_PHONES (src/app/admins.ts). */
  organiser: boolean;
}

export type PrivateData = Pick<Registrations, (typeof PRIVATE_KEYS)[number]>;

type Sdk = {
  db: Firestore;
  auth: Auth;
  fs: typeof import('firebase/firestore');
  au: typeof import('firebase/auth');
};

/**
 * Everything that talks to Firebase. The SDK is only downloaded when firebaseConfig is set,
 * so the offline app stays small.
 *
 * Layout in Firestore:
 * Under tournaments/{TOURNAMENT_ID}:
 *   (the document itself)          sales, captains, auction, joined, tournaments   public
 *   teams/{id}, players/{id}                                                       public
 *   private/data                   contacts, bidders (phone numbers)              organiser
 *   phones/{phone}                 { playerId }   so a player can find themselves
 *   bidders/{phone}                { teamId }     so a captain can find their team
 *   entries/{tournament}__{player} players who joined a tournament (the player writes it)
 *   members/{uid}                  captains in the auction room
 *   bids/{id}                      bids from captains, taken by the organiser's screen
 */
@Injectable({ providedIn: 'root' })
export class Cloud {
  readonly enabled = firebaseConfig !== null;
  /** undefined until Firebase says who is signed in (and whether they are the organiser). */
  readonly user = signal<CloudUser | null | undefined>(
    this.enabled ? undefined : readOfflineLogin(),
  );
  readonly organiser = computed(() => !!this.user()?.organiser);
  private sdkPromise?: Promise<Sdk>;
  private confirmation?: ConfirmationResult;
  private verifier?: RecaptchaVerifier;

  private sdk(): Promise<Sdk> {
    if (!firebaseConfig) return Promise.reject(new Error('Firebase is not set up'));
    this.sdkPromise ??= (async () => {
      const [{ initializeApp }, fs, au] = await Promise.all([
        import('firebase/app'),
        import('firebase/firestore'),
        import('firebase/auth'),
      ]);
      const app = initializeApp(firebaseConfig);
      const db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true });
      const auth = au.getAuth(app);
      // Stay logged in only while this tab is open.
      await au.setPersistence(auth, au.browserSessionPersistence);
      au.onAuthStateChanged(auth, (u) => {
        if (!u?.phoneNumber) return this.user.set(null);
        this.user.set({
          uid: u.uid,
          phone: u.phoneNumber,
          organiser: ADMIN_PHONES.includes(u.phoneNumber),
        });
      });
      return { db, auth, fs, au };
    })();
    return this.sdkPromise;
  }

  /** Starts Firebase so the signed-in user is known. */
  start(): void {
    if (this.enabled) this.sdk().catch((e) => console.error(e));
  }

  // ---- Sign in with mobile number ----

  /**
   * Sends the SMS code. buttonId is the "Send code" button: Firebase attaches its invisible
   * robot check (reCAPTCHA) to it.
   */
  async sendCode(phone: string, buttonId: string): Promise<void> {
    const { auth, au } = await this.sdk();
    this.verifier?.clear();
    this.verifier = new au.RecaptchaVerifier(auth, buttonId, { size: 'invisible' });
    this.confirmation = await au.signInWithPhoneNumber(auth, phone, this.verifier);
  }

  async confirmCode(code: string): Promise<void> {
    if (!this.confirmation) throw new Error('Send the code first');
    const { user } = await this.confirmation.confirm(code);
    this.confirmation = undefined;
    // Set it now rather than waiting for Firebase's sign-in event, so the next page knows.
    if (user.phoneNumber) {
      this.user.set({
        uid: user.uid,
        phone: user.phoneNumber,
        organiser: ADMIN_PHONES.includes(user.phoneNumber),
      });
    }
  }

  async signOut(): Promise<void> {
    if (!this.enabled) {
      sessionStorage.removeItem(OFFLINE_LOGIN_KEY);
      this.user.set(null);
      return;
    }
    const { auth, au } = await this.sdk();
    await au.signOut(auth);
  }

  /**
   * Offline only, until SMS login is set up: remembers the number in this browser tab, without
   * checking it. Anyone who types the admin number becomes admin on this device.
   */
  loginOffline(phone: string): void {
    if (this.enabled) throw new Error('Use SMS login when online');
    sessionStorage.setItem(OFFLINE_LOGIN_KEY, phone);
    this.user.set(offlineUser(phone));
  }

  /** The player registered with this number, if the rules let this user see it. */
  async playerIdFor(phone: string): Promise<string | null> {
    return this.readIndex('phones', phone, 'playerId');
  }

  /** The team this number may bid for, if any. */
  async bidderTeamFor(phone: string): Promise<string | null> {
    return this.readIndex('bidders', phone, 'teamId');
  }

  private async readIndex(name: string, phone: string, field: string): Promise<string | null> {
    const { db, fs } = await this.sdk();
    try {
      const snap = await fs.getDoc(fs.doc(db, 'tournaments', TOURNAMENT_ID, name, phone));
      return (snap.data()?.[field] as string) ?? null;
    } catch {
      return null;
    }
  }

  // ---- Shared tournament data ----

  /** Calls back with the public data each time anything changes. Returns a stop function. */
  async watchRegistrations(
    onData: (reg: Registrations) => void,
    onError: (e: Error) => void,
  ): Promise<() => void> {
    const { db, fs } = await this.sdk();
    const root = fs.doc(db, 'tournaments', TOURNAMENT_ID);
    let teams: Team[] | null = null;
    let players: Player[] | null = null;
    let rest: Partial<Registrations> | null = null;
    let entries: Record<string, string[]> | null = null;
    const emit = () => {
      if (teams && players && rest && entries) {
        onData(normaliseRegistrations({ ...rest, teams, players, entries }));
      }
    };
    const byOrder = <T>(snap: { docs: { data(): unknown }[] }) =>
      snap.docs
        .map((d) => d.data() as T & { order?: number })
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map(({ order: _, ...item }) => item as unknown as T);
    const stops = [
      fs.onSnapshot(
        root,
        (s) => ((rest = (s.data() as Partial<Registrations>) ?? {}), emit()),
        onError,
      ),
      fs.onSnapshot(
        fs.collection(root, 'teams'),
        (s) => ((teams = byOrder<Team>(s)), emit()),
        onError,
      ),
      fs.onSnapshot(
        fs.collection(root, 'players'),
        (s) => ((players = byOrder<Player>(s)), emit()),
        onError,
      ),
      fs.onSnapshot(
        fs.query(fs.collection(root, 'entries'), fs.orderBy('at')),
        (s) => {
          const map: Record<string, string[]> = {};
          for (const d of s.docs) {
            const { tournamentId, playerId } = d.data() as {
              tournamentId: string;
              playerId: string;
            };
            (map[tournamentId] ??= []).push(playerId);
          }
          entries = map;
          emit();
        },
        onError,
      ),
    ];
    return () => stops.forEach((stop) => stop());
  }

  /**
   * Organiser only: the phone numbers. Players who registered themselves are only in the
   * phones look-up, so their numbers are merged in from there.
   */
  async watchPrivate(onData: (data: PrivateData) => void): Promise<() => void> {
    const { db, fs } = await this.sdk();
    let priv: PrivateData | null = null;
    let fromLookup: Record<string, string> | null = null;
    const emit = () => {
      if (priv && fromLookup) {
        onData({ contacts: { ...fromLookup, ...priv.contacts }, bidders: priv.bidders });
      }
    };
    const stops = [
      fs.onSnapshot(
        fs.doc(db, 'tournaments', TOURNAMENT_ID, 'private', 'data'),
        (s) => {
          const d = (s.data() ?? {}) as Partial<PrivateData>;
          priv = { contacts: d.contacts ?? {}, bidders: d.bidders ?? {} };
          emit();
        },
        (e) => console.error(e),
      ),
      fs.onSnapshot(
        fs.collection(db, 'tournaments', TOURNAMENT_ID, 'phones'),
        (s) => {
          fromLookup = Object.fromEntries(
            s.docs.map((d) => [(d.data() as { playerId: string }).playerId, d.id]),
          );
          emit();
        },
        (e) => console.error(e),
      ),
    ];
    return () => stops.forEach((stop) => stop());
  }

  /** Writes what changed between two versions of the data, all at once. Organiser only. */
  async save(prev: Registrations, next: Registrations): Promise<void> {
    const { db, fs } = await this.sdk();
    const root = fs.doc(db, 'tournaments', TOURNAMENT_ID);
    const batch = fs.writeBatch(db);
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

    // "order" keeps the list in registration order, since Firestore returns documents by id.
    const lists: [string, { id: string }[], { id: string }[]][] = [
      ['teams', prev.teams, next.teams],
      ['players', prev.players, next.players],
    ];
    for (const [name, before, after] of lists) {
      const old = new Map(before.map((x, order) => [x.id, { ...x, order }]));
      after.forEach((item, order) => {
        const value = { ...item, order };
        if (!same(old.get(item.id), value)) batch.set(fs.doc(root, name, item.id), value);
        old.delete(item.id);
      });
      for (const id of old.keys()) batch.delete(fs.doc(root, name, id));
    }

    const publicPart = (r: Registrations) => {
      const { teams: _t, players: _p, contacts: _c, bidders: _b, entries: _e, ...rest } = r;
      return rest;
    };
    if (!same(publicPart(prev), publicPart(next))) batch.set(root, publicPart(next));

    // Entries are one document each, so a player can add their own.
    const pairs = (e: Record<string, string[]>) =>
      new Set(Object.entries(e).flatMap(([t, ids]) => ids.map((id) => entryId(t, id))));
    const [entriesBefore, entriesAfter] = [pairs(prev.entries), pairs(next.entries)];
    for (const id of entriesBefore) {
      if (!entriesAfter.has(id)) batch.delete(fs.doc(root, 'entries', id));
    }
    for (const id of entriesAfter) {
      if (!entriesBefore.has(id)) {
        const [tournamentId, playerId] = id.split('__');
        batch.set(fs.doc(root, 'entries', id), {
          tournamentId,
          playerId,
          at: fs.serverTimestamp(),
        });
      }
    }

    if (!same(prev.contacts, next.contacts) || !same(prev.bidders, next.bidders)) {
      batch.set(fs.doc(root, 'private', 'data'), {
        contacts: next.contacts,
        bidders: next.bidders,
      });
      // Look-ups by phone number, so players and captains can find themselves.
      syncIndex(prev.contacts, next.contacts, (phone, id) =>
        id
          ? batch.set(fs.doc(root, 'phones', phone), { playerId: id })
          : batch.delete(fs.doc(root, 'phones', phone)),
      );
      syncIndex(prev.bidders, next.bidders, (phone, id) =>
        id
          ? batch.set(fs.doc(root, 'bidders', phone), { teamId: id })
          : batch.delete(fs.doc(root, 'bidders', phone)),
      );
    }
    await batch.commit();
  }

  // ---- Players registering themselves ----

  /**
   * Creates the logged-in person's own player record and the look-up from their number.
   * The rules only allow this for their own number, once, and with no team or price.
   */
  async registerSelf(
    playerId: string,
    player: Omit<Player, 'id' | 'teamId'>,
    phone: string,
  ): Promise<void> {
    const { db, fs } = await this.sdk();
    const root = fs.doc(db, 'tournaments', TOURNAMENT_ID);
    const batch = fs.writeBatch(db);
    batch.set(fs.doc(root, 'phones', phone), { playerId });
    // Sorted after the players the admin registered, in the order people sign up.
    batch.set(fs.doc(root, 'players', playerId), {
      ...player,
      id: playerId,
      teamId: '',
      order: Date.now(),
    });
    await batch.commit();
  }

  // ---- Tournament entries (players) ----

  /** A logged-in player joins a tournament. The rules check the player is them. */
  async joinTournament(tournamentId: string, playerId: string): Promise<void> {
    const { db, fs } = await this.sdk();
    await fs.setDoc(
      fs.doc(db, 'tournaments', TOURNAMENT_ID, 'entries', entryId(tournamentId, playerId)),
      { tournamentId, playerId, at: fs.serverTimestamp() },
    );
  }

  async leaveTournament(tournamentId: string, playerId: string): Promise<void> {
    const { db, fs } = await this.sdk();
    await fs.deleteDoc(
      fs.doc(db, 'tournaments', TOURNAMENT_ID, 'entries', entryId(tournamentId, playerId)),
    );
  }

  // ---- Auction room ----

  /** Organiser: who is in the room. */
  async watchMembers(onData: (members: Member[]) => void): Promise<() => void> {
    const { db, fs } = await this.sdk();
    return fs.onSnapshot(
      fs.collection(db, 'tournaments', TOURNAMENT_ID, 'members'),
      (s) => onData(s.docs.map((d) => ({ ...(d.data() as Omit<Member, 'uid'>), uid: d.id }))),
      (e) => console.error(e),
    );
  }

  /** Captain: whether they are still in the room (the organiser can remove them). */
  async watchMembership(uid: string, onData: (m: Member | null) => void): Promise<() => void> {
    const { db, fs } = await this.sdk();
    return fs.onSnapshot(
      fs.doc(db, 'tournaments', TOURNAMENT_ID, 'members', uid),
      (s) => onData(s.exists() ? { ...(s.data() as Omit<Member, 'uid'>), uid } : null),
      (e) => console.error(e),
    );
  }

  /** Captain enters the room. The rules refuse it unless the number is the team's bidder. */
  async joinRoom(member: Member): Promise<void> {
    const { db, fs } = await this.sdk();
    const { uid, ...data } = member;
    await fs.setDoc(fs.doc(db, 'tournaments', TOURNAMENT_ID, 'members', uid), data);
  }

  /** Captain leaves, or the organiser removes them. */
  async removeMember(uid: string): Promise<void> {
    const { db, fs } = await this.sdk();
    await fs.deleteDoc(fs.doc(db, 'tournaments', TOURNAMENT_ID, 'members', uid));
  }

  /** Bids in the order the server received them. */
  async watchBids(onData: (bids: BidRequest[]) => void): Promise<() => void> {
    const { db, fs } = await this.sdk();
    const q = fs.query(fs.collection(db, 'tournaments', TOURNAMENT_ID, 'bids'), fs.orderBy('at'));
    return fs.onSnapshot(
      q,
      (s) => onData(s.docs.map((d) => ({ ...(d.data() as Omit<BidRequest, 'id'>), id: d.id }))),
      (e) => console.error(e),
    );
  }

  async deleteBid(id: string): Promise<void> {
    const { db, fs } = await this.sdk();
    await fs.deleteDoc(fs.doc(db, 'tournaments', TOURNAMENT_ID, 'bids', id));
  }

  /** Sends a bid. amount is the bid the captain saw, so a bid made late is dropped, not raised. */
  async sendBid(uid: string, teamId: string, playerId: string, amount: number): Promise<void> {
    const { db, fs } = await this.sdk();
    await fs.addDoc(fs.collection(db, 'tournaments', TOURNAMENT_ID, 'bids'), {
      uid,
      teamId,
      playerId,
      amount,
      at: fs.serverTimestamp(),
    });
  }
}

/**
 * Calls write(phone, id) for each phone whose owner changed, and write(phone, null) for
 * numbers no longer used. byId maps an id (player or team) to a phone number.
 */
function syncIndex(
  before: Record<string, string>,
  after: Record<string, string>,
  write: (phone: string, id: string | null) => void,
): void {
  const invert = (m: Record<string, string>) =>
    new Map(Object.entries(m).map(([id, phone]) => [phone, id]));
  const old = invert(before);
  const now = invert(after);
  for (const [phone, id] of now) if (old.get(phone) !== id) write(phone, id);
  for (const phone of old.keys()) if (!now.has(phone)) write(phone, null);
}

const OFFLINE_LOGIN_KEY = 'volley-login';

/** One document per player per tournament. Ids never contain "__". */
function entryId(tournamentId: string, playerId: string): string {
  return `${tournamentId}__${playerId}`;
}

function offlineUser(phone: string): CloudUser {
  return { uid: 'this-device', phone, organiser: ADMIN_PHONES.includes(phone) };
}

function readOfflineLogin(): CloudUser | null {
  const phone = sessionStorage.getItem(OFFLINE_LOGIN_KEY);
  return phone ? offlineUser(phone) : null;
}
