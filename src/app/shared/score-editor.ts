import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Match, MatchStatus, SetScore, Tournament } from '../models/models';
import { matchDecided, matchProblem, setFinished, setTarget } from '../services/set-rules';
import { TournamentService } from '../services/tournament.service';

type Side = 'home' | 'away';

/**
 * The organiser's controls for a match. Live: a +1 button per team that saves at once, so
 * everyone following the match sees the score. Correct: type in all the set scores, e.g. to
 * enter a result after the match or fix a mistake.
 */
@Component({
  selector: 'app-score-editor',
  imports: [FormsModule],
  template: `
    @let m = match();
    @let t = tournament();
    <section class="card editor" aria-labelledby="score-heading">
      <h2 id="score-heading">Score</h2>

      @if (!correcting()) {
        @if (m.status === 'upcoming') {
          <p>The match has not started.</p>
          <div class="actions">
            <button class="primary" type="button" [disabled]="saving()" (click)="start()">
              Start match
            </button>
            <button class="plain" type="button" (click)="correct()">Enter the result</button>
          </div>
        } @else if (m.status === 'live') {
          @if (current(); as c) {
            <p class="set-name">
              Set {{ m.sets.length }} <small>to {{ c.target }}, win by 2</small>
            </p>
            <div class="tally">
              @for (side of sides; track side) {
                <div class="side">
                  <span class="team">{{ names()[side] }}</span>
                  <output [attr.aria-label]="names()[side] + ' points'">{{ c.set[side] }}</output>
                  <button
                    class="point"
                    type="button"
                    [disabled]="saving() || c.finished"
                    [attr.aria-label]="'Point to ' + names()[side]"
                    (click)="point(side, 1)"
                  >
                    +1
                  </button>
                  <button
                    class="plain"
                    type="button"
                    [disabled]="saving() || c.set[side] === 0"
                    [attr.aria-label]="'Take a point off ' + names()[side]"
                    (click)="point(side, -1)"
                  >
                    −1
                  </button>
                </div>
              }
            </div>
          }
          <div class="actions">
            @if (decided()) {
              <button class="primary" type="button" [disabled]="saving()" (click)="finish()">
                Finish match
              </button>
            } @else if (current()?.finished) {
              <button class="primary" type="button" [disabled]="saving()" (click)="nextSet()">
                Start set {{ m.sets.length + 1 }}
              </button>
            }
            <button class="plain" type="button" (click)="correct()">Correct scores</button>
          </div>
        } @else {
          <p>The match is finished and counts in the points table.</p>
          <div class="actions">
            <button class="plain" type="button" (click)="correct()">Correct scores</button>
          </div>
        }
      } @else {
        <form class="sets" (ngSubmit)="saveCorrection()">
          <table>
            <thead>
              <tr>
                <th scope="col" class="left">Set</th>
                <th scope="col">{{ names().home }}</th>
                <th scope="col">{{ names().away }}</th>
              </tr>
            </thead>
            <tbody>
              @for (s of draft(); track $index; let i = $index) {
                <tr>
                  <th scope="row" class="left">
                    {{ i + 1 }} <small>to {{ target(i) }}</small>
                  </th>
                  @for (side of sides; track side) {
                    <td>
                      <input
                        type="number"
                        inputmode="numeric"
                        min="0"
                        max="99"
                        [name]="side + i"
                        [attr.aria-label]="'Set ' + (i + 1) + ' ' + names()[side]"
                        [ngModel]="s[side]"
                        (ngModelChange)="type(i, side, $event)"
                      />
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
          <div class="actions">
            <button
              class="plain"
              type="button"
              [disabled]="draft().length >= t.bestOf"
              (click)="addSet()"
            >
              Add set
            </button>
            <button class="plain" type="button" [disabled]="!draft().length" (click)="removeSet()">
              Remove last set
            </button>
          </div>
          <label class="field">
            <span>Status</span>
            <select
              name="status"
              [ngModel]="draftStatus()"
              (ngModelChange)="draftStatus.set($event)"
            >
              <option value="upcoming">Not started</option>
              <option value="live">Live</option>
              <option value="completed">Finished</option>
            </select>
          </label>
          @if (draftProblem(); as p) {
            <p class="hint" role="status">{{ p }}</p>
          }
          <div class="actions">
            <button class="primary" type="submit" [disabled]="saving() || !!draftProblem()">
              Save score
            </button>
            <button class="plain" type="button" (click)="correcting.set(false)">Cancel</button>
          </div>
        </form>
      }

      @if (error()) {
        <p class="form-error" role="alert">{{ error() }}</p>
      }
    </section>
  `,
  styles: `
    .editor {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 16px;
    }
    h2 {
      margin: 0;
    }
    p {
      margin: 0;
    }
    small {
      font-weight: 400;
      color: var(--muted);
    }
    .set-name {
      font-weight: 600;
    }
    .tally {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .side {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .team {
      font-weight: 600;
      text-align: center;
    }
    output {
      font-size: 44px;
      font-weight: 700;
      line-height: 1;
    }
    .point {
      width: 100%;
      min-height: 64px;
      border: 0;
      border-radius: 12px;
      background: var(--teal);
      color: #fff;
      font:
        700 24px 'Barlow',
        sans-serif;
      cursor: pointer;
    }
    .point:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .plain {
      min-height: 44px;
      padding: 0 14px;
      border: 1.5px solid var(--muted);
      border-radius: 10px;
      background: #fff;
      color: var(--ink);
      font:
        600 15px 'Barlow',
        sans-serif;
      cursor: pointer;
    }
    .plain:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .sets {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    table {
      width: 100%;
    }
    td input {
      box-sizing: border-box;
      width: 100%;
      height: 44px;
      padding: 0 8px;
      border: 1.5px solid var(--muted);
      border-radius: 8px;
      font: inherit;
      text-align: center;
    }
    .hint {
      font-size: 14px;
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScoreEditor {
  private readonly service = inject(TournamentService);
  readonly match = input.required<Match>();
  readonly tournament = input.required<Tournament>();

  protected readonly sides: Side[] = ['home', 'away'];
  protected readonly names = computed(() => ({
    home: this.service.team(this.match().homeId)?.shortName ?? 'Home',
    away: this.service.team(this.match().awayId)?.shortName ?? 'Away',
  }));

  protected readonly saving = signal(false);
  protected readonly error = signal('');

  /** The set being played in a live match. */
  protected readonly current = computed(() => {
    const sets = this.match().sets;
    if (!sets.length) return null;
    const target = setTarget(this.tournament(), sets.length - 1);
    const set = sets[sets.length - 1];
    return { set, target, finished: setFinished(set, target) };
  });
  protected readonly decided = computed(() => matchDecided(this.match().sets, this.tournament()));

  protected target(index: number): number {
    return setTarget(this.tournament(), index);
  }

  // ---- Live ----

  protected async start(): Promise<void> {
    await this.save('live', [{ home: 0, away: 0 }]);
  }

  protected async point(side: Side, change: 1 | -1): Promise<void> {
    const sets = this.match().sets.map((s) => ({ ...s }));
    const last = sets[sets.length - 1];
    last[side] = Math.max(0, last[side] + change);
    await this.save('live', sets);
  }

  protected async nextSet(): Promise<void> {
    await this.save('live', [...this.match().sets, { home: 0, away: 0 }]);
  }

  protected async finish(): Promise<void> {
    await this.save('completed', this.match().sets);
  }

  // ---- Correct ----

  protected readonly correcting = signal(false);
  protected readonly draft = signal<SetScore[]>([]);
  protected readonly draftStatus = signal<MatchStatus>('upcoming');
  protected readonly draftProblem = computed(() =>
    matchProblem(this.draftStatus(), this.draft(), this.tournament()),
  );

  protected correct(): void {
    const m = this.match();
    this.draft.set(m.sets.length ? m.sets.map((s) => ({ ...s })) : [{ home: 0, away: 0 }]);
    this.draftStatus.set(m.status === 'upcoming' ? 'completed' : m.status);
    this.error.set('');
    this.correcting.set(true);
  }

  protected type(index: number, side: Side, value: number | null): void {
    this.draft.update((sets) =>
      sets.map((s, i) => (i === index ? { ...s, [side]: value ?? 0 } : s)),
    );
  }

  protected addSet(): void {
    this.draft.update((sets) => [...sets, { home: 0, away: 0 }]);
  }

  protected removeSet(): void {
    this.draft.update((sets) => sets.slice(0, -1));
  }

  protected async saveCorrection(): Promise<void> {
    if (this.draftProblem()) return;
    const status = this.draftStatus();
    if (await this.save(status, status === 'upcoming' ? [] : this.draft())) {
      this.correcting.set(false);
    }
  }

  /** Sends the score. Returns true when it was saved. */
  private async save(status: MatchStatus, sets: SetScore[]): Promise<boolean> {
    if (this.saving()) return false;
    this.saving.set(true);
    this.error.set('');
    try {
      await this.service.setScore(this.match().id, status, sets);
      return true;
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not save the score.');
      return false;
    } finally {
      this.saving.set(false);
    }
  }
}
