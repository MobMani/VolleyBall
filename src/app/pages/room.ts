import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { cannotBid, nextBid, purseLeft } from '../services/auction-rules';
import { Cloud } from '../services/cloud';
import { formatPhone } from '../services/phone';
import { TournamentService } from '../services/tournament.service';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';

/**
 * The online auction room for team captains. A captain logs in with their mobile number; if the
 * organiser has set it as their team's bidder number, they can enter and bid from their phone.
 */
@Component({
  selector: 'app-room',
  imports: [RouterLink, PageHeader, Picture],
  template: `
    <app-page-header heading="Auction room" [sub]="sub()" />
    <main>
      @if (cloud.organiser()) {
        <div class="card empty">
          <p>You are the organiser. Run the auction from the auction screen.</p>
          <a class="add" routerLink="/auction">Open the auction</a>
        </div>
      } @else if (cloud.user() === null) {
        <div class="card empty">
          <p>Team captains: log in with your mobile number to enter the room.</p>
          <a class="add" routerLink="/login">Log in</a>
        </div>
      } @else if (cloud.user() === undefined) {
        <p role="status">Loading…</p>
      } @else if (!bidderTeam()) {
        <div class="card empty">
          <p>
            {{ phone() }} is not set as a team's bidder. Ask the organiser to add your number to
            your team.
          </p>
        </div>
      } @else if (!member()) {
        <div class="card empty">
          <p>
            You bid for <strong>{{ service.team(bidderTeam()!)?.name ?? 'your team' }}</strong>.
          </p>
          @if (joinError()) {
            <p class="form-error" role="alert">{{ joinError() }}</p>
          }
          <button type="button" class="primary" [disabled]="joining()" (click)="enter()">
            {{ joining() ? 'Entering…' : 'Enter the room' }}
          </button>
        </div>
      } @else if (myTeam(); as team) {
        <div class="card mine">
          <app-picture [src]="team.logo" [alt]="team.name + ' logo'" />
          <div class="grow">
            <strong>{{ team.name }}</strong>
            <span>{{ member()?.name }}, captain</span>
          </div>
          <div class="purse">
            <span class="num">{{ myPurse() }}</span>
            <span>purse left</span>
          </div>
        </div>

        @if (lot(); as l) {
          <section class="card stage" aria-labelledby="up-now">
            <div class="who">
              <app-picture kind="player" [src]="lotPlayer()?.photo" />
              <div>
                <span class="label">Up for auction</span>
                <h2 id="up-now">{{ lotPlayer()?.name ?? 'Player' }}</h2>
                <span class="label">{{ lotPlayer()?.position }}</span>
              </div>
            </div>
            <div class="current" aria-live="polite">
              @if (l.bids.at(-1); as top) {
                <span class="label">Highest bid</span>
                <span class="num amount">{{ top.amount }}</span>
                <strong>{{
                  top.teamId === team.id ? 'Your team' : service.team(top.teamId)?.name
                }}</strong>
              } @else {
                <span class="label">No bids yet. Opening bid</span>
                <span class="num amount">{{ next() }}</span>
              }
            </div>
            <button
              type="button"
              class="bid-now"
              [disabled]="!!reason() || sending()"
              (click)="bid()"
            >
              @if (sending()) {
                Sending bid…
              } @else if (reason() === 'Highest bid') {
                You have the highest bid
              } @else if (reason()) {
                {{ reason() }}
              } @else {
                Bid {{ next() }}
              }
            </button>
            @if (bidError()) {
              <p class="form-error" role="alert">{{ bidError() }}</p>
            }
          </section>
        } @else {
          <div class="card waiting" role="status">
            <p>Waiting for the organiser to call the next player.</p>
          </div>
        }

        <h2>Your squad ({{ mySquad().length }} of {{ settings().maxSquad }})</h2>
        <ul class="card list">
          @for (p of mySquad(); track p.id) {
            <li>
              <span class="grow">{{ p.name }}</span>
              <span class="label">{{ p.position }}</span>
              <strong>{{ p.soldPrice }}</strong>
            </li>
          } @empty {
            <li class="label">No players bought yet.</li>
          }
        </ul>

        <h2>In the room</h2>
        <ul class="card list">
          @for (c of inRoom(); track c.uid) {
            <li>
              <span class="grow">{{ c.name }}</span>
              <span class="label">{{ service.team(c.teamId)?.shortName }}</span>
            </li>
          }
        </ul>
        <button type="button" class="secondary" (click)="leave()">Leave the room</button>
      }
    </main>
  `,
  styles: `
    strong {
      font-weight: 600;
    }
    .label {
      display: block;
      font-size: 14px;
      color: var(--muted);
    }
    .grow {
      flex: 1;
      min-width: 0;
    }
    .mine {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
    }
    .mine app-picture {
      width: 52px;
      height: 52px;
    }
    .mine span {
      display: block;
      font-size: 14px;
      color: var(--muted);
    }
    .purse {
      text-align: right;
    }
    .purse .num {
      font-size: 30px;
      line-height: 1;
      color: var(--ink);
    }
    .stage {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 16px;
      border-top: 6px solid var(--orange);
    }
    .who {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .who app-picture {
      width: 80px;
      height: 80px;
      border-radius: 50%;
    }
    .who h2 {
      font-size: 30px;
      line-height: 1.05;
    }
    .current {
      padding: 12px;
      border-radius: 12px;
      background: var(--peach);
      text-align: center;
    }
    .amount {
      display: block;
      font-size: 52px;
      line-height: 1;
    }
    .bid-now {
      min-height: 72px;
      border: 0;
      border-radius: 14px;
      background: var(--orange);
      color: #fff;
      font:
        700 28px 'Barlow Condensed',
        sans-serif;
      cursor: pointer;
    }
    .bid-now:disabled {
      background: var(--line);
      color: var(--ink);
      font-size: 22px;
      cursor: not-allowed;
    }
    .waiting {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
      padding: 18px 16px;
    }
    .list {
      margin: 0;
      padding: 4px 14px;
      list-style: none;
    }
    .list li {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 40px;
      border-bottom: 1px solid var(--line);
    }
    .list li:last-child {
      border-bottom: 0;
    }
    .secondary {
      align-self: flex-start;
      min-height: 44px;
      padding: 0 16px;
      border: 1.5px solid var(--teal);
      border-radius: 10px;
      background: #fff;
      color: var(--teal);
      font:
        600 15px 'Barlow',
        sans-serif;
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Room {
  protected readonly service = inject(TournamentService);
  protected readonly cloud = inject(Cloud);

  /** The team this number may bid for, or null for none. */
  protected readonly bidderTeam = computed(() => this.cloud.user()?.bidderTeamId ?? null);
  /** This phone in the room, or null when not in it. */
  protected readonly member = computed(() => {
    const teamId = this.bidderTeam();
    return teamId ? (this.service.joined()[teamId] ?? null) : null;
  });
  protected readonly joining = signal(false);
  protected readonly joinError = signal('');
  protected readonly bidError = signal('');
  /** True while a bid is on its way to the server. */
  protected readonly sending = signal(false);

  protected readonly phone = computed(() => formatPhone(this.cloud.user()?.phone ?? ''));
  protected readonly settings = computed(() => this.service.auction().settings);
  protected readonly lot = computed(() => this.service.auction().lot);
  protected readonly lotPlayer = computed(() =>
    this.service.players().find((p) => p.id === this.lot()?.playerId),
  );
  protected readonly myTeam = computed(() => {
    const m = this.member();
    return m ? this.service.team(m.teamId) : undefined;
  });
  protected readonly mySquad = computed(() => {
    const t = this.myTeam();
    return t ? this.service.squad(t.id) : [];
  });
  protected readonly myPurse = computed(() => {
    const t = this.myTeam();
    return t ? purseLeft(t.id, this.service.players(), this.settings()) : 0;
  });
  protected readonly next = computed(() => {
    const lot = this.lot();
    return lot ? nextBid(lot, this.settings()) : this.settings().basePrice;
  });
  protected readonly reason = computed(() => {
    const lot = this.lot();
    const t = this.myTeam();
    return lot && t ? cannotBid(t.id, lot, this.service.players(), this.settings()) : null;
  });
  protected readonly inRoom = computed(() =>
    Object.values(this.service.joined()).map((c) => ({ uid: c.teamId, ...c })),
  );
  protected readonly sub = computed(() => {
    const n = this.inRoom().length;
    return n ? `${n} captain${n === 1 ? '' : 's'} in the room` : 'Live player auction';
  });

  constructor() {
    this.cloud.start();
    // A message about the last bid is out of date once the next player is up.
    const upNow = computed(() => this.lot()?.playerId); // changes only with the player, not each bid
    effect(() => {
      upNow();
      this.bidError.set('');
    });
  }

  protected async enter(): Promise<void> {
    this.joining.set(true);
    this.joinError.set('');
    try {
      await this.service.enterRoom();
    } catch (e) {
      console.error(e);
      this.joinError.set((e as Error).message || 'Could not enter the room.');
    } finally {
      this.joining.set(false);
    }
  }

  /** Bids the amount shown. If someone bid first, the server refuses it and says so. */
  protected async bid(): Promise<void> {
    const lot = this.lot();
    if (!lot || !this.myTeam() || this.reason() || this.sending()) return;
    this.bidError.set('');
    this.sending.set(true);
    try {
      await this.service.bid(lot.playerId, nextBid(lot, this.settings()));
    } catch (e) {
      this.bidError.set((e as Error).message || 'Could not send the bid.');
    } finally {
      this.sending.set(false);
    }
  }

  protected async leave(): Promise<void> {
    await this.service.leaveRoom().catch(console.error);
  }
}
