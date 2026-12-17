import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Cloud } from './cloud';

/** Log out after this long without a tap, click, key press or scroll. */
export const IDLE_LIMIT_MS = 30 * 60 * 1000;

const LAST_ACTIVE_KEY = 'volley-last-active';
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/**
 * Logs the user out after 30 minutes without activity. The time of the last activity is kept
 * for this tab, so the limit also applies across a page refresh or a sleeping laptop.
 */
@Injectable({ providedIn: 'root' })
export class SessionTimeout {
  private readonly cloud = inject(Cloud);
  /** True after an automatic log-out, until the message is dismissed or someone logs in. */
  readonly timedOut = signal(false);
  /** Replaced in tests. */
  now = () => Date.now();

  private timer?: ReturnType<typeof setInterval>;
  private lastWrite = 0;
  private readonly onActivity = () => {
    // Writing on every scroll event is wasteful; once every 10 seconds is plenty.
    const t = this.now();
    if (t - this.lastWrite > 10_000) this.markActive(t);
  };

  constructor() {
    effect(() => {
      const user = this.cloud.user();
      // undefined: still finding out who is logged in (after a refresh). Keep the last-active
      // time until then, so the time before the refresh still counts.
      if (user === undefined) return;
      untracked(() => (user ? this.start() : this.stop()));
    });
    // Closing the app is not a log-out: keep the last-active time for the next visit.
    inject(DestroyRef).onDestroy(() => this.stop(false));
  }

  /**
   * Logs out if the limit has passed, and returns true when it did.
   * Runs every 15 seconds while someone is logged in.
   */
  check(): boolean {
    const last = Number(sessionStorage.getItem(LAST_ACTIVE_KEY) ?? 0);
    if (last && this.now() - last >= IDLE_LIMIT_MS) {
      this.stop();
      this.timedOut.set(true);
      this.cloud.signOut().catch(console.error);
      return true;
    }
    return false;
  }

  private start(): void {
    if (this.timer) return;
    this.timedOut.set(false);
    // A stale time from before a refresh counts: check it before treating now as active.
    if (sessionStorage.getItem(LAST_ACTIVE_KEY) && this.check()) return;
    this.markActive(this.now());
    for (const e of ACTIVITY_EVENTS) {
      window.addEventListener(e, this.onActivity, { passive: true, capture: true });
    }
    this.timer = setInterval(() => this.check(), 15_000);
  }

  /** Stops watching. clear: also forget the last-active time (on log-out). */
  private stop(clear = true): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    for (const e of ACTIVITY_EVENTS) window.removeEventListener(e, this.onActivity, true);
    if (clear) sessionStorage.removeItem(LAST_ACTIVE_KEY);
  }

  private markActive(t: number): void {
    this.lastWrite = t;
    sessionStorage.setItem(LAST_ACTIVE_KEY, String(t));
  }
}
