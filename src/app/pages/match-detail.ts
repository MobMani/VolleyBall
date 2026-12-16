import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { matchPoints, rallyTotals, setsWon } from '../services/standings';
import { TournamentService } from '../services/tournament.service';
import { CourtCard } from '../shared/court-card';
import { PageHeader } from '../shared/page-header';

@Component({
  selector: 'app-match-detail',
  imports: [DatePipe, CourtCard, PageHeader],
  template: `
    <app-page-header [heading]="match() ? 'Match ' + id() : 'Match not found'" back="/matches" />
    <main>
      @if (match(); as m) {
        <app-court-card [match]="m"
          ><div class="summary">{{ summary() }}</div></app-court-card
        >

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
                    <td class="num" [class.won]="s.home > s.away">{{ s.home }}</td>
                  }
                </tr>
                <tr>
                  <th scope="row" class="left">{{ away()?.shortName }}</th>
                  @for (s of m.sets; track $index) {
                    <td class="num" [class.won]="s.away > s.home">{{ s.away }}</td>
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
  private readonly service = inject(TournamentService);
  /** Filled from the route: /matches/:id */
  readonly id = input.required<string>();

  protected readonly match = computed(() => this.service.match(this.id()));
  protected readonly home = computed(() => this.service.team(this.match()?.homeId ?? ''));
  protected readonly away = computed(() => this.service.team(this.match()?.awayId ?? ''));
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
}
