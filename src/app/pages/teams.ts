import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TournamentService } from '../services/tournament.service';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';

@Component({
  selector: 'app-teams',
  imports: [RouterLink, PageHeader, Picture],
  template: `
    <app-page-header heading="Teams" sub="Tap a team to see its squad">
      @if (service.canEdit()) {
        <a class="add" routerLink="/teams/new">Register team</a>
      }
    </app-page-header>
    <main>
      @if (!rows().length) {
        <div class="card empty">
          <p>No teams yet.</p>
          @if (service.canEdit()) {
            <a class="add" routerLink="/teams/new">Register the first team</a>
          }
        </div>
      }
      <div class="grid">
        @for (row of rows(); track row.team.id) {
          <a class="card" [routerLink]="['/teams', row.team.id]">
            <app-picture [src]="row.team.logo" />
            <span class="num">{{ row.team.name }}</span>
            @if (row.captain) {
              <span class="captain"
                >Captain<br /><strong>{{ row.captain.name }}</strong></span
              >
            }
            <strong class="record">{{ row.won }} won, {{ row.lost }} lost</strong>
          </a>
        }
      </div>
    </main>
  `,
  styles: `
    .grid a {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 20px 12px;
      color: inherit;
      text-align: center;
      text-decoration: none;
    }
    app-picture {
      width: 92px;
      height: 92px;
    }
    .num {
      font-size: 24px;
      line-height: 1.05;
    }
    .captain {
      font-size: 14px;
      color: var(--muted);
    }
    strong {
      font-weight: 600;
      color: var(--ink);
    }
    .record {
      margin-top: auto;
      font-size: 14px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Teams {
  protected readonly service = inject(TournamentService);
  protected readonly rows = computed(() =>
    this.service.teams().map((team) => {
      const s = this.service.standings().find((x) => x.teamId === team.id);
      return { team, captain: this.service.captain(team), won: s?.won ?? 0, lost: s?.lost ?? 0 };
    }),
  );
}
