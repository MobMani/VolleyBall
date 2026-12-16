import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TournamentService } from '../services/tournament.service';
import { PageHeader } from '../shared/page-header';

@Component({
  selector: 'app-rules',
  imports: [PageHeader],
  template: `
    <app-page-header heading="Rules" sub="Same for every match" back="/" />
    <main>
      <div class="card">
        @for (r of service.rules(); track r.title) {
          <section>
            <h2>{{ r.title }}</h2>
            <p>{{ r.text }}</p>
          </section>
        }
      </div>
    </main>
  `,
  styles: `
    .card {
      padding: 4px 16px;
    }
    section {
      padding: 13px 0;
      border-bottom: 1px solid var(--line);
    }
    section:last-child {
      border-bottom: 0;
    }
    h2 {
      margin-bottom: 3px;
      font-size: 22px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Rules {
  protected readonly service = inject(TournamentService);
}
