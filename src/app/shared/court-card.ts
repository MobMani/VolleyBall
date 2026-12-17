import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Match } from '../models/models';
import { finishedSetsWon } from '../services/set-rules';
import { TournamentService } from '../services/tournament.service';
import { Picture } from './picture';

/** Two teams facing each other across the net. */
@Component({
  selector: 'app-court-card',
  imports: [Picture],
  template: `
    <div class="court">
      <div class="line" style="left: 40%"></div>
      <div class="line" style="left: 60%"></div>
      <div class="net"></div>
      @for (team of teams(); track $index) {
        <div class="side">
          <app-picture [src]="team?.logo" />
          <span class="num">{{ team?.name ?? 'Unknown team' }}</span>
        </div>
      }
      <div class="middle num">{{ middle() }}</div>
    </div>
    <div class="foot"><ng-content /></div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 14px;
      border-radius: 16px;
      background: var(--teal);
      color: #fff;
    }
    .court {
      position: relative;
      display: flex;
      min-height: 150px;
      border: 3px solid #fff;
      background: var(--orange);
      color: var(--ink);
    }
    .line,
    .net {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 2px;
      background: rgb(255 255 255 / 55%);
    }
    .net {
      top: -10px;
      bottom: -10px;
      left: 50%;
      width: 4px;
      margin-left: -2px;
      background: #fff;
    }
    .side {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 11% 10px 6px;
      text-align: center;
      font-size: 20px;
      line-height: 1.05;
    }
    .side:nth-of-type(5) {
      padding: 10px 6px 10px 11%;
    }
    .side app-picture {
      width: 60px;
      height: 60px;
    }
    .middle {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      padding: 4px 10px;
      border-radius: 8px;
      background: #fff;
      font-size: 26px;
      line-height: 1.1;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CourtCard {
  private readonly service = inject(TournamentService);
  readonly match = input.required<Match>();

  protected readonly teams = computed(() => [
    this.service.team(this.match().homeId),
    this.service.team(this.match().awayId),
  ]);
  protected readonly middle = computed(() => {
    const m = this.match();
    if (m.status === 'upcoming') return 'VS';
    const score = finishedSetsWon(m.sets, this.service.tournament());
    return `${score.home} : ${score.away}`;
  });
}
