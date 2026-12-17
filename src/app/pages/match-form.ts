import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { TournamentService } from '../services/tournament.service';
import { PageHeader } from '../shared/page-header';

type Field = 'homeId' | 'awayId' | 'dateTime' | 'venue';

/** Adds a fixture (/matches/new) or changes one (/matches/:id/edit). Organiser only. */
@Component({
  selector: 'app-match-form',
  imports: [ReactiveFormsModule, PageHeader],
  template: `
    <app-page-header
      [heading]="id() ? 'Edit match ' + id() : 'Add match'"
      [sub]="id() ? 'Teams, time and venue' : 'Add a fixture to the schedule'"
      [back]="id() ? '/matches/' + id() : '/matches'"
    />
    <main>
      @if (id() && !match()) {
        <p>This match is not in the list.</p>
      } @else if (service.teams().length < 2) {
        <p>Register at least two teams before adding matches.</p>
      } @else {
        <form class="card form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <label class="field">
            <span>Home team</span>
            <select
              formControlName="homeId"
              [attr.aria-invalid]="invalid('homeId')"
              aria-describedby="home-error"
            >
              <option value="">Choose a team</option>
              @for (t of service.teams(); track t.id) {
                <option [value]="t.id">{{ t.name }}</option>
              }
            </select>
            @if (invalid('homeId')) {
              <span class="error" id="home-error">Choose the home team.</span>
            }
          </label>

          <label class="field">
            <span>Away team</span>
            <select
              formControlName="awayId"
              [attr.aria-invalid]="invalid('awayId') || sameTeam()"
              aria-describedby="away-error"
            >
              <option value="">Choose a team</option>
              @for (t of service.teams(); track t.id) {
                <option [value]="t.id">{{ t.name }}</option>
              }
            </select>
            @if (invalid('awayId')) {
              <span class="error" id="away-error">Choose the away team.</span>
            } @else if (sameTeam()) {
              <span class="error" id="away-error">A team cannot play itself.</span>
            }
          </label>

          <label class="field">
            <span>Date and time</span>
            <input
              type="datetime-local"
              formControlName="dateTime"
              [attr.aria-invalid]="invalid('dateTime')"
              aria-describedby="date-error"
            />
            @if (invalid('dateTime')) {
              <span class="error" id="date-error">Enter the date and start time.</span>
            }
          </label>

          <label class="field">
            <span>Venue (optional)</span>
            <input formControlName="venue" autocomplete="off" maxlength="60" />
          </label>

          @if (saveError()) {
            <p class="form-error" role="alert">{{ saveError() }}</p>
          }
          <button class="primary" type="submit" [disabled]="saving()">
            {{ id() ? 'Save changes' : 'Add match' }}
          </button>
        </form>
      }
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatchForm {
  protected readonly service = inject(TournamentService);
  private readonly router = inject(Router);
  /** Filled from the route when editing: /matches/:id/edit */
  readonly id = input<string>();

  protected readonly match = computed(() => {
    const id = this.id();
    return id ? this.service.match(id) : undefined;
  });

  protected readonly form = inject(NonNullableFormBuilder).group({
    homeId: ['', Validators.required],
    awayId: ['', Validators.required],
    dateTime: ['', Validators.required],
    venue: [''],
  });
  private readonly values = signal(this.form.getRawValue());
  protected readonly sameTeam = computed(() => {
    const v = this.values();
    return !!v.homeId && v.homeId === v.awayId;
  });
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');
  private readonly submitted = signal(false);

  constructor() {
    this.form.valueChanges.subscribe(() => this.values.set(this.form.getRawValue()));
    // Fill the form once the match has loaded, unless the organiser has started typing.
    effect(() => {
      const m = this.match();
      if (!m) return;
      untracked(() => {
        if (this.form.dirty) return;
        this.form.setValue({
          homeId: m.homeId,
          awayId: m.awayId,
          dateTime: m.dateTime.slice(0, 16),
          venue: m.venue ?? '',
        });
      });
    });
  }

  protected invalid(name: Field): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.form.controls.venue.setValue(this.form.controls.venue.value.trim());
    if (this.form.invalid || this.sameTeam() || this.saving()) return;

    this.saving.set(true);
    this.saveError.set('');
    try {
      const details = this.form.getRawValue();
      const id = this.id();
      if (id) await this.service.updateMatch(id, details);
      const saved = id ?? (await this.service.addMatch(details));
      await this.router.navigate(['/matches', saved]);
    } catch (e) {
      this.saveError.set(e instanceof Error ? e.message : 'Could not save the match.');
    } finally {
      this.saving.set(false);
    }
  }
}
