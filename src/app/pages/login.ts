import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Cloud } from '../services/cloud';
import { PHONE_ERROR, formatPhone, normalisePhone } from '../services/phone';
import { TournamentService } from '../services/tournament.service';
import { nextPage } from '../shared/next-page';
import { PageHeader } from '../shared/page-header';

/** Log in with a mobile number and a one-time code sent by SMS. Used by everyone. */
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, PageHeader],
  template: `
    <app-page-header heading="Log in" sub="With your mobile number" back="/" />
    <main>
      @if (!service.online) {
        <p class="card notice" role="note">
          SMS codes are not switched on yet (they need the online setup), so for now Login only
          remembers the number on this device.
        </p>
      }
      @if (cloud.user(); as u) {
        <div class="card empty">
          <p>
            Logged in as <strong>{{ format(u.phone) }}</strong>.
          </p>
          @if (u.organiser) {
            <p>
              You are the <strong>admin</strong>: you can register teams and players, create
              tournaments, delete and run the auction.
            </p>
            <a class="add" routerLink="/auction">Run the auction</a>
          } @else {
            @if (bidderTeam(); as teamId) {
              <p>
                You bid for <strong>{{ service.team(teamId)?.name ?? 'a team' }}</strong> in the
                auction room.
              </p>
              <a class="add" routerLink="/room">Go to the auction room</a>
            }
            @if (playerName(); as name) {
              <p>
                You are registered as the player <strong>{{ name }}</strong>.
              </p>
            }
            @if (!bidderTeam() && !playerName() && looked()) {
              <p>This number is not registered as a player or a team's bidder yet.</p>
            }
          }
          <button type="button" class="secondary" (click)="logOut()">Log out</button>
        </div>
      } @else if (cloud.user() === undefined) {
        <p role="status">Loading…</p>
      } @else if (step() === 'phone') {
        <form class="card form" [formGroup]="phoneForm" (ngSubmit)="send()" novalidate>
          <label class="field">
            <span>Mobile number</span>
            <small>10 digits, e.g. 9876543210</small>
            <input
              formControlName="phone"
              type="tel"
              inputmode="numeric"
              maxlength="10"
              autocomplete="tel"
              [attr.aria-invalid]="!!phoneError()"
              aria-describedby="phone-error"
            />
            @if (phoneError()) {
              <span class="error" id="phone-error">{{ phoneError() }}</span>
            }
          </label>

          <div class="field">
            <span id="check-label">Type the number shown</span>
            <div class="check-row">
              <span class="check-code" aria-hidden="true">{{ checkCode() }}</span>
              <button
                type="button"
                class="secondary small"
                aria-label="Show a different number to type"
                (click)="newCheck()"
              >
                Refresh
              </button>
            </div>
            <input
              formControlName="check"
              inputmode="numeric"
              autocomplete="off"
              maxlength="4"
              aria-labelledby="check-label"
              [attr.aria-description]="'The number is ' + checkCode().split('').join(' ')"
              [attr.aria-invalid]="!!checkError()"
              aria-describedby="check-error"
            />
            @if (checkError()) {
              <span class="error" id="check-error">{{ checkError() }}</span>
            }
          </div>
          <!-- Firebase attaches its invisible robot check to this button. -->
          <button id="send-code" class="primary" type="submit" [disabled]="busy()">
            {{ busy() ? 'Sending code…' : 'Login' }}
          </button>
        </form>
      } @else {
        <form class="card form" [formGroup]="codeForm" (ngSubmit)="confirm()" novalidate>
          <p>
            We sent a 6-digit code to <strong>{{ format(phone()) }}</strong>.
          </p>
          <label class="field">
            <span>Code</span>
            <input
              formControlName="code"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              [attr.aria-invalid]="!!codeError()"
              aria-describedby="code-error"
            />
            @if (codeError()) {
              <span class="error" id="code-error">{{ codeError() }}</span>
            }
          </label>
          <button class="primary" type="submit" [disabled]="busy()">
            {{ busy() ? 'Checking…' : 'Log in' }}
          </button>
          <button type="button" class="secondary" (click)="step.set('phone')">
            Change number or send again
          </button>
        </form>
      }
    </main>
  `,
  styles: `
    .check-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .check-code {
      padding: 6px 14px;
      border-radius: 10px;
      background: repeating-linear-gradient(135deg, var(--ground) 0 6px, #fff 6px 12px);
      font:
        700 30px 'Barlow Condensed',
        sans-serif;
      letter-spacing: 8px;
      user-select: none;
    }
    .small {
      min-height: 38px;
      font-size: 14px;
    }
    .notice {
      padding: 12px 16px;
      border-left: 5px solid var(--orange);
      font-size: 15px;
    }
    strong {
      font-weight: 600;
    }
    .secondary {
      align-self: flex-start;
      min-height: 44px;
      padding: 0 16px;
      border: 1.5px solid var(--teal);
      border-radius: 10px;
      background: #fff;
      color: var(--teal);
      font:
        600 15px 'Barlow',
        sans-serif;
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
  protected readonly service = inject(TournamentService);
  protected readonly cloud = inject(Cloud);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly format = formatPhone;
  protected readonly step = signal<'phone' | 'code'>('phone');
  protected readonly phone = signal('');
  protected readonly busy = signal(false);
  protected readonly phoneError = signal('');
  protected readonly codeError = signal('');
  protected readonly bidderTeam = signal<string | null>(null);
  protected readonly playerName = signal<string | null>(null);
  protected readonly looked = signal(false);

  protected readonly phoneForm = this.fb.group({
    phone: ['', Validators.required],
    check: [''],
  });
  /** On-screen check against accidental taps. Not a security measure: Firebase does that. */
  protected readonly checkCode = signal(randomCode());
  protected readonly checkError = signal('');

  protected newCheck(): void {
    this.checkCode.set(randomCode());
    this.phoneForm.controls.check.setValue('');
  }
  protected readonly codeForm = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  constructor() {
    this.cloud.start();
    // After logging in, find out whether this number is a team's bidder or a player.
    effect(() => {
      const u = this.cloud.user();
      untracked(async () => {
        this.looked.set(false);
        this.bidderTeam.set(null);
        this.playerName.set(null);
        if (!u || u.organiser) return;
        if (!this.cloud.enabled) {
          // Offline: look the number up in this browser's players.
          this.playerName.set(this.service.playerWithMobile(u.phone)?.name ?? null);
          this.looked.set(true);
          return;
        }
        const [teamId, playerId] = await Promise.all([
          this.cloud.bidderTeamFor(u.phone),
          this.cloud.playerIdFor(u.phone),
        ]);
        this.bidderTeam.set(teamId);
        this.playerName.set(this.service.players().find((p) => p.id === playerId)?.name ?? null);
        this.looked.set(true);
      });
    });
  }

  /**
   * After logging in: the admin and registered players go to the home page; a number that is
   * not a registered player yet goes to the player form to register.
   */
  private async goAfterLogin(): Promise<void> {
    const registered = this.cloud.organiser() || !!(await this.service.myPlayerId());
    // "?next=/matches" when the login started from a JOIN button.
    const next = nextPage(this.route);
    if (registered) await this.router.navigateByUrl(next);
    else {
      await this.router.navigate(['/players/new'], {
        queryParams: next === '/' ? {} : { next },
      });
    }
  }

  /** Logs out and shows the login form again. */
  protected async logOut(): Promise<void> {
    await this.cloud.signOut().catch(console.error);
    this.step.set('phone');
    this.phoneForm.reset();
    this.newCheck();
  }

  protected async send(): Promise<void> {
    const phone = normalisePhone(this.phoneForm.controls.phone.value);
    this.phoneError.set(phone ? '' : PHONE_ERROR);
    const typed = this.phoneForm.controls.check.value.trim();
    const checkOk = typed === this.checkCode();
    this.checkError.set(
      checkOk
        ? ''
        : typed
          ? 'That is not the number shown. Try this new one.'
          : 'Type the number shown.',
    );
    if (!checkOk && typed) this.newCheck();
    if (!phone || !checkOk) return;
    // Each number is used once.
    this.newCheck();
    if (!this.service.online) {
      // Offline there is no SMS yet: remember the number on this device and go home.
      this.cloud.loginOffline(phone);
      this.phoneForm.reset();
      await this.goAfterLogin();
      return;
    }
    this.busy.set(true);
    try {
      await this.cloud.sendCode(phone, 'send-code');
      this.phone.set(phone);
      this.codeForm.reset();
      this.codeError.set('');
      this.step.set('code');
    } catch (e) {
      console.error(e);
      this.phoneError.set(messageFor(e, 'Could not send the code. Try again in a minute.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async confirm(): Promise<void> {
    if (this.codeForm.invalid) {
      this.codeError.set('Enter the 6-digit code from the SMS.');
      return;
    }
    this.busy.set(true);
    try {
      await this.cloud.confirmCode(this.codeForm.controls.code.value);
      this.step.set('phone');
      this.phoneForm.reset();
      await this.goAfterLogin();
    } catch (e) {
      console.error(e);
      this.codeError.set(messageFor(e, 'Could not log in. Try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}

/** A random 4-digit number, e.g. "0472". */
function randomCode(): string {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0');
}

/** Plain words for the Firebase errors people actually hit. */
function messageFor(e: unknown, fallback: string): string {
  const code = (e as { code?: string }).code ?? '';
  if (code.includes('invalid-verification-code')) return 'That code is not right. Check the SMS.';
  if (code.includes('code-expired')) return 'That code has expired. Send a new one.';
  if (code.includes('invalid-phone-number')) return 'That mobile number is not valid.';
  if (code.includes('too-many-requests') || code.includes('quota-exceeded')) {
    return 'Too many tries. Wait a while and try again.';
  }
  if (code.includes('network')) return 'No internet connection.';
  return fallback;
}
