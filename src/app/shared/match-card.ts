import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Match } from '../models/models';
import { finishedSetsWon } from '../services/set-rules';
import { TournamentService } from '../services/tournament.service';
import { Picture } from './picture';

@Component({
  selector: 'app-match-card',
  imports: [DatePipe, RouterLink, Picture],
  template: `
    <a class="card" [routerLink]="['/matches', match().id]">
      <div class="meta">
        <span>Match {{ match().id }}, {{ match().dateTime | date: 'EEE d MMM, h:mm a' }}</span>
        <strong [class.live]="match().status === 'live'">{{ label() }}</strong>
      </div>
      @for (side of sides(); track $index) {
        <div class="side" [class.winner]="side.winner">
          <app-picture [src]="side.team?.logo" />
          <span class="name">{{ side.team?.name ?? 'Unknown team' }}</span>
          @if (match().status !== 'upcoming') {
            <span class="score num">{{ side.score }}</span>
          }
        </div>
      }
    </a>
  `,
  styles: `
    a {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 14px;
      color: inherit;
      text-decoration: none;
    }
    .meta {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
      color: var(--muted);
    }
    .meta strong {
      font-weight: 600;
    }
    .meta .live {
      color: var(--accent-text);
    }
    .side {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 500;
    }
    .side app-picture {
      width: 28px;
      height: 28px;
    }
    .name {
      flex: 1;
    }
    .score {
      font-size: 24px;
      line-height: 1;
      color: var(--muted);
    }
    .winner {
      font-weight: 600;
    }
    .winner .score {
      color: var(--ink);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatchCard {
  private readonly service = inject(TournamentService);
  readonly match = input.required<Match>();

  protected readonly label = computed(
    () => ({ upcoming: 'Upcoming', live: 'Live', completed: 'Final' })[this.match().status],
  );
  protected readonly sides = computed(() => {
    const m = this.match();
    const score = finishedSetsWon(m.sets, this.service.tournament());
    const done = m.status === 'completed';
    return [
      {
        team: this.service.team(m.homeId),
        score: score.home,
        winner: done && score.home > score.away,
      },
      {
        team: this.service.team(m.awayId),
        score: score.away,
        winner: done && score.away > score.home,
      },
    ];
  });
}
