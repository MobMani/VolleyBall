import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Cloud } from './services/cloud';
import { RoomHost } from './services/room-host';
import { SessionTimeout } from './services/session';
import { TournamentService } from './services/tournament.service';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    @if (service.syncError()) {
      <p class="sync" role="alert">{{ service.syncError() }}</p>
    }
    @if (session.timedOut()) {
      <div class="timeout" role="alert">
        <p>You were logged out after 30 minutes without activity.</p>
        <a routerLink="/login" (click)="session.timedOut.set(false)">Log in</a>
        <button type="button" (click)="session.timedOut.set(false)">Close</button>
      </div>
    }
    <div class="content">
      @switch (service.status()) {
        @case ('ready') {
          <router-outlet />
        }
        @case ('loading') {
          <p class="message" role="status">Loading…</p>
        }
        @case ('error') {
          <div class="message" role="alert">
            <p>Could not load the tournament. Check your internet connection and try again.</p>
            <button type="button" (click)="service.load()">Try again</button>
          </div>
        }
      }
    </div>
    <nav aria-label="Main">
      @for (item of menu(); track item.label) {
        <a
          [routerLink]="item.path"
          routerLinkActive="active"
          ariaCurrentWhenActive="page"
          [routerLinkActiveOptions]="{ exact: item.path === '/' }"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" class="icon">
            <path [attr.d]="item.icon" />
          </svg>
          {{ item.label }}
        </a>
      }
    </nav>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      max-width: 760px;
      margin: 0 auto;
      background: var(--ground);
    }
    .content {
      flex: 1;
    }
    .timeout {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 14px;
      padding: 10px 16px;
      background: var(--peach);
      font-weight: 500;
    }
    .timeout p {
      flex: 1 1 200px;
    }
    .timeout a,
    .timeout button {
      min-height: 40px;
      display: inline-flex;
      align-items: center;
      font: inherit;
      font-weight: 600;
    }
    .timeout button {
      padding: 0 12px;
      border: 1.5px solid var(--ink);
      border-radius: 8px;
      background: transparent;
      color: var(--ink);
      cursor: pointer;
    }
    .sync {
      margin: 0;
      padding: 10px 16px;
      background: #fdeceb;
      color: #b3261e;
      font-weight: 500;
    }
    .message {
      padding: 40px 20px;
      text-align: center;
    }
    .message button {
      min-height: 44px;
      padding: 0 20px;
      border: 0;
      border-radius: 10px;
      background: var(--teal);
      color: #fff;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    nav {
      position: sticky;
      bottom: 0;
      display: flex;
      gap: 4px;
      padding: 8px 10px calc(8px + env(safe-area-inset-bottom));
      border-top: 1px solid var(--line);
      background: #fff;
    }
    a {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      min-height: 56px;
      border-radius: 12px;
      color: var(--muted);
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
    }
    a.active {
      background: var(--peach);
      color: var(--ink);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly service = inject(TournamentService);

  private readonly cloud = inject(Cloud);
  /** Logs out after 30 minutes without activity. */
  protected readonly session = inject(SessionTimeout);

  protected readonly menu = computed(() => [
    { path: '/', label: 'Home', icon: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z' },
    { path: '/matches', label: 'Matches', icon: 'M4 6h16v14H4zM4 11h16M8 3v5M16 3v5' },
    { path: '/table', label: 'Table', icon: 'M5 20v-7M12 20V5M19 20V10' },
    { path: '/teams', label: 'Teams', icon: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z' },
    {
      path: '/players',
      label: 'Players',
      icon: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21c1-5 4-7 8-7s7 2 8 7',
    },
    // The admin runs the auction. Online, logged-in team bidders get the auction room.
    ...(this.service.canEdit() || (this.service.online && this.cloud.user())
      ? [
          {
            path: this.service.canEdit() ? '/auction' : '/room',
            label: 'Auction',
            icon: 'M14 4l6 6-3 3-6-6zM11 7l-7 7 3 3 7-7M3 21h10',
          },
        ]
      : []),
  ]);

  constructor() {
    this.cloud.start();
    inject(RoomHost); // referees the online room while the organiser is signed in
    this.service.load();
  }
}
