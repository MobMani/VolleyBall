import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Cloud } from '../services/cloud';
import { PHONE_ERROR, normalisePhone } from '../services/phone';
import { TournamentService } from '../services/tournament.service';
import { readImage } from '../shared/image-file';
import { nextPage } from '../shared/next-page';
import { PageHeader } from '../shared/page-header';
import { Picture } from '../shared/picture';

export const POSITIONS = [
  'Setter',
  'Outside hitter',
  'Opposite',
  'Middle blocker',
  'Libero',
  'Defensive specialist',
];

type Field = 'name' | 'mobile' | 'jerseyNo' | 'position';

/** Registers a player into the pool. Teams pick players later, at the auction. */
@Component({
  selector: 'app-register-player',
  imports: [ReactiveFormsModule, RouterLink, PageHeader, Picture],
  template: `
    <app-page-header
      [heading]="self ? 'Complete your registration' : 'Register player'"
      [sub]="
        self
          ? 'Your number is not registered yet. Register to join tournaments.'
          : 'Teams pick players later at the auction'
      "
      [back]="self ? '/' : '/players'"
    />
    <main>
      @if (saved()) {
        <div class="card done" role="status">
          <p>
            <strong>{{ saved() }}</strong> is registered. {{ available() }} player{{
              available() === 1 ? '' : 's'
            }}
            waiting for the auction.
          </p>
          <a class="more" routerLink="/auction">Go to the auction</a>
        </div>
      }
      <form class="card form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <label class="field">
          <span>Full name</span>
          <input
            #nameInput
            formControlName="name"
            autocomplete="off"
            maxlength="40"
            [attr.aria-invalid]="invalid('name')"
            aria-describedby="name-error"
          />
          @if (invalid('name')) {
            <span class="error" id="name-error">Enter the player's name.</span>
          }
        </label>

        <label class="field">
          <span>Mobile number</span>
          <small>{{
            self
              ? 'The number you logged in with.'
              : '10 digits, e.g. 9876543210. The player logs in with it.'
          }}</small>
          <input
            formControlName="mobile"
            type="tel"
            inputmode="numeric"
            maxlength="10"
            autocomplete="off"
            [attr.aria-invalid]="invalid('mobile')"
            aria-describedby="mobile-error"
          />
          @if (invalid('mobile')) {
            <span class="error" id="mobile-error">{{ mobileError() }}</span>
          }
        </label>

        <label class="field">
          <span>Position</span>
          <select
            formControlName="position"
            [attr.aria-invalid]="invalid('position')"
            aria-describedby="position-error"
          >
            <option value="" disabled>Choose a position</option>
            @for (p of positions; track p) {
              <option [value]="p">{{ p }}</option>
            }
          </select>
          @if (invalid('position')) {
            <span class="error" id="position-error">Choose a position.</span>
          }
        </label>

        <label class="field">
          <span>Preferred jersey number (optional)</span>
          <small>The team can change it at the auction</small>
          <input
            formControlName="jerseyNo"
            type="number"
            inputmode="numeric"
            min="0"
            max="99"
            [attr.aria-invalid]="invalid('jerseyNo')"
            aria-describedby="jersey-error"
          />
          @if (invalid('jerseyNo')) {
            <span class="error" id="jersey-error">Enter a whole number from 0 to 99.</span>
          }
        </label>

        <div class="field">
          <span id="photo-label">Photo (optional)</span>
          <div class="preview">
            <app-picture kind="player" [src]="photo()" [alt]="photo() ? 'Photo preview' : ''" />
            <input
              #photoInput
              type="file"
              accept="image/*"
              aria-labelledby="photo-label"
              (change)="pickPhoto($event)"
            />
          </div>
          @if (photoError()) {
            <span class="error" role="alert">{{ photoError() }}</span>
          }
        </div>

        @if (saveError()) {
          <p class="form-error" role="alert">{{ saveError() }}</p>
        }
        <button class="primary" type="submit" [disabled]="busy()">
          {{ busy() ? 'Saving…' : self ? 'Register' : 'Register player' }}
        </button>
      </form>
    </main>
  `,
  styles: `
    .done {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 12px;
      padding: 8px 16px;
      border-left: 5px solid var(--teal);
    }
    .done strong {
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPlayer {
  private readonly service = inject(TournamentService);
  private readonly cloud = inject(Cloud);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /**
   * True when a logged-in person registers themselves (anyone but the admin gets here only
   * that way). Their mobile number is the one they logged in with and cannot be changed.
   */
  protected readonly self = !this.service.canEdit();
  protected readonly busy = signal(false);

  protected readonly positions = POSITIONS;
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.maxLength(40)]],
    mobile: ['', [Validators.required, (c: AbstractControl) => this.mobileCheck(c)]],
    position: ['', Validators.required],
    jerseyNo: [
      null as number | null,
      [Validators.min(0), Validators.max(99), Validators.pattern(/^\d+$/)],
    ],
  });
  protected readonly photo = signal('');
  protected readonly photoError = signal('');
  protected readonly saveError = signal('');
  /** Name of the player just registered, for the confirmation message. */
  protected readonly saved = signal('');
  protected readonly available = () => this.service.players().filter((p) => !p.teamId).length;
  private readonly submitted = signal(false);
  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');
  private readonly photoInput = viewChild.required<ElementRef<HTMLInputElement>>('photoInput');

  /** A real-looking number that no other player uses. */
  private mobileCheck(c: AbstractControl): ValidationErrors | null {
    if (!c.value) return null;
    const phone = normalisePhone(c.value);
    if (!phone) return { phone: true };
    return this.service.playerWithMobile(phone) ? { taken: true } : null;
  }

  protected mobileError(): string {
    const c = this.form.controls.mobile;
    if (c.hasError('taken')) {
      const other = this.service.playerWithMobile(normalisePhone(c.value)!);
      return `${other?.name ?? 'Another player'} is already registered with this number.`;
    }
    if (c.hasError('phone')) return PHONE_ERROR;
    return "Enter the player's mobile number.";
  }

  protected invalid(name: Field): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected async pickPhoto(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.photoError.set('');
    if (!file) return this.photo.set('');
    try {
      this.photo.set(await readImage(file));
    } catch {
      this.photo.set('');
      this.photoError.set('That file is not a picture. Choose a JPG, PNG or WebP image.');
    }
  }

  constructor() {
    if (this.self) {
      const mobile = this.form.controls.mobile;
      mobile.setValue((this.cloud.user()?.phone ?? '').replace(/^\+91/, ''));
      mobile.disable();
    }
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.form.controls.name.setValue(this.form.controls.name.value.trim());
    if (this.form.invalid) return;

    const { name, mobile, position, jerseyNo } = this.form.getRawValue();
    const player = {
      name,
      position,
      photo: this.photo(),
      ...(jerseyNo !== null && String(jerseyNo) !== '' ? { jerseyNo: Number(jerseyNo) } : {}),
    };
    if (this.self) {
      this.busy.set(true);
      try {
        await this.service.registerMe(player);
        // Back to where they came from, e.g. the tournament they wanted to join.
        await this.router.navigateByUrl(nextPage(this.route));
      } catch (e) {
        console.error(e);
        this.saveError.set(
          e instanceof Error ? e.message : 'Could not register. Check the internet and try again.',
        );
      } finally {
        this.busy.set(false);
      }
      return;
    }
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.service.addPlayer(player, normalisePhone(mobile)!);
    } catch (e) {
      this.saveError.set(e instanceof Error ? e.message : 'Could not save the player.');
      return;
    } finally {
      this.busy.set(false);
    }
    // Ready for the next player.
    this.saved.set(name);
    this.saveError.set('');
    this.submitted.set(false);
    this.form.reset();
    this.photo.set('');
    this.photoInput().nativeElement.value = '';
    window.scrollTo({ top: 0 });
    this.nameInput().nativeElement.focus({ preventScroll: true });
  }
}
