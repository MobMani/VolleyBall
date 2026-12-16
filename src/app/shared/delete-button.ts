import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

/**
 * A Delete button that asks first, in place, without a browser pop-up.
 * When `blocked` has text, deleting is not allowed and that text is shown instead.
 */
@Component({
  selector: 'app-delete-button',
  template: `
    @if (!asking()) {
      <button type="button" class="delete" [attr.aria-label]="'Delete ' + name()" (click)="ask()">
        {{ label() }}
      </button>
    } @else if (blocked()) {
      <div class="box" role="alert">
        <p>{{ blocked() }}</p>
        <button type="button" class="cancel" (click)="asking.set(false)">OK</button>
      </div>
    } @else {
      <div class="box" role="alert">
        <p>
          Delete <strong>{{ name() }}</strong>? {{ warning() }} This cannot be undone.
        </p>
        <div class="actions">
          <button type="button" class="confirm" (click)="confirm()">Delete</button>
          <button type="button" class="cancel" (click)="asking.set(false)">Cancel</button>
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    button {
      min-height: 40px;
      padding: 0 12px;
      border-radius: 8px;
      font:
        600 14px 'Barlow',
        sans-serif;
      cursor: pointer;
    }
    .delete {
      border: 1.5px solid #b3261e;
      background: #fff;
      color: #b3261e;
    }
    .box {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px;
      border-radius: 10px;
      background: #fdeceb;
      font-size: 14px;
    }
    strong {
      font-weight: 600;
    }
    .actions {
      display: flex;
      gap: 8px;
    }
    .confirm {
      border: 0;
      background: #b3261e;
      color: #fff;
    }
    .cancel {
      border: 1.5px solid var(--muted);
      background: #fff;
      color: var(--ink);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeleteButton {
  /** What is being deleted, e.g. the player's name. */
  readonly name = input.required<string>();
  readonly label = input('Delete');
  /** Extra sentence about what else happens. */
  readonly warning = input('');
  /** Why deleting is not allowed, or empty when it is. Read when the button is pressed. */
  readonly blocked = input<string | null>('');
  readonly deleted = output<void>();
  protected readonly asking = signal(false);

  protected ask(): void {
    this.asking.set(true);
  }

  protected confirm(): void {
    this.asking.set(false);
    this.deleted.emit();
  }
}
