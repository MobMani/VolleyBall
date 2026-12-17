import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TournamentService } from '../services/tournament.service';
import { TournamentCard } from '../shared/tournament-card';
import { MatchCard } from '../shared/match-card';
import { PageHeader } from '../shared/page-header';

type Filter = 'All' | 'Upcoming' | 'Results';

@Component({
  selector: 'app-matches',
  imports: [RouterLink, MatchCard, PageHeader, TournamentCard],
  template: `
    <app-page-header heading="Matches" sub="Scores show sets won">
      @if (service.canEdit()) {
        <a class="add" routerLink="/matches/new">Add match</a>
        <a class="add" routerLink="/tournaments/new">New tournament</a>
      }
    </app-page-header>
    <main>
      <div class="chips">
        @for (f of filters; track f) {
          <button type="button" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">
            {{ f }}
          </button>
        }
      </div>
      @if (filter() !== 'Results' && service.upcomingTournaments().length) {
        <h2>Upcoming tournaments</h2>
        <ul class="tournaments">
          @for (t of service.upcomingTournaments(); track t.id) {
            <li><app-tournament-card [tournament]="t" /></li>
          }
        </ul>
      }
      @if (filter() !== 'Results') {
        @if (service.live().length) {
          <h2>Live</h2>
          <div class="cards">
            @for (m of service.live(); track m.id) {
              <app-match-card [match]="m" />
            }
          </div>
        }
        <h2>Upcoming</h2>
        <div class="cards">
          @for (m of service.upcoming(); track m.id) {
            <app-match-card [match]="m" />
          } @empty {
            <p>No more matches to play.</p>
          }
        </div>
      }
      @if (filter() !== 'Upcoming') {
        <h2>Results</h2>
        <div class="cards">
          @for (m of service.results(); track m.id) {
            <app-match-card [match]="m" />
          } @empty {
            <p>No results yet.</p>
          }
        </div>
      }
    </main>
  `,
  styles: `
    .tournaments {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Matches {
  protected readonly service = inject(TournamentService);
  protected readonly filters: Filter[] = ['All', 'Upcoming', 'Results'];
  protected readonly filter = signal<Filter>('All');
}
