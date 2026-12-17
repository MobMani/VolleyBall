import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Player } from '../models/models';
import { formatPhone } from '../services/phone';
import { TournamentService } from '../services/tournament.service';
import { DeleteButton } from '../shared/delete-button';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';

@Component({
  selector: 'app-players',
  imports: [RouterLink, DeleteButton, PageHeader, Picture],
  template: `
    <app-page-header heading="Players" [sub]="service.players().length + ' players'">
      <div class="links">
        @if (service.canEdit()) {
          <a class="add" routerLink="/players/new">Register</a>
        }
      </div>
    </app-page-header>
    <main>
      @if (!service.players().length) {
        <div class="card empty">
          <p>No players yet.</p>
          @if (service.canEdit()) {
            <a class="add" routerLink="/players/new">Register the first player</a>
          }
        </div>
      } @else {
        <label class="search">
          <span>Search by name or jersey number</span>
          <input
            type="search"
            autocomplete="off"
            [value]="search()"
            (input)="search.set($any($event.target).value)"
          />
        </label>
        <div class="chips wrap">
          <button type="button" [attr.aria-pressed]="teamId() === ''" (click)="teamId.set('')">
            All
          </button>
          <button
            type="button"
            [attr.aria-pressed]="teamId() === available"
            (click)="teamId.set(available)"
          >
            Available
          </button>
          @for (t of service.teams(); track t.id) {
            <button
              type="button"
              [attr.aria-pressed]="teamId() === t.id"
              (click)="teamId.set(t.id)"
            >
              {{ t.shortName }}
            </button>
          }
        </div>
        @for (g of groups(); track g.id) {
          <section>
            <h2>
              @if (g.logo !== null) {
                <app-picture [src]="g.logo" />
              }
              {{ g.name }}
            </h2>
            @if (g.id === available) {
              <p class="hint">
                Not in a team yet. <a routerLink="/auction">Sell them at the auction</a>.
              </p>
            }
            <div class="grid">
              @for (p of g.players; track p.id) {
                <div class="card player">
                  <app-picture kind="player" [src]="p.photo" [alt]="p.photo ? p.name : ''" />
                  <div class="info">
                    <div>
                      <strong>{{ p.name }}</strong><span>{{ p.position }}</span>
                      @if (service.mobileOf(p.id); as m) {
                        <a class="tel" [href]="'tel:' + m">{{ format(m) }}</a>
                      }
                    </div>
                    <span class="num">{{ p.jerseyNo }}</span>
                  </div>
                  @if (service.canEdit()) {
                    <app-delete-button
                      class="remove"
                      [name]="p.name"
                      [warning]="p.teamId ? 'Their team gets the money back.' : ''"
                      [blocked]="service.cannotDeletePlayer(p.id)"
                      (deleted)="deletePlayer(p.id)"
                    />
                  }
                </div>
              }
            </div>
          </section>
        } @empty {
          <p>No players found. Try another name or team.</p>
        }
      }
    </main>
  `,
  styles: `
    .search span {
      display: block;
      margin-bottom: 6px;
      font-size: 14px;
      color: var(--muted);
    }
    .search input {
      box-sizing: border-box;
      width: 100%;
      height: 46px;
      padding: 0 14px;
      border: 1.5px solid var(--muted);
      border-radius: 10px;
      background: #fff;
      color: var(--ink);
      font: inherit;
    }
    .links {
      display: flex;
      gap: 8px;
    }
    .hint {
      margin-top: -4px;
      font-size: 14px;
      color: var(--muted);
    }
    section {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    h2 {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    h2 app-picture {
      width: 28px;
      height: 28px;
    }
    .player {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .remove {
      margin: auto 12px 12px;
    }
    .player app-picture {
      aspect-ratio: 4 / 3;
    }
    .info {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 8px 12px 10px;
    }
    .info div {
      min-width: 0;
    }
    .info strong {
      display: block;
      font-size: 15px;
      font-weight: 600;
    }
    .info div span {
      font-size: 13px;
      color: var(--muted);
    }
    .tel {
      display: block;
      font-size: 13px;
    }
    .info .num {
      font-size: 28px;
      line-height: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Players {
  protected readonly service = inject(TournamentService);
  protected readonly format = formatPhone;
  protected readonly search = signal('');
  protected readonly teamId = signal('');

  /** Filter value for players not in a team yet. Not a valid team id, so it cannot clash. */
  protected readonly available = '#available';

  protected readonly groups = computed(() => {
    const text = this.search().trim().toLowerCase();
    const matches = (p: Player) =>
      !text || p.name.toLowerCase().includes(text) || String(p.jerseyNo ?? '') === text;
    const groups = [
      ...this.service.teams().map((team) => ({
        id: team.id,
        name: team.name,
        logo: team.logo as string | null,
        players: this.service.squad(team.id),
      })),
      {
        id: this.available,
        name: 'Available',
        logo: null,
        // Also catches players whose team id is not in the list.
        players: this.service.players().filter((p) => !this.service.team(p.teamId)),
      },
    ];
    return groups
      .filter((g) => !this.teamId() || g.id === this.teamId())
      .map((g) => ({ ...g, players: g.players.filter(matches) }))
      .filter((g) => g.players.length);
  });

  protected async deletePlayer(id: string): Promise<void> {
    try {
      await this.service.deletePlayer(id);
    } catch (e) {
      // Shown at the top of every page.
      this.service.syncError.set(e instanceof Error ? e.message : 'Could not delete the player.');
    }
  }
}
