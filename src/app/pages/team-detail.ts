import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TournamentService } from '../services/tournament.service';
import { DeleteButton } from '../shared/delete-button';
import { MatchCard } from '../shared/match-card';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';

@Component({
  selector: 'app-team-detail',
  imports: [RouterLink, DeleteButton, MatchCard, PageHeader, Picture],
  template: `
    <app-page-header [heading]="team()?.name ?? 'Team not found'" back="/teams" />
    <main>
      @if (team(); as t) {
        <div class="top">
          <app-picture class="logo" [src]="t.logo" [alt]="t.name + ' logo'" />
          @if (captain(); as c) {
            <div>
              <span class="muted">Captain</span><br /><strong>{{ c.name }}</strong>
            </div>
          }
        </div>
        @if (standing(); as s) {
          <div class="stats">
            <div class="card">
              <span class="num">{{ position() }}</span>Position
            </div>
            <div class="card">
              <span class="num">{{ s.won }}-{{ s.lost }}</span
              >Won-lost
            </div>
            <div class="card">
              <span class="num">{{ s.points }}</span>Points
            </div>
          </div>
        }
        <div class="row">
          <h2>Squad</h2>
          <a class="more" routerLink="/auction">Auction</a>
        </div>
        <ul class="card">
          @for (p of squad(); track p.id) {
            <li>
              <app-picture kind="player" [src]="p.photo" />
              <div class="who">
                <strong>{{ p.name }}{{ p.id === t.captainId ? ' (C)' : '' }}</strong
                ><br />
                <span class="muted"
                  >{{ p.position
                  }}{{ p.soldPrice != null ? ', bought for ' + p.soldPrice : '' }}</span
                >
              </div>
              @if (service.canEdit() && p.id !== t.captainId) {
                <button
                  type="button"
                  class="captain"
                  [attr.aria-label]="'Make ' + p.name + ' captain'"
                  (click)="service.setCaptain(t.id, p.id)"
                >
                  Make captain
                </button>
              }
              <span class="num">{{ p.jerseyNo }}</span>
            </li>
          } @empty {
            <li>No players added yet.</li>
          }
        </ul>
        <h2>Matches</h2>
        <div class="cards">
          @for (m of matches(); track m.id) {
            <app-match-card [match]="m" />
          } @empty {
            <p>No matches added yet.</p>
          }
        </div>
        @if (service.canEdit()) {
          <app-delete-button
            class="danger"
            [name]="t.name"
            label="Delete team"
            [warning]="
              squad().length
                ? 'Its ' + squad().length + ' player(s) go back to the auction pool.'
                : ''
            "
            [blocked]="service.cannotDeleteTeam(t.id)"
            (deleted)="deleteTeam(t.id)"
          />
        }
        @if (deleteError()) {
          <p class="form-error" role="alert">{{ deleteError() }}</p>
        }
      } @else {
        <p>This team is not in the list.</p>
      }
    </main>
  `,
  styles: `
    .danger {
      margin-top: 12px;
    }
    .top {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .top strong {
      font-size: 18px;
    }
    .logo {
      width: 84px;
      height: 84px;
    }
    strong {
      font-weight: 600;
    }
    .muted {
      font-size: 14px;
      color: var(--muted);
    }
    .stats {
      display: flex;
      gap: 10px;
    }
    .stats .card {
      flex: 1;
      padding: 10px;
      text-align: center;
      font-size: 14px;
      color: var(--muted);
    }
    .stats .num {
      display: block;
      font-size: 30px;
      line-height: 1.05;
      color: var(--ink);
    }
    ul {
      margin: 0;
      padding: 4px 14px;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 7px 0;
      border-bottom: 1px solid var(--line);
    }
    li:last-child {
      border-bottom: 0;
    }
    li app-picture {
      width: 46px;
      height: 46px;
      border-radius: 50%;
    }
    li .num {
      font-size: 28px;
    }
    .captain {
      min-height: 36px;
      padding: 0 10px;
      border: 1.5px solid var(--line);
      border-radius: 8px;
      background: #fff;
      color: var(--teal);
      font:
        600 13px 'Barlow',
        sans-serif;
      cursor: pointer;
    }
    .who {
      flex: 1;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamDetail {
  protected readonly service = inject(TournamentService);
  private readonly router = inject(Router);
  protected readonly deleteError = signal('');
  /** Filled from the route: /teams/:id */
  readonly id = input.required<string>();

  protected readonly team = computed(() => this.service.team(this.id()));
  protected readonly squad = computed(() => this.service.squad(this.id()));
  protected readonly captain = computed(() => {
    const team = this.team();
    return team && this.service.captain(team);
  });
  protected readonly matches = computed(() =>
    this.service.matches().filter((m) => m.homeId === this.id() || m.awayId === this.id()),
  );
  private readonly index = computed(() =>
    this.service.standings().findIndex((s) => s.teamId === this.id()),
  );
  protected readonly standing = computed(() => this.service.standings()[this.index()]);
  protected readonly position = computed(() => {
    const n = this.index() + 1;
    const teen = n % 100 >= 11 && n % 100 <= 13;
    return n + (teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));
  });

  protected async deleteTeam(id: string): Promise<void> {
    try {
      await this.service.deleteTeam(id);
      await this.router.navigate(['/teams']);
    } catch (e) {
      this.deleteError.set(e instanceof Error ? e.message : 'Could not delete the team.');
    }
  }
}
