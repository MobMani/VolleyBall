import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PHONE_ERROR, formatPhone, normalisePhone } from '../services/phone';
import { RoomHost } from '../services/room-host';
import { TournamentService } from '../services/tournament.service';

/** Organiser's view of the online room: bidder numbers, who has joined, and moving offline data up. */
@Component({
  selector: 'app-room-panel',
  template: `
    @if (local(); as l) {
      <div class="card box">
        <p>
          This browser has {{ l.teams.length }} team(s) and {{ l.players.length }} player(s) saved
          from before the app went online.
        </p>
        @if (!service.teams().length && !service.players().length) {
          <button type="button" class="primary" (click)="importNow()">Copy them online</button>
        } @else {
          <p class="muted">The online data is not empty, so they were not copied automatically.</p>
          @if (!confirmImport()) {
            <button type="button" class="secondary" (click)="confirmImport.set(true)">
              Replace the online data with them
            </button>
          } @else {
            <p role="alert">
              This replaces all online teams, players and auction results. It cannot be undone.
            </p>
            <div class="row-actions">
              <button type="button" class="danger" (click)="importNow()">Replace</button>
              <button type="button" class="secondary" (click)="confirmImport.set(false)">
                Cancel
              </button>
            </div>
          }
        }
      </div>
    }

    <details class="card box" [open]="!joinedCount()">
      <summary>Auction room: {{ joinedCount() }} captain(s) joined</summary>
      <p class="muted">
        Set the mobile number that bids for each team. That person logs in with it and opens
        <strong>{{ roomLink }}</strong>. Keep this screen open: it takes the bids.
      </p>
      <ul class="list">
        @for (t of service.teams(); track t.id) {
          <li class="team">
            <span class="grow">
              <strong>{{ t.shortName }}</strong>
              <span class="muted">
                {{ service.bidders()[t.id] ? format(service.bidders()[t.id]) : 'No bidder number' }}
                {{ captainsOf(t.id).length ? ', in the room: ' + captainsOf(t.id).join(', ') : '' }}
              </span>
            </span>
            @if (editing() !== t.id) {
              <button type="button" class="secondary small" (click)="edit(t.id)">
                {{ service.bidders()[t.id] ? 'Change' : 'Add number' }}
              </button>
            } @else {
              <form class="number" (submit)="$event.preventDefault(); saveBidder(t.id)">
                <label class="field">
                  <span>Bidder's mobile for {{ t.shortName }}</span>
                  <input
                    type="tel"
                    inputmode="numeric"
                    maxlength="10"
                    autocomplete="off"
                    [value]="draft()"
                    (input)="draft.set($any($event.target).value)"
                    [attr.aria-invalid]="!!numberError()"
                    aria-describedby="number-error"
                  />
                  @if (numberError()) {
                    <span class="error" id="number-error">{{ numberError() }}</span>
                  }
                </label>
                <div class="row-actions">
                  <button type="submit" class="primary small">Save</button>
                  @if (service.bidders()[t.id]) {
                    <button type="button" class="secondary small" (click)="clearBidder(t.id)">
                      Remove number
                    </button>
                  }
                  <button type="button" class="secondary small" (click)="editing.set('')">
                    Cancel
                  </button>
                </div>
              </form>
            }
          </li>
        }
      </ul>
      <p class="muted">Changing or removing a number takes that person out of the room.</p>

      @if (joinedList().length) {
        <h3>In the room</h3>
        <ul class="list">
          @for (c of joinedList(); track c.uid) {
            <li>
              <span class="grow"
                >{{ c.name }}
                <span class="muted">({{ service.team(c.teamId)?.shortName }})</span></span
              >
              <button
                type="button"
                class="secondary small"
                [attr.aria-label]="'Remove ' + c.name"
                (click)="host.removeCaptain(c.uid)"
              >
                Remove
              </button>
            </li>
          }
        </ul>
      }
    </details>
  `,
  styles: `
    :host {
      display: contents;
    }
    .box {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 16px;
    }
    summary {
      min-height: 28px;
      font-weight: 600;
      cursor: pointer;
    }
    details[open] summary {
      margin-bottom: 8px;
    }
    details > * + * {
      margin-top: 10px;
    }
    h3 {
      margin: 6px 0 0;
      font-size: 16px;
    }
    strong {
      font-weight: 600;
    }
    .muted {
      font-size: 14px;
      color: var(--muted);
    }
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .list li {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 0;
      border-bottom: 1px solid var(--line);
    }
    .list li:last-child {
      border-bottom: 0;
    }
    .grow {
      flex: 1;
      min-width: 0;
    }
    .grow .muted {
      display: block;
    }
    .team {
      flex-wrap: wrap;
    }
    .number {
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex-basis: 100%;
    }
    .primary.small {
      min-height: 38px;
      font-size: 14px;
    }
    .row-actions {
      display: flex;
      gap: 10px;
    }
    .secondary,
    .danger {
      min-height: 44px;
      padding: 0 14px;
      border: 1.5px solid var(--teal);
      border-radius: 10px;
      background: #fff;
      color: var(--teal);
      font:
        600 15px 'Barlow',
        sans-serif;
      cursor: pointer;
    }
    .small {
      min-height: 38px;
      font-size: 14px;
    }
    .danger {
      border-color: #b3261e;
      background: #b3261e;
      color: #fff;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomPanel {
  protected readonly service = inject(TournamentService);
  protected readonly host = inject(RoomHost);
  protected readonly confirmImport = signal(false);
  protected readonly roomLink = location.origin + location.pathname + '#/room';

  /** Read once: what was saved in this browser before going online. */
  protected readonly local = signal(this.service.localData());
  protected readonly joinedList = computed(() =>
    Object.entries(this.service.joined()).map(([uid, c]) => ({ uid, ...c })),
  );
  protected readonly joinedCount = computed(() => this.joinedList().length);
  protected readonly format = formatPhone;
  /** Team whose bidder number is being edited. */
  protected readonly editing = signal('');
  protected readonly draft = signal('');
  protected readonly numberError = signal('');

  protected edit(teamId: string): void {
    this.editing.set(teamId);
    this.draft.set((this.service.bidders()[teamId] ?? '').replace(/^\+91/, ''));
    this.numberError.set('');
  }

  protected saveBidder(teamId: string): void {
    const phone = normalisePhone(this.draft());
    if (!phone) return this.numberError.set(PHONE_ERROR);
    const other = Object.entries(this.service.bidders()).find(
      ([t, m]) => m === phone && t !== teamId,
    );
    if (other) {
      return this.numberError.set(
        'This number already bids for ' +
          (this.service.team(other[0])?.name ?? 'another team') +
          '.',
      );
    }
    this.service.setBidder(teamId, phone);
    this.editing.set('');
  }

  protected clearBidder(teamId: string): void {
    this.service.setBidder(teamId, '');
    this.editing.set('');
  }

  protected importNow(): void {
    this.service.importLocal();
    this.confirmImport.set(false);
    this.local.set(null); // the copy in this browser is kept, but the offer is done
  }

  protected captainsOf(teamId: string): string[] {
    return this.joinedList()
      .filter((c) => c.teamId === teamId)
      .map((c) => c.name);
  }
}
