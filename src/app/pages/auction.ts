import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Player } from '../models/models';
import { cannotBid, nextBid, purseLeft } from '../services/auction-rules';
import { TournamentService } from '../services/tournament.service';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';
import { RoomPanel } from '../shared/room-panel';

/**
 * IPL-style player auction. One player is up at a time; teams raise the bid by the
 * increment until one is left, then the player is sold to them or goes unsold.
 */
@Component({
  selector: 'app-auction',
  imports: [ReactiveFormsModule, RouterLink, PageHeader, Picture, RoomPanel],
  template: `
    <app-page-header
      heading="Player auction"
      [sub]="pool().length + ' in pool, ' + sold().length + ' sold, ' + unsold().length + ' unsold'"
      back="/players"
    />
    <main>
      @if (!service.canEdit()) {
        <div class="card empty">
          <p>
            Only the organiser runs the auction. Team captains log in with their mobile number and
            bid from the auction room.
          </p>
          <a class="add" routerLink="/room">Go to the auction room</a>
          <a routerLink="/login">Organiser? Log in</a>
        </div>
      } @else {
        @if (service.online) {
          <app-room-panel />
        }
        @if (!service.teams().length) {
          <div class="card empty">
            <p>Register the teams before the auction.</p>
            <a class="add" routerLink="/teams/new">Register team</a>
          </div>
        } @else if (!service.players().length) {
          <div class="card empty">
            <p>No players registered yet.</p>
            <a class="add" routerLink="/players/new">Register player</a>
          </div>
        } @else {
          <details class="card rules" [open]="!sold().length && !lot()">
            <summary>
              Auction rules: purse {{ settings().purse }}, base {{ settings().basePrice }}, step
              {{ settings().increment }}, up to {{ settings().maxSquad }} players
            </summary>
            <form [formGroup]="rules" (ngSubmit)="saveRules()" novalidate>
              <div class="pair">
                <label class="field">
                  <span>Purse per team</span>
                  <input formControlName="purse" type="number" inputmode="numeric" min="1" />
                </label>
                <label class="field">
                  <span>Base price</span>
                  <input formControlName="basePrice" type="number" inputmode="numeric" min="0" />
                </label>
                <label class="field">
                  <span>Bid step</span>
                  <input formControlName="increment" type="number" inputmode="numeric" min="1" />
                </label>
                <label class="field">
                  <span>Max players per team</span>
                  <input formControlName="maxSquad" type="number" inputmode="numeric" min="1" />
                </label>
              </div>
              @if (rulesError()) {
                <p class="form-error" role="alert">
                  Enter whole numbers. Purse, step and max players must be at least 1.
                </p>
              }
              <button class="primary" type="submit">Save rules</button>
            </form>
          </details>

          @if (lot(); as l) {
            <section class="card stage" aria-labelledby="on-block">
              <div class="who">
                <app-picture kind="player" [src]="lotPlayer()?.photo" />
                <div>
                  <span class="label">Up for auction</span>
                  <h2 id="on-block">{{ lotPlayer()?.name ?? 'Unknown player' }}</h2>
                  <span class="muted"
                    >{{ lotPlayer()?.position
                    }}{{ lotPlayer()?.jerseyNo != null ? ', #' + lotPlayer()?.jerseyNo : '' }}</span
                  >
                </div>
              </div>

              <div class="current" aria-live="polite">
                @if (topBid(); as top) {
                  <span class="label">Highest bid</span>
                  <span class="num amount">{{ top.amount }}</span>
                  <span class="leader">{{ service.team(top.teamId)?.name }}</span>
                } @else {
                  <span class="label">No bids yet. Opening bid</span>
                  <span class="num amount">{{ settings().basePrice }}</span>
                }
              </div>

              <div class="bidders">
                @for (b of bidders(); track b.team.id) {
                  <button
                    type="button"
                    class="bid"
                    [class.leading]="b.leading"
                    [disabled]="!!b.reason"
                    (click)="service.placeBid(b.team.id)"
                  >
                    <app-picture [src]="b.team.logo" />
                    <span class="text">
                      <strong>{{ b.team.shortName }}</strong>
                      <span>{{ b.reason ?? 'Bid ' + next() }}</span>
                      <small>Purse left {{ b.purse }}</small>
                    </span>
                  </button>
                }
              </div>

              <div class="actions">
                @if (topBid(); as top) {
                  <button type="button" class="primary sold" (click)="service.sellLot()">
                    Sold to {{ service.team(top.teamId)?.shortName }} for {{ top.amount }}
                  </button>
                  <button type="button" class="secondary" (click)="service.undoBid()">
                    Undo last bid
                  </button>
                } @else {
                  <button type="button" class="primary" (click)="service.unsoldLot()">
                    Unsold
                  </button>
                  <button type="button" class="secondary" (click)="service.cancelLot()">
                    Back to pool
                  </button>
                }
              </div>

              @if (l.bids.length) {
                <ol class="history" reversed aria-label="Bids, latest first">
                  @for (b of historyLatestFirst(); track $index) {
                    <li>{{ service.team(b.teamId)?.shortName }} bid {{ b.amount }}</li>
                  }
                </ol>
              }
            </section>
          } @else {
            <div class="card next">
              @if (pool().length) {
                <p>{{ pool().length }} player{{ pool().length === 1 ? '' : 's' }} waiting.</p>
                <button type="button" class="primary" (click)="drawNext()">Next player</button>
              } @else if (unsold().length) {
                <p>Everyone has been called. Bring back an unsold player below, or finish.</p>
              } @else {
                <p>The auction is finished. Every player is in a team.</p>
              }
            </div>
          }

          <h2>Teams</h2>
          <div class="totals">
            @for (t of teamTotals(); track t.team.id) {
              <a class="card" [routerLink]="['/teams', t.team.id]">
                <app-picture [src]="t.team.logo" />
                <span>
                  <strong>{{ t.team.shortName }}</strong>
                  <span>{{ t.count }} of {{ settings().maxSquad }} players</span>
                  <span>Purse left {{ t.purse }}</span>
                </span>
              </a>
            }
          </div>

          @if (pool().length) {
            <h2>Player pool</h2>
            <ul class="card list">
              @for (p of pool(); track p.id) {
                <li>
                  <app-picture kind="player" [src]="p.photo" />
                  <span class="text"
                    ><strong>{{ p.name }}</strong
                    ><span>{{ p.position }}</span></span
                  >
                  <button
                    type="button"
                    class="secondary"
                    [disabled]="!!lot()"
                    [attr.aria-label]="'Put ' + p.name + ' up for auction'"
                    (click)="service.startLot(p.id)"
                  >
                    Call up
                  </button>
                </li>
              }
            </ul>
          }

          @if (unsold().length) {
            <h2>Unsold</h2>
            <ul class="card list">
              @for (p of unsold(); track p.id) {
                <li>
                  <app-picture kind="player" [src]="p.photo" />
                  <span class="text"
                    ><strong>{{ p.name }}</strong
                    ><span>{{ p.position }}</span></span
                  >
                  <button
                    type="button"
                    class="secondary"
                    [disabled]="!!lot()"
                    [attr.aria-label]="'Bring back ' + p.name"
                    (click)="service.startLot(p.id)"
                  >
                    Bring back
                  </button>
                </li>
              }
            </ul>
          }

          @if (sold().length) {
            <h2>Sold</h2>
            <ul class="card list">
              @for (s of sold(); track s.player.id) {
                <li>
                  <app-picture kind="player" [src]="s.player.photo" />
                  <span class="text"
                    ><strong>{{ s.player.name }}</strong
                    ><span
                      >{{ s.team?.shortName ?? 'Unknown team'
                      }}{{ s.player.soldPrice != null ? ' for ' + s.player.soldPrice : '' }}</span
                    ></span
                  >
                  <button
                    type="button"
                    class="secondary"
                    [attr.aria-label]="'Release ' + s.player.name"
                    (click)="service.release(s.player.id)"
                  >
                    Release
                  </button>
                </li>
              }
            </ul>
          }
        }
      }
    </main>
  `,
  styles: `
    strong {
      font-weight: 600;
    }
    .muted,
    .label {
      font-size: 14px;
      color: var(--muted);
    }
    .label {
      display: block;
    }
    .rules {
      padding: 12px 16px;
    }
    .rules summary {
      min-height: 28px;
      font-weight: 600;
      cursor: pointer;
    }
    .rules form {
      display: flex;
      flex-direction: column;
      gap: 14px;
      margin-top: 12px;
    }
    .pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .stage {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 16px;
      border-top: 6px solid var(--orange);
    }
    .stage .who {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .stage .who app-picture {
      width: 88px;
      height: 88px;
      border-radius: 50%;
    }
    .stage h2 {
      font-size: 32px;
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
      font-size: 56px;
      line-height: 1;
    }
    .leader {
      font-weight: 600;
    }
    .bidders {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 10px;
    }
    .bid {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 64px;
      padding: 8px 10px;
      border: 2px solid var(--teal);
      border-radius: 12px;
      background: #fff;
      color: var(--ink);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .bid:hover:not(:disabled) {
      background: var(--ground);
    }
    .bid:disabled {
      border-color: var(--line);
      color: var(--muted);
      cursor: not-allowed;
    }
    .bid.leading {
      border-color: var(--orange);
      background: var(--peach);
      color: var(--ink);
    }
    .bid app-picture {
      width: 36px;
      height: 36px;
    }
    .bid .text span,
    .bid small {
      display: block;
    }
    .bid small {
      font-size: 12px;
      color: var(--muted);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .actions .primary {
      flex: 1 1 200px;
    }
    .sold {
      background: var(--teal);
    }
    .history {
      margin: 0;
      padding-left: 22px;
      font-size: 14px;
      color: var(--muted);
    }
    .next {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 16px;
    }
    .totals {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 10px;
    }
    .totals a {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      color: inherit;
      text-decoration: none;
    }
    .totals app-picture {
      width: 40px;
      height: 40px;
    }
    .totals span span {
      display: block;
      font-size: 13px;
      color: var(--muted);
    }
    .list {
      margin: 0;
      padding: 4px 14px;
      list-style: none;
    }
    .list li {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 0;
      border-bottom: 1px solid var(--line);
    }
    .list li:last-child {
      border-bottom: 0;
    }
    .list app-picture {
      width: 44px;
      height: 44px;
      border-radius: 50%;
    }
    .text {
      flex: 1;
      min-width: 0;
    }
    .list .text span {
      display: block;
      font-size: 14px;
      color: var(--muted);
    }
    .secondary {
      min-height: 44px;
      padding: 0 14px;
      border: 1.5px solid var(--teal);
      border-radius: 10px;
      background: #fff;
      color: var(--teal);
      font:
        600 15px 'Barlow',
        sans-serif;
      cursor: pointer;
    }
    .secondary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Auction {
  protected readonly service = inject(TournamentService);

  protected readonly settings = computed(() => this.service.auction().settings);
  protected readonly lot = computed(() => this.service.auction().lot);
  protected readonly lotPlayer = computed(() =>
    this.service.players().find((p) => p.id === this.lot()?.playerId),
  );
  protected readonly topBid = computed(() => this.lot()?.bids.at(-1));
  protected readonly next = computed(() => {
    const lot = this.lot();
    return lot ? nextBid(lot, this.settings()) : 0;
  });
  protected readonly historyLatestFirst = computed(() => [...(this.lot()?.bids ?? [])].reverse());

  protected readonly bidders = computed(() => {
    const lot = this.lot();
    const players = this.service.players();
    const s = this.settings();
    return this.service.teams().map((team) => ({
      team,
      purse: purseLeft(team.id, players, s),
      reason: lot ? cannotBid(team.id, lot, players, s) : null,
      leading: lot?.bids.at(-1)?.teamId === team.id,
    }));
  });

  /** Players with no team who have not been called yet. */
  protected readonly pool = computed(() => {
    const { unsold, lot } = this.service.auction();
    return this.service
      .players()
      .filter(
        (p) => !this.service.team(p.teamId) && !unsold.includes(p.id) && p.id !== lot?.playerId,
      );
  });
  protected readonly unsold = computed(() => {
    const { unsold, lot } = this.service.auction();
    return this.service
      .players()
      .filter((p) => unsold.includes(p.id) && !p.teamId && p.id !== lot?.playerId);
  });
  protected readonly sold = computed(() =>
    this.service
      .players()
      .filter((p) => p.teamId)
      .map((player) => ({ player, team: this.service.team(player.teamId) }))
      .sort((a, b) => (a.team?.name ?? '').localeCompare(b.team?.name ?? '')),
  );
  protected readonly teamTotals = computed(() => {
    const players = this.service.players();
    return this.service.teams().map((team) => ({
      team,
      count: this.service.squad(team.id).length,
      purse: purseLeft(team.id, players, this.settings()),
    }));
  });

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly rules = this.fb.group({
    purse: [this.settings().purse, [Validators.required, Validators.min(1)]],
    basePrice: [this.settings().basePrice, [Validators.required, Validators.min(0)]],
    increment: [this.settings().increment, [Validators.required, Validators.min(1)]],
    maxSquad: [this.settings().maxSquad, [Validators.required, Validators.min(1)]],
  });

  protected readonly rulesError = signal(false);

  protected saveRules(): void {
    const values = this.rules.getRawValue();
    const wholeNumbers = Object.values(values).every((v) => Number.isInteger(Number(v)));
    this.rulesError.set(this.rules.invalid || !wholeNumbers);
    if (this.rulesError()) return;
    this.service.setAuctionSettings({
      purse: Number(values.purse),
      basePrice: Number(values.basePrice),
      increment: Number(values.increment),
      maxSquad: Number(values.maxSquad),
    });
  }

  /** Draws a random player from the pool, like the IPL auction sets. */
  protected drawNext(): void {
    const pool: Player[] = this.pool();
    if (pool.length) this.service.startLot(pool[Math.floor(Math.random() * pool.length)].id);
  }
}
