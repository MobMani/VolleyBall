import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { TournamentFormat } from '../services/registrations';
import { TournamentService, today } from '../services/tournament.service';
import { PageHeader } from '../shared/page-header';

/** Creates a tournament. It is listed under Upcoming on the Matches page. */
@Component({
  selector: 'app-new-tournament',
  imports: [ReactiveFormsModule, PageHeader],
  template: `
    <app-page-header heading="New tournament" sub="It will show under Upcoming" back="/matches" />
    <main>
      <form class="card form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <label class="field">
          <span>Tournament name</span>
          <input
            formControlName="name"
            autocomplete="off"
            maxlength="60"
            [attr.aria-invalid]="invalid('name')"
            aria-describedby="name-error"
          />
          @if (invalid('name')) {
            <span class="error" id="name-error">{{
              form.controls.name.hasError('taken')
                ? 'A tournament with this name already exists.'
                : 'Enter a name.'
            }}</span>
          }
        </label>

        <div class="pair">
          <label class="field">
            <span>Start date</span>
            <input
              formControlName="startDate"
              type="date"
              [min]="minDate"
              [attr.aria-invalid]="invalid('startDate')"
              aria-describedby="start-error"
            />
            @if (invalid('startDate')) {
              <span class="error" id="start-error">{{
                form.controls.startDate.hasError('past')
                  ? 'Choose today or a later date.'
                  : 'Choose the start date.'
              }}</span>
            }
          </label>
          <label class="field">
            <span>End date (optional)</span>
            <input
              formControlName="endDate"
              type="date"
              [min]="form.controls.startDate.value || minDate"
              [attr.aria-invalid]="endInvalid()"
              aria-describedby="end-error"
            />
            @if (endInvalid()) {
              <span class="error" id="end-error">Must be on or after the start date.</span>
            }
          </label>
        </div>

        <fieldset class="field">
          <legend>Format</legend>
          @for (f of formats; track f.value) {
            <label class="choice">
              <input type="radio" formControlName="format" [value]="f.value" />
              <span>
                <strong>{{ f.label }}</strong>
                <small>{{ f.hint }}</small>
              </span>
            </label>
          }
        </fieldset>

        @if (saveError()) {
          <p class="form-error" role="alert">{{ saveError() }}</p>
        }
        <button class="primary" type="submit">Create tournament</button>
      </form>
    </main>
  `,
  styles: `
    .pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    fieldset {
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      margin-bottom: 6px;
      padding: 0;
      font-weight: 600;
    }
    .choice {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border: 1.5px solid var(--line);
      border-radius: 10px;
      cursor: pointer;
    }
    .choice:has(input:checked) {
      border-color: var(--teal);
      background: var(--ground);
    }
    .choice input {
      width: 20px;
      height: 20px;
      margin: 2px 0 0;
      accent-color: var(--teal);
    }
    .choice strong {
      display: block;
      font-weight: 600;
    }
    .choice small {
      color: var(--muted);
      font-size: 14px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewTournament {
  private readonly service = inject(TournamentService);
  private readonly router = inject(Router);

  protected readonly minDate = today();
  protected readonly formats: { value: TournamentFormat; label: string; hint: string }[] = [
    { value: 'league', label: 'League', hint: 'Every team plays every other team.' },
    { value: 'knockout', label: 'Knockout', hint: 'Lose once and the team is out.' },
  ];

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      name: [
        '',
        [
          Validators.required,
          Validators.maxLength(60),
          (c: AbstractControl): ValidationErrors | null => {
            const name = String(c.value ?? '')
              .trim()
              .toLowerCase();
            return name && this.service.tournaments().some((t) => t.name.toLowerCase() === name)
              ? { taken: true }
              : null;
          },
        ],
      ],
      startDate: [
        '',
        [
          Validators.required,
          (c: AbstractControl) => (c.value && c.value < today() ? { past: true } : null),
        ],
      ],
      endDate: [''],
      format: ['league' as TournamentFormat],
    },
    {
      validators: (g) => {
        const { startDate, endDate } = g.getRawValue();
        return startDate && endDate && endDate < startDate ? { endBeforeStart: true } : null;
      },
    },
  );
  protected readonly saveError = signal('');
  private readonly submitted = signal(false);

  protected invalid(name: 'name' | 'startDate'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected endInvalid(): boolean {
    return (
      this.form.hasError('endBeforeStart') &&
      (this.form.controls.endDate.touched || this.submitted())
    );
  }

  private saving = false;

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.form.controls.name.setValue(this.form.controls.name.value.trim());
    if (this.form.invalid || this.saving) return;
    this.saving = true;
    try {
      await this.service.addTournament(this.form.getRawValue());
      await this.router.navigate(['/matches']);
    } catch (e) {
      this.saveError.set(e instanceof Error ? e.message : 'Could not save the tournament.');
    } finally {
      this.saving = false;
    }
  }
}
