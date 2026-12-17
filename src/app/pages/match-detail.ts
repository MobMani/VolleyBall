import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { setWinners } from '../services/set-rules';
import { matchPoints, rallyTotals, setsWon } from '../services/standings';
import { TournamentService } from '../services/tournament.service';
import { CourtCard } from '../shared/court-card';
import { DeleteButton } from '../shared/delete-button';
import { PageHeader } from '../shared/page-header';
import { ScoreEditor } from '../shared/score-editor';

@Component({
  selector: 'app-match-detail',
  imports: [DatePipe, RouterLink, CourtCard, DeleteButton, PageHeader, ScoreEditor],
  template: `
    <app-page-header [heading]="match() ? 'Match ' + id() : 'Match not found'" back="/matches">
      @if (service.canEdit() && match()) {
        <a class="add" [routerLink]="['/matches', id(), 'edit']">Edit</a>
      }
    </app-page-header>
    <main>
      @if (match(); as m) {
        <app-court-card [match]="m"
          ><div class="summary">{{ summary() }}</div></app-court-card
        >

        @if (service.canEdit() && service.tournament(); as t) {
          <app-score-editor [match]="m" [tournament]="t" />
        }

        @if (m.sets.length) {
          <h2>Set scores</h2>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col" class="left">Team</th>
                  @for (s of m.sets; track $index) {
                    <th scope="col">Set {{ $index + 1 }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" class="left">{{ home()?.shortName }}</th>
                  @for (s of m.sets; track $index) {
                    <td class="num" [class.won]="winners()[$index] === 'home'">{{ s.home }}</td>
                  }
                </tr>
                <tr>
                  <th scope="row" class="left">{{ away()?.shortName }}</th>
                  @for (s of m.sets; track $index) {
                    <td class="num" [class.won]="winners()[$index] === 'away'">{{ s.away }}</td>
                  }
                </tr>
              </tbody>
            </table>
          </div>
        }

        <h2>Match info</h2>
        <dl class="card facts">
          <div>
            <dt>Date</dt>
            <dd>{{ m.dateTime | date: 'EEE d MMM y, h:mm a' }}</dd>
          </div>
          <div>
            <dt>Venue</dt>
            <dd>{{ m.venue }}</dd>
          </div>
          @if (m.sets.length) {
            <div>
              <dt>Rally points</dt>
              <dd>{{ rallies().home }} : {{ rallies().away }}</dd>
            </div>
          }
          @if (points(); as p) {
            <div>
              <dt>Table points</dt>
              <dd>{{ p.home }} : {{ p.away }}</dd>
            </div>
          }
        </dl>

        @if (service.canEdit()) {
          <app-delete-button
            [name]="'match ' + m.id"
            label="Delete match"
            [warning]="m.status === 'completed' ? 'It comes out of the points table.' : ''"
            (deleted)="deleteMatch(m.id)"
          />
          @if (deleteError()) {
            <p class="form-error" role="alert">{{ deleteError() }}</p>
          }
        }
      } @else {
        <p>This match is not in the list.</p>
      }
    </main>
  `,
  styles: `
    .summary {
      text-align: center;
      font-weight: 600;
    }
    td,
    tbody th {
      padding-block: 12px;
    }
    td {
      font-size: 22px;
      color: var(--muted);
    }
    td.won {
      background: var(--peach);
      color: var(--ink);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatchDetail {
  protected readonly service = inject(TournamentService);
  private readonly router = inject(Router);
  /** Filled from the route: /matches/:id */
  readonly id = input.required<string>();

  protected readonly match = computed(() => this.service.match(this.id()));
  protected readonly home = computed(() => this.service.team(this.match()?.homeId ?? ''));
  protected readonly away = computed(() => this.service.team(this.match()?.awayId ?? ''));
  protected readonly winners = computed(() =>
    setWinners(this.match()?.sets ?? [], this.service.tournament()),
  );
  protected readonly rallies = computed(() => rallyTotals(this.match()?.sets ?? []));
  protected readonly points = computed(() => {
    const m = this.match();
    const t = this.service.tournament();
    return m && t ? matchPoints(m, t) : null;
  });

  protected readonly summary = computed(() => {
    const m = this.match();
    if (!m || m.status === 'upcoming') return 'Not started yet';
    if (m.status === 'live') return 'Live now';
    const s = setsWon(m.sets);
    if (s.home === s.away) return 'Result not available';
    const winner = s.home > s.away ? this.home() : this.away();
    return `${winner?.name} won by ${Math.max(s.home, s.away)} sets to ${Math.min(s.home, s.away)}`;
  });

  protected readonly deleteError = signal('');

  protected async deleteMatch(id: string): Promise<void> {
    this.deleteError.set('');
    try {
      await this.service.deleteMatch(id);
      await this.router.navigate(['/matches']);
    } catch (e) {
      this.deleteError.set(e instanceof Error ? e.message : 'Could not delete the match.');
    }
  }
}
