import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Cloud } from '../services/cloud';
import { TournamentService } from '../services/tournament.service';
import { CourtCard } from '../shared/court-card';
import { MatchCard } from '../shared/match-card';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';

@Component({
  selector: 'app-home',
  imports: [DatePipe, RouterLink, CourtCard, MatchCard, PageHeader, Picture],
  template: `
    @if (service.tournament(); as t) {
      <app-page-header
        [heading]="t.name"
        [sub]="
          (t.startDate | date: 'd MMM') +
          ' to ' +
          (t.endDate | date: 'd MMM y') +
          ', ' +
          service.teams().length +
          ' teams'
        "
      >
        <div class="head-links">
          @if (cloud.user()) {
            <button type="button" class="rules" (click)="logOut()">Log out</button>
          }
          <a class="rules" routerLink="/rules">Rules</a>
        </div>
      </app-page-header>
    }
    <main>
      @if (featured(); as m) {
        <h2>{{ m.status === 'live' ? 'Live now' : 'Next match' }}</h2>
        <a class="plain" [routerLink]="['/matches', m.id]">
          <app-court-card [match]="m">
            <div class="when">
              <strong>{{ m.dateTime | date: 'EEE d MMM, h:mm a' }}</strong><span>{{
                m.venue
              }}</span>
            </div>
          </app-court-card>
        </a>
      }
      @if (service.results()[0]; as latest) {
        <div class="row">
          <h2>Latest result</h2>
          <a class="more" routerLink="/matches">All matches</a>
        </div>
        <app-match-card [match]="latest" />
      }
      @if (!service.teams().length) {
        <div class="card empty">
          <p>No teams have registered yet.</p>
          @if (service.canEdit()) {
            <a class="add" routerLink="/teams/new">Register a team</a>
          }
        </div>
      } @else {
        <div class="row">
          <h2>Top of the table</h2>
          <a class="more" routerLink="/table">Full table</a>
        </div>
        <ol class="card">
          @for (s of service.standings().slice(0, 3); track s.teamId) {
            <li>
              <span class="num rank">{{ $index + 1 }}</span>
              <app-picture [src]="service.team(s.teamId)?.logo" />
              <span class="name">{{ service.team(s.teamId)?.name }}</span>
              <span class="num">{{ s.points }} {{ s.points === 1 ? 'pt' : 'pts' }}</span>
            </li>
          }
        </ol>
      }
    </main>
  `,
  styles: `
    .head-links {
      display: flex;
      gap: 8px;
    }
    button.rules {
      background: transparent;
      font-family: inherit;
      cursor: pointer;
    }
    .rules {
      display: flex;
      align-items: center;
      min-height: 44px;
      padding: 0 16px;
      border: 1.5px solid #fff;
      border-radius: 10px;
      color: #fff;
      font-size: 15px;
      font-weight: 600;
      text-decoration: none;
    }
    .plain {
      color: inherit;
      text-decoration: none;
    }
    .when {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 15px;
    }
    .when strong {
      font-weight: 600;
    }
    ol {
      margin: 0;
      padding: 8px 14px;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 38px;
      font-weight: 500;
    }
    li .num {
      font-size: 21px;
    }
    li app-picture {
      width: 26px;
      height: 26px;
    }
    .rank {
      width: 12px;
    }
    .name {
      flex: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly service = inject(TournamentService);
  protected readonly cloud = inject(Cloud);
  private readonly router = inject(Router);

  /** Logs out and opens the login page. */
  protected async logOut(): Promise<void> {
    await this.cloud.signOut().catch(console.error);
    await this.router.navigateByUrl('/login');
  }
  protected readonly featured = computed(
    () => this.service.live()[0] ?? this.service.upcoming()[0],
  );
}
