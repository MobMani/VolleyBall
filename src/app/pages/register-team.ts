import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { TournamentService } from '../services/tournament.service';
import { readImage } from '../shared/image-file';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';

@Component({
  selector: 'app-register-team',
  imports: [ReactiveFormsModule, PageHeader, Picture],
  template: `
    <app-page-header heading="Register team" sub="Add a team to the tournament" back="/teams" />
    <main>
      <form class="card form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <label class="field">
          <span>Team name</span>
          <input
            formControlName="name"
            autocomplete="off"
            maxlength="40"
            [attr.aria-invalid]="invalid('name')"
            aria-describedby="name-error"
          />
          @if (invalid('name')) {
            <span class="error" id="name-error">{{ error('name', 'a team name') }}</span>
          }
        </label>

        <label class="field">
          <span>Short name</span>
          <small>Shown in filters and on small screens, e.g. "Smashers"</small>
          <input
            formControlName="shortName"
            autocomplete="off"
            maxlength="14"
            [attr.aria-invalid]="invalid('shortName')"
            aria-describedby="short-error"
          />
          @if (invalid('shortName')) {
            <span class="error" id="short-error">{{ error('shortName', 'a short name') }}</span>
          }
        </label>

        <div class="field">
          <span id="logo-label">Logo (optional)</span>
          <div class="preview">
            <app-picture [src]="logo()" [alt]="logo() ? 'Logo preview' : ''" />
            <input
              type="file"
              accept="image/*"
              aria-labelledby="logo-label"
              (change)="pickLogo($event)"
            />
          </div>
          @if (logoError()) {
            <span class="error" role="alert">{{ logoError() }}</span>
          }
        </div>

        @if (saveError()) {
          <p class="form-error" role="alert">{{ saveError() }}</p>
        }
        <button class="primary" type="submit">Register team</button>
      </form>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterTeam {
  private readonly service = inject(TournamentService);
  private readonly router = inject(Router);

  /** Rejects a name another team already uses, ignoring case and spaces. */
  private readonly unique =
    (key: 'name' | 'shortName'): ValidatorFn =>
    (c: AbstractControl) => {
      const value = normalise(c.value);
      return value && this.service.teams().some((t) => normalise(t[key]) === value)
        ? { taken: true }
        : null;
    };

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.maxLength(40), this.unique('name')]],
    shortName: ['', [Validators.required, Validators.maxLength(14), this.unique('shortName')]],
  });
  protected readonly logo = signal('');
  protected readonly logoError = signal('');
  protected readonly saveError = signal('');
  private readonly submitted = signal(false);

  protected invalid(name: 'name' | 'shortName'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected error(name: 'name' | 'shortName', what: string): string {
    const c = this.form.controls[name];
    if (c.hasError('taken')) return 'Another team already has this name.';
    return `Enter ${what}.`;
  }

  protected async pickLogo(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.logoError.set('');
    if (!file) return this.logo.set('');
    try {
      this.logo.set(await readImage(file));
    } catch {
      this.logo.set('');
      this.logoError.set('That file is not a picture. Choose a JPG, PNG or WebP image.');
    }
  }

  private saving = false;

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    // Trim before checking, so "  " is not accepted as a name.
    const { name, shortName } = this.form.getRawValue();
    this.form.setValue({ name: name.trim(), shortName: shortName.trim() });
    if (this.form.invalid || this.saving) return;

    this.saving = true;
    try {
      const id = await this.service.addTeam({ ...this.form.getRawValue(), logo: this.logo() });
      await this.router.navigate(['/teams', id]);
    } catch (e) {
      this.saveError.set(e instanceof Error ? e.message : 'Could not save the team.');
    } finally {
      this.saving = false;
    }
  }
}

function normalise(value: string): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}
