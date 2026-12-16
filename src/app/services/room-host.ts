import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { nextBid } from './auction-rules';
import { BidRequest, Cloud, Member } from './cloud';
import { TournamentService } from './tournament.service';

/**
 * Runs on the organiser's device while they are signed in. It is the referee of the online
 * room: it keeps the list of captains in the room up to date, and takes their bids one at a
 * time in the order Firebase received them, with the same rules as the auction screen.
 *
 * Captains are recognised by mobile number: the organiser sets each team's bidder number, and
 * the Firestore rules only let that number enter the room and bid for that team.
 */
@Injectable({ providedIn: 'root' })
export class RoomHost {
  private readonly cloud = inject(Cloud);
  private readonly service = inject(TournamentService);

  readonly members = signal<Member[]>([]);
  private stops: Promise<() => void>[] = [];
  private seenBids = new Set<string>();

  constructor() {
    effect(() => {
      const run =
        this.service.canEdit() && this.service.online && this.service.status() === 'ready';
      untracked(() => (run ? this.start() : this.stop()));
    });
    // When the members or the bidder numbers change, bring the room list up to date.
    effect(() => {
      const members = this.members();
      this.service.bidders();
      untracked(() => this.syncRoom(members));
    });
  }

  private start(): void {
    if (this.stops.length) return;
    this.stops = [
      this.cloud.watchMembers((m) => this.members.set(m)),
      this.cloud.watchBids((bids) => this.handleBids(bids)),
    ];
  }

  private stop(): void {
    this.stops.forEach((p) => p.then((stop) => stop()).catch(() => undefined));
    this.stops = [];
    this.members.set([]);
  }

  /** Takes a captain out of the room. They can come back unless their number is changed. */
  async removeCaptain(uid: string): Promise<void> {
    this.service.setJoined(uid, null);
    await this.cloud.removeMember(uid);
  }

  private syncRoom(members: Member[]): void {
    if (!this.stops.length) return;
    const bidders = this.service.bidders();
    const joined = this.service.joined();
    const valid = new Set<string>();

    for (const m of members) {
      if (bidders[m.teamId] !== m.phone) {
        // The team's bidder number was changed: this person may no longer bid.
        this.cloud.removeMember(m.uid).catch(console.error);
        continue;
      }
      valid.add(m.uid);
      const now = joined[m.uid];
      if (now?.teamId !== m.teamId || now?.name !== m.name) {
        this.service.setJoined(m.uid, { teamId: m.teamId, name: m.name });
      }
    }
    for (const uid of Object.keys(joined)) {
      if (!valid.has(uid)) this.service.setJoined(uid, null);
    }
  }

  /**
   * A bid counts only if it is for the player up now, for the exact amount that is next, and
   * from a captain of that team in the room. Late or double taps are dropped. Every bid is
   * then deleted.
   */
  private handleBids(bids: BidRequest[]): void {
    for (const b of bids) {
      if (this.seenBids.has(b.id)) continue;
      this.seenBids.add(b.id);

      const { lot, settings } = this.service.auction();
      const fromCaptain = this.service.joined()[b.uid]?.teamId === b.teamId;
      if (
        lot &&
        fromCaptain &&
        b.playerId === lot.playerId &&
        b.amount === nextBid(lot, settings)
      ) {
        this.service.placeBid(b.teamId); // also checks purse, squad size and highest bidder
      }
      this.cloud.deleteBid(b.id).catch(console.error);
    }
  }
}
