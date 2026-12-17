import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api.config';
import { readToken, toApiError, writeToken } from './api';

/** Who is logged in, as the API sees them. */
export interface CloudUser {
  /** "+919876543210" */
  phone: string;
  /** The number is an organiser's ("Auth:Admins" in the API's appsettings.json). */
  organiser: boolean;
  /** The player registered with this number, if any. */
  playerId: string | null;
  /** The team this number may bid for in the auction room, if any. */
  bidderTeamId: string | null;
}

interface LoginResponse {
  token: string;
  user: CloudUser;
}

/**
 * Logging in, through the API: the API sends a 6-digit code by SMS, and swaps the right code for
 * a token. The token is kept for this browser tab only and sent with every request to the API
 * (see authInterceptor in api.ts).
 */
@Injectable({ providedIn: 'root' })
export class Cloud {
  private readonly http = inject(HttpClient);
  /** undefined until it is known who is logged in. */
  readonly user = signal<CloudUser | null | undefined>(readToken() ? undefined : null);
  readonly organiser = computed(() => !!this.user()?.organiser);
  private started = false;
  private codePhone = '';

  /** Finds out who is logged in, from the token saved in this tab. */
  start(): void {
    if (this.started) return;
    this.started = true;
    if (readToken()) this.refreshMe().catch(() => undefined);
  }

  /**
   * Asks the API again who is logged in: being a player or a team's bidder can change at any
   * time. A token that is no longer accepted logs out.
   */
  async refreshMe(): Promise<CloudUser | null> {
    if (!readToken()) {
      this.user.set(null);
      return null;
    }
    try {
      const me = await firstValueFrom(this.http.get<CloudUser>(`${API_URL}/auth/me`));
      this.user.set(me);
      return me;
    } catch (e) {
      const err = toApiError(e);
      if (err.status === 401) {
        writeToken(null);
        this.user.set(null);
        return null;
      }
      // Offline for a moment: keep whoever was logged in.
      if (this.user() === undefined) this.user.set(null);
      throw err;
    }
  }

  /** Sends the SMS code. */
  async sendCode(phone: string): Promise<void> {
    try {
      await firstValueFrom(this.http.post(`${API_URL}/auth/code`, { phone }));
      this.codePhone = phone;
    } catch (e) {
      throw toApiError(e, 'Could not send the code. Try again in a minute.');
    }
  }

  async confirmCode(code: string): Promise<void> {
    if (!this.codePhone) throw new Error('Send the code first');
    try {
      const res = await firstValueFrom(
        this.http.post<LoginResponse>(`${API_URL}/auth/login`, { phone: this.codePhone, code }),
      );
      writeToken(res.token);
      this.codePhone = '';
      this.user.set(res.user);
    } catch (e) {
      throw toApiError(e, 'Could not log in. Try again.');
    }
  }

  async signOut(): Promise<void> {
    writeToken(null);
    this.user.set(null);
  }
}
