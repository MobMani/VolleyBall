import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-page-header',
  imports: [RouterLink],
  template: `
    <header>
      @if (back()) {
        <a class="back" [routerLink]="back()" aria-label="Back">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" class="icon">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </a>
      }
      <div class="text">
        <h1>{{ heading() }}</h1>
        @if (sub()) {
          <p>{{ sub() }}</p>
        }
      </div>
      <ng-content />
    </header>
  `,
  styles: `
    header {
      display: flex;
      align-items: center;
      gap: 4px;
      min-height: 97px;
      box-sizing: border-box;
      padding: 18px 20px;
      background: var(--teal);
      color: #fff;
    }
    .text {
      flex: 1;
      min-width: 0;
    }
    h1 {
      margin: 0;
      font-size: 34px;
      line-height: 1.05;
    }
    p {
      margin: 2px 0 0;
      font-size: 14px;
      color: #c9dad9;
    }
    .back {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      margin-left: -12px;
      color: #fff;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeader {
  readonly heading = input.required<string>();
  readonly sub = input('');
  readonly back = input('');
}
