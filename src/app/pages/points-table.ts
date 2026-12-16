import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { setsNeeded } from '../services/standings';
import { TournamentService } from '../services/tournament.service';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';

@Component({
  selector: 'app-points-table',
  imports: [RouterLink, PageHeader, Picture],
  template: `
    <app-page-header
      heading="Points table"
      [sub]="'After ' + service.results().length + ' of ' + service.matches().length + ' matches'"
    />
    <main>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col" class="left">Team</th>
              <th scope="col"><abbr title="Played">P</abbr></th>
              <th scope="col"><abbr title="Won">W</abbr></th>
              <th scope="col"><abbr title="Lost">L</abbr></th>
              <th scope="col">Sets</th>
              <th scope="col"><abbr title="Points">Pts</abbr></th>
            </tr>
          </thead>
          <tbody>
            @for (s of service.standings(); track s.teamId) {
              <tr>
                <td class="num">{{ $index + 1 }}</td>
                <th scope="row" class="left">
                  <a [routerLink]="['/teams', s.teamId]">
                    <app-picture [src]="service.team(s.teamId)?.logo" />
                    <span>{{ service.team(s.teamId)?.name }}</span>
                  </a>
                </th>
                <td>{{ s.played }}</td>
                <td>{{ s.won }}</td>
                <td>{{ s.lost }}</td>
                <td class="sets">{{ s.setsWon }}-{{ s.setsLost }}</td>
                <td class="num pts">{{ s.points }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <p class="note">P played, W won, L lost, Sets won-lost, Pts points</p>

      <h2>How points work</h2>
      <dl class="card facts">
        @for (row of pointRows(); track row.label) {
          <div>
            <dt>{{ row.label }}</dt>
            <dd>{{ row.points }} {{ row.points === 1 ? 'point' : 'points' }}</dd>
          </div>
        }
      </dl>
      <p>Teams are ranked by matches won, then points, set ratio and rally-point ratio.</p>
    </main>
  `,
  styles: `
    td {
      padding-block: 14px;
    }
    td.num {
      font-size: 22px;
    }
    td.pts {
      background: var(--peach);
      font-size: 26px;
    }
    .sets {
      white-space: nowrap;
    }
    th a {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      color: inherit;
      text-decoration: none;
      line-height: 1.15;
    }
    th app-picture {
      width: 32px;
      height: 32px;
    }
    abbr {
      text-decoration: none;
    }
    .note {
      font-size: 14px;
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PointsTable {
  protected readonly service = inject(TournamentService);

  /** Labels follow the bestOf setting: "3-0 or 3-1" for best of 5, "2-0" for best of 3. */
  protected readonly pointRows = computed(() => {
    const t = this.service.tournament();
    if (!t) return [];
    const n = setsNeeded(t.bestOf);
    const p = t.points;
    if (n === 1)
      return [
        { label: 'Win', points: p.win },
        { label: 'Lose', points: p.loss },
      ];
    const early = Array.from({ length: n - 1 }, (_, i) => i);
    return [
      { label: 'Win ' + early.map((i) => `${n}-${i}`).join(' or '), points: p.win },
      { label: `Win ${n}-${n - 1}`, points: p.decidingSetWin },
      { label: `Lose ${n - 1}-${n}`, points: p.decidingSetLoss },
      { label: 'Lose ' + early.map((i) => `${i}-${n}`).join(' or '), points: p.loss },
    ];
  });
}
