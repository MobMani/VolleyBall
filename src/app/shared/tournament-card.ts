import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Cloud } from '../services/cloud';
import { formatPhone } from '../services/phone';
import { TournamentEntry } from '../services/registrations';
import { TournamentService } from '../services/tournament.service';
import { DeleteButton } from './delete-button';

const FORMATS = {
  league: { label: 'League', hint: 'Every team plays every other team.' },
  knockout: { label: 'Knockout', hint: 'Lose once and the team is out.' },
} as const;

/**
 * An upcoming tournament: type, dates, a JOIN button for registered players, and for the
 * admin the list of players who joined.
 */
@Component({
  selector: 'app-tournament-card',
  imports: [DatePipe, DeleteButton],
  template: `
    @let t = tournament();
    <div class="head">
      <strong>{{ t.name }}</strong>
      <span class="tag">{{ format().label }}</span>
    </div>
    <dl>
      <div>
        <dt>Type</dt>
        <dd>{{ format().label }}: {{ format().hint }}</dd>
      </div>
      <div>
        <dt>Dates</dt>
        <dd>
          {{ t.startDate | date: 'EEE d MMM y' }}
          @if (t.endDate && t.endDate !== t.startDate) {
            to {{ t.endDate | date: 'EEE d MMM y' }}
          }
        </dd>
      </div>
      <div>
        <dt>Joined</dt>
        <dd>{{ entrants().length }} player{{ entrants().length === 1 ? '' : 's' }}</dd>
      </div>
    </dl>

    <div class="actions">
      @if (joined()) {
        <span class="joined" role="status">Joined ✓</span>
        <button type="button" class="secondary" [disabled]="busy()" (click)="leave()">Leave</button>
      } @else {
        <button
          type="button"
          class="join"
          [disabled]="busy()"
          [attr.aria-label]="'Join ' + t.name"
          (click)="join()"
        >
          JOIN
        </button>
      }
      @if (service.canEdit()) {
        <button
          type="button"
          class="secondary"
          [attr.aria-expanded]="showList()"
          (click)="showList.set(!showList())"
        >
          {{ showList() ? 'Hide players' : 'View players (' + entrants().length + ')' }}
        </button>
      }
    </div>
    @if (message()) {
      <p class="message" role="alert">{{ message() }}</p>
    }

    @if (service.canEdit() && showList()) {
      <ol class="list" [attr.aria-label]="'Players who joined ' + t.name">
        @for (p of entrants(); track p.id) {
          <li>
            <span class="grow">
              <strong>{{ p.name }}</strong>
              <span class="muted">{{ p.position }}</span>
            </span>
            @if (service.mobileOf(p.id); as m) {
              <a [href]="'tel:' + m">{{ phone(m) }}</a>
            }
          </li>
        } @empty {
          <li class="muted">No players have joined yet.</li>
        }
      </ol>
    }

    @if (service.canEdit()) {
      <app-delete-button
        [name]="t.name"
        [warning]="entrants().length ? 'The list of players who joined is deleted too.' : ''"
        (deleted)="service.deleteTournament(t.id)"
      />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 14px;
      border-left: 5px solid var(--orange);
      border-radius: 14px;
      background: #fff;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .head strong {
      font-size: 19px;
      font-weight: 600;
    }
    .tag {
      padding: 2px 10px;
      border-radius: 999px;
      background: var(--peach);
      font-size: 13px;
      font-weight: 600;
    }
    dl {
      margin: 0;
      font-size: 15px;
    }
    dl div {
      display: flex;
      gap: 8px;
      padding: 2px 0;
    }
    dt {
      flex: 0 0 64px;
      color: var(--muted);
    }
    dd {
      margin: 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .join {
      min-height: 44px;
      min-width: 110px;
      padding: 0 20px;
      border: 0;
      border-radius: 10px;
      background: var(--orange);
      color: #fff;
      font:
        700 17px 'Barlow',
        sans-serif;
      letter-spacing: 1px;
      cursor: pointer;
    }
    .join:hover {
      background: var(--accent-text);
    }
    .joined {
      font-weight: 600;
      color: var(--teal);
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
    button:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    .message {
      font-size: 14px;
      font-weight: 500;
      color: #b3261e;
    }
    .list {
      margin: 0;
      padding: 4px 0 4px 22px;
      border-top: 1px solid var(--line);
    }
    .list li {
      padding: 6px 0;
    }
    .list li:not(.muted) {
      display: list-item;
    }
    .list li > * {
      vertical-align: middle;
    }
    .grow strong {
      font-weight: 600;
    }
    .muted {
      margin-left: 6px;
      font-size: 14px;
      color: var(--muted);
    }
    .list a {
      margin-left: 8px;
      font-size: 14px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TournamentCard {
  protected readonly service = inject(TournamentService);
  private readonly cloud = inject(Cloud);
  private readonly router = inject(Router);

  readonly tournament = input.required<TournamentEntry>();

  protected readonly format = computed(() => FORMATS[this.tournament().format]);
  protected readonly entrants = computed(() => this.service.entrants(this.tournament().id));
  protected readonly joined = computed(() => this.service.hasJoined(this.tournament().id));
  protected readonly showList = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly phone = formatPhone;

  protected async join(): Promise<void> {
    this.message.set('');
    // Come back here afterwards to tap JOIN.
    const queryParams = { next: '/matches' };
    if (!this.cloud.user()) {
      await this.router.navigate(['/login'], { queryParams });
      return;
    }
    if (!this.service.me()) {
      // Ask the API before sending someone to register: they may have just registered.
      this.busy.set(true);
      const id = await this.service.myPlayerId().finally(() => this.busy.set(false));
      if (!id) {
        await this.router.navigate(['/players/new'], { queryParams });
        return;
      }
    }
    await this.run(() => this.service.joinTournament(this.tournament().id));
  }

  protected async leave(): Promise<void> {
    this.message.set('');
    await this.run(() => this.service.leaveTournament(this.tournament().id));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (e) {
      console.error(e);
      this.message.set(
        e instanceof Error && e.message ? e.message : 'That did not work. Try again.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
